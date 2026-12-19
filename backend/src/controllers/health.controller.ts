import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { isRedisHealthy } from '../config/redis';
import { env } from '../config/env';

export class HealthController {
  async getHealth(_req: Request, res: Response): Promise<void> {
    res.status(200).json({
      status: 'ok',
      service: 'BreachRadar API',
      timestamp: new Date().toISOString(),
    });
  }

  async getReadiness(_req: Request, res: Response): Promise<void> {
    const start = Date.now();
    let mongoOk = false;
    let mongoState = mongoose.connection.readyState;

    if (mongoState === 1 && mongoose.connection.db) {
      try {
        await Promise.race([
          mongoose.connection.db.admin().ping(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Mongo ping timeout')), 2000)),
        ]);
        mongoOk = true;
      } catch {
        mongoOk = false;
      }
    }

    const redisOk = await isRedisHealthy().catch(() => false);

    // In production both MongoDB and Redis must be reachable to accept Cloud Run traffic.
    // In dev/test, require MongoDB only when connected or fail with 503 if DB isn't ready.
    const ready = env.IS_PRODUCTION ? mongoOk && redisOk : mongoOk;

    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'not_ready',
      service: 'BreachRadar API',
      latencyMs: Date.now() - start,
      checks: {
        mongodb: mongoOk ? 'ok' : `unavailable (readyState=${mongoState})`,
        redis: redisOk ? 'ok' : 'unavailable',
      },
      timestamp: new Date().toISOString(),
    });
  }
}

export const healthController = new HealthController();
