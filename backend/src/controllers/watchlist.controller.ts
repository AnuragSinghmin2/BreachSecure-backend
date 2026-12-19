import { Request, Response, NextFunction } from 'express';
import { watchlistService } from '../services/watchlist.service';
import { emailSearchService } from '../services/emailSearch.service';
import { ApiResponse } from '@breachradar/shared';
import { AppError } from '../middleware/error.middleware';

export class WatchlistController {
  async listWatchlist(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required to access watchlist.');
      }

      const result = await watchlistService.listItems(req.user.userId, req.query as any);
      const response: ApiResponse<typeof result> = {
        success: true,
        data: result,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async getStats(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const stats = await watchlistService.getStats(req.user.userId);
      const response: ApiResponse<typeof stats> = {
        success: true,
        data: stats,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async getWatchlistItem(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const item = await watchlistService.getItemById(req.user.userId, req.params.id);
      const response: ApiResponse<typeof item> = {
        success: true,
        data: item,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async createWatchlistItem(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const result = await watchlistService.createItem(
        { id: req.user.userId, email: req.user.email, role: req.user.role },
        req.body
      );

      if (result.requiresVerification) {
        return res.status(200).json({
          success: true,
          message: result.message,
          data: {
            requiresVerification: true,
            message: result.message,
          },
        });
      }

      const response: ApiResponse<typeof result.item> = {
        success: true,
        message: 'Target successfully added to watchlist.',
        data: result.item,
      };

      res.status(201).json(response);
    } catch (error) {
      next(error);
    }
  }

  async requestOtp(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const { email } = req.body;
      if (!email) {
        throw new AppError(400, 'Target email is required to request verification code.');
      }

      const result = await emailSearchService.requestVerificationOtp(
        { id: req.user.userId, email: req.user.email },
        email
      );

      const response: ApiResponse<typeof result> = {
        success: true,
        message: result.message,
        data: result,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async updateWatchlistItem(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const updated = await watchlistService.updateItem(req.user.userId, req.params.id, req.body);
      const response: ApiResponse<typeof updated> = {
        success: true,
        message: 'Watchlist target updated.',
        data: updated,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async pauseWatchlistItem(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const updated = await watchlistService.pauseItem(req.user.userId, req.params.id);
      const response: ApiResponse<typeof updated> = {
        success: true,
        message: 'Surveillance paused on target.',
        data: updated,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async resumeWatchlistItem(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const updated = await watchlistService.resumeItem(req.user.userId, req.params.id);
      const response: ApiResponse<typeof updated> = {
        success: true,
        message: 'Surveillance resumed on target.',
        data: updated,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async deleteWatchlistItem(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      await watchlistService.deleteItem(req.user.userId, req.params.id);
      const response: ApiResponse<null> = {
        success: true,
        message: 'Target removed from watchlist.',
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async bulkCreateWatchlist(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const result = await watchlistService.bulkCreate(
        { id: req.user.userId, email: req.user.email, role: req.user.role },
        req.body.items
      );

      const response: ApiResponse<typeof result> = {
        success: true,
        message: `Import complete: ${result.createdCount} targets created, ${result.skippedCount} skipped.`,
        data: result,
      };

      res.status(201).json(response);
    } catch (error) {
      next(error);
    }
  }

  async bulkDeleteWatchlist(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const result = await watchlistService.bulkDelete(req.user.userId, req.body.ids);
      const response: ApiResponse<typeof result> = {
        success: true,
        message: `${result.deletedCount} targets removed from watchlist.`,
        data: result,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }
}

export const watchlistController = new WatchlistController();
