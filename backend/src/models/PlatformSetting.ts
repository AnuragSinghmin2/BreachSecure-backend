import { Schema, model, Document } from 'mongoose';

export interface IPlatformSettingsData {
  general: {
    platformName: string;
    contactEmail: string;
    timeZone: string;
    dateFormat: string;
    systemLanguage: string;
    defaultLandingPage: string;
    itemsPerPage: number;
    enableDarkMode: boolean;
  };
  security: {
    twoFactorAuth: boolean;
    sessionTimeout: string;
    passwordPolicy: boolean;
    ipAllowlist: boolean;
    loginAttemptLimit: string;
    enableAuditLogging: boolean;
  };
  notifications: {
    emailNotifications: boolean;
    smsNotifications: boolean;
    pushNotifications: boolean;
    dailyDigest: boolean;
    weeklyReports: boolean;
  };
  dataRetention: {
    logRetentionPeriod: string;
    alertRetentionPeriod: string;
    scanDataRetention: string;
    reportRetentionPeriod: string;
    autoCleanOldData: boolean;
  };
  apiAccess: {
    apiAccess: boolean;
    apiRateLimit: string;
    apiKeyExpiry: string;
    webhookSignatureVerification: boolean;
  };
  systemPreferences: {
    defaultSeverityThreshold: string;
    autoUpdateThreatFeeds: boolean;
    enableMaintenanceMode: boolean;
    maintenanceMessage: string;
  };
  backupRecovery: {
    automaticBackups: boolean;
    backupFrequency: string;
    lastBackupStatus: string;
    lastBackupTime: string;
    backupSize: string;
    restorePoint: string;
  };
}

