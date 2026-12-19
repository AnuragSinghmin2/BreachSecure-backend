import { QUEUE_NAMES } from '@breachradar/shared';
import { DEFAULT_INTEGRATION_LIMIT, PLAN_LIMITS_CONFIG } from './planLimits.config';

/**
 * Centralized configuration for Notification Integrations & Delivery Subsystem (Step 10).
 */
export const INTEGRATION_CONFIG = {
  QUEUE_NAME: QUEUE_NAMES.INTEGRATION_DELIVERY,

  // Plan Limits (sourced from documented planLimits.config.ts)
  PLAN_LIMITS: PLAN_LIMITS_CONFIG,
  DEFAULT_INTEGRATION_LIMIT,

  // Outgoing Delivery Security & Network Ceilings
  REQUEST_TIMEOUT_MS: 5000, // 5 second timeout
  MAX_RESPONSE_BYTES: 64 * 1024, // 64 KB response size cap
  ALLOWED_SLACK_HOST: 'hooks.slack.com',
  ALLOWED_HTTPS_PORT: 443,

  // BullMQ Retry & Dead-Letter Policy (lightweight Redis footprint)
  MAX_ATTEMPTS: 4,
  BACKOFF_DELAY_MS: 5000, // Exponential: 5s, 10s, 20s
  WORKER_CONCURRENCY: 1,

  // Circuit-breaker / Failing state threshold
  CONSECUTIVE_FAILURE_THRESHOLD: 5,

  // Retention: DeliveryLog TTL = 30 days
  DELIVERY_LOG_TTL_SECONDS: 30 * 24 * 60 * 60,

  // HMAC Signature Headers
  SIGNATURE_HEADER: 'X-BreachRadar-Signature',
  TIMESTAMP_HEADER: 'X-BreachRadar-Timestamp',
  REPLAY_WINDOW_SECONDS: 300, // 5 minutes recommended receiver verification window
} as const;
