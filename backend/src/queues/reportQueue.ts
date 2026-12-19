import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../config/env';
import { QUEUE_NAMES } from '@breachradar/shared';
import { logger } from '../utils/logger';

let reportQueueInstance: Queue | null = null;
let sharedReportRedis: Redis | null = null;

function getQueueConnection(): Redis {
  if (!sharedReportRedis) {
    sharedReportRedis = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      lazyConnect: true,
      enableOfflineQueue: false,
      retryStrategy(times) {
        if (times > 3 && !env.IS_PRODUCTION) {
          return null;
        }
        return Math.min(times * 500, 3000);
      },
    });

    sharedReportRedis.on('error', (err) => {
      logger.warn(`[BullMQ:ReportRedis] Connection notice: ${err.message}`);
    });
  }
  return sharedReportRedis;
}

export function getReportQueue(): Queue {
  if (!reportQueueInstance) {
    const connection = getQueueConnection();
    reportQueueInstance = new Queue(QUEUE_NAMES.REPORT_GENERATION, {
      connection: connection as any,
      defaultJobOptions: {
        attempts: 2,
        backoff: {
          type: 'exponential',
          delay: 3000,
        },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });

    reportQueueInstance.on('error', (err) => {
      logger.warn(`[ReportQueue] Queue event notice: ${err.message}`);
    });
  }
  return reportQueueInstance;
}

/**
 * Fast check whether Redis is alive and accepting report generation jobs.
 * Avoids throwing unhandled 500 errors when Redis is unreachable.
 */
export async function isReportQueueAvailable(): Promise<boolean> {
  try {
    const conn = getQueueConnection();
    if (conn.status === 'ready' || conn.status === 'connect') {
      return true;
    }
    const pong = await Promise.race([
      conn.ping(),
      new Promise<string>((_, reject) => setTimeout(() => reject(new Error('Redis ping timeout')), 1500)),
    ]);
    return pong === 'PONG';
  } catch {
    return false;
  }
}