export interface IPlatformSettingDocument extends Document, IPlatformSettingsData {
  key: string;
  updatedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

export const DEFAULT_PLATFORM_SETTINGS: IPlatformSettingsData = {
  general: {
    platformName: 'BreachRadar',
    contactEmail: 'support@breachradar.com',
    timeZone: '(UTC+05:30) Asia/Kolkata',
    dateFormat: 'MMM DD, YYYY',
    systemLanguage: 'English',
    defaultLandingPage: 'Dashboard',
    itemsPerPage: 10,
    enableDarkMode: true,
  },
  security: {
    twoFactorAuth: true,
    sessionTimeout: '30 min',
    passwordPolicy: true,
    ipAllowlist: false,
    loginAttemptLimit: '5 Attempts',
    enableAuditLogging: true,
  },
  notifications: {
    emailNotifications: true,
    smsNotifications: false,
    pushNotifications: true,
    dailyDigest: true,
    weeklyReports: true,
  },
  dataRetention: {
    logRetentionPeriod: '180 Days',
    alertRetentionPeriod: '365 Days',
    scanDataRetention: '90 Days',
    reportRetentionPeriod: '730 Days',
    autoCleanOldData: true,
  },
  apiAccess: {
    apiAccess: true,
    apiRateLimit: 'Plan-based',
    apiKeyExpiry: '365 Days',
    webhookSignatureVerification: true,
  },
  systemPreferences: {
    defaultSeverityThreshold: 'Medium',
    autoUpdateThreatFeeds: true,
    enableMaintenanceMode: false,
    maintenanceMessage: "We're under maintenance. Please try again later.",
  },
  backupRecovery: {
    automaticBackups: false,
    backupFrequency: 'Daily',
    lastBackupStatus: 'Not configured',
    lastBackupTime: 'Never',
    backupSize: '0 B',
    restorePoint: 'None',
  },
};

const platformSettingSchema = new Schema<IPlatformSettingDocument>(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: 'global_platform_settings',
    },
    general: {
      platformName: { type: String, default: DEFAULT_PLATFORM_SETTINGS.general.platformName },
      contactEmail: { type: String, default: DEFAULT_PLATFORM_SETTINGS.general.contactEmail },
      timeZone: { type: String, default: DEFAULT_PLATFORM_SETTINGS.general.timeZone },
      dateFormat: { type: String, default: DEFAULT_PLATFORM_SETTINGS.general.dateFormat },
      systemLanguage: { type: String, default: DEFAULT_PLATFORM_SETTINGS.general.systemLanguage },
      defaultLandingPage: { type: String, default: DEFAULT_PLATFORM_SETTINGS.general.defaultLandingPage },
      itemsPerPage: { type: Number, default: DEFAULT_PLATFORM_SETTINGS.general.itemsPerPage },
      enableDarkMode: { type: Boolean, default: DEFAULT_PLATFORM_SETTINGS.general.enableDarkMode },
    },
    security: {
      twoFactorAuth: { type: Boolean, default: DEFAULT_PLATFORM_SETTINGS.security.twoFactorAuth },
      sessionTimeout: { type: String, default: DEFAULT_PLATFORM_SETTINGS.security.sessionTimeout },
      passwordPolicy: { type: Boolean, default: DEFAULT_PLATFORM_SETTINGS.security.passwordPolicy },
      ipAllowlist: { type: Boolean, default: DEFAULT_PLATFORM_SETTINGS.security.ipAllowlist },
      loginAttemptLimit: { type: String, default: DEFAULT_PLATFORM_SETTINGS.security.loginAttemptLimit },
      enableAuditLogging: { type: Boolean, default: DEFAULT_PLATFORM_SETTINGS.security.enableAuditLogging },
    },
    notifications: {
      emailNotifications: { type: Boolean, default: DEFAULT_PLATFORM_SETTINGS.notifications.emailNotifications },
      smsNotifications: { type: Boolean, default: DEFAULT_PLATFORM_SETTINGS.notifications.smsNotifications },
      pushNotifications: { type: Boolean, default: DEFAULT_PLATFORM_SETTINGS.notifications.pushNotifications },
      dailyDigest: { type: Boolean, default: DEFAULT_PLATFORM_SETTINGS.notifications.dailyDigest },
      weeklyReports: { type: Boolean, default: DEFAULT_PLATFORM_SETTINGS.notifications.weeklyReports },
    },
    dataRetention: {
      logRetentionPeriod: { type: String, default: DEFAULT_PLATFORM_SETTINGS.dataRetention.logRetentionPeriod },
      alertRetentionPeriod: { type: String, default: DEFAULT_PLATFORM_SETTINGS.dataRetention.alertRetentionPeriod },
      scanDataRetention: { type: String, default: DEFAULT_PLATFORM_SETTINGS.dataRetention.scanDataRetention },
      reportRetentionPeriod: { type: String, default: DEFAULT_PLATFORM_SETTINGS.dataRetention.reportRetentionPeriod },
      autoCleanOldData: { type: Boolean, default: DEFAULT_PLATFORM_SETTINGS.dataRetention.autoCleanOldData },
    },
    apiAccess: {
      apiAccess: { type: Boolean, default: DEFAULT_PLATFORM_SETTINGS.apiAccess.apiAccess },
      apiRateLimit: { type: String, default: DEFAULT_PLATFORM_SETTINGS.apiAccess.apiRateLimit },
      apiKeyExpiry: { type: String, default: DEFAULT_PLATFORM_SETTINGS.apiAccess.apiKeyExpiry },
      webhookSignatureVerification: {
        type: Boolean,
        default: DEFAULT_PLATFORM_SETTINGS.apiAccess.webhookSignatureVerification,
      },
    },
    systemPreferences: {
      defaultSeverityThreshold: {
        type: String,
        default: DEFAULT_PLATFORM_SETTINGS.systemPreferences.defaultSeverityThreshold,
      },
      autoUpdateThreatFeeds: {
        type: Boolean,
        default: DEFAULT_PLATFORM_SETTINGS.systemPreferences.autoUpdateThreatFeeds,
      },
      enableMaintenanceMode: {
        type: Boolean,
        default: DEFAULT_PLATFORM_SETTINGS.systemPreferences.enableMaintenanceMode,
      },
      maintenanceMessage: {
        type: String,
        default: DEFAULT_PLATFORM_SETTINGS.systemPreferences.maintenanceMessage,
      },
    },
    backupRecovery: {
      automaticBackups: { type: Boolean, default: DEFAULT_PLATFORM_SETTINGS.backupRecovery.automaticBackups },
      backupFrequency: { type: String, default: DEFAULT_PLATFORM_SETTINGS.backupRecovery.backupFrequency },
      lastBackupStatus: { type: String, default: DEFAULT_PLATFORM_SETTINGS.backupRecovery.lastBackupStatus },
      lastBackupTime: { type: String, default: DEFAULT_PLATFORM_SETTINGS.backupRecovery.lastBackupTime },
      backupSize: { type: String, default: DEFAULT_PLATFORM_SETTINGS.backupRecovery.backupSize },
      restorePoint: { type: String, default: DEFAULT_PLATFORM_SETTINGS.backupRecovery.restorePoint },
    },
    updatedBy: { type: String },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export const PlatformSetting = model<IPlatformSettingDocument>('PlatformSetting', platformSettingSchema);

export async function getOrCreatePlatformSettings(): Promise<IPlatformSettingDocument> {
  const existing = await PlatformSetting.findOne({ key: 'global_platform_settings' });
  if (existing) return existing;
  return PlatformSetting.create({
    key: 'global_platform_settings',
    ...DEFAULT_PLATFORM_SETTINGS,
  });
}
