import { Request, Response, NextFunction } from 'express';
import { alertService } from '../services/alert.service';
import { ApiResponse } from '@breachradar/shared';
import { AppError } from '../middleware/error.middleware';

export class AlertController {
  async listAlerts(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const result = await alertService.listAlerts(req.user.userId, req.query as any);
      const response: ApiResponse<typeof result> = {
        success: true,
        data: result,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async updateAlertStatus(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const updated = await alertService.markAlertStatus(
        req.user.userId,
        req.params.id,
        req.body.status
      );

      const response: ApiResponse<typeof updated> = {
        success: true,
        message: `Alert marked as ${req.body.status}.`,
        data: updated,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async bulkMarkRead(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const result = await alertService.bulkMarkRead(
        req.user.userId,
        req.body.ids,
        req.body.all
      );

      const response: ApiResponse<typeof result> = {
        success: true,
        message: `${result.count} alert(s) marked as read.`,
        data: result,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async getUnreadCount(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const count = await alertService.getUnreadCount(req.user.userId);
      const response: ApiResponse<{ count: number }> = {
        success: true,
        data: { count },
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }
}

export const alertController = new AlertController();
