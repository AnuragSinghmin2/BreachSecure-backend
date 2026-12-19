import { Request, Response, NextFunction } from 'express';
import { breachCatalogService } from '../services/breachCatalog.service';
import { ApiResponse } from '@breachradar/shared';
import { AppError } from '../middleware/error.middleware';

export class BreachController {
  async getBreaches(req: Request, res: Response, next: NextFunction) {
    try {
      const {
        search,
        source,
        industry,
        dataClass,
        year,
        yearFrom,
        yearTo,
        minRecords,
        maxRecords,
        verified,
        sensitive,
        includeFabricated,
        includeSpamList,
        severity,
        sortBy,
        sortOrder,
        page,
        limit,
      } = req.query as any;

      const result = await breachCatalogService.getBreaches({
        search,
        source,
        industry,
        dataClass,
        year,
        yearFrom,
        yearTo,
        minRecords: minRecords !== undefined ? Number(minRecords) : undefined,
        maxRecords: maxRecords !== undefined ? Number(maxRecords) : undefined,
        verified,
        sensitive,
        includeFabricated:
          includeFabricated !== undefined ? Boolean(includeFabricated) : undefined,
        includeSpamList:
          includeSpamList !== undefined ? Boolean(includeSpamList) : undefined,
        severity,
        sortBy,
        sortOrder,
        page: page ? Number(page) : 1,
        limit: limit ? Number(limit) : 10,
      });

      const response: ApiResponse<typeof result> = {
        success: true,
        data: result,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async getBreachByName(req: Request, res: Response, next: NextFunction) {
    try {
      const identifier = req.params.id || req.params.name;
      const breach = await breachCatalogService.getBreachByName(identifier);

      if (!breach) {
        throw new AppError(404, `Breach "${identifier}" not found in catalog.`);
      }

      const response: ApiResponse<typeof breach> = {
        success: true,
        data: breach,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async getBreachStats(req: Request, res: Response, next: NextFunction) {
    try {
      const { includeNoise, includeFabricated, includeSpamList } = req.query as any;
      const stats = await breachCatalogService.getBreachStats({
        includeNoise: Boolean(includeNoise),
        includeFabricated: Boolean(includeFabricated),
        includeSpamList: Boolean(includeSpamList),
      });

      const response: ApiResponse<typeof stats> = {
        success: true,
        data: stats,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async getSyncStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const status = await breachCatalogService.getSyncStatus();
      const response: ApiResponse<typeof status> = {
        success: true,
        data: status,
      };
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async triggerSync(req: Request, res: Response, next: NextFunction) {
    try {
      const force = req.query.force === 'true';
      const result = await breachCatalogService.syncCatalog(force);

      const response: ApiResponse<typeof result> = {
        success: true,
        message: `Catalog sync finished (${result.status || 'completed'}): ${result.synced} breaches processed, ${result.total} total.`,
        data: result,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }
}

export const breachController = new BreachController();
