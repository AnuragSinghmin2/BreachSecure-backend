import { Types } from 'mongoose';
import {
  BillingCycle,
  EffectivePlanLimitsDto,
  EntitlementsSummaryDto,
  SubscriptionStatus,
} from '@breachradar/shared';
import {
  DEFAULT_API_DAILY_LIMIT,
  DEFAULT_API_KEY_LIMIT,
  DEFAULT_API_RPM_LIMIT,
  DEFAULT_DOMAIN_LIMIT,
  DEFAULT_INTEGRATION_LIMIT,
  DEFAULT_REPORT_LIMIT,
  PLAN_LIMITS_CONFIG,
} from '../config/planLimits.config';
import { WATCHLIST_CONFIG } from '../config/watchlist.config';
import { organizationService } from './organization.service';
import { AppError } from '../middleware/error.middleware';
import { ISubscriptionPlanDocument } from '../models/SubscriptionPlan';
import { Domain } from '../models/Domain';
import { WatchlistItem } from '../models/WatchlistItem';
import { SearchHistory } from '../models/SearchHistory';
import { Report } from '../models/Report';
import { ApiKey } from '../models/ApiKey';
import { ApiUsageDaily } from '../models/ApiUsageDaily';
import { Integration } from '../models/Integration';
import { OrganizationMember } from '../models/OrganizationMember';
import { Scan } from '../models/Scan';

export type EntitlementResource =
  | 'searches'
  | 'domains'
  | 'watchlist'
  | 'reports'
  | 'integrations'
  | 'apiKeys'
  | 'apiDaily'
  | 'teamSeats'
  | 'scans';

export interface ResolvedUserEntitlements {
  organizationId: string | null;
  planId: string | null;
  planName: string;
  planSlug: string;
  subscriptionStatus: SubscriptionStatus;
  billingCycle: BillingCycle;
  cancelAtPeriodEnd: boolean;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  limits: EffectivePlanLimitsDto;
}

const DEFAULT_FREE_LIMITS: EffectivePlanLimitsDto = {
  searches: PLAN_LIMITS_CONFIG.free.searchLimit,
  watchlistSize: WATCHLIST_CONFIG.FALLBACK_LIMIT,
  domains: DEFAULT_DOMAIN_LIMIT,
  reports: DEFAULT_REPORT_LIMIT,
  apiKeys: DEFAULT_API_KEY_LIMIT,
  apiDailyLimit: DEFAULT_API_DAILY_LIMIT,
  apiRpmLimit: DEFAULT_API_RPM_LIMIT,
  integrations: DEFAULT_INTEGRATION_LIMIT,
  teamSeats: 1,
  scans: 10,
};

function startOfUtcDay(date: Date = new Date()): Date {
  const copy = new Date(date);
  copy.setUTCHours(0, 0, 0, 0);
  return copy;
}

function startOfCurrentMonth(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
}

/**
 * Central EntitlementsService: single source of truth for subscription plan
 * limit resolution and quota enforcement across BreachRadar features.
 */
