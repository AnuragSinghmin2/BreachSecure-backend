import { Router } from 'express';
import { watchlistController } from '../controllers/watchlist.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validate, validateQuery } from '../middleware/validate.middleware';
import {
  watchlistRateLimiter,
  watchlistBulkRateLimiter,
  otpRateLimiter,
} from '../middleware/rateLimiter.middleware';
import {
  createWatchlistItemSchema,
  updateWatchlistItemSchema,
  bulkCreateWatchlistSchema,
  bulkDeleteWatchlistSchema,
  watchlistQuerySchema,
} from '../validators/watchlist.validator';

const router = Router();

// All watchlist routes require authentication
router.use(authenticate);

// Aggregated live statistics across user's targets
router.get('/stats', watchlistRateLimiter, (req, res, next) =>
  watchlistController.getStats(req, res, next)
);

// List targets with multi-criteria search, filters, sorting, and pagination
router.get(
  '/',
  watchlistRateLimiter,
  validateQuery(watchlistQuerySchema),
  (req, res, next) => watchlistController.listWatchlist(req, res, next)
);

// Single target creation (enforces ownership and plan limit)
router.post(
  '/',
  watchlistRateLimiter,
  validate(createWatchlistItemSchema),
  (req, res, next) => watchlistController.createWatchlistItem(req, res, next)
);

// Request 6-digit ownership verification OTP for non-account email targets
router.post('/request-otp', otpRateLimiter, (req, res, next) =>
  watchlistController.requestOtp(req, res, next)
);

// Bulk import targets from CSV or list
router.post(
  '/bulk',
  watchlistBulkRateLimiter,
  validate(bulkCreateWatchlistSchema),
  (req, res, next) => watchlistController.bulkCreateWatchlist(req, res, next)
);

// Bulk delete multiple targets
router.post(
  '/bulk-delete',
  watchlistBulkRateLimiter,
  validate(bulkDeleteWatchlistSchema),
  (req, res, next) => watchlistController.bulkDeleteWatchlist(req, res, next)
);

// Get single target details
router.get('/:id', watchlistRateLimiter, (req, res, next) =>
  watchlistController.getWatchlistItem(req, res, next)
);

// Update target notes or status
router.put(
  '/:id',
  watchlistRateLimiter,
  validate(updateWatchlistItemSchema),
  (req, res, next) => watchlistController.updateWatchlistItem(req, res, next)
);

// Pause surveillance on a target
router.patch('/:id/pause', watchlistRateLimiter, (req, res, next) =>
  watchlistController.pauseWatchlistItem(req, res, next)
);

// Resume surveillance on a target
router.patch('/:id/resume', watchlistRateLimiter, (req, res, next) =>
  watchlistController.resumeWatchlistItem(req, res, next)
);

// Remove single target from watchlist
router.delete('/:id', watchlistRateLimiter, (req, res, next) =>
  watchlistController.deleteWatchlistItem(req, res, next)
);

export default router;
