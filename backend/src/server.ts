import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/database';
import { connectRedis, disconnectRedis } from './config/redis';
import { env, validateEnv } from './config/env';
import { logger } from './utils/logger';

async function startServer() {
  try {
    // 1. Validate environment variables before initializing services
    validateEnv();

    // 2. Connect to primary database (MongoDB)
    await connectDatabase();

    // 2b. Safe idempotent BreachCatalog index migration (drops legacy unique name_1 without losing data)
    try {
      const { ensureBreachCatalogIndexes } = await import('@breachradar/shared');
      const { BreachCatalog } = await import('./models/BreachCatalog');
      await ensureBreachCatalogIndexes((BreachCatalog as any).collection, logger);
    } catch (idxErr: any) {
      logger.warn(`[BreachCatalog] Index migration warning: ${idxErr?.message || idxErr}`);
    }

    // 3. Connect to cache / queue storage (Redis)
    await connectRedis();

    // 4. Seeding admin account: allowed strictly in development. NEVER in production.
    if (!env.IS_PRODUCTION && env.NODE_ENV === 'development') {
      const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
      const adminPassword = process.env.ADMIN_PASSWORD?.trim();

      if (adminEmail) {
        if (!adminPassword) {
          logger.warn(
            `[Admin] ADMIN_EMAIL is set (${adminEmail}) but ADMIN_PASSWORD is missing in .env. Skipping admin seed.`
          );
        } else {
          const { User } = await import('./models/User');
          const { hashPassword } = await import('./utils/password');
          let user = await User.findOne({ email: adminEmail });

          if (!user) {
            user = new User({
              name: process.env.ADMIN_NAME?.trim() || 'BreachRadar Admin',
              email: adminEmail,
              passwordHash: await hashPassword(adminPassword),
              emailVerified: true,
              role: 'admin',
              status: 'active',
              signupPersona: 'security_professional',
            });
            await user.save();
            logger.info(`[Admin] Initial dev admin account seeded: ${adminEmail}`);
          } else {
            logger.info(`[Admin] Dev admin account verified: ${adminEmail}`);
          }
        }
      }
    } else if (env.IS_PRODUCTION && process.env.ADMIN_EMAIL) {
      logger.info(
        '[Security] Automatic admin seeding from environment variables is disabled in production. Use "npm run admin:bootstrap" CLI instead.'
      );
    }

    // 5. Create and start HTTP application
    const app = createApp();

    const server = app.listen(env.PORT, () => {
      logger.info(`🚀 BreachRadar API running on http://localhost:${env.PORT}${env.API_PREFIX}`);
      logger.info(`Environment: ${env.NODE_ENV}`);
    });

    // 6. Refresh breach catalog in background if empty or >24h old
    const { breachCatalogService } = await import('./services/breachCatalog.service');
    breachCatalogService.syncCatalog().catch((err) => {
      logger.warn(`[BreachCatalog] Startup sync warning: ${err instanceof Error ? err.message : err}`);
    });

    const shutdown = async (signal: string) => {
      logger.info(`Received ${signal}. Shutting down gracefully...`);
      server.close(async () => {
        logger.info('HTTP server closed.');
        await Promise.allSettled([disconnectDatabase(), disconnectRedis()]);
        process.exit(0);
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

export { startServer };