export class EntitlementsService {
  /**
   * Computes effective numeric limits for a plan object + canonical slug.
   */
  resolveLimitsFromPlan(
    plan: (Partial<ISubscriptionPlanDocument> & { integrationLimit?: number }) | null | undefined,
    forceFree = false
  ): EffectivePlanLimitsDto {
    if (forceFree || !plan) {
      return { ...DEFAULT_FREE_LIMITS };
    }

    const slug = (plan.slug || 'free').toLowerCase();
    const cfg = PLAN_LIMITS_CONFIG[slug];

    const searches =
      typeof plan.searchLimit === 'number' ? plan.searchLimit : cfg?.searchLimit ?? DEFAULT_FREE_LIMITS.searches;

    const watchlistFromSlug =
      WATCHLIST_CONFIG.DEFAULT_LIMITS_BY_PLAN_SLUG[slug] ??
      (slug === 'professional' ? WATCHLIST_CONFIG.DEFAULT_LIMITS_BY_PLAN_SLUG.pro : undefined);
    const watchlistSize =
      typeof plan.monitoringLimit === 'number' && plan.monitoringLimit > 0
        ? Math.max(plan.monitoringLimit, watchlistFromSlug || WATCHLIST_CONFIG.FALLBACK_LIMIT)
        : watchlistFromSlug || WATCHLIST_CONFIG.FALLBACK_LIMIT;

    const domains =
      typeof plan.domainLimit === 'number' ? plan.domainLimit : cfg?.domainLimit ?? DEFAULT_DOMAIN_LIMIT;

    const reports =
      typeof plan.reportLimit === 'number' ? plan.reportLimit : cfg?.reportLimit ?? DEFAULT_REPORT_LIMIT;

    const apiKeys = cfg?.apiKeyLimit ?? DEFAULT_API_KEY_LIMIT;
    const apiDailyLimit =
      cfg?.apiDailyLimit ??
      (typeof plan.apiLimit === 'number' && plan.apiLimit > 0 ? plan.apiLimit : DEFAULT_API_DAILY_LIMIT);
    const apiRpmLimit = cfg?.apiRpmLimit ?? DEFAULT_API_RPM_LIMIT;

    const integrations =
      typeof plan.integrationLimit === 'number'
        ? plan.integrationLimit
        : cfg?.integrationLimit ?? DEFAULT_INTEGRATION_LIMIT;

    const teamSeats = typeof plan.seatLimit === 'number' ? plan.seatLimit : 1;
    const scans = typeof plan.scanLimit === 'number' ? plan.scanLimit : 10;

    return {
      searches,
      watchlistSize,
      domains,
      reports,
      apiKeys,
      apiDailyLimit,
      apiRpmLimit,
      integrations,
      teamSeats,
      scans,
    };
  }

  /**
   * Resolves the active plan metadata and effective limits for a user's organization.
   * Expired/canceled/past_due subscriptions automatically fall back to Free tier limits.
   */
  async resolveForUser(userId: string): Promise<ResolvedUserEntitlements> {
    try {
      const org = await organizationService.getOrganizationForUser(userId);
      if (!org) {
        return {
          organizationId: null,
          planId: null,
          planName: 'Free',
          planSlug: 'free',
          subscriptionStatus: 'active',
          billingCycle: 'monthly',
          cancelAtPeriodEnd: false,
          currentPeriodStart: null,
          currentPeriodEnd: null,
          limits: { ...DEFAULT_FREE_LIMITS },
        };
      }

      const subscription = (await organizationService.getSubscriptionForOrg(org._id.toString())) as any;
      const plan = subscription?.planId as (Partial<ISubscriptionPlanDocument> & { _id?: any; integrationLimit?: number }) | undefined;

      const subStatus: SubscriptionStatus = subscription?.status || 'active';
      const isSubActive = !subscription || !subscription.status || subStatus === 'active' || subStatus === 'trialing';

      if (!isSubActive) {
        return {
          organizationId: org._id.toString(),
          planId: plan?._id ? plan._id.toString() : null,
          planName: 'Free',
          planSlug: 'free',
          subscriptionStatus: subStatus,
          billingCycle: subscription?.billingCycle || 'monthly',
          cancelAtPeriodEnd: Boolean(subscription?.cancelAtPeriodEnd),
          currentPeriodStart: subscription?.currentPeriodStart ? new Date(subscription.currentPeriodStart) : null,
          currentPeriodEnd: subscription?.currentPeriodEnd ? new Date(subscription.currentPeriodEnd) : null,
          limits: { ...DEFAULT_FREE_LIMITS },
        };
      }

      const planSlug = (plan?.slug || 'free').toLowerCase();
      return {
        organizationId: org._id.toString(),
        planId: plan?._id ? plan._id.toString() : null,
        planName: plan?.name || (planSlug.charAt(0).toUpperCase() + planSlug.slice(1)),
        planSlug,
        subscriptionStatus: subStatus,
        billingCycle: subscription?.billingCycle || 'monthly',
        cancelAtPeriodEnd: Boolean(subscription?.cancelAtPeriodEnd),
        currentPeriodStart: subscription?.currentPeriodStart ? new Date(subscription.currentPeriodStart) : null,
        currentPeriodEnd: subscription?.currentPeriodEnd ? new Date(subscription.currentPeriodEnd) : null,
        limits: this.resolveLimitsFromPlan(plan),
      };
    } catch {
      return {
        organizationId: null,
        planId: null,
        planName: 'Free',
        planSlug: 'free',
        subscriptionStatus: 'active',
        billingCycle: 'monthly',
        cancelAtPeriodEnd: false,
        currentPeriodStart: null,
        currentPeriodEnd: null,
        limits: { ...DEFAULT_FREE_LIMITS },
      };
    }
  }

