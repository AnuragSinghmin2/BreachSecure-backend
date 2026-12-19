import { Router } from 'express';
import { apiKeyController } from '../controllers/apiKey.controller';
import { authenticate } from '../middleware/auth.middleware';
import {
  validateParams,
  validateQuery,
  validateRequest,
} from '../middleware/validate.middleware';
import { apiKeyRateLimiter } from '../middleware/rateLimiter.middleware';
import {
  apiKeyIdParamSchema,
  apiUsageQuerySchema,
  createApiKeySchema,
} from '../validators/apiKey.validator';

const router = Router();

router.use(authenticate);
router.use(apiKeyRateLimiter);

router.get('/', apiKeyController.listKeys.bind(apiKeyController));

router.get(
  '/usage',
  validateQuery(apiUsageQuerySchema),
  apiKeyController.getUsageStats.bind(apiKeyController)
);

router.post(
  '/',
  validateRequest(createApiKeySchema),
  apiKeyController.createKey.bind(apiKeyController)
);

router.post(
  '/:id/rotate',
  validateParams(apiKeyIdParamSchema),
  apiKeyController.rotateKey.bind(apiKeyController)
);

router.post(
  '/:id/revoke',
  validateParams(apiKeyIdParamSchema),
  apiKeyController.revokeKey.bind(apiKeyController)
);

// Support REST DELETE as revoke alias
router.delete(
  '/:id',
  validateParams(apiKeyIdParamSchema),
  apiKeyController.revokeKey.bind(apiKeyController)
);

export default router;
