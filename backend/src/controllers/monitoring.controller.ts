import { Request, Response, NextFunction } from 'express';
import { scanService } from '../services/scan.service';
import { ApiResponse } from '@breachradar/shared';
import { AppError } from '../middleware/error.middleware';

export class MonitoringController {
  async getOverview(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const overview = await scanService.getMonitoringOverview(req.user.userId);
      const response: ApiResponse<typeof overview> = {
        success: true,
        data: overview,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }
}

export const monitoringController = new MonitoringController();
