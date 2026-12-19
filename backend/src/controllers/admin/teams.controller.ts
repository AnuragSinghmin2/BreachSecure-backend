import { Request, Response } from 'express';
import { z } from 'zod';
import { Team } from '../../models/Team';
import { Organization } from '../../models/Organization';
import { OrganizationMember } from '../../models/OrganizationMember';
import { parseListQuery, listDocuments, dateRangeFilter } from '../../utils/listQuery';
import { writeAuditSafe, actorFromRequest, ipFromRequest } from '../../utils/audit';
import { FilterQuery } from 'mongoose';
import type { ITeamDocument } from '../../models/Team';

export async function syncTeamsFromOrgs(): Promise<void> {
  const count = await Team.countDocuments();
  if (count > 0) return;

  const orgs = await Organization.find().lean();
  for (const org of orgs) {
    const members = await OrganizationMember.find({ organizationId: org._id }).select('userId').lean();
    const memberIds = members.map((m) => m.userId);
    await Team.create({
      name: org.name,
      description: `Primary team for ${org.name}`,
      organizationId: org._id,
      members: memberIds,
      status: 'active',
    });
  }
}

// ─── List teams ──────────────────────────────────────────────────────────────

export async function listTeams(req: Request, res: Response): Promise<void> {
  await syncTeamsFromOrgs();
  const query = parseListQuery(req.query);
  const filter: FilterQuery<ITeamDocument> = {
    ...dateRangeFilter(query.from, query.to),
  };

  if (query.status) filter.status = query.status;
  if (query.q) {
    filter.name = new RegExp(query.q, 'i');
  }

  const result = await listDocuments(Team, filter, query);
  res.json(result);
}

// ─── Create team ─────────────────────────────────────────────────────────────

const createTeamSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
  organizationId: z.string().optional(),
  members: z.array(z.string()).optional(),
});

export async function createTeam(req: Request, res: Response): Promise<void> {
  const body = createTeamSchema.parse(req.body);
  const team = await Team.create(body);

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'team.created',
    resource: 'team',
    resourceId: team._id.toString(),
    ip: ipFromRequest(req),
    riskLevel: 'low',
    meta: { name: body.name },
  });

  res.status(201).json({ data: team.toJSON() });
}

// ─── Patch team ──────────────────────────────────────────────────────────────

const patchTeamSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  members: z.array(z.string()).optional(),
  status: z.enum(['active', 'archived']).optional(),
});

export async function patchTeam(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const body = patchTeamSchema.parse(req.body);

  const team = await Team.findByIdAndUpdate(id, body, { new: true, runValidators: true });
  if (!team) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Team not found.' } });
    return;
  }

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'team.updated',
    resource: 'team',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'low',
    meta: body,
  });

  res.json({ data: team.toJSON() });
}

// ─── Delete team ─────────────────────────────────────────────────────────────

export async function deleteTeam(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const team = await Team.findByIdAndDelete(id);
  if (!team) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Team not found.' } });
    return;
  }

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'team.deleted',
    resource: 'team',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'medium',
    meta: { name: team.name },
  });

  res.json({ data: { id } });
}

