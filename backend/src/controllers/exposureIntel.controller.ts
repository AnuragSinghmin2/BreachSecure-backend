import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { exposureIntelService } from '../services/exposureIntel.service';
import { intelFindingService } from '../services/intelFinding.service';
import { AppError } from '../middleware/error.middleware';

export const findingsQuerySchema = z.object({
  category: z.enum(['all', 'dark_web', 'paste', 'osint', 'brand_keyword']).optional(),
  severity: z.enum(['all', 'Critical', 'High', 'Medium', 'Low']).optional(),
  status: z.enum(['all', 'new', 'reviewing', 'resolved', 'false_positive']).optional(),
  source: z.string().max(64).optional(),
  q: z.string().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20).optional(),
});

export const updateFindingStatusSchema = z.object({
  status: z.enum(['new', 'reviewing', 'resolved', 'false_positive']),
});

export const osintLookupSchema = z.object({
  target: z.string().trim().min(2, 'Target must be at least 2 characters').max(200),
  targetType: z.enum(['domain', 'ip', 'keyword', 'email']).default('domain'),
});

export class ExposureIntelController {
  async getSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        throw new AppError(401, 'Unauthorized');
      }

      const summary = await exposureIntelService.getSummary(userId);
      res.json({
        success: true,
        data: summary,
      });
    } catch (err) {
      next(err);
    }
  }

  async getLatestFeed(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const feed = await exposureIntelService.getLatestFeed();
      res.json({
        success: true,
        data: feed,
      });
    } catch (err) {
      next(err);
    }
  }

  async searchMentions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        throw new AppError(401, 'Unauthorized');
      }

      const query = String(req.query.q || '').trim();
      const result = await exposureIntelService.searchMentions(userId, query);
      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async listFindings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = findingsQuerySchema.parse(req.query);
      const data = await intelFindingService.listFindings(req.user!.userId, parsed);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  async getFindingById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const finding = await intelFindingService.getFindingById(req.user!.userId, req.params.id);
      res.json({ success: true, data: { finding } });
    } catch (err) {
      next(err);
    }
  }

  async updateFindingStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const finding = await intelFindingService.updateFindingStatus(
        req.user!.userId,
        req.params.id,
        req.body.status
      );
      res.json({
        success: true,
        message: 'Finding status updated.',
        data: { finding },
      });
    } catch (err) {
      next(err);
    }
  }

  async triggerIntelScan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await intelFindingService.scanWatchlistIntel(req.user!.userId);
      res.json({
        success: true,
        message: `Scanned ${data.scannedTargets} watchlist target(s); ${data.findingsCreated} new finding(s), ${data.alertsCreated} new alert(s).`,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  async osintLookup(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await intelFindingService.lookupOsintTarget(
        req.body.target,
        req.body.targetType
      );
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

export const exposureIntelController = new ExposureIntelController();
