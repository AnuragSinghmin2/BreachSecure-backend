import { Types } from 'mongoose';
import '../middleware/auth.middleware';
import { ISubscriptionPlanDocument, SubscriptionPlan } from '../models/SubscriptionPlan';
import { Subscription } from '../models/Subscription';
import { User } from '../models/User';
import { IOrganizationDocument, Organization } from '../models/Organization';
import { OrganizationMember } from '../models/OrganizationMember';
import { SearchHistory } from '../models/SearchHistory';
import { Scan } from '../models/Scan';
import { Report } from '../models/Report';
import { ApiKey } from '../models/ApiKey';
import { ApiUsageDaily } from '../models/ApiUsageDaily';
import { env } from '../config/env';
import { getRedisClient } from '../config/redis';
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
import { organizationService } from '../services/organization.service';
import { dashboardService } from '../services/dashboard.service';
import { storageService } from '../services/storage.service';
import { writeAudit } from './audit';

export type DevCliPlanInput = 'free' | 'starter' | 'pro' | 'enterprise';
export type CanonicalPlanSlug = 'free' | 'starter' | 'professional' | 'enterprise';

export interface EffectivePlanLimitsSummary {
  searches: number;
  watchlistSize: number;
  domains: number;
  reports: number;
  apiKeys: number;
  apiDailyLimit: number;
  apiRpmLimit: number;
  integrations: number;
  teamSeats: number;
  scans: number;
}

export interface PlanSnapshot {
  name: string;
  slug: string;
  status: string;
  limits: EffectivePlanLimitsSummary;
}

export interface DevSetPlanOptions {
  email: string;
  plan: string;
  apply: boolean;
}

export interface DevSetPlanResult {
  applied: boolean;
  dryRun: boolean;
  user: {
    id: string;
    email: string;
    name: string;
  };
  organization: {
    id: string;
    name: string;
    activeMemberCount: number;
  } | null;
  oldPlan: PlanSnapshot | null;
  newPlan: PlanSnapshot;
  createdOrganization: boolean;
  createdSubscription: boolean;
  auditLogged: boolean;
}

export interface QuotaCountersSnapshot {
  searches: number;
  scans: number;
  reports: number;
  apiUsageRows: number;
  apiRequestsTotal: number;
}

export interface DevResetQuotaOptions {
  email: string;
  apply: boolean;
}

export interface DevResetQuotaResult {
  applied: boolean;
  dryRun: boolean;
  user: {
    id: string;
    email: string;
    name: string;
  };
  monthUtc: string;
  windowStartIso: string;
  countsBefore: QuotaCountersSnapshot;
  resetCounts: QuotaCountersSnapshot;
  cleanedReportFiles: number;
  auditLogged: boolean;
}

const PLAN_ALIASES: Record<string, CanonicalPlanSlug> = {
  free: 'free',
  starter: 'starter',
  pro: 'professional',
  professional: 'professional',
  enterprise: 'enterprise',
};

/**
 * Enforces that dev-only CLI utilities ONLY execute in NODE_ENV=development.
 * Unconditionally refuses in production (or staging/test/unset), regardless of flags.
 */
export function assertDevOnlyEnvironment(): void {
  const runtimeNodeEnv = (process.env.NODE_ENV ?? '').trim();

  if (runtimeNodeEnv === 'production' || env.IS_PRODUCTION) {
    throw new Error(
      'Refused: dev plan tools cannot run in production (even when flags such as --apply are provided).'
    );
  }

  if (runtimeNodeEnv !== 'development') {
    throw new Error(
      `Refused: dev plan tools require NODE_ENV=development (current NODE_ENV="${runtimeNodeEnv || 'unset'}").`
    );
  }
}

export function normalizePlanInput(rawPlan: string): {
  input: DevCliPlanInput | 'professional';
  slug: CanonicalPlanSlug;
} {
  const key = (rawPlan || '').trim().toLowerCase();
  const slug = PLAN_ALIASES[key];
  if (!slug) {
    throw new Error('Invalid --plan value. Expected one of: free, starter, pro, enterprise.');
  }
  return {
    input: key as DevCliPlanInput | 'professional',
    slug,
  };
}

export function parseDevSetPlanArgs(args: string[]): DevSetPlanOptions {
  let email = '';
  let plan = '';
  let apply = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--') {
      continue;
    }
    if (arg === '--apply') {
      apply = true;
      continue;
    }

    const eqIndex = arg.indexOf('=');
    const key = eqIndex >= 0 ? arg.slice(0, eqIndex) : arg;
    const inlineValue = eqIndex >= 0 ? arg.slice(eqIndex + 1) : undefined;

    if (key !== '--email' && key !== '--plan') {
      throw new Error(`Unknown option: ${arg}`);
    }

    const value = inlineValue ?? args[++i];
    if (!value || value.startsWith('--')) {
      throw new Error(`Missing value for ${key}.`);
    }

    if (key === '--email') {
      email = value.trim().toLowerCase();
    } else if (key === '--plan') {
      plan = value.trim().toLowerCase();
    }
  }

  if (!email || !email.includes('@')) {
    throw new Error('A valid --email <email> argument is required.');
  }
  if (!plan) {
    throw new Error('A --plan <free|starter|pro|enterprise> argument is required.');
  }
  normalizePlanInput(plan);

  return { email, plan, apply };
}

