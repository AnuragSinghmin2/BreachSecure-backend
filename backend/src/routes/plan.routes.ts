import { Router } from 'express';
import { planController } from '../controllers/plan.controller';
import { apiRateLimiter } from '../middleware/rateLimiter.middleware';
import { validateParams } from '../middleware/validate.middleware';
import { getPlanBySlugSchema } from '../validators/plan.validator';

const router = Router();
router.use(apiRateLimiter);

router.get('/', (req, res, next) => planController.getPlans(req, res, next));
router.get('/:slug', validateParams(getPlanBySlugSchema), (req, res, next) =>
  planController.getPlanBySlug(req, res, next)
);

export default router;
