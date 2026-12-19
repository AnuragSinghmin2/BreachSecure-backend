import { Request, Response, NextFunction } from 'express';
import { organizationService } from '../services/organization.service';

export class OrganizationController {
  async getCurrentOrganization(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, message: 'Unauthenticated' });
        return;
      }

      const org = await organizationService.getOrganizationForUser(req.user.userId);
      if (!org) {
        res.status(404).json({ success: false, message: 'No active organization found for user.' });
        return;
      }

      const subscription = await organizationService.getSubscriptionForOrg(org._id.toString());

      res.status(200).json({
        success: true,
        data: {
          organization: org,
          subscription,
        },
      });
    } catch (error) {
      next(error);
    }
  }
}

export const organizationController = new OrganizationController();
