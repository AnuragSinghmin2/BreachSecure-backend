import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { settingsService } from '../services/settings.service';
import { env } from '../config/env';

const cookieOptions = {
  httpOnly: true,
  secure: env.IS_PRODUCTION || env.COOKIE_SAMESITE === 'none',
  sameSite: env.COOKIE_SAMESITE,
  path: '/',
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
};

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  signupPersona: z.enum(['security_professional', 'business_owner', 'other']).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

export const updateNotificationPrefsSchema = z.object({
  notificationsEnabled: z.boolean().optional(),
  securityAdvisories: z.boolean().optional(),
  weeklyDigest: z.boolean().optional(),
  productUpdates: z.boolean().optional(),
  breachAlerts: z.boolean().optional(),
  scanCompleted: z.boolean().optional(),
  billingAlerts: z.boolean().optional(),
});

export const updatePrivacyPrefsSchema = z.object({
  shareUsageTelemetry: z.boolean().optional(),
  threatModelImprovements: z.boolean().optional(),
  personalizedAdvisories: z.boolean().optional(),
  emailHistoryRetentionDays: z.number().int().min(0).max(3650).optional(),
  domainHistoryRetentionDays: z.number().int().min(0).max(3650).optional(),
  reportRetentionDays: z.number().int().min(0).max(3650).optional(),
  activityRetentionDays: z.number().int().min(0).max(3650).optional(),
});

export const deleteAccountSchema = z.object({
  currentPassword: z.string().min(1, 'Password is required'),
  confirmationText: z.literal('DELETE', {
    errorMap: () => ({ message: 'Type DELETE to confirm permanent account deletion.' }),
  }),
});

export class SettingsController {
  async getOverview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const overview = await settingsService.getOverview(req.user!.userId, req.cookies?.refreshToken);
      res.status(200).json({ success: true, data: overview });
    } catch (error) {
      next(error);
    }
  }

  async updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await settingsService.updateProfile(req.user!.userId, req.body, req.ip);
      res.status(200).json({
        success: true,
        message: 'Profile updated successfully.',
        data: { user },
      });
    } catch (error) {
      next(error);
    }
  }

  async changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await settingsService.changePassword(
        req.user!.userId,
        req.body.currentPassword,
        req.body.newPassword,
        req.cookies?.refreshToken,
        req.ip
      );
      res.status(200).json({
        success: true,
        message: 'Password updated successfully.',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async updateNotificationPreferences(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await settingsService.updateNotificationPreferences(req.user!.userId, req.body, req.ip);
      res.status(200).json({
        success: true,
        message: 'Notification preferences saved.',
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  async updatePrivacyPreferences(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await settingsService.updatePrivacyPreferences(req.user!.userId, req.body, req.ip);
      res.status(200).json({
        success: true,
        message: 'Privacy preferences saved.',
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  async revokeSession(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await settingsService.revokeSession(req.user!.userId, req.params.id, req.ip);
      res.status(200).json({
        success: true,
        message: 'Session revoked successfully.',
      });
    } catch (error) {
      next(error);
    }
  }

  async revokeOtherSessions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await settingsService.revokeOtherSessions(
        req.user!.userId,
        req.cookies?.refreshToken,
        req.ip
      );
      res.status(200).json({
        success: true,
        message: 'Other active sessions have been signed out.',
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  async exportData(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const bundle = await settingsService.exportUserData(req.user!.userId, req.ip);
      const dateStamp = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="breachradar-export-${dateStamp}.json"`);
      res.status(200).send(JSON.stringify(bundle, null, 2));
    } catch (error) {
      next(error);
    }
  }

  async deleteAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await settingsService.deleteAccount(
        req.user!.userId,
        req.body.currentPassword,
        req.body.confirmationText,
        req.ip
      );
      res.clearCookie('accessToken', cookieOptions);
      res.clearCookie('refreshToken', cookieOptions);
      res.status(200).json({
        success: true,
        message: 'Account and associated records permanently deleted.',
      });
    } catch (error) {
      next(error);
    }
  }
}

export const settingsController = new SettingsController();
