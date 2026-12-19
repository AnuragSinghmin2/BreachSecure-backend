import { Request, Response, NextFunction } from 'express';
import { reportService } from '../services/report.service';
import { ApiResponse, ReportDto, ReportListResponse } from '@breachradar/shared';
import { AppError } from '../middleware/error.middleware';

export class ReportController {
  async createReport(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required to create reports.');
      }

      const result = await reportService.createReport(req.user.userId, req.body);

      const response: ApiResponse<ReportDto> = {
        success: true,
        message: 'Report job queued successfully. It will be compiled in the background.',
        data: result,
      };

      res.status(201).json(response);
    } catch (error) {
      next(error);
    }
  }

  async listReports(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required to list reports.');
      }

      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 10;

      const result = await reportService.listReports(req.user.userId, page, limit);

      const response: ApiResponse<ReportListResponse> = {
        success: true,
        data: result,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async getReport(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const { id } = req.params;
      const result = await reportService.getReport(req.user.userId, id);

      const response: ApiResponse<ReportDto> = {
        success: true,
        data: result,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async downloadReport(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const { id } = req.params;
      const { stream, fileName, contentType, sizeBytes } = await reportService.downloadReport(
        req.user.userId,
        id
      );

      // Safe header sanitization
      const safeFilename = fileName.replace(/[^\w.-]/g, '_');

      res.setHeader('Content-Type', contentType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${safeFilename}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
      );
      if (sizeBytes > 0) {
        res.setHeader('Content-Length', sizeBytes.toString());
      }
      res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');

      stream.on('error', (err) => {
        next(err);
      });

      stream.pipe(res);
    } catch (error) {
      next(error);
    }
  }

  async deleteReport(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const { id } = req.params;
      const result = await reportService.deleteReport(req.user.userId, id);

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

export const reportController = new ReportController();
