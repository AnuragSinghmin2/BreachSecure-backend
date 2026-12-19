import { Request, Response, NextFunction } from 'express';
import {
  ApiResponse,
  DeliveryLogListResponse,
  IntegrationDto,
  IntegrationListResponse,
  TestIntegrationResponse,
} from '@breachradar/shared';
import { integrationService } from '../services/integration.service';
import { AppError } from '../middleware/error.middleware';

export class IntegrationController {
  async listIntegrations(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const data = await integrationService.listIntegrations(req.user.userId);
      const response: ApiResponse<IntegrationListResponse> = {
        success: true,
        data,
      };
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async createIntegration(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const result = await integrationService.createIntegration(req.user.userId, req.body);
      const response: ApiResponse<{ integration: IntegrationDto; generatedSecret?: string }> = {
        success: true,
        message: 'Integration created successfully.',
        data: result,
      };
      res.status(201).json(response);
    } catch (error) {
      next(error);
    }
  }

  async updateIntegration(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const result = await integrationService.updateIntegration(
        req.user.userId,
        req.params.id,
        req.body
      );
      const response: ApiResponse<{ integration: IntegrationDto }> = {
        success: true,
        message: 'Integration updated successfully.',
        data: { integration: result.integration },
      };
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async deleteIntegration(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      await integrationService.deleteIntegration(req.user.userId, req.params.id);
      const response: ApiResponse<null> = {
        success: true,
        message: 'Integration and its delivery history deleted successfully.',
      };
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async enableIntegration(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const integration = await integrationService.setIntegrationEnabled(
        req.user.userId,
        req.params.id,
        true
      );
      const response: ApiResponse<{ integration: IntegrationDto }> = {
        success: true,
        message: 'Integration enabled.',
        data: { integration },
      };
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async disableIntegration(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const integration = await integrationService.setIntegrationEnabled(
        req.user.userId,
        req.params.id,
        false
      );
      const response: ApiResponse<{ integration: IntegrationDto }> = {
        success: true,
        message: 'Integration disabled.',
        data: { integration },
      };
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async testIntegration(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const result = await integrationService.testIntegration(req.user.userId, req.params.id);
      const statusCode = result.queueAvailable ? 200 : 503;

      const response: ApiResponse<TestIntegrationResponse> = {
        success: result.success,
        message: result.message,
        data: result,
      };
      res.status(statusCode).json(response);
    } catch (error) {
      next(error);
    }
  }

  async listDeliveries(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 20;

      const result = await integrationService.listDeliveries(
        req.user.userId,
        req.params.id,
        page,
        limit
      );
      const response: ApiResponse<DeliveryLogListResponse> = {
        success: true,
        data: result,
      };
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }
}

export const integrationController = new IntegrationController();
