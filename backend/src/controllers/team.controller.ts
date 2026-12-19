import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { teamService } from '../services/team.service';

export const inviteMemberSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
  role: z.enum(['admin', 'member', 'analyst']).default('member'),
});

export const acceptInviteSchema = z.object({
  token: z.string().trim().min(10, 'Invitation token is required'),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(['admin', 'member', 'analyst']),
});

export class TeamController {
  async getOverview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await teamService.getOverview(req.user!.userId);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async inviteMember(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await teamService.inviteMember(
        req.user!.userId,
        req.body.email,
        req.body.role,
        req.ip
      );
      res.status(201).json({
        success: true,
        message: 'Team invitation sent.',
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  async acceptInvitation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await teamService.acceptInvitation(req.user!.userId, req.body.token, req.ip);
      res.status(200).json({
        success: true,
        message: 'Invitation accepted.',
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  async revokeInvitation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await teamService.revokeInvitation(req.user!.userId, req.params.id, req.ip);
      res.status(200).json({
        success: true,
        message: 'Invitation revoked.',
      });
    } catch (error) {
      next(error);
    }
  }

  async updateMemberRole(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const member = await teamService.updateMemberRole(
        req.user!.userId,
        req.params.id,
        req.body.role,
        req.ip
      );
      res.status(200).json({
        success: true,
        message: 'Team member role updated.',
        data: { member },
      });
    } catch (error) {
      next(error);
    }
  }

  async removeMember(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await teamService.removeMember(req.user!.userId, req.params.id, req.ip);
      res.status(200).json({
        success: true,
        message: 'Team member removed from organization.',
      });
    } catch (error) {
      next(error);
    }
  }
}

export const teamController = new TeamController();
