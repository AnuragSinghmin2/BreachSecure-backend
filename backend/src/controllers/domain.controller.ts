import { Request, Response, NextFunction } from 'express';
import { domainService } from '../services/domain.service';
import { ApiResponse } from '@breachradar/shared';
import { AppError } from '../middleware/error.middleware';

export class DomainController {
  async addDomain(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required to manage domains.');
      }

      const { domain } = req.body;
      const result = await domainService.addDomain(req.user.userId, domain);

      const response: ApiResponse<typeof result> = {
        success: true,
        message: `Domain "${result.domain}" added. Please add the DNS TXT record to verify ownership.`,
        data: result,
      };

      res.status(201).json(response);
    } catch (error) {
      next(error);
    }
  }

  async listDomains(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const result = await domainService.listDomains(req.user.userId);

      const response: ApiResponse<typeof result> = {
        success: true,
        data: result,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async verifyDomain(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const { id } = req.params;
      const result = await domainService.verifyDomain(req.user.userId, id);

      const statusCode = result.success ? 200 : 400;
      const response: ApiResponse<typeof result> = {
        success: result.success,
        message: result.message,
        data: result,
      };

      res.status(statusCode).json(response);
    } catch (error) {
      next(error);
    }
  }

  async deleteDomain(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const { id } = req.params;
      const result = await domainService.deleteDomain(req.user.userId, id);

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
}

export const domainController = new DomainController();
