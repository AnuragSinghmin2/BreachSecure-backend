import Redis from 'ioredis';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

export function createRedisClient(): Redis {
  const client = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    lazyConnect: true,
  });

  client.on('connect', () => {
    console.log('[Worker] Connected to Redis server successfully.');
  });

  client.on('error', (err) => {
    console.warn('[Redis] Connection notice (Worker):', err.message);
  });

  return client;
}

export const connection = createRedisClient();
