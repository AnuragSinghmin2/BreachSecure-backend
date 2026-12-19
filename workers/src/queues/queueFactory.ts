import { Queue } from 'bullmq';
import { QUEUE_NAMES } from '@breachradar/shared';
import { connection } from '../services/redis';

export const queues = {
  emailExposureScan: new Queue(QUEUE_NAMES.EMAIL_EXPOSURE_SCAN, { connection }),
  domainScan: new Queue(QUEUE_NAMES.DOMAIN_SCAN, { connection }),
  darkWebScan: new Queue(QUEUE_NAMES.DARK_WEB_SCAN, { connection }),
  reportGeneration: new Queue(QUEUE_NAMES.REPORT_GENERATION, { connection }),
  monitoringCheck: new Queue(QUEUE_NAMES.MONITORING_CHECK, { connection }),
  notification: new Queue(QUEUE_NAMES.NOTIFICATION, { connection }),
  watchlistScan: new Queue(QUEUE_NAMES.WATCHLIST_SCAN, { connection }),
  watchlistScheduler: new Queue(QUEUE_NAMES.WATCHLIST_SCHEDULER, { connection }),
  integrationDelivery: new Queue(QUEUE_NAMES.INTEGRATION_DELIVERY, { connection }),
  catalogSync: new Queue(QUEUE_NAMES.CATALOG_SYNC, { connection }),
};

export function getQueueNames(): string[] {
  return Object.values(QUEUE_NAMES);
}
