import { Queue, ConnectionOptions } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../config/env';
import { MONITORING_CONFIG } from '../config/monitoring.config';
import { logger } from '../utils/logger';

let monitoringQueueInstance: Queue | null = null;
let sharedQueueRedis: Redis | null = null;

function getQueueConnection(): Redis {
  if (!sharedQueueRedis) {
    sharedQueueRedis = new Redis(env.REDIS_URL, {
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

    sharedQueueRedis.on('error', (err) => {
      logger.warn(`[BullMQ:Redis] Connection notice: ${err.message}`);
    });
  }
  return sharedQueueRedis;
}

export function getMonitoringQueue(): Queue {
  if (!monitoringQueueInstance) {
    const connection = getQueueConnection();
    monitoringQueueInstance = new Queue(MONITORING_CONFIG.QUEUE_NAME, {
      connection: connection as any,
      defaultJobOptions: {
        attempts: MONITORING_CONFIG.MAX_RETRIES,
        backoff: {
          type: 'exponential',
          delay: MONITORING_CONFIG.BACKOFF_DELAY_MS,
        },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });

    monitoringQueueInstance.on('error', (err) => {
      logger.warn(`[MonitoringQueue] Queue event notice: ${err.message}`);
    });
  }
  return monitoringQueueInstance;
}

/**
 * Checks whether Redis is alive and the monitoring queue is accepting jobs.
 * Prevents throwing unhandled 500s when Redis is down.
 */
export async function isQueueAvailable(): Promise<boolean> {
  try {
    const conn = getQueueConnection();
    if (conn.status === 'ready' || conn.status === 'connect') {
      return true;
    }
    // Attempt ping with 1.5s timeout
    const pong = await Promise.race([
      conn.ping(),
      new Promise<string>((_, reject) => setTimeout(() => reject(new Error('Redis ping timeout')), 1500)),
    ]);
    return pong === 'PONG';
  } catch {
    return false;
  }
}
