import crypto from 'crypto';
import { Types } from 'mongoose';
import {
  NotificationPreferencesDto,
  PrivacyPreferencesDto,
  SettingsOverviewDto,
  UserSessionDto,
} from '@breachradar/shared';
import { User } from '../models/User';
import { RefreshToken } from '../models/RefreshToken';
import { WatchlistItem } from '../models/WatchlistItem';
import { Alert } from '../models/Alert';
import { Scan } from '../models/Scan';
import { SearchHistory } from '../models/SearchHistory';
import { Domain } from '../models/Domain';
import { DomainSearchHistory } from '../models/DomainSearchHistory';
import { Report } from '../models/Report';
import { Integration, buildIntegrationConfigHint } from '../models/Integration';
import { DeliveryLog } from '../models/DeliveryLog';
import { ApiKey } from '../models/ApiKey';
import { ApiUsageDaily } from '../models/ApiUsageDaily';
import { PasswordAudit } from '../models/PasswordAudit';
import { Organization } from '../models/Organization';
import { OrganizationMember } from '../models/OrganizationMember';
import { Subscription } from '../models/Subscription';
import { Workspace } from '../models/Workspace';
import { Invitation } from '../models/Invitation';
import { hashPassword, comparePassword } from '../utils/password';
import { hashToken } from '../utils/jwt';
import { maskWatchlistValue } from '../utils/encryption';
import { writeAuditSafe } from '../utils/audit';
import { dashboardService } from './dashboard.service';
import { organizationService } from './organization.service';
import { BillingInvoice } from '../models/BillingInvoice';
import { AppError } from '../middleware/error.middleware';

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferencesDto = {
  securityAdvisories: true,
  weeklyDigest: true,
  productUpdates: false,
  breachAlerts: true,
  scanCompleted: true,
  billingAlerts: true,
};

export const DEFAULT_PRIVACY_PREFS: PrivacyPreferencesDto = {
  shareUsageTelemetry: false,
  threatModelImprovements: false,
  personalizedAdvisories: true,
  emailHistoryRetentionDays: 90,
  domainHistoryRetentionDays: 90,
  reportRetentionDays: 180,
  activityRetentionDays: 365,
};

