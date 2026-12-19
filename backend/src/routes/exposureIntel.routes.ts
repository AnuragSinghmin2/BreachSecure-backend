import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import { exposureIntelRateLimiter } from '../middleware/rateLimiter.middleware';
import { validateRequest } from '../middleware/validate.middleware';
import {
  exposureIntelController,
  osintLookupSchema,
  updateFindingStatusSchema,
} from '../controllers/exposureIntel.controller';

const router = Router();

// All exposure intelligence endpoints require authenticated session
router.use(authenticate);

router.get('/summary', exposureIntelRateLimiter, (req, res, next) =>
  exposureIntelController.getSummary(req, res, next)
);

router.get('/feed', exposureIntelRateLimiter, (req, res, next) =>
  exposureIntelController.getLatestFeed(req, res, next)
);

router.get('/mentions', exposureIntelRateLimiter, (req, res, next) =>
  exposureIntelController.searchMentions(req, res, next)
);

router.get('/findings', exposureIntelRateLimiter, (req, res, next) =>
  exposureIntelController.listFindings(req, res, next)
);

router.get('/findings/:id', exposureIntelRateLimiter, (req, res, next) =>
  exposureIntelController.getFindingById(req, res, next)
);

router.patch(
  '/findings/:id/status',
  exposureIntelRateLimiter,
  validateRequest(updateFindingStatusSchema),
  (req, res, next) => exposureIntelController.updateFindingStatus(req, res, next)
);

router.post('/scan', exposureIntelRateLimiter, (req, res, next) =>
  exposureIntelController.triggerIntelScan(req, res, next)
);

router.post(
  '/osint/lookup',
  exposureIntelRateLimiter,
  validateRequest(osintLookupSchema),
  (req, res, next) => exposureIntelController.osintLookup(req, res, next)
);

export const exposureIntelRoutes = router;
export default router;
