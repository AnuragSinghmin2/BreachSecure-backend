import { Router } from 'express';
import { scanController } from '../controllers/scan.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validateQuery } from '../middleware/validate.middleware';
import { apiRateLimiter, manualScanRateLimiter } from '../middleware/rateLimiter.middleware';
import { scansQuerySchema } from '../validators/monitoring.validator';

const router = Router();

router.use(authenticate);

// GET /api/v1/scans - List scan history
router.get('/', apiRateLimiter, validateQuery(scansQuerySchema), (req, res, next) =>
  scanController.listScans(req, res, next)
);

// POST /api/v1/scans - Trigger manual "scan now" with cooldown
router.post('/', manualScanRateLimiter, (req, res, next) =>
  scanController.triggerScan(req, res, next)
);

export default router;
