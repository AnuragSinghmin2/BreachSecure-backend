import { Request, Response } from 'express';
import { z } from 'zod';
import { getOrCreatePlatformSettings, PlatformSetting } from '../../models/PlatformSetting';
import { ApiKey } from '../../models/ApiKey';
import { Integration } from '../../models/Integration';
import { AuditLog } from '../../models/AuditLog';
import { User } from '../../models/User';
import { writeAuditSafe, actorFromRequest, ipFromRequest } from '../../utils/audit';

const updateSettingsSchema = z.object({
  general: z
    .object({
      platformName: z.string().trim().min(1).max(100).optional(),
      contactEmail: z.string().trim().email().max(150).optional(),
      timeZone: z.string().trim().max(80).optional(),
      dateFormat: z.string().trim().max(80).optional(),
      systemLanguage: z.string().trim().max(40).optional(),
      defaultLandingPage: z.string().trim().max(60).optional(),
      itemsPerPage: z.coerce.number().int().min(5).max(100).optional(),
      enableDarkMode: z.boolean().optional(),
    })
    .optional(),
  security: z
    .object({
      twoFactorAuth: z.boolean().optional(),
      sessionTimeout: z.string().trim().max(40).optional(),
      passwordPolicy: z.boolean().optional(),
      ipAllowlist: z.boolean().optional(),
      loginAttemptLimit: z.string().trim().max(40).optional(),
      enableAuditLogging: z.boolean().optional(),
    })
    .optional(),
  notifications: z
    .object({
      emailNotifications: z.boolean().optional(),
      smsNotifications: z.boolean().optional(),
      pushNotifications: z.boolean().optional(),
      dailyDigest: z.boolean().optional(),
      weeklyReports: z.boolean().optional(),
    })
    .optional(),
  dataRetention: z
    .object({
      logRetentionPeriod: z.string().trim().max(40).optional(),
      alertRetentionPeriod: z.string().trim().max(40).optional(),
      scanDataRetention: z.string().trim().max(40).optional(),
      reportRetentionPeriod: z.string().trim().max(40).optional(),
      autoCleanOldData: z.boolean().optional(),
    })
    .optional(),
  apiAccess: z
    .object({
      apiAccess: z.boolean().optional(),
      apiRateLimit: z.string().trim().max(40).optional(),
      apiKeyExpiry: z.string().trim().max(40).optional(),
      webhookSignatureVerification: z.boolean().optional(),
    })
    .optional(),
  systemPreferences: z
    .object({
      defaultSeverityThreshold: z.enum(['Critical', 'High', 'Medium', 'Low']).optional(),
      autoUpdateThreatFeeds: z.boolean().optional(),
      enableMaintenanceMode: z.boolean().optional(),
      maintenanceMessage: z.string().trim().max(500).optional(),
    })
    .optional(),
  backupRecovery: z
    .object({
      automaticBackups: z.boolean().optional(),
      backupFrequency: z.string().trim().max(40).optional(),
    })
    .optional(),
});

function formatSettingsResponse(doc: any, activeApiKeysCount: number) {
  return {
    general: doc.general,
    security: doc.security,
    notifications: doc.notifications,
    dataRetention: doc.dataRetention,
    apiAccess: {
      ...doc.apiAccess,
      activeApiKeys: activeApiKeysCount,
    },
    systemPreferences: doc.systemPreferences,
    backupRecovery: doc.backupRecovery,
  };
}

export const getSettingsSummary = async (_req: Request, res: Response) => {
  const [doc, activeApiKeys, enabledIntegrations, auditCount, totalUsers] = await Promise.all([
    getOrCreatePlatformSettings(),
    ApiKey.countDocuments({ revokedAt: null }),
    Integration.countDocuments({ enabled: true }),
    AuditLog.countDocuments(),
    User.countDocuments(),
  ]);

  const settings = formatSettingsResponse(doc.toObject(), activeApiKeys);
  const securityControlsEnabled = [
    settings.security.twoFactorAuth,
    settings.security.passwordPolicy,
    settings.security.ipAllowlist,
    settings.security.enableAuditLogging,
    settings.apiAccess.webhookSignatureVerification,
  ].filter(Boolean).length;

  const notificationChannelsEnabled = [
    settings.notifications.emailNotifications,
    settings.notifications.smsNotifications,
    settings.notifications.pushNotifications,
    settings.notifications.dailyDigest,
    settings.notifications.weeklyReports,
  ].filter(Boolean).length;

  const kpis = {
    systemConfig: {
      value: 7,
      label: 'Persisted Sections',
      change: `Updated ${doc.updatedAt ? new Date(doc.updatedAt).toLocaleDateString('en-US') : 'today'}`,
      positive: true,
      period: 'MongoDB stored',
    },
    securityPolicies: {
      value: securityControlsEnabled,
      label: 'Enabled Controls',
      change: `${auditCount} audit logs recorded`,
      positive: true,
      period: 'Security posture',
    },
    notificationChannels: {
      value: notificationChannelsEnabled + enabledIntegrations,
      label: 'Active Channels & Hooks',
      change: `${enabledIntegrations} user integrations`,
      positive: true,
      period: 'Live count',
    },
    userPreferences: {
      value: totalUsers,
      label: 'Platform Accounts',
      change: 'Active user base',
      positive: true,
      period: 'Database',
    },
    apiRateLimits: {
      value: activeApiKeys,
      label: 'Active API Keys',
      change: settings.apiAccess.apiAccess ? 'Public API enabled' : 'Public API disabled',
      positive: settings.apiAccess.apiAccess,
      period: 'Live count',
    },
    dataRetention: {
      value: settings.dataRetention.alertRetentionPeriod,
      label: 'Alert Retention',
      change: settings.dataRetention.autoCleanOldData ? 'Auto-clean on' : 'Auto-clean off',
      positive: null,
      period: '',
    },
  };

  return res.json({
    kpis,
    settings,
  });
};

export const updateSettings = async (req: Request, res: Response) => {
  const body = updateSettingsSchema.parse(req.body || {});
  const doc = await getOrCreatePlatformSettings();

  const changedSections: string[] = [];
  if (body.general) {
    doc.general = { ...doc.general, ...body.general };
    changedSections.push('general');
  }
  if (body.security) {
    doc.security = { ...doc.security, ...body.security };
    changedSections.push('security');
  }
  if (body.notifications) {
    doc.notifications = { ...doc.notifications, ...body.notifications };
    changedSections.push('notifications');
  }
  if (body.dataRetention) {
    doc.dataRetention = { ...doc.dataRetention, ...body.dataRetention };
    changedSections.push('dataRetention');
  }
  if (body.apiAccess) {
    doc.apiAccess = { ...doc.apiAccess, ...body.apiAccess };
    changedSections.push('apiAccess');
  }
  if (body.systemPreferences) {
    doc.systemPreferences = { ...doc.systemPreferences, ...body.systemPreferences };
    changedSections.push('systemPreferences');
  }
  if (body.backupRecovery) {
    doc.backupRecovery = { ...doc.backupRecovery, ...body.backupRecovery };
    changedSections.push('backupRecovery');
  }

  doc.updatedBy = req.user?.email || 'admin';
  await doc.save();

  const activeApiKeys = await ApiKey.countDocuments({ revokedAt: null });

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'settings.updated',
    resource: 'platform_settings',
    resourceId: String(doc._id),
    ip: ipFromRequest(req),
    riskLevel: 'high',
    meta: { changedSections, payload: body },
  });

  return res.json({
    message: 'Settings persisted successfully',
    settings: formatSettingsResponse(doc.toObject(), activeApiKeys),
  });
};
