import { Request, Response, NextFunction } from 'express';
import { passwordCheckerService } from '../services/passwordChecker.service';

export class ToolsController {
  /**
   * Proxies k-Anonymity SHA-1 hash prefix range query to Pwned Passwords API.
   * Expects ONLY a 5-character hex prefix. Full password or full hash never accepted.
   */
  async passwordRange(req: Request, res: Response, next: NextFunction): Promise<void> {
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

  /**
   * Saves lightweight password check metadata for the authenticated user.
   */
  async recordPasswordAudit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user?.userId) {
        res.status(401).json({ success: false, message: 'Authentication required' });
        return;
      }

      const { isPwned, breachCount, strengthScore, strengthLabel } = req.body;
      const record = await passwordCheckerService.recordAudit(req.user.userId, {
        isPwned,
        breachCount,
        strengthScore,
        strengthLabel,
      });

      res.status(201).json({
        success: true,
        message: 'Password audit metadata saved.',
        data: record,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Retrieves the authenticated user's recent password audit history.
   */
  async getPasswordHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user?.userId) {
        res.status(401).json({ success: false, message: 'Authentication required' });
        return;
      }

      const limit = parseInt((req.query.limit as string) || '10', 10);
      const records = await passwordCheckerService.getHistory(req.user.userId, limit);

      res.status(200).json({
        success: true,
        data: records,
      });
    } catch (error) {
      next(error);
    }
  }
}

export const toolsController = new ToolsController();
