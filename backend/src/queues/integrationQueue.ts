import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../config/env';
import { INTEGRATION_CONFIG } from '../config/integration.config';
import { logger } from '../utils/logger';

let integrationQueueInstance: Queue | null = null;
let sharedIntegrationRedis: Redis | null = null;

function getQueueConnection(): Redis {
  if (!sharedIntegrationRedis) {
    sharedIntegrationRedis = new Redis(env.REDIS_URL, {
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

    sharedIntegrationRedis.on('error', (err) => {
      logger.warn(`[BullMQ:IntegrationRedis] Connection notice: ${err.message}`);
    });
  }
  return sharedIntegrationRedis;
}

export function getIntegrationQueue(): Queue {
  if (!integrationQueueInstance) {
    const connection = getQueueConnection();
    integrationQueueInstance = new Queue(INTEGRATION_CONFIG.QUEUE_NAME, {
      connection: connection as any,
      defaultJobOptions: {
        attempts: INTEGRATION_CONFIG.MAX_ATTEMPTS,
        backoff: {
          type: 'exponential',
          delay: INTEGRATION_CONFIG.BACKOFF_DELAY_MS,
        },
        removeOnComplete: 50,
        removeOnFail: 100,
      },
    });

    integrationQueueInstance.on('error', (err) => {
      logger.warn(`[IntegrationQueue] Queue event notice: ${err.message}`);
    });
  }
  return integrationQueueInstance;
}

/**
 * Fast check whether Redis is alive and accepting integration delivery jobs.
 * Never throws unhandled errors when Redis is unreachable.
 */
export async function isIntegrationQueueAvailable(): Promise<boolean> {
  try {
    const conn = getQueueConnection();
    if (conn.status === 'ready') {
      return true;
    }

    const withTimeout = <T>(p: Promise<T>, label: string): Promise<T> =>
      Promise.race([
        p,
        new Promise<T>((_, reject) => setTimeout(() => reject(new Error(label)), 2000)),
      ]);

    if (conn.status === 'wait') {
      await withTimeout(conn.connect(), 'Redis connect timeout');
    } else if (conn.status === 'connecting' || conn.status === 'connect') {
      await withTimeout(
        new Promise<void>((resolve, reject) => {
          const onReady = () => {
            conn.off('error', onErr);
            resolve();
          };
          const onErr = (err: Error) => {
            conn.off('ready', onReady);
            reject(err);
          };
          conn.once('ready', onReady);
          conn.once('error', onErr);
        }),
        'Redis ready timeout'
      );
    }

    const pong = await withTimeout(conn.ping(), 'Redis ping timeout');
    return pong === 'PONG';
  } catch {
    return false;
  }
}
