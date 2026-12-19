import { Request, Response, NextFunction } from 'express';
import {
  ApiKeyDto,
  ApiKeyListResponse,
  ApiKeyUsageResponse,
  ApiResponse,
  CreateApiKeyResponse,
} from '@breachradar/shared';
import { apiKeyService } from '../services/apiKey.service';
import { AppError } from '../middleware/error.middleware';

export class ApiKeyController {
  async listKeys(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const data = await apiKeyService.listApiKeys(req.user.userId);
      const response: ApiResponse<ApiKeyListResponse> = {
        success: true,
        data,
      };
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async createKey(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const data = await apiKeyService.createApiKey(req.user.userId, req.body);
      const response: ApiResponse<CreateApiKeyResponse> = {
        success: true,
        message: 'API key created. Copy the full key now — it will never be shown again.',
        data,
      };
      res.status(201).json(response);
    } catch (error) {
      next(error);
    }
  }

  async rotateKey(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const data = await apiKeyService.rotateApiKey(req.user.userId, req.params.id);
      const response: ApiResponse<CreateApiKeyResponse> = {
        success: true,
        message: 'API key rotated. Copy the new key now — the previous key has been invalidated.',
        data,
      };
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async revokeKey(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const data = await apiKeyService.revokeApiKey(req.user.userId, req.params.id);
      const response: ApiResponse<ApiKeyDto> = {
        success: true,
        message: 'API key revoked successfully.',
        data,
      };
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async getUsageStats(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const days = req.query.days ? Number(req.query.days) : 30;
      const data = await apiKeyService.getUsageStats(req.user.userId, days);
      const response: ApiResponse<ApiKeyUsageResponse> = {
        success: true,
        data,
      };
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }
}

export const apiKeyController = new ApiKeyController();
