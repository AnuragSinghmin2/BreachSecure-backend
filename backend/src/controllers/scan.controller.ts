import { Request, Response, NextFunction } from 'express';
import { scanService } from '../services/scan.service';
import { ApiResponse } from '@breachradar/shared';
import { AppError } from '../middleware/error.middleware';

export class ScanController {
  async listScans(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const scans = await scanService.getScanHistory(req.user.userId, req.query as any);
      const response: ApiResponse<typeof scans> = {
        success: true,
        data: scans,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async triggerScan(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const result = await scanService.triggerManualScan(req.user.userId);

      // If Redis is offline, gracefully return 200 with queue_unavailable status
      if (result.status === 'queue_unavailable') {
        res.status(200).json({
          success: false,
          status: 'queue_unavailable',
          message: result.message,
        });
        return;
      }

      const response: ApiResponse<typeof result> = {
        success: true,
        message: result.message,
        data: result,
      };

      res.status(202).json(response);
    } catch (error) {
      next(error);
    }
  }
}

export const scanController = new ScanController();
