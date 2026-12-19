import Redis from 'ioredis';
import { env } from './env';
import { logger } from '../utils/logger';

let redisClient: Redis | null = null;
let isConnected = false;

/**
 * Initializes and connects to Redis if not already active.
 * In development, connection failure produces a descriptive warning without crashing the app.
 */
export async function connectRedis(): Promise<Redis | null> {
  if (redisClient && isConnected) {
    return redisClient;
  }

  try {
    const client = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      lazyConnect: true,
      enableOfflineQueue: false,
      retryStrategy(times) {
        if (times > 3 && !env.IS_PRODUCTION) {
          // In development, stop endlessly spamming if local redis isn't running
          return null;
        }
        return Math.min(times * 500, 3000);
      },
    });

    client.on('connect', () => {
      isConnected = true;
      logger.info(`[Redis] Connected successfully to ${env.REDIS_URL.replace(/:[^:@]+@/, ':***@')}`);
    });

    client.on('error', (err) => {
      isConnected = false;
      if (!env.IS_PRODUCTION) {
        logger.warn(`[Redis] Connection notice: ${err.message}. (Ensure Redis is running via docker-compose for workers)`);
      } else {
        logger.error(`[Redis] Production connection error: ${err.message}`);
      }
    });

    client.on('close', () => {
      isConnected = false;
    });

    await client.connect();
    redisClient = client;
    isConnected = true;
    return client;
  } catch (error: any) {
    isConnected = false;
    if (env.IS_PRODUCTION) {
      logger.error(`[Redis] Critical: Failed to connect to Redis in production: ${error.message}`);
      throw error;
    } else {
      logger.warn(`[Redis] Development notice: Could not connect to Redis at ${env.REDIS_URL} (${error.message}). Start with docker-compose up redis.`);
      return null;
    }
  }
}

/**
 * Disconnects from Redis gracefully.
 */
export async function disconnectRedis(): Promise<void> {
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch {
      redisClient.disconnect();
    } finally {
      redisClient = null;
      isConnected = false;
      logger.info('[Redis] Disconnected gracefully.');
    }
  }
}

/**
 * Returns current Redis client or null if not connected.
 */
export function getRedisClient(): Redis | null {
  return redisClient;
}

/**
 * Checks Redis health via PING command.
 */
export async function isRedisHealthy(): Promise<boolean> {
  if (!redisClient || !isConnected) {
    return false;
  }
  try {
    const response = await Promise.race([
      redisClient.ping(),
      new Promise<string>((_, reject) => setTimeout(() => reject(new Error('Redis ping timeout')), 2000)),
    ]);
    return response === 'PONG';
  } catch {
    return false;
  }
}
