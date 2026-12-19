import { Router } from 'express';
import { toolsController } from '../controllers/tools.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validateRequest } from '../middleware/validate.middleware';
import { passwordRangeRateLimiter } from '../middleware/rateLimiter.middleware';
import { passwordRangeSchema, passwordAuditLogSchema } from '../validators/tools.validator';

const router = Router();

// POST /api/v1/tools/password-range (Rate limited, Zod validated 5-char hex prefix)
router.post(
  '/password-range',
  passwordRangeRateLimiter,
  validateRequest(passwordRangeSchema),
  (req, res, next) => toolsController.passwordRange(req, res, next)
);

// Authenticated password audit history
router.post(
  '/password-history',
  authenticate,
  validateRequest(passwordAuditLogSchema),
  (req, res, next) => toolsController.recordPasswordAudit(req, res, next)
);

router.get(
  '/password-history',
  authenticate,
  (req, res, next) => toolsController.getPasswordHistory(req, res, next)
);

export default router;
