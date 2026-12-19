import { Request, Response } from 'express';
import { z } from 'zod';
import { User } from '../../models/User';
import { Team } from '../../models/Team';
import { Invitation } from '../../models/Invitation';
import { parseListQuery, listDocuments, dateRangeFilter, escapeRegex } from '../../utils/listQuery';
import { writeAuditSafe, actorFromRequest, ipFromRequest } from '../../utils/audit';
import { maskEmail } from '../../utils/adminMasking';
import { FilterQuery } from 'mongoose';
import type { IUserDocument } from '../../models/User';

// ─── List users ──────────────────────────────────────────────────────────────

export async function listUsers(req: Request, res: Response): Promise<void> {
  const query = parseListQuery(req.query);

  const filter: FilterQuery<IUserDocument> = {
    ...dateRangeFilter(query.from, query.to),
  };

  if (query.status) filter.status = query.status;

  // Extra filters
  const role = req.query.role as string | undefined;
  if (role && ['user', 'admin', 'super_admin'].includes(role)) {
    filter.role = role;
  }

  const team = req.query.team as string | undefined;
  if (team) {
    const teamDoc = await Team.findById(team).select('members').lean();
    if (teamDoc && teamDoc.members?.length) {
      filter._id = { $in: teamDoc.members };
    } else {
      // team has no members — return empty
      res.json({ data: [], meta: { page: 1, limit: query.limit, total: 0, totalPages: 1 } });
      return;
    }
  }

  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [{ name: regex }, { email: regex }];
  }

  const result = await listDocuments(User, filter, query);
  const maskedData = result.data.map((u: any) => ({
    ...u,
    id: u.id || (u._id ? String(u._id) : undefined),
    email: maskEmail(u.email),
  }));
  res.json({ data: maskedData, meta: result.meta });
}

import { syncTeamsFromOrgs } from './teams.controller';

// ─── Get user counts (for KPI cards) ─────────────────────────────────────────

export async function getUsersSummary(_req: Request, res: Response): Promise<void> {
  await syncTeamsFromOrgs();
  const [
    totalUsers,
    activeUsers,
    totalTeams,
    adminCount,
    invitationsPending,
    deactivatedUsers,
  ] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ status: 'active' }),
    Team.countDocuments({ status: 'active' }),
    User.countDocuments({ role: { $in: ['admin', 'super_admin'] } }),
    Invitation.countDocuments({ status: 'pending' }),
    User.countDocuments({ status: 'suspended' }),
  ]);

  // Role distribution for donut chart
  const roleCounts = await User.aggregate([
    { $group: { _id: '$role', count: { $sum: 1 } } },
  ]);

  const roleDistribution: Record<string, number> = {};
  for (const r of roleCounts) {
    roleDistribution[r._id as string] = r.count as number;
  }

  res.json({
    data: {
      totalUsers,
      activeUsers,
      totalTeams,
      adminCount,
      invitationsPending,
      deactivatedUsers,
      roleDistribution,
    },
  });
}

// ─── Patch user (role / status) ──────────────────────────────────────────────

const patchUserSchema = z.object({
  role: z.enum(['user', 'admin', 'super_admin']).optional(),
  status: z.enum(['active', 'suspended', 'pending']).optional(),
});

export async function patchUser(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const body = patchUserSchema.parse(req.body);

  const user = await User.findById(id);
  if (!user) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found.' } });
    return;
  }

  // Prevent super_admin from deactivating themselves
  if (body.status === 'suspended' && user._id.toString() === req.user?.userId) {
    res.status(400).json({ error: { code: 'SELF_SUSPEND', message: 'You cannot suspend your own account.' } });
    return;
  }

  // Prevent removing the last super_admin
  if (body.role && body.role !== 'super_admin' && user.role === 'super_admin') {
    const saCount = await User.countDocuments({ role: 'super_admin' });
    if (saCount <= 1) {
      res.status(400).json({
        error: { code: 'LAST_SUPERADMIN', message: 'Cannot remove the last super_admin role.' },
      });
      return;
    }
  }

  const changes: Record<string, unknown> = {};
  if (body.role && body.role !== user.role) {
    changes.roleBefore = user.role;
    changes.roleAfter = body.role;
    user.role = body.role as typeof user.role;
  }
  if (body.status && body.status !== user.status) {
    changes.statusBefore = user.status;
    changes.statusAfter = body.status;
    user.status = body.status as typeof user.status;
  }

  await user.save();

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: body.role ? 'user.role_changed' : 'user.status_changed',
    resource: 'user',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: body.role ? 'high' : 'medium',
    meta: changes,
  });

  const serialized = user.toJSON() as Record<string, any>;
  res.json({
    data: {
      ...serialized,
      email: maskEmail(serialized.email),
    },
  });
}

