import crypto from 'crypto';
import { Types } from 'mongoose';
import {
  OrgMemberRole,
  TeamInvitationDto,
  TeamMemberDto,
  TeamOverviewDto,
} from '@breachradar/shared';
import { Organization } from '../models/Organization';
import { OrganizationMember } from '../models/OrganizationMember';
import { Invitation } from '../models/Invitation';
import { User } from '../models/User';
import { organizationService } from './organization.service';
import { entitlementsService } from './entitlements.service';
import { emailService } from './email.service';
import { AppError } from '../middleware/error.middleware';
import { writeAuditSafe } from '../utils/audit';
import { logger } from '../utils/logger';

const INVITE_TTL_DAYS = 7;

export function hashInviteToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export class TeamService {
  private async getActorOrgContext(userId: string) {
    const member = await OrganizationMember.findOne({
      userId: new Types.ObjectId(userId),
      status: 'active',
    }).exec();

    if (!member) {
      throw new AppError(404, 'Organization membership not found.');
    }

    const org = await Organization.findById(member.organizationId).exec();
    if (!org) {
      throw new AppError(404, 'Organization not found.');
    }

    return { org, actorMember: member };
  }

  private assertCanManageTeam(role: OrgMemberRole) {
    if (role !== 'owner' && role !== 'admin') {
      throw new AppError(403, 'Only organization owners and admins can manage team members and invitations.');
    }
  }

  async getOverview(userId: string): Promise<TeamOverviewDto> {
    const { org, actorMember } = await this.getActorOrgContext(userId);
    const entitlements = await entitlementsService.resolveForUser(userId);

    const [membersDocs, invitesDocs] = await Promise.all([
      OrganizationMember.find({ organizationId: org._id })
        .populate('userId', 'name email status')
        .sort({ createdAt: 1 })
        .exec(),
      Invitation.find({ organizationId: org._id })
        .populate('invitedBy', 'email name')
        .sort({ createdAt: -1 })
        .limit(50)
        .exec(),
    ]);

    const now = new Date();
    const members: TeamMemberDto[] = membersDocs.map((m: any) => {
      const u = m.userId || {};
      const uid = u._id ? u._id.toString() : m.userId?.toString?.() || '';
      return {
        id: m._id.toString(),
        userId: uid,
        name: u.name || 'Team Member',
        email: u.email || 'unknown@user',
        role: m.role,
        status: m.status,
        joinedAt: m.createdAt.toISOString(),
        isCurrentUser: uid === userId,
      };
    });

    const invitations: TeamInvitationDto[] = [];
    for (const inv of invitesDocs as any[]) {
      if (inv.status === 'pending' && inv.expiresAt < now) {
        inv.status = 'expired';
        await inv.save().catch(() => {});
      }
      invitations.push({
        id: inv._id.toString(),
        email: inv.email,
        role: inv.role as OrgMemberRole,
        status: inv.status,
        expiresAt: inv.expiresAt.toISOString(),
        createdAt: inv.createdAt.toISOString(),
        invitedByEmail: inv.invitedBy?.email,
      });
    }

    const activeSeatCount = members.filter((m) => m.status === 'active').length;
    const pendingInviteCount = invitations.filter((i) => i.status === 'pending').length;

    return {
      organization: org.toJSON() as any,
      currentUserRole: actorMember.role,
      seatLimit: entitlements.limits.teamSeats,
      activeSeatCount,
      pendingInviteCount,
      members,
      invitations,
    };
  }

  async inviteMember(
    actorUserId: string,
    email: string,
    role: 'admin' | 'member' | 'analyst',
    ip?: string
  ): Promise<{ invitation: TeamInvitationDto; devInviteToken?: string }> {
    const normalizedEmail = email.trim().toLowerCase();
    const { org, actorMember } = await this.getActorOrgContext(actorUserId);
    this.assertCanManageTeam(actorMember.role);

    if (role === 'admin' && actorMember.role !== 'owner') {
      throw new AppError(403, 'Only organization owners can invite admins.');
    }

    const existingUser = await User.findOne({ email: normalizedEmail }).exec();
    if (existingUser) {
      const existingMember = await OrganizationMember.findOne({
        organizationId: org._id,
        userId: existingUser._id,
        status: 'active',
      }).exec();
      if (existingMember) {
        throw new AppError(409, 'This user is already an active member of your organization.');
      }
    }

    const existingInvite = await Invitation.findOne({
      organizationId: org._id,
      email: normalizedEmail,
      status: 'pending',
      expiresAt: { $gt: new Date() },
    }).exec();
    if (existingInvite) {
      throw new AppError(409, 'A pending invitation for this email already exists.');
    }

    const [activeMembersCount, pendingInvitesCount] = await Promise.all([
      OrganizationMember.countDocuments({ organizationId: org._id, status: 'active' }),
      Invitation.countDocuments({
        organizationId: org._id,
        status: 'pending',
        expiresAt: { $gt: new Date() },
      }),
    ]);

    await entitlementsService.assertWithinLimit(
      actorUserId,
      'teamSeats',
      activeMembersCount + pendingInvitesCount
    );

    const rawToken = crypto.randomBytes(24).toString('hex');
    const hashedToken = hashInviteToken(rawToken);
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);

    const inviter = await User.findById(actorUserId).exec();
    const invitation = await Invitation.create({
      email: normalizedEmail,
      role,
      organizationId: org._id,
      invitedBy: new Types.ObjectId(actorUserId),
      token: hashedToken,
      status: 'pending',
      expiresAt,
    });

    emailService
      .sendTeamInvitationEmail(
        normalizedEmail,
        org.name,
        inviter?.name || inviter?.email || 'Organization Admin',
        role,
        rawToken
      )
      .catch((err) => {
        logger.warn(`[Team] Failed sending invite email: ${err instanceof Error ? err.message : err}`);
      });

    await writeAuditSafe({
      actor: { id: actorUserId, email: inviter?.email, role: actorMember.role },
      action: 'team.invitation_created',
      resource: 'invitation',
      resourceId: invitation._id.toString(),
      ip,
      riskLevel: 'low',
      meta: { organizationId: org._id.toString(), invitedEmail: normalizedEmail, role },
    });

    return {
      invitation: {
        id: invitation._id.toString(),
        email: invitation.email,
        role: invitation.role as OrgMemberRole,
        status: invitation.status,
        expiresAt: invitation.expiresAt.toISOString(),
        createdAt: invitation.createdAt.toISOString(),
        invitedByEmail: inviter?.email,
      },
      ...(process.env.NODE_ENV !== 'production' ? { devInviteToken: rawToken } : {}),
    };
  }

  async acceptInvitation(userId: string, rawToken: string, ip?: string): Promise<TeamOverviewDto> {
    const user = await User.findById(userId).exec();
    if (!user) {
      throw new AppError(404, 'User not found.');
    }

    const tokenHash = hashInviteToken(rawToken.trim());
    const invitation = await Invitation.findOne({
      token: { $in: [tokenHash, rawToken.trim()] },
    }).exec();

    if (!invitation || !invitation.organizationId) {
      throw new AppError(404, 'Invitation not found.');
    }

    if (invitation.status !== 'pending') {
      throw new AppError(400, `Invitation has already been ${invitation.status}.`);
    }

    if (invitation.expiresAt <= new Date()) {
      invitation.status = 'expired';
      await invitation.save();
      throw new AppError(410, 'Invitation has expired.');
    }

    if (invitation.email.toLowerCase() !== user.email.toLowerCase()) {
      throw new AppError(403, 'This invitation was issued for a different email address.');
    }

    const targetOrg = await Organization.findById(invitation.organizationId).exec();
    if (!targetOrg) {
      throw new AppError(404, 'Target organization no longer exists.');
    }

    const activeSeatCount = await OrganizationMember.countDocuments({
      organizationId: targetOrg._id,
      status: 'active',
    });

    // Enforce seat limit of target organization owner
    await entitlementsService.assertWithinLimit(targetOrg.ownerId.toString(), 'teamSeats', activeSeatCount);

    // Detach sole empty personal organization if user is switching into a shared organization
    const existingPersonalMemberships = await OrganizationMember.find({
      userId: user._id,
      organizationId: { $ne: targetOrg._id },
    }).exec();

    for (const oldMem of existingPersonalMemberships) {
      const siblingCount = await OrganizationMember.countDocuments({
        organizationId: oldMem.organizationId,
        userId: { $ne: user._id },
      });
      if (siblingCount === 0 && oldMem.role === 'owner') {
        await OrganizationMember.deleteOne({ _id: oldMem._id });
      }
    }

    await OrganizationMember.findOneAndUpdate(
      { organizationId: targetOrg._id, userId: user._id },
      {
        $set: {
          role: (['admin', 'member', 'analyst'].includes(invitation.role)
            ? invitation.role
            : 'member') as OrgMemberRole,
          status: 'active',
        },
      },
      { upsert: true, new: true }
    );

    invitation.status = 'accepted';
    invitation.acceptedAt = new Date();
    await invitation.save();

    await writeAuditSafe({
      actor: { id: user._id.toString(), email: user.email, role: user.role },
      action: 'team.invitation_accepted',
      resource: 'invitation',
      resourceId: invitation._id.toString(),
      ip,
      riskLevel: 'low',
      meta: { organizationId: targetOrg._id.toString(), role: invitation.role },
    });

    return this.getOverview(userId);
  }

  async revokeInvitation(actorUserId: string, invitationId: string, ip?: string): Promise<void> {
    if (!Types.ObjectId.isValid(invitationId)) {
      throw new AppError(400, 'Invalid invitation ID.');
    }

    const { org, actorMember } = await this.getActorOrgContext(actorUserId);
    this.assertCanManageTeam(actorMember.role);

    const invitation = await Invitation.findOne({
      _id: new Types.ObjectId(invitationId),
      organizationId: org._id,
    }).exec();

    if (!invitation) {
      throw new AppError(404, 'Invitation not found.');
    }

    if (invitation.status !== 'pending') {
      throw new AppError(400, 'Only pending invitations can be revoked.');
    }

    invitation.status = 'revoked';
    await invitation.save();

    await writeAuditSafe({
      actor: { id: actorUserId, role: actorMember.role },
      action: 'team.invitation_revoked',
      resource: 'invitation',
      resourceId: invitationId,
      ip,
      riskLevel: 'medium',
      meta: { organizationId: org._id.toString(), email: invitation.email },
    });
  }

  async updateMemberRole(
    actorUserId: string,
    memberId: string,
    nextRole: 'admin' | 'member' | 'analyst',
    ip?: string
  ): Promise<TeamMemberDto> {
    if (!Types.ObjectId.isValid(memberId)) {
      throw new AppError(400, 'Invalid member ID.');
    }

    const { org, actorMember } = await this.getActorOrgContext(actorUserId);
    this.assertCanManageTeam(actorMember.role);

    const target = await OrganizationMember.findOne({
      _id: new Types.ObjectId(memberId),
      organizationId: org._id,
    })
      .populate('userId', 'name email')
      .exec();

    if (!target) {
      throw new AppError(404, 'Team member not found.');
    }

    if (target.role === 'owner') {
      throw new AppError(403, 'Organization owner role cannot be reassigned here.');
    }

    if (actorMember.role !== 'owner' && (nextRole === 'admin' || target.role === 'admin')) {
      throw new AppError(403, 'Only the organization owner can assign or modify admin roles.');
    }

    target.role = nextRole;
    await target.save();

    const u = target.userId as any;
    await writeAuditSafe({
      actor: { id: actorUserId, role: actorMember.role },
      action: 'team.member_role_updated',
      resource: 'organization_member',
      resourceId: memberId,
      ip,
      riskLevel: 'medium',
      meta: { organizationId: org._id.toString(), targetUserId: u?._id?.toString(), nextRole },
    });

    return {
      id: target._id.toString(),
      userId: u?._id?.toString() || '',
      name: u?.name || 'Team Member',
      email: u?.email || '',
      role: target.role,
      status: target.status,
      joinedAt: target.createdAt.toISOString(),
      isCurrentUser: u?._id?.toString() === actorUserId,
    };
  }

  async removeMember(actorUserId: string, memberId: string, ip?: string): Promise<void> {
    if (!Types.ObjectId.isValid(memberId)) {
      throw new AppError(400, 'Invalid member ID.');
    }

    const { org, actorMember } = await this.getActorOrgContext(actorUserId);
    this.assertCanManageTeam(actorMember.role);

    const target = await OrganizationMember.findOne({
      _id: new Types.ObjectId(memberId),
      organizationId: org._id,
    }).exec();

    if (!target) {
      throw new AppError(404, 'Team member not found.');
    }

    if (target.role === 'owner') {
      throw new AppError(403, 'Organization owner cannot be removed.');
    }

    if (target.userId.toString() === actorUserId) {
      throw new AppError(400, 'You cannot remove yourself via this action.');
    }

    if (actorMember.role !== 'owner' && target.role === 'admin') {
      throw new AppError(403, 'Only organization owners can remove admins.');
    }

    const removedUserId = target.userId.toString();
    await OrganizationMember.deleteOne({ _id: target._id });

    // Ensure removed user always falls back to their own personal organization
    const remainingOrg = await OrganizationMember.findOne({
      userId: new Types.ObjectId(removedUserId),
      status: 'active',
    }).exec();
    if (!remainingOrg) {
      const removedUser = await User.findById(removedUserId).exec();
      if (removedUser) {
        await organizationService.createOrganization(
          `${removedUser.name.split(' ')[0]}'s Organization`,
          removedUserId
        );
      }
    }

    await writeAuditSafe({
      actor: { id: actorUserId, role: actorMember.role },
      action: 'team.member_removed',
      resource: 'organization_member',
      resourceId: memberId,
      ip,
      riskLevel: 'medium',
      meta: { organizationId: org._id.toString(), removedUserId },
    });
  }
}

export const teamService = new TeamService();
