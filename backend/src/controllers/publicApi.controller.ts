import { Request, Response, NextFunction } from 'express';
import { breachCatalogService } from '../services/breachCatalog.service';
import { emailSearchService } from '../services/emailSearch.service';
import { domainService } from '../services/domain.service';
import { passwordCheckerService } from '../services/passwordChecker.service';
import { apiKeyService } from '../services/apiKey.service';
import { AppError } from '../middleware/error.middleware';

export class PublicApiController {
  async listBreaches(req: Request, res: Response, next: NextFunction) {
    try {
      const q = req.query as any;
      const result = await breachCatalogService.getBreaches({
        search: q.search,
        source: q.source,
        industry: q.industry,
        dataClass: q.dataClass,
        year: q.year,
        yearFrom: q.yearFrom,
        yearTo: q.yearTo,
        minRecords: q.minRecords !== undefined ? Number(q.minRecords) : undefined,
        maxRecords: q.maxRecords !== undefined ? Number(q.maxRecords) : undefined,
        verified: q.verified,
        sensitive: q.sensitive,
        includeFabricated:
          q.includeFabricated !== undefined ? Boolean(q.includeFabricated) : undefined,
        includeSpamList:
          q.includeSpamList !== undefined ? Boolean(q.includeSpamList) : undefined,
        severity: q.severity,
        sortBy: q.sortBy,
        sortOrder: q.sortOrder,
        page: q.page ? Number(q.page) : 1,
        limit: q.limit ? Number(q.limit) : 10,
      });

      res.status(200).json({
        success: true,
        attribution: {
          haveIBeenPwned: { url: 'https://haveibeenpwned.com', license: 'CC BY 4.0' },
          xposedOrNot: { url: 'https://xposedornot.com' },
        },
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async getBreachStats(req: Request, res: Response, next: NextFunction) {
    try {
      const q = req.query as any;
      const stats = await breachCatalogService.getBreachStats({
        includeNoise: Boolean(q.includeNoise),
        includeFabricated: Boolean(q.includeFabricated),
        includeSpamList: Boolean(q.includeSpamList),
      });

      res.status(200).json({
        success: true,
        attribution: {
          haveIBeenPwned: { url: 'https://haveibeenpwned.com', license: 'CC BY 4.0' },
          xposedOrNot: { url: 'https://xposedornot.com' },
        },
        data: stats,
      });
    } catch (error) {
      next(error);
    }
  }

  async getBreachById(req: Request, res: Response, next: NextFunction) {
    try {
      const breach = await breachCatalogService.getBreachByName(req.params.id);
      if (!breach) {
        throw new AppError(404, `Breach "${req.params.id}" not found in catalog.`);
      }
      res.status(200).json({
        success: true,
        data: breach,
      });
    } catch (error) {
      next(error);
    }
  }

  async lookupEmail(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.apiKey) {
        throw new AppError(401, 'API key required.');
      }

      const { email, otp } = req.body;
      const result = await emailSearchService.searchEmail(
        {
          id: req.apiKey.ownerId,
          email: req.apiKey.ownerEmail,
          role: req.apiKey.ownerRole,
        },
        email,
        otp,
        false
      );

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async lookupDomain(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.apiKey) {
        throw new AppError(401, 'API key required.');
      }

      const { domain } = req.body;
      const result = await domainService.searchDomain(req.apiKey.ownerId, domain);

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async lookupPasswordRange(req: Request, res: Response, next: NextFunction) {
    try {
      const { prefix } = req.body;
      const result = await passwordCheckerService.lookupRange(prefix);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async getCurrentKeyUsage(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.apiKey) {
        throw new AppError(401, 'API key required.');
      }

      const fullUsage = await apiKeyService.getUsageStats(req.apiKey.ownerId, 30);
      const thisKey = fullUsage.perKey.find((k) => k.keyId === req.apiKey!.id);

      res.status(200).json({
        success: true,
        data: {
          keyId: req.apiKey.id,
          name: req.apiKey.name,
          prefix: req.apiKey.prefix,
          scopes: req.apiKey.scopes,
          limits: req.apiKey.limits,
          todayRequests: thisKey?.todayRequests ?? 0,
          total30dRequests: thisKey?.totalRequests ?? 0,
          lastUsedAt: thisKey?.lastUsedAt ?? null,
        },
      });
    } catch (error) {
      next(error);
    }
  }
}

export const publicApiController = new PublicApiController();
