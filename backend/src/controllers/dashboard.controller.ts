import { Request, Response, NextFunction } from 'express';
import { dashboardService } from '../services/dashboard.service';
import { ApiResponse, DashboardSummaryDto } from '@breachradar/shared';
import { AppError } from '../middleware/error.middleware';

export class DashboardController {
  async getSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const userId = req.user.userId || (req.user as any).id;
      const skipCache = req.query.refresh === 'true';

      const summary = await dashboardService.getSummary(userId, skipCache);

      const response: ApiResponse<DashboardSummaryDto> = {
        success: true,
        data: summary,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }
}

export const dashboardController = new DashboardController();
