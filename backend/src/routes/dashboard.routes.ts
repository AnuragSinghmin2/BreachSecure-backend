import { Router } from 'express';
import { dashboardController } from '../controllers/dashboard.controller';
import { authenticate } from '../middleware/auth.middleware';
import { apiRateLimiter } from '../middleware/rateLimiter.middleware';

const router = Router();

// All dashboard endpoints require authentication
router.use(authenticate);

// GET /api/v1/dashboard/summary - Retrieve aggregated dashboard metrics (cached ~60s)
router.get('/summary', apiRateLimiter, (req, res, next) =>
  dashboardController.getSummary(req, res, next)
);

export default router;
