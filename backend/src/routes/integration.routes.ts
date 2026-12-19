import { Router } from 'express';
import { integrationController } from '../controllers/integration.controller';
import { authenticate } from '../middleware/auth.middleware';
import {
  validateParams,
  validateQuery,
  validateRequest,
} from '../middleware/validate.middleware';
import {
  integrationRateLimiter,
  integrationTestRateLimiter,
} from '../middleware/rateLimiter.middleware';
import {
  createIntegrationSchema,
  deliveriesQuerySchema,
  integrationIdParamSchema,
  updateIntegrationSchema,
} from '../validators/integration.validator';

const router = Router();

router.use(authenticate);
router.use(integrationRateLimiter);

router.get('/', integrationController.listIntegrations.bind(integrationController));

router.post(
  '/',
  validateRequest(createIntegrationSchema),
  integrationController.createIntegration.bind(integrationController)
);

router.patch(
  '/:id',
  validateParams(integrationIdParamSchema),
  validateRequest(updateIntegrationSchema),
  integrationController.updateIntegration.bind(integrationController)
);

router.delete(
  '/:id',
  validateParams(integrationIdParamSchema),
  integrationController.deleteIntegration.bind(integrationController)
);

router.post(
  '/:id/enable',
  validateParams(integrationIdParamSchema),
  integrationController.enableIntegration.bind(integrationController)
);

router.post(
  '/:id/disable',
  validateParams(integrationIdParamSchema),
  integrationController.disableIntegration.bind(integrationController)
);

router.post(
  '/:id/test',
  integrationTestRateLimiter,
  validateParams(integrationIdParamSchema),
  integrationController.testIntegration.bind(integrationController)
);

router.get(
  '/:id/deliveries',
  validateParams(integrationIdParamSchema),
  validateQuery(deliveriesQuerySchema),
  integrationController.listDeliveries.bind(integrationController)
);

export default router;
