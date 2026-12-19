import { Request, Response, NextFunction } from 'express';
import { organizationService } from '../services/organization.service';
import { workspaceService } from '../services/workspace.service';

export class WorkspaceController {
  async getCurrentWorkspace(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, message: 'Unauthenticated' });
        return;
      }

      const org = await organizationService.getOrganizationForUser(req.user.userId);
      if (!org) {
        res.status(404).json({ success: false, message: 'No active organization found.' });
        return;
      }

      const workspace = await workspaceService.getDefaultWorkspaceForOrg(org._id.toString());
      if (!workspace) {
        res.status(404).json({ success: false, message: 'No active workspace found.' });
        return;
      }

      res.status(200).json({
        success: true,
        data: workspace,
      });
    } catch (error) {
      next(error);
    }
  }
}

export const workspaceController = new WorkspaceController();
