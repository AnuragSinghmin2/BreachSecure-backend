import express, { Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import routes from './routes';
import adminRoutes from './routes/admin';
import { errorHandler } from './middleware/error.middleware';
import { sanitizeInput } from './middleware/sanitize.middleware';
import { apiRateLimiter } from './middleware/rateLimiter.middleware';
import { healthController } from './controllers/health.controller';
import { env } from './config/env';
import { logger, sanitizeUrlForLog } from './utils/logger';
import { adminError } from './utils/adminErrors';

export function buildAllowedCorsOrigins(): string[] {
  const raw = env.CORS_ORIGIN || env.CLIENT_URL || 'http://localhost:5173';
  return raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

export function createApp(): Express {
  const app = express();

  // Security: hide Express footprint
  app.disable('x-powered-by');

  // Behind Google Cloud Run / a load balancer: trust the first proxy so req.ip and the
  // rate limiter see the real client IP instead of the proxy's IP.
  if (env.IS_PRODUCTION) {
    app.set('trust proxy', 1);
  }

  // HTTP Security Headers via Helmet
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hsts: env.IS_PRODUCTION ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
    })
  );

  // CORS Configuration (supports comma-separated whitelist for Cloud Run + custom domains)
  const allowedOrigins = buildAllowedCorsOrigins();
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow non-browser / same-origin health probes and curl/server-to-server calls with no Origin header
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
          callback(null, true);
          return;
        }
        // Reject disallowed cross-origin browser requests by omitting ACAO headers (no 500 error)
        callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-API-Key'],
    })
  );

  // Body Parsing & Cookie Parsing (preserve rawBody for HMAC webhook signature verification)
  app.use(
    express.json({
      limit: '1mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  // NoSQL injection & prototype-pollution input sanitization
  app.use(sanitizeInput);

  // Root Liveness & Readiness Health Probes (Cloud Run / Docker)
  app.get('/health', (req, res) => healthController.getHealth(req, res));
  app.get('/readyz', (req, res) => healthController.getReadiness(req, res));

  // Structured Request Logging (sensitive tokens/queries redacted automatically)
  if (process.env.NODE_ENV !== 'test') {
    app.use((req, res, next) => {
      const started = Date.now();
      res.on('finish', () => {
        if (req.originalUrl === '/health' || req.originalUrl === '/readyz') return;
        logger.info(`[HTTP] ${req.method} ${sanitizeUrlForLog(req.originalUrl)} ${res.statusCode} ${Date.now() - started}ms`);
      });
      next();
    });
  }

  // Mount Configurable API prefix (defaults to /api/v1)
  const apiPrefix = env.API_PREFIX || '/api/v1';
  app.use(apiPrefix, routes);
  app.use('/api/admin', apiRateLimiter, adminRoutes);

  // 404 Handler for undefined routes
  app.use((req, res) => {
    if (req.originalUrl.startsWith('/api/admin')) {
      res.status(404).json(adminError('NOT_FOUND', `Resource not found: ${req.method} ${req.originalUrl}`));
      return;
    }
    res.status(404).json({
      success: false,
      message: `Resource not found: ${req.method} ${req.originalUrl}`,
    });
  });

  // Centralized Error Handling
  app.use(errorHandler);

  return app;
}
