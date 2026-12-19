import { Worker } from 'bullmq';
import { QUEUE_NAMES } from '@breachradar/shared';
import { assertWorkerEnvOrExit } from './config/env';
import { connection } from './services/redis';
import { connectWorkerDatabase } from './services/db';
import {
  processEmailExposureScan,
  processDomainScan,
  processDarkWebScan,
  processReportGeneration,
  processMonitoringCheck,
  processNotification,
  processWatchlistScan,
  processWatchlistScheduler,
  processIntegrationDelivery,
  processCatalogSync,
} from './jobs/processors';
import { queues } from './queues/queueFactory';

// 1. Fail-fast environment variable validation at startup
assertWorkerEnvOrExit();

console.log('⚡ Starting BreachRadar Worker Subsystem...');

// Connect to MongoDB
connectWorkerDatabase();

// Hosted free Redis has ~100 ops/sec and 30 connections. Keep concurrency at 1
const workerOptions = {
  connection,
  concurrency: 1,
};

const workers = [
  new Worker(QUEUE_NAMES.EMAIL_EXPOSURE_SCAN, processEmailExposureScan, workerOptions),
  new Worker(QUEUE_NAMES.DOMAIN_SCAN, processDomainScan, workerOptions),
  new Worker(QUEUE_NAMES.DARK_WEB_SCAN, processDarkWebScan, workerOptions),
  new Worker(QUEUE_NAMES.REPORT_GENERATION, processReportGeneration, workerOptions),
  new Worker(QUEUE_NAMES.MONITORING_CHECK, processMonitoringCheck, workerOptions),
  new Worker(QUEUE_NAMES.NOTIFICATION, processNotification, workerOptions),
  new Worker(QUEUE_NAMES.WATCHLIST_SCAN, processWatchlistScan, workerOptions),
  new Worker(QUEUE_NAMES.WATCHLIST_SCHEDULER, processWatchlistScheduler, workerOptions),
  new Worker(QUEUE_NAMES.INTEGRATION_DELIVERY, processIntegrationDelivery, workerOptions),
  new Worker(QUEUE_NAMES.CATALOG_SYNC, processCatalogSync, workerOptions),
];

workers.forEach((worker) => {
  worker.on('completed', (job) => {
    console.log(`[Worker] Queue [${worker.name}] Job ${job.id} completed successfully.`);
  });

  worker.on('failed', (job, err) => {
    console.error(`[Worker] Queue [${worker.name}] Job ${job?.id} failed:`, err.message);

    // Dead-letter recording when all retries are exhausted
    if (job && job.opts && job.attemptsMade >= (job.opts.attempts || 1)) {
      console.error(
        `🚨 [DEAD-LETTER] Job ${job.id} in queue [${worker.name}] permanently failed after ${job.attemptsMade} attempts. Payload:`,
        JSON.stringify(job.data)
      );
    }
  });

  worker.on('error', (err) => {
    console.warn(`[Worker] Notice from queue [${worker.name}]:`, err.message);
  });
});

// Setup repeatable scheduler sweep (every 5 minutes)
queues.watchlistScheduler
  .add(
    'cadence-sweep',
    {},
    {
      repeat: {
        every: 5 * 60 * 1000, // 5 minutes
      },
      jobId: 'cadence-sweep-repeatable',
    }
  )
  .then(() => {
    console.log('[Worker] Scheduler registered: repeatable watchlist cadence sweep (every 5m).');
  })
  .catch((err) => {
    console.warn('[Worker] Scheduler notice (Redis might be offline):', err.message);
  });

// Setup repeatable dual-source catalog sync (every 24 hours)
queues.catalogSync
  .add(
    'catalog-sync-daily',
    {},
    {
      repeat: {
        every: 24 * 60 * 60 * 1000, // 24 hours
      },
      jobId: 'catalog-sync-24h-repeatable',
    }
  )
  .then(() => {
    console.log('[Worker] Scheduler registered: repeatable dual-source catalog sync (every 24h).');
  })
  .catch((err) => {
    console.warn('[Worker] Catalog sync scheduler notice (Redis might be offline):', err.message);
  });

console.log(`✅ Loaded ${workers.length} worker queue listeners.`);

// Graceful Shutdown
async function gracefulShutdown(signal: string) {
  console.log(`\n[Worker] Received ${signal}. Shutting down worker subsystem gracefully...`);
  try {
    await Promise.all(workers.map((w) => w.close()));
    await Promise.all(Object.values(queues).map((q) => q.close()));
    await connection.quit();
    console.log('[Worker] All workers and queues closed cleanly.');
  } catch (err: any) {
    console.warn('[Worker] Notice during shutdown:', err.message);
  } finally {
    process.exit(0);
  }
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
