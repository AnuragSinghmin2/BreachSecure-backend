/**
 * Documented Plan Limits Configuration for BreachRadar.
 * Defines resource ceilings per subscription tier (Free, Starter, Pro, Enterprise).
 */

export interface PlanLimits {
  domainLimit: number;
  searchLimit: number;
  monitoringLimit: number;
  reportLimit: number;
  integrationLimit: number;
  apiKeyLimit: number;
  apiDailyLimit: number;
  apiRpmLimit: number;
}

export const PLAN_LIMITS_CONFIG: Record<string, PlanLimits> = {
  free: {
    domainLimit: 1, // Free community tier: 1 verified domain
    searchLimit: 25,
    monitoringLimit: 1,
    reportLimit: 3, // Free tier: 3 generated reports per month
    integrationLimit: 2, // Free tier: up to 2 integrations (e.g. 1 Email + 1 Slack/Webhook)
    apiKeyLimit: 2, // Free tier: up to 2 active API keys
    apiDailyLimit: 100, // Free tier: 100 public API requests/day
    apiRpmLimit: 20, // Free tier: 20 requests/minute
  },
  starter: {
    domainLimit: 3, // Starter tier: 3 verified domains
    searchLimit: 250,
    monitoringLimit: 10,
    reportLimit: 20, // Starter tier: 20 reports per month
    integrationLimit: 5, // Starter tier: up to 5 integrations
    apiKeyLimit: 5,
    apiDailyLimit: 1000,
    apiRpmLimit: 60,
  },
  professional: {
    domainLimit: 10, // Professional tier: 10 verified domains
    searchLimit: 1000,
    monitoringLimit: 50,
    reportLimit: 100, // Professional tier: 100 reports per month
    integrationLimit: 15, // Professional tier: up to 15 integrations
    apiKeyLimit: 15,
    apiDailyLimit: 10000,
    apiRpmLimit: 300,
  },
  enterprise: {
    domainLimit: 100, // Enterprise tier: 100 verified domains
    searchLimit: 10000,
    monitoringLimit: 500,
    reportLimit: 1000, // Enterprise tier: 1000 reports per month
    integrationLimit: 50, // Enterprise tier: up to 50 integrations
    apiKeyLimit: 50,
    apiDailyLimit: 100000,
    apiRpmLimit: 1200,
  },
};

/**
 * Fallback limit for managed domains when organization or plan is not loaded.
 */
export const DEFAULT_DOMAIN_LIMIT = 1;

/**
 * Fallback limit for generated reports when organization or plan is not loaded.
 */
export const DEFAULT_REPORT_LIMIT = 3;

/**
 * Fallback limit for configured integrations when organization or plan is not loaded.
 */
export const DEFAULT_INTEGRATION_LIMIT = 2;

export const DEFAULT_API_KEY_LIMIT = 2;
export const DEFAULT_API_DAILY_LIMIT = 100;
export const DEFAULT_API_RPM_LIMIT = 20;
