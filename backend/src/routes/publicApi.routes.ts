import { Router } from 'express';
import { publicApiController } from '../controllers/publicApi.controller';
import { authenticateApiKey, requireApiScope } from '../middleware/apiKeyAuth.middleware';
import {
  validateParams,
  validateQuery,
  validateRequest,
} from '../middleware/validate.middleware';
import {
  breachParamSchema,
  breachQuerySchema,
  breachStatsQuerySchema,
  emailSearchSchema,
} from '../validators/search.validator';
import { searchDomainSchema } from '../validators/domain.validator';
import { passwordRangeSchema } from '../validators/tools.validator';

const router = Router();

// Every public API endpoint requires a valid, unrevoked, non-expired API key
router.use(authenticateApiKey);

// Self-service key usage metadata (any valid API key)
router.get('/usage', publicApiController.getCurrentKeyUsage.bind(publicApiController));

// Breach catalog public endpoints (breaches:read)
router.get(
  '/breaches',
  requireApiScope('breaches:read'),
  validateQuery(breachQuerySchema),
  publicApiController.listBreaches.bind(publicApiController)
);

router.get(
  '/breaches/stats',
  requireApiScope('breaches:read'),
  validateQuery(breachStatsQuerySchema),
  publicApiController.getBreachStats.bind(publicApiController)
);

router.get(
  '/breaches/:id',
  requireApiScope('breaches:read'),
  validateParams(breachParamSchema),
  publicApiController.getBreachById.bind(publicApiController)
);

// Email exposure search (email:search)
router.post(
  '/email/lookup',
  requireApiScope('email:search'),
  validateRequest(emailSearchSchema),
  publicApiController.lookupEmail.bind(publicApiController)
);

// Domain search & posture (domain:lookup)
router.post(
  '/domain/lookup',
  requireApiScope('domain:lookup'),
  validateRequest(searchDomainSchema),
  publicApiController.lookupDomain.bind(publicApiController)
);

// k-Anonymity Pwned Passwords SHA-1 prefix range (passwords:check)
router.post(
  '/passwords/range',
  requireApiScope('passwords:check'),
  validateRequest(passwordRangeSchema),
  publicApiController.lookupPasswordRange.bind(publicApiController)
);

export default router;