export function parseDevResetQuotaArgs(args: string[]): DevResetQuotaOptions {
  let email = '';
  let apply = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--') {
      continue;
    }
    if (arg === '--apply') {
      apply = true;
      continue;
    }

    const eqIndex = arg.indexOf('=');
    const key = eqIndex >= 0 ? arg.slice(0, eqIndex) : arg;
    const inlineValue = eqIndex >= 0 ? arg.slice(eqIndex + 1) : undefined;

    if (key !== '--email') {
      throw new Error(`Unknown option: ${arg}`);
    }

    const value = inlineValue ?? args[++i];
    if (!value || value.startsWith('--')) {
      throw new Error(`Missing value for ${key}.`);
    }

    email = value.trim().toLowerCase();
  }

  if (!email || !email.includes('@')) {
    throw new Error('A valid --email <email> argument is required.');
  }

  return { email, apply };
}

/**
 * Computes the effective limits using the exact same fields and fallbacks
 * that runtime services read across BreachRadar.
 */
export function resolveEffectiveLimitsForPlan(
  plan: (Partial<ISubscriptionPlanDocument> & { integrationLimit?: number }) | null | undefined
): EffectivePlanLimitsSummary {
  const slug = ((plan?.slug as string) || 'free').toLowerCase();
  const cfg = PLAN_LIMITS_CONFIG[slug];

  const searches =
    typeof plan?.searchLimit === 'number' ? plan.searchLimit : cfg?.searchLimit ?? 25;

  const watchlistFromSlug = WATCHLIST_CONFIG.DEFAULT_LIMITS_BY_PLAN_SLUG[slug];
  const watchlistSize =
    typeof plan?.monitoringLimit === 'number' && plan.monitoringLimit > 0
      ? Math.max(plan.monitoringLimit, watchlistFromSlug || WATCHLIST_CONFIG.FALLBACK_LIMIT)
      : watchlistFromSlug || WATCHLIST_CONFIG.FALLBACK_LIMIT;

  const domains =
    typeof plan?.domainLimit === 'number'
      ? plan.domainLimit
      : cfg?.domainLimit ?? DEFAULT_DOMAIN_LIMIT;

  const reports =
    typeof plan?.reportLimit === 'number'
      ? plan.reportLimit
      : cfg?.reportLimit ?? DEFAULT_REPORT_LIMIT;

  const apiKeys = cfg?.apiKeyLimit ?? DEFAULT_API_KEY_LIMIT;
  const apiDailyLimit =
    cfg?.apiDailyLimit ??
    (typeof plan?.apiLimit === 'number' && plan.apiLimit > 0
      ? plan.apiLimit
      : DEFAULT_API_DAILY_LIMIT);
  const apiRpmLimit = cfg?.apiRpmLimit ?? DEFAULT_API_RPM_LIMIT;

  const integrations =
    (typeof plan?.integrationLimit === 'number' ? plan.integrationLimit : cfg?.integrationLimit) ??
    DEFAULT_INTEGRATION_LIMIT;

  const teamSeats = typeof plan?.seatLimit === 'number' ? plan.seatLimit : 1;
  const scans = typeof plan?.scanLimit === 'number' ? plan.scanLimit : 10;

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

function toPlanSnapshot(
  planDoc: Partial<ISubscriptionPlanDocument> | null | undefined,
  status: string
): PlanSnapshot {
  const slug = (planDoc?.slug || 'free').toLowerCase();
  const name = planDoc?.name || slug;
  return {
    name,
    slug,
    status,
    limits: resolveEffectiveLimitsForPlan(planDoc),
  };
}

async function resolveUserOrganization(userId: string): Promise<IOrganizationDocument | null> {
  const activeMember = await OrganizationMember.findOne({ userId, status: 'active' }).exec();
  if (activeMember) {
    const org = await Organization.findById(activeMember.organizationId).exec();
    if (org) return org;
  }
  return Organization.findOne({ ownerId: userId }).exec();
}

function getCurrentMonthBounds(now: Date = new Date()): {
  effectiveStart: Date;
  utcMonthPrefix: string;
  monthStartStr: string;
  monthEndStr: string;
} {
  const localStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const utcStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  const effectiveStart = new Date(Math.min(localStart.getTime(), utcStart.getTime()));
  const utcMonthPrefix = now.toISOString().slice(0, 7);
  return {
    effectiveStart,
    utcMonthPrefix,
    monthStartStr: `${utcMonthPrefix}-01`,
    monthEndStr: `${utcMonthPrefix}-31`,
  };
}

export async function runDevSetPlan(options: DevSetPlanOptions): Promise<DevSetPlanResult> {
  assertDevOnlyEnvironment();

  const normalizedEmail = options.email.trim().toLowerCase();
  const { slug: targetSlug } = normalizePlanInput(options.plan);

  const user = await User.findOne({ email: normalizedEmail })
    .select('_id name email role status')
    .exec();
  if (!user) {
    throw new Error(`No user found with email "${normalizedEmail}". No changes made.`);
  }

  const targetPlan = await SubscriptionPlan.findOne({ slug: targetSlug }).exec();
  if (!targetPlan) {
    throw new Error(
      `Subscription plan "${targetSlug}" does not exist in SubscriptionPlan. Run "npm run seed --prefix backend" first.`
    );
  }

  const org = await resolveUserOrganization(user._id.toString());
  const activeMemberCount = org
    ? await OrganizationMember.countDocuments({ organizationId: org._id, status: 'active' })
    : 0;

  const existingSub = org ? await organizationService.getSubscriptionForOrg(org._id.toString()) : null;
  const oldPlanDoc = existingSub?.planId as Partial<ISubscriptionPlanDocument> | undefined;
  const oldPlan = existingSub
    ? toPlanSnapshot(oldPlanDoc, existingSub.status)
    : null;
  const newPlan = toPlanSnapshot(targetPlan, 'active');

  if (!options.apply) {
    return {
      applied: false,
      dryRun: true,
      user: {
        id: user._id.toString(),
        email: user.email,
        name: user.name,
      },
      organization: org
        ? {
            id: org._id.toString(),
            name: org.name,
            activeMemberCount,
          }
        : null,
      oldPlan,
      newPlan,
      createdOrganization: !org,
      createdSubscription: !existingSub,
      auditLogged: false,
    };
  }

  let targetOrg: IOrganizationDocument | null = org;
  let createdOrganization = false;
  if (!targetOrg) {
    const firstName = (user.name || 'User').split(' ')[0];
    targetOrg = await organizationService.createOrganization(`${firstName}'s Organization`, user._id.toString());
    createdOrganization = true;
  }
  if (!targetOrg) {
    throw new Error('Failed to resolve or initialize target organization.');
  }

  const now = new Date();
  const periodEnd =
    targetSlug === 'free'
      ? new Date(now.getTime() + 3650 * 24 * 60 * 60 * 1000)
      : new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  let updatedSub = await Subscription.findOne({ organizationId: targetOrg._id }).exec();
  let createdSubscription = false;

  if (!updatedSub) {
    updatedSub = await Subscription.create({
      organizationId: targetOrg._id,
      planId: targetPlan._id,
      status: 'active',
      billingCycle: 'monthly',
      provider: 'dev_cli',
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
    });
    createdSubscription = true;
  } else {
    updatedSub = await Subscription.findOneAndUpdate(
      { _id: updatedSub._id, organizationId: targetOrg._id },
      {
        $set: {
          planId: targetPlan._id,
          status: 'active',
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          provider: updatedSub.provider || 'dev_cli',
        },
      },
      { new: true, runValidators: true }
    ).exec();
  }

  try {
    await dashboardService.clearCache(user._id.toString());
  } catch {
    // Non-fatal if cache/Redis is offline in dev CLI context
  }

  await writeAudit({
    actor: {
      id: 'dev_cli',
      role: 'system',
      name: 'dev:set-plan',
    },
    action: 'dev.subscription.set_plan',
    resource: 'subscription',
    resourceId: updatedSub?._id?.toString() || targetOrg._id.toString(),
    riskLevel: 'medium',
    meta: {
      targetUserId: user._id.toString(),
      targetEmail: user.email,
      organizationId: targetOrg._id.toString(),
      previousPlanSlug: oldPlan?.slug || null,
      previousPlanName: oldPlan?.name || null,
      newPlanSlug: targetPlan.slug,
      newPlanName: targetPlan.name,
      effectiveLimits: newPlan.limits,
    },
  });

  return {
    applied: true,
    dryRun: false,
    user: {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
    },
    organization: {
      id: targetOrg._id.toString(),
      name: targetOrg.name,
      activeMemberCount: Math.max(1, activeMemberCount),
    },
    oldPlan,
    newPlan,
    createdOrganization,
    createdSubscription,
    auditLogged: true,
  };
}

export async function runDevResetQuota(options: DevResetQuotaOptions): Promise<DevResetQuotaResult> {
  assertDevOnlyEnvironment();

  const normalizedEmail = options.email.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail })
    .select('_id name email role status')
    .exec();

  if (!user) {
    throw new Error(`No user found with email "${normalizedEmail}". No changes made.`);
  }

  const ownerObjectId = new Types.ObjectId(user._id.toString());
  const { effectiveStart, utcMonthPrefix, monthStartStr, monthEndStr } = getCurrentMonthBounds();

  const searchFilter = { userId: ownerObjectId, searchedAt: { $gte: effectiveStart } };
  const scanFilter = {
    owner: ownerObjectId,
    $or: [{ startedAt: { $gte: effectiveStart } }, { createdAt: { $gte: effectiveStart } }],
  };
  const reportFilter = { owner: ownerObjectId, createdAt: { $gte: effectiveStart } };
  const apiUsageFilter = {
    owner: ownerObjectId,
    date: { $gte: monthStartStr, $lte: monthEndStr },
  };

  const [searchesCount, scansCount, reportDocs, apiUsageDocs] = await Promise.all([
    SearchHistory.countDocuments(searchFilter),
    Scan.countDocuments(scanFilter),
    Report.find(reportFilter).select('_id fileRef').exec(),
    ApiUsageDaily.find(apiUsageFilter).select('_id requestsCount').exec(),
  ]);

  const apiRequestsTotal = apiUsageDocs.reduce(
    (sum, row) => sum + (row.requestsCount || 0),
    0
  );

  const countsBefore: QuotaCountersSnapshot = {
    searches: searchesCount,
    scans: scansCount,
    reports: reportDocs.length,
    apiUsageRows: apiUsageDocs.length,
    apiRequestsTotal,
  };

  if (!options.apply) {
    return {
      applied: false,
      dryRun: true,
      user: {
        id: user._id.toString(),
        email: user.email,
        name: user.name,
      },
      monthUtc: utcMonthPrefix,
      windowStartIso: effectiveStart.toISOString(),
      countsBefore,
      resetCounts: {
        searches: 0,
        scans: 0,
        reports: 0,
        apiUsageRows: 0,
        apiRequestsTotal: 0,
      },
      cleanedReportFiles: 0,
      auditLogged: false,
    };
  }

  let cleanedReportFiles = 0;
  for (const report of reportDocs) {
    if (report.fileRef) {
      try {
        await storageService.deleteFile(report.fileRef);
        cleanedReportFiles += 1;
      } catch {
        // Non-fatal if file is already absent
      }
    }
  }

  const [searchDel, scanDel, reportDel, apiUsageDel] = await Promise.all([
    SearchHistory.deleteMany(searchFilter),
    Scan.deleteMany(scanFilter),
    Report.deleteMany(reportFilter),
    ApiUsageDaily.deleteMany(apiUsageFilter),
  ]);

  // Clear cached dashboard summary and any active Redis RPM buckets for this user's API keys
  try {
    await dashboardService.clearCache(user._id.toString());
    const redis = getRedisClient();
    if (redis && redis.status === 'ready') {
      const userKeys = await ApiKey.find({ owner: ownerObjectId }).select('_id').exec();
      const minuteBucket = Math.floor(Date.now() / 60000);
      const bucketKeys = userKeys.flatMap((k) => [
        `breachradar:apirpm:${k._id.toString()}:${minuteBucket}`,
        `breachradar:apirpm:${k._id.toString()}:${minuteBucket - 1}`,
      ]);
      if (bucketKeys.length > 0) {
        await redis.del(...bucketKeys);
      }
    }
  } catch {
    // Non-fatal if Redis is unavailable
  }

  const resetCounts: QuotaCountersSnapshot = {
    searches: searchDel.deletedCount || 0,
    scans: scanDel.deletedCount || 0,
    reports: reportDel.deletedCount || 0,
    apiUsageRows: apiUsageDel.deletedCount || 0,
    apiRequestsTotal,
  };

  await writeAudit({
    actor: {
      id: 'dev_cli',
      role: 'system',
      name: 'dev:reset-quota',
    },
    action: 'dev.quota.reset',
    resource: 'user_quota',
    resourceId: user._id.toString(),
    riskLevel: 'medium',
    meta: {
      targetUserId: user._id.toString(),
      targetEmail: user.email,
      monthUtc: utcMonthPrefix,
      windowStartIso: effectiveStart.toISOString(),
      countsBefore,
      resetCounts,
      cleanedReportFiles,
    },
  });

  return {
    applied: true,
    dryRun: false,
    user: {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
    },
    monthUtc: utcMonthPrefix,
    windowStartIso: effectiveStart.toISOString(),
    countsBefore,
    resetCounts,
    cleanedReportFiles,
    auditLogged: true,
  };
}