  /**
   * Returns full entitlements + live database usage snapshot for Settings & Billing UI.
   */
  async getSummaryForUser(userId: string): Promise<EntitlementsSummaryDto> {
    const resolved = await this.resolveForUser(userId);
    const ownerId = new Types.ObjectId(userId);
    const monthStart = startOfCurrentMonth();
    const today = startOfUtcDay();

    const [
      searchesThisMonth,
      watchlistCount,
      domainsCount,
      reportsThisMonth,
      apiKeysActive,
      apiDailyAgg,
      integrationsCount,
      scansThisMonth,
      teamSeatsUsed,
    ] = await Promise.all([
      SearchHistory.countDocuments({ userId: ownerId, searchedAt: { $gte: monthStart } }),
      WatchlistItem.countDocuments({ owner: ownerId }),
      Domain.countDocuments({ owner: ownerId }),
      Report.countDocuments({ owner: ownerId, createdAt: { $gte: monthStart } }),
      ApiKey.countDocuments({ owner: ownerId, revokedAt: null }),
      ApiUsageDaily.aggregate<{ total: number }>([
        { $match: { owner: ownerId, date: today } },
        { $group: { _id: null, total: { $sum: '$requestsCount' } } },
      ]),
      Integration.countDocuments({ owner: ownerId }),
      Scan.countDocuments({ owner: ownerId, createdAt: { $gte: monthStart } }),
      resolved.organizationId
        ? OrganizationMember.countDocuments({
            organizationId: new Types.ObjectId(resolved.organizationId),
            status: 'active',
          })
        : Promise.resolve(1),
    ]);

    return {
      organizationId: resolved.organizationId,
      planId: resolved.planId,
      planName: resolved.planName,
      planSlug: resolved.planSlug,
      subscriptionStatus: resolved.subscriptionStatus,
      billingCycle: resolved.billingCycle,
      cancelAtPeriodEnd: resolved.cancelAtPeriodEnd,
      currentPeriodStart: resolved.currentPeriodStart ? resolved.currentPeriodStart.toISOString() : null,
      currentPeriodEnd: resolved.currentPeriodEnd ? resolved.currentPeriodEnd.toISOString() : null,
      limits: resolved.limits,
      usage: {
        searchesThisMonth,
        watchlistCount,
        domainsCount,
        reportsThisMonth,
        apiKeysActive,
        apiRequestsToday: apiDailyAgg[0]?.total ?? 0,
        integrationsCount,
        teamSeatsUsed,
        scansThisMonth,
      },
    };
  }

  /**
   * Throws HTTP 403 AppError when a resource quota has been reached.
   */
  async assertWithinLimit(
    userId: string,
    resource: EntitlementResource,
    currentUsage: number,
    additionalCount = 1
  ): Promise<EffectivePlanLimitsDto> {
    const resolved = await this.resolveForUser(userId);
    const limitMap: Record<EntitlementResource, { limit: number; label: string }> = {
      searches: { limit: resolved.limits.searches, label: 'Monthly search' },
      domains: { limit: resolved.limits.domains, label: 'Monitored domain' },
      watchlist: { limit: resolved.limits.watchlistSize, label: 'Watchlist capacity' },
      reports: { limit: resolved.limits.reports, label: 'Monthly report' },
      integrations: { limit: resolved.limits.integrations, label: 'Integration' },
      apiKeys: { limit: resolved.limits.apiKeys, label: 'Active API key' },
      apiDaily: { limit: resolved.limits.apiDailyLimit, label: 'Daily API request' },
      teamSeats: { limit: resolved.limits.teamSeats, label: 'Team seat' },
      scans: { limit: resolved.limits.scans, label: 'Monthly scan' },
    };

    const entry = limitMap[resource];
    if (currentUsage + additionalCount > entry.limit) {
      throw new AppError(
        403,
        `${entry.label} limit reached (${currentUsage}/${entry.limit}) for the ${resolved.planName} plan. Please upgrade your subscription plan.`
      );
    }
    return resolved.limits;
  }
}

export const entitlementsService = new EntitlementsService();
