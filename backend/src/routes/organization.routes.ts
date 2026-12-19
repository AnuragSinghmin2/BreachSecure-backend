import { Router } from 'express';
import { organizationController } from '../controllers/organization.controller';
import { authenticate } from '../middleware/auth.middleware';
import { apiRateLimiter } from '../middleware/rateLimiter.middleware';

const router = Router();
router.use(apiRateLimiter);

router.get('/current', authenticate, (req, res, next) =>
  organizationController.getCurrentOrganization(req, res, next)
);

export default router;
