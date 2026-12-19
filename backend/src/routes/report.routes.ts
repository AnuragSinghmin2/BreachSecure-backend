import { Router } from 'express';
import { reportController } from '../controllers/report.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validateRequest } from '../middleware/validate.middleware';
import { createReportSchema } from '../validators/report.validator';
import { reportRateLimiter } from '../middleware/rateLimiter.middleware';

const router = Router();

// All report endpoints require JWT authentication
router.use(authenticate);

// POST /api/v1/reports (Queue report generation job)
router.post(
  '/',
  reportRateLimiter,
  validateRequest(createReportSchema),
  (req, res, next) => reportController.createReport(req, res, next)
);

// GET /api/v1/reports (List paginated reports with monthly quota stats)
router.get(
  '/',
  reportRateLimiter,
  (req, res, next) => reportController.listReports(req, res, next)
);

// GET /api/v1/reports/:id/download (Download report stream)
router.get(
  '/:id/download',
  reportRateLimiter,
  (req, res, next) => reportController.downloadReport(req, res, next)
);

// GET /api/v1/reports/:id (Get report details)
router.get(
  '/:id',
  (req, res, next) => reportController.getReport(req, res, next)
);

// DELETE /api/v1/reports/:id (Delete report & file)
router.delete(
  '/:id',
  (req, res, next) => reportController.deleteReport(req, res, next)
);

export default router;
