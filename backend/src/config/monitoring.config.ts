import { QUEUE_NAMES } from '@breachradar/shared';

export const MONITORING_CONFIG = {
  // Plan-based scan cadence in milliseconds (free: once per 24 hours per item)
  CADENCE_MS_BY_PLAN: {
    free: 24 * 60 * 60 * 1000,
    starter: 24 * 60 * 60 * 1000,
    pro: 12 * 60 * 60 * 1000,
    enterprise: 6 * 60 * 60 * 1000,
  } as Record<string, number>,

  // Default cadence if plan lookup unavailable
  DEFAULT_CADENCE_MS: 24 * 60 * 60 * 1000, // 24 hours

  // Manual scan cooldown (15 minutes)
  MANUAL_SCAN_COOLDOWN_MS: 15 * 60 * 1000,

  // Scheduler interval (how often the repeatable scheduler checks for due items)
  SCHEDULER_INTERVAL_MS: 5 * 60 * 1000, // 5 minutes

  // BullMQ Queue Configuration
  QUEUE_NAME: QUEUE_NAMES.WATCHLIST_SCAN,
  SCHEDULER_QUEUE_NAME: QUEUE_NAMES.WATCHLIST_SCHEDULER,

  // Concurrency & retry configuration:
  // Hosted free Redis has ~100 ops/sec and 30 connections. Keep BullMQ concurrency at 1
  WORKER_CONCURRENCY: 1,
  MAX_RETRIES: 2,
  BACKOFF_DELAY_MS: 5000,
};
