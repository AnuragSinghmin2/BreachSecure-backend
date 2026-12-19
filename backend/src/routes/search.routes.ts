import { Router } from 'express';
import { searchController } from '../controllers/search.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validateRequest } from '../middleware/validate.middleware';
import {
  emailSearchRateLimiter,
  otpRateLimiter,
  domainSearchRateLimiter,
} from '../middleware/rateLimiter.middleware';
import { emailSearchSchema, requestOtpSchema } from '../validators/search.validator';
import { searchDomainSchema } from '../validators/domain.validator';

const router = Router();

// POST /api/v1/search/email (Authenticated, rate-limited, Zod-validated)
router.post(
  '/email',
  authenticate,
  emailSearchRateLimiter,
  validateRequest(emailSearchSchema),
  (req, res, next) => searchController.searchEmail(req, res, next)
);

// POST /api/v1/search/email/request-otp (Send 6-digit code to target email)
router.post(
  '/email/request-otp',
  authenticate,
  otpRateLimiter,
  validateRequest(requestOtpSchema),
  (req, res, next) => searchController.requestOtp(req, res, next)
);

// POST /api/v1/search/domain (Authenticated, rate-limited, public check + exposed accounts if verified)
router.post(
  '/domain',
  authenticate,
  domainSearchRateLimiter,
  validateRequest(searchDomainSchema),
  (req, res, next) => searchController.searchDomain(req, res, next)
);

// POST /api/v1/search/domain/recheck (Authenticated, rate-limited, re-queries own DB catalog + live DNS only)
router.post(
  '/domain/recheck',
  authenticate,
  domainSearchRateLimiter,
  validateRequest(searchDomainSchema),
  (req, res, next) => searchController.recheckDomain(req, res, next)
);

// POST /api/v1/search/domain/scan-exposures (Authenticated, verified domains only)
router.post(
  '/domain/scan-exposures',
  authenticate,
  domainSearchRateLimiter,
  validateRequest(searchDomainSchema),
  (req, res, next) => searchController.scanDomainExposures(req, res, next)
);

// GET /api/v1/search/domain/bypass-status (Check whether development bypass mode is active)
router.get(
  '/domain/bypass-status',
  authenticate,
  (req, res, next) => searchController.getDomainBypassStatus(req, res, next)
);

// GET /api/v1/search/domain/history (User domain search history)
router.get(
  '/domain/history',
  authenticate,
  (req, res, next) => searchController.getDomainSearchHistory(req, res, next)
);

// GET /api/v1/search/history (Masked email search history for user)
router.get(
  '/history',
  authenticate,
  (req, res, next) => searchController.getSearchHistory(req, res, next)
);

export default router;
