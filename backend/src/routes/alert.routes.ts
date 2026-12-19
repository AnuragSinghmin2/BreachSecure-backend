import { Router } from 'express';
import { alertController } from '../controllers/alert.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validate, validateQuery } from '../middleware/validate.middleware';
import { apiRateLimiter } from '../middleware/rateLimiter.middleware';
import {
  alertsQuerySchema,
  updateAlertSchema,
  bulkReadAlertsSchema,
} from '../validators/monitoring.validator';

const router = Router();

router.use(authenticate);

// GET /api/v1/alerts/unread-count - Lightweight unread count for sidebar badge
router.get('/unread-count', apiRateLimiter, (req, res, next) =>
  alertController.getUnreadCount(req, res, next)
);

// GET /api/v1/alerts - List user alerts with filters and pagination
router.get('/', apiRateLimiter, validateQuery(alertsQuerySchema), (req, res, next) =>
  alertController.listAlerts(req, res, next)
);

// POST /api/v1/alerts/bulk-read - Bulk mark alerts as read
router.post('/bulk-read', apiRateLimiter, validate(bulkReadAlertsSchema), (req, res, next) =>
  alertController.bulkMarkRead(req, res, next)
);

// PATCH /api/v1/alerts/:id - Mark single alert as read or resolved
router.patch('/:id', apiRateLimiter, validate(updateAlertSchema), (req, res, next) =>
  alertController.updateAlertStatus(req, res, next)
);

export default router;
