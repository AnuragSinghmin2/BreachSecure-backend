import { Router } from 'express';
import { domainController } from '../controllers/domain.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validateRequest } from '../middleware/validate.middleware';
import { createDomainSchema } from '../validators/domain.validator';
import { domainVerifyRateLimiter } from '../middleware/rateLimiter.middleware';

const router = Router();

// All domain management endpoints require authentication
router.use(authenticate);

// POST /api/v1/domains (Add new domain to user's managed list)
router.post(
  '/',
  validateRequest(createDomainSchema),
  (req, res, next) => domainController.addDomain(req, res, next)
);

// GET /api/v1/domains (List user's managed domains)
router.get(
  '/',
  (req, res, next) => domainController.listDomains(req, res, next)
);

// POST /api/v1/domains/:id/verify (Verify ownership via DNS TXT record)
router.post(
  '/:id/verify',
  domainVerifyRateLimiter,
  (req, res, next) => domainController.verifyDomain(req, res, next)
);

// DELETE /api/v1/domains/:id (Delete managed domain)
router.delete(
  '/:id/delete',
  (req, res, next) => domainController.deleteDomain(req, res, next)
);
router.delete(
  '/:id',
  (req, res, next) => domainController.deleteDomain(req, res, next)
);

export default router;