export function parseUserAgentSummary(ua?: string): { browser: string; os: string } {
  const raw = (ua || '').trim();
  if (!raw) {
    return { browser: 'API / CLI Client', os: 'Unknown OS' };
  }

  let browser = 'Web Browser';
  if (/Edg\//i.test(raw)) browser = 'Microsoft Edge';
  else if (/Chrome\//i.test(raw) && !/Chromium/i.test(raw)) browser = 'Chrome';
  else if (/Firefox\//i.test(raw)) browser = 'Firefox';
  else if (/Safari\//i.test(raw) && !/Chrome/i.test(raw)) browser = 'Safari';
  else if (/curl/i.test(raw)) browser = 'cURL Client';
  else if (/node|undici|axios|playwright|headless/i.test(raw)) browser = 'Automated Client';

  let os = 'Unknown OS';
  if (/Windows/i.test(raw)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(raw)) os = 'macOS';
  else if (/Android/i.test(raw)) os = 'Android';
  else if (/iPhone|iPad|iOS/i.test(raw)) os = 'iOS';
  else if (/Linux/i.test(raw)) os = 'Linux';

  return { browser, os };
}

export class SettingsService {
  async getOverview(userId: string, currentRefreshToken?: string): Promise<SettingsOverviewDto> {
    const user = await User.findById(userId);
    if (!user) {
      throw new AppError(404, 'User account not found.');
    }

    const sessions = await this.listSessions(userId, currentRefreshToken);

    const notificationPreferences: NotificationPreferencesDto = {
      ...DEFAULT_NOTIFICATION_PREFS,
      ...(user.notificationPreferences || {}),
    };

    const privacyPreferences: PrivacyPreferencesDto = {
      ...DEFAULT_PRIVACY_PREFS,
      ...(user.privacyPreferences || {}),
    };

    return {
      user: user.toJSON() as any,
      notificationsEnabled: user.notificationsEnabled ?? true,
      notificationPreferences,
      privacyPreferences,
      sessions,
    };
  }

  async listSessions(userId: string, currentRefreshToken?: string): Promise<UserSessionDto[]> {
    const currentHash = currentRefreshToken ? hashToken(currentRefreshToken) : null;
    const now = new Date();
    const tokens = await RefreshToken.find({
      userId: new Types.ObjectId(userId),
      revokedAt: { $exists: false },
      expiresAt: { $gt: now },
    })
      .sort({ createdAt: -1 })
      .limit(25)
      .exec();

    return tokens.map((token) => {
      const parsed = parseUserAgentSummary(token.userAgent);
      return {
        id: token._id.toString(),
        ipAddress: token.createdByIp || 'Unknown IP',
        userAgent: token.userAgent || `${parsed.os} • ${parsed.browser}`,
        browser: parsed.browser,
        os: parsed.os,
        createdAt: token.createdAt.toISOString(),
        expiresAt: token.expiresAt.toISOString(),
        isCurrent: Boolean(currentHash && token.tokenHash === currentHash),
      };
    });
  }

  async updateProfile(
    userId: string,
    input: { name: string; signupPersona?: 'security_professional' | 'business_owner' | 'other' },
    ip?: string
  ) {
    const user = await User.findById(userId);
    if (!user) {
      throw new AppError(404, 'User account not found.');
    }

    user.name = input.name.trim();
    if (input.signupPersona !== undefined) {
      user.signupPersona = input.signupPersona;
    }
    await user.save();

    await writeAuditSafe({
      actor: { id: user._id.toString(), email: user.email, role: user.role },
      action: 'settings.profile_updated',
      resource: 'user',
      resourceId: user._id.toString(),
      ip,
      riskLevel: 'low',
    });

    return user.toJSON();
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    currentRefreshToken?: string,
    ip?: string
  ): Promise<{ revokedOtherSessions: number }> {
    const user = await User.findById(userId).select('+passwordHash');
    if (!user) {
      throw new AppError(404, 'User account not found.');
    }

    const matches = await comparePassword(currentPassword, user.passwordHash);
    if (!matches) {
      throw new AppError(401, 'Current password is incorrect.');
    }

    if (currentPassword === newPassword) {
      throw new AppError(400, 'New password must be different from your current password.');
    }

    user.passwordHash = await hashPassword(newPassword);
    await user.save();

    const filter: Record<string, any> = {
      userId: user._id,
      revokedAt: { $exists: false },
    };
    if (currentRefreshToken) {
      filter.tokenHash = { $ne: hashToken(currentRefreshToken) };
    }

    const revokeResult = await RefreshToken.updateMany(filter, {
      revokedAt: new Date(),
      revokedByIp: ip,
    });

    await writeAuditSafe({
      actor: { id: user._id.toString(), email: user.email, role: user.role },
      action: 'settings.password_changed',
      resource: 'user',
      resourceId: user._id.toString(),
      ip,
      riskLevel: 'medium',
    });

    return { revokedOtherSessions: revokeResult.modifiedCount ?? 0 };
  }

  async updateNotificationPreferences(
    userId: string,
    input: Partial<NotificationPreferencesDto> & { notificationsEnabled?: boolean },
    ip?: string
  ): Promise<{ notificationsEnabled: boolean; notificationPreferences: NotificationPreferencesDto }> {
    const user = await User.findById(userId);
    if (!user) {
      throw new AppError(404, 'User account not found.');
    }

    if (typeof input.notificationsEnabled === 'boolean') {
      user.notificationsEnabled = input.notificationsEnabled;
    }

    const current = {
      ...DEFAULT_NOTIFICATION_PREFS,
      ...(user.notificationPreferences || {}),
    };

    const { notificationsEnabled: _ignored, ...prefsPatch } = input;
    user.notificationPreferences = {
      ...current,
      ...prefsPatch,
    };
    await user.save();

    await writeAuditSafe({
      actor: { id: user._id.toString(), email: user.email, role: user.role },
      action: 'settings.notifications_updated',
      resource: 'user',
      resourceId: user._id.toString(),
      ip,
      riskLevel: 'low',
    });

    return {
      notificationsEnabled: user.notificationsEnabled ?? true,
      notificationPreferences: user.notificationPreferences,
    };
  }

  async updatePrivacyPreferences(
    userId: string,
    input: Partial<PrivacyPreferencesDto>,
    ip?: string
  ): Promise<PrivacyPreferencesDto> {
    const user = await User.findById(userId);
    if (!user) {
      throw new AppError(404, 'User account not found.');
    }

    const current = {
      ...DEFAULT_PRIVACY_PREFS,
      ...(user.privacyPreferences || {}),
    };

    user.privacyPreferences = {
      ...current,
      ...input,
    };
    await user.save();

    await writeAuditSafe({
      actor: { id: user._id.toString(), email: user.email, role: user.role },
      action: 'settings.privacy_updated',
      resource: 'user',
      resourceId: user._id.toString(),
      ip,
      riskLevel: 'low',
    });

    return user.privacyPreferences;
  }

  async revokeSession(userId: string, sessionId: string, ip?: string): Promise<void> {
    if (!Types.ObjectId.isValid(sessionId)) {
      throw new AppError(400, 'Invalid session ID.');
    }

    const session = await RefreshToken.findOneAndUpdate(
      {
        _id: new Types.ObjectId(sessionId),
        userId: new Types.ObjectId(userId),
        revokedAt: { $exists: false },
      },
      {
        revokedAt: new Date(),
        revokedByIp: ip,
      },
      { new: true }
    );

    if (!session) {
      throw new AppError(404, 'Active session not found.');
    }

    await writeAuditSafe({
      actor: { id: userId },
      action: 'settings.session_revoked',
      resource: 'refresh_token',
      resourceId: sessionId,
      ip,
      riskLevel: 'medium',
    });
  }

  async revokeOtherSessions(
    userId: string,
    currentRefreshToken?: string,
    ip?: string
  ): Promise<{ revokedCount: number }> {
    const filter: Record<string, any> = {
      userId: new Types.ObjectId(userId),
      revokedAt: { $exists: false },
    };
    if (currentRefreshToken) {
      filter.tokenHash = { $ne: hashToken(currentRefreshToken) };
    }

    const result = await RefreshToken.updateMany(filter, {
      revokedAt: new Date(),
      revokedByIp: ip,
    });

    await writeAuditSafe({
      actor: { id: userId },
      action: 'settings.sessions_revoked_others',
      resource: 'refresh_token',
      resourceId: userId,
      ip,
      riskLevel: 'medium',
      meta: { revokedCount: result.modifiedCount ?? 0 },
    });

    return { revokedCount: result.modifiedCount ?? 0 };
  }

  async exportUserData(userId: string, ip?: string): Promise<Record<string, any>> {
    const user = await User.findById(userId);
    if (!user) {
      throw new AppError(404, 'User account not found.');
    }

    const ownerId = new Types.ObjectId(userId);
    const org = await organizationService.getOrganizationForUser(userId);
    const subscription = org ? await organizationService.getSubscriptionForOrg(org._id.toString()) : null;

    const [
      watchlistItems,
      alerts,
      scans,
      emailSearches,
      domainSearches,
      domains,
      reports,
      integrations,
      apiKeys,
      passwordAudits,
      invoices,
    ] = await Promise.all([
      WatchlistItem.find({ owner: ownerId }).sort({ createdAt: -1 }).lean(),
      Alert.find({ owner: ownerId }).sort({ createdAt: -1 }).limit(500).lean(),
      Scan.find({ owner: ownerId }).sort({ createdAt: -1 }).limit(200).lean(),
      SearchHistory.find({ userId: ownerId }).sort({ searchedAt: -1 }).limit(500).lean(),
      DomainSearchHistory.find({ userId: ownerId }).sort({ searchedAt: -1 }).limit(500).lean(),
      Domain.find({ owner: ownerId }).sort({ createdAt: -1 }).lean(),
      Report.find({ owner: ownerId }).sort({ createdAt: -1 }).limit(200).lean(),
      Integration.find({ owner: ownerId }).sort({ createdAt: -1 }).lean(),
      ApiKey.find({ owner: ownerId }).sort({ createdAt: -1 }).lean(),
      PasswordAudit.find({ userId: ownerId }).sort({ checkedAt: -1 }).limit(200).lean(),
      org
        ? BillingInvoice.find({ organizationId: org._id }).sort({ createdAt: -1 }).limit(100).lean()
        : Promise.resolve([]),
    ]);

    await writeAuditSafe({
      actor: { id: user._id.toString(), email: user.email, role: user.role },
      action: 'settings.data_exported',
      resource: 'user',
      resourceId: user._id.toString(),
      ip,
      riskLevel: 'low',
    });

    return {
      exportedAt: new Date().toISOString(),
      schemaVersion: '1.0',
      account: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        role: user.role,
        signupPersona: user.signupPersona,
        notificationsEnabled: user.notificationsEnabled,
        notificationPreferences: user.notificationPreferences || DEFAULT_NOTIFICATION_PREFS,
        privacyPreferences: user.privacyPreferences || DEFAULT_PRIVACY_PREFS,
        createdAt: user.createdAt,
      },
      organization: org
        ? {
            id: org._id.toString(),
            name: org.name,
            slug: org.slug,
            status: org.status,
          }
        : null,
      subscription: subscription
        ? {
            status: subscription.status,
            billingCycle: subscription.billingCycle,
            plan: (subscription.planId as any)?.name || null,
            currentPeriodStart: subscription.currentPeriodStart,
            currentPeriodEnd: subscription.currentPeriodEnd,
          }
        : null,
      invoices: invoices.map((inv: any) => ({
        invoiceNumber: inv.invoiceNumber,
        planSlug: inv.planSlug,
        billingCycle: inv.billingCycle,
        amountCents: inv.amountCents,
        currency: inv.currency,
        status: inv.status,
        paidAt: inv.paidAt || null,
        createdAt: inv.createdAt,
      })),
      watchlist: watchlistItems.map((item: any) => ({
        id: item._id.toString(),
        type: item.type,
        maskedValue: item.maskedValue || maskWatchlistValue(item.type, ''),
        label: item.label,
        status: item.status,
        riskLevel: item.riskLevel,
        breachCount: item.breachCount,
        createdAt: item.createdAt,
      })),
      alerts: alerts.map((a: any) => ({
        id: a._id.toString(),
        breachName: a.breachName,
        severity: a.severity,
        status: a.status,
        isBaseline: a.isBaseline,
        createdAt: a.createdAt,
      })),
      scans: scans.map((s: any) => ({
        id: s._id.toString(),
        trigger: s.trigger,
        status: s.status,
        itemsScanned: s.itemsScanned,
        newFindings: s.newFindings,
        startedAt: s.startedAt,
      })),
      emailSearchHistory: emailSearches.map((h: any) => ({
        maskedEmail: h.maskedEmail,
        breachCount: h.breachCount,
        breachNames: h.breachNames,
        severity: h.severity,
        searchedAt: h.searchedAt,
      })),
      domainSearchHistory: domainSearches.map((d: any) => ({
        domain: d.domain,
        catalogBreachesCount: d.catalogBreachesCount,
        isVerifiedDomain: d.isVerifiedDomain,
        hasDmarc: d.hasDmarc,
        hasSpf: d.hasSpf,
        searchedAt: d.searchedAt,
      })),
      managedDomains: domains.map((d: any) => ({
        domain: d.domain,
        status: d.status,
        method: d.method,
        verifiedAt: d.verifiedAt || null,
        createdAt: d.createdAt,
      })),
      reports: reports.map((r: any) => ({
        id: r._id.toString(),
        type: r.type,
        format: r.format,
        status: r.status,
        fileName: r.fileName,
        createdAt: r.createdAt,
      })),
      integrations: integrations.map((i: any) => ({
        id: i._id.toString(),
        type: i.type,
        name: i.name,
        configHint: buildIntegrationConfigHint(i.config),
        status: i.status,
        lastDeliveryAt: i.lastDeliveryAt || null,
      })),
      apiKeys: apiKeys.map((k: any) => ({
        id: k._id.toString(),
        name: k.name,
        prefix: k.prefix,
        scopes: k.scopes,
        lastUsedAt: k.lastUsedAt || null,
        revokedAt: k.revokedAt || null,
        createdAt: k.createdAt,
      })),
      passwordAuditCount: passwordAudits.length,
    };
  }

  async deleteAccount(
    userId: string,
    currentPassword: string,
    confirmationText: string,
    ip?: string
  ): Promise<void> {
    if (confirmationText.trim() !== 'DELETE') {
      throw new AppError(400, 'Confirmation text must be exactly DELETE.');
    }

    const user = await User.findById(userId).select('+passwordHash');
    if (!user) {
      throw new AppError(404, 'User account not found.');
    }

    const validPassword = await comparePassword(currentPassword, user.passwordHash);
    if (!validPassword) {
      throw new AppError(401, 'Current password is incorrect.');
    }

    const ownerId = new Types.ObjectId(userId);
    const ownedOrgs = await Organization.find({ ownerId }).exec();
    for (const org of ownedOrgs) {
      const otherActiveCount = await OrganizationMember.countDocuments({
        organizationId: org._id,
        userId: { $ne: ownerId },
        status: 'active',
      });
      if (otherActiveCount > 0) {
        throw new AppError(
          409,
          'Remove other team members before deleting your organization owner account.'
        );
      }
    }

    const anonActorId = crypto.createHash('sha256').update(userId).digest('hex').slice(0, 16);

    await Promise.all([
      RefreshToken.deleteMany({ userId: ownerId }),
      WatchlistItem.deleteMany({ owner: ownerId }),
      Alert.deleteMany({ owner: ownerId }),
      Scan.deleteMany({ owner: ownerId }),
      SearchHistory.deleteMany({ userId: ownerId }),
      DomainSearchHistory.deleteMany({ userId: ownerId }),
      Domain.deleteMany({ owner: ownerId }),
      Report.deleteMany({ owner: ownerId }),
      Integration.deleteMany({ owner: ownerId }),
      DeliveryLog.deleteMany({ owner: ownerId }),
      ApiKey.deleteMany({ owner: ownerId }),
      ApiUsageDaily.deleteMany({ owner: ownerId }),
      PasswordAudit.deleteMany({ userId: ownerId }),
      OrganizationMember.deleteMany({ userId: ownerId }),
    ]);

    for (const org of ownedOrgs) {
      await Promise.all([
        Subscription.deleteMany({ organizationId: org._id }),
        Workspace.deleteMany({ organizationId: org._id }),
        Invitation.deleteMany({ organizationId: org._id }),
        BillingInvoice.deleteMany({ organizationId: org._id }),
        Organization.deleteOne({ _id: org._id }),
      ]);
    }

    await User.deleteOne({ _id: ownerId });
    await dashboardService.clearCache(userId).catch(() => {});

    await writeAuditSafe({
      actor: { id: `deleted-${anonActorId}`, role: user.role },
      action: 'settings.account_deleted',
      resource: 'user',
      resourceId: anonActorId,
      ip,
      riskLevel: 'high',
    });
  }
}

export const settingsService = new SettingsService();
