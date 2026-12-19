import { Router } from 'express';
import { monitoringController } from '../controllers/monitoring.controller';
import { authenticate } from '../middleware/auth.middleware';
import { apiRateLimiter } from '../middleware/rateLimiter.middleware';

const router = Router();

router.use(authenticate);

// GET /api/v1/monitoring/overview
router.get('/overview', apiRateLimiter, (req, res, next) =>
  monitoringController.getOverview(req, res, next)
);

export default router;
