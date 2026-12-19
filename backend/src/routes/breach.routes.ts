import { Router } from 'express';
import { breachController } from '../controllers/breach.controller';
import { authenticate, requireRole } from '../middleware/auth.middleware';
import { validateParams, validateQuery } from '../middleware/validate.middleware';
import { apiRateLimiter, adminCatalogSyncRateLimiter } from '../middleware/rateLimiter.middleware';
import {
  breachParamSchema,
  breachQuerySchema,
  breachStatsQuerySchema,
} from '../validators/search.validator';

const router = Router();

// GET /api/v1/breaches (Query catalog with filters, sort, pagination)
router.get(
  '/',
  apiRateLimiter,
  validateQuery(breachQuerySchema),
  (req, res, next) => breachController.getBreaches(req, res, next)
);

// GET /api/v1/breaches/stats (Aggregate statistics computed from MongoDB)
router.get(
  '/stats',
  apiRateLimiter,
  validateQuery(breachStatsQuerySchema),
  (req, res, next) => breachController.getBreachStats(req, res, next)
);

// GET /api/v1/breaches/sync-status (Honest per-source sync state from MongoDB; never triggers external calls)
router.get(
  '/sync-status',
  apiRateLimiter,
  (req, res, next) => breachController.getSyncStatus(req, res, next)
);

// POST /api/v1/breaches/sync (Admin-only manual trigger for catalog sync, rate-limited)
router.post(
  '/sync',
  authenticate,
  requireRole('admin', 'super_admin'),
  adminCatalogSyncRateLimiter,
  (req, res, next) => breachController.triggerSync(req, res, next)
);

// GET /api/v1/breaches/:id (Individual breach record by ID, mergeKey, or name)
router.get(
  '/:id',
  apiRateLimiter,
  validateParams(breachParamSchema),
  (req, res, next) => breachController.getBreachByName(req, res, next)
);

export default router;
