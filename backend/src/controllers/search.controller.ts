import { Request, Response, NextFunction } from 'express';
import { emailSearchService } from '../services/emailSearch.service';
import { domainService } from '../services/domain.service';
import { ApiResponse, DomainBypassStatusResponse } from '@breachradar/shared';
import { env, isDomainVerificationBypassActive } from '../config/env';
import { AppError } from '../middleware/error.middleware';

export class SearchController {
  async searchEmail(req: Request, res: Response, Next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required to search emails.');
      }

      const { email, otp, bypassVerification } = req.body;
      const result = await emailSearchService.searchEmail(
        { id: req.user.userId, email: req.user.email, role: req.user.role },
        email,
        otp,
        Boolean(bypassVerification)
      );

      const response: ApiResponse<typeof result> = {
        success: true,
        data: result,
      };

      res.status(200).json(response);
    } catch (error) {
      Next(error);
    }
  }

  async requestOtp(req: Request, res: Response, Next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const { email } = req.body;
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
      Next(error);
    }
  }

  async getSearchHistory(req: Request, res: Response, Next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 10;

      const result = await emailSearchService.getSearchHistory(req.user.userId, page, limit);

      const response: ApiResponse<typeof result> = {
        success: true,
        data: result,
      };

      res.status(200).json(response);
    } catch (error) {
      Next(error);
    }
  }

  async searchDomain(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required to search domains.');
      }

      const { domain, forceRefresh } = req.body;
      const result = await domainService.searchDomain(req.user.userId, domain, {
        forceDnsRefresh: Boolean(forceRefresh),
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

  /**
   * Re-runs check strictly against our own MongoDB BreachCatalog and live DNS (zero external breach API calls).
   */
  async recheckDomain(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required to recheck domains.');
      }

      const { domain } = req.body;
      const result = await domainService.searchDomain(req.user.userId, domain, {
        dbAndDnsOnly: true,
        forceDnsRefresh: true,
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

  /**
   * Explicitly scans real exposed accounts for an authenticated user's verified domain.
   */
  async scanDomainExposures(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required to scan domain exposures.');
      }

      const { domain } = req.body;
      const result = await domainService.scanVerifiedDomainExposures(req.user.userId, domain);

      const response: ApiResponse<typeof result> = {
        success: true,
        data: result,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async getDomainSearchHistory(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;

      const result = await domainService.getSearchHistory(req.user.userId, page, limit);

      const response: ApiResponse<typeof result> = {
        success: true,
        data: result,
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }

  async getDomainBypassStatus(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError(401, 'Authentication required.');
      }

      const bypassActive = isDomainVerificationBypassActive();
      const response: ApiResponse<DomainBypassStatusResponse> = {
        success: true,
        data: {
          bypassActive,
          environment: env.NODE_ENV,
          allowedFeatures: [
            'DNS posture analysis (MX, SPF, DMARC)',
            'Public Breach Catalog incident search',
            'Synthetic demo exposure records for test domains',
            'Domain search history tracking',
          ],
          notice: bypassActive
            ? 'Development testing mode is active. Domain ownership verification is skipped for permitted testing features. This domain is not officially verified.'
            : 'Domain ownership verification required via DNS TXT record.',
        },
      };

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  }
}

export const searchController = new SearchController();
