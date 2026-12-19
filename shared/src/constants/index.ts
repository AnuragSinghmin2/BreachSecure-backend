export const QUEUE_NAMES = {
  EMAIL_EXPOSURE_SCAN: 'email-exposure-scan',
  DOMAIN_SCAN: 'domain-scan',
  DARK_WEB_SCAN: 'dark-web-scan',
  REPORT_GENERATION: 'report-generation',
  MONITORING_CHECK: 'monitoring-check',
  NOTIFICATION: 'notification',
  INTEGRATION_DELIVERY: 'integration-delivery',
  WATCHLIST_SCAN: 'watchlist-scan',
  WATCHLIST_SCHEDULER: 'watchlist-scheduler',
  CATALOG_SYNC: 'catalog-sync',
} as const;

export const USER_ROLES = {
  USER: 'user',
  ADMIN: 'admin',
  SUPER_ADMIN: 'super_admin',
} as const;

export const DEFAULT_PLAN_SLUG = 'free';
