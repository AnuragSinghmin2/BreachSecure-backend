import { Router } from 'express';
import { workspaceController } from '../controllers/workspace.controller';
import { authenticate } from '../middleware/auth.middleware';
import { apiRateLimiter } from '../middleware/rateLimiter.middleware';

const router = Router();
router.use(apiRateLimiter);

router.get('/current', authenticate, (req, res, next) =>
  workspaceController.getCurrentWorkspace(req, res, next)
);

export default router;
