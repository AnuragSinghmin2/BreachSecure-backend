import { Request, Response } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { Invitation } from '../../models/Invitation';
import { User } from '../../models/User';
import { parseListQuery, listDocuments, dateRangeFilter, escapeRegex } from '../../utils/listQuery';
import { writeAuditSafe, actorFromRequest, ipFromRequest } from '../../utils/audit';
import { maskEmail } from '../../utils/adminMasking';
import { FilterQuery } from 'mongoose';
import type { IInvitationDocument } from '../../models/Invitation';

function serializeAdminInvitation(inv: any) {
  const plain = typeof inv?.toJSON === 'function' ? inv.toJSON() : { ...inv };
  return {
    ...plain,
    id: plain.id || (plain._id ? String(plain._id) : undefined),
    email: maskEmail(plain.email),
  };
}

// ─── List invitations ────────────────────────────────────────────────────────

export async function listInvitations(req: Request, res: Response): Promise<void> {
  const query = parseListQuery(req.query);
  const filter: FilterQuery<IInvitationDocument> = {
    ...dateRangeFilter(query.from, query.to),
  };

  if (query.status) filter.status = query.status;
  if (query.q) {
    filter.email = new RegExp(escapeRegex(query.q), 'i');
  }

  const result = await listDocuments(Invitation, filter, query);
  res.json({
    data: result.data.map(serializeAdminInvitation),
    meta: result.meta,
  });
}

// ─── Create invitation ──────────────────────────────────────────────────────

const createInvitationSchema = z.object({
  email: z.string().email().trim().toLowerCase(),
  role: z.enum(['user', 'admin', 'super_admin']).default('user'),
  teamId: z.string().optional(),
});

export async function createInvitation(req: Request, res: Response): Promise<void> {
  const body = createInvitationSchema.parse(req.body);

  if ((body.role === 'admin' || body.role === 'super_admin') && req.user?.role !== 'super_admin') {
    res.status(403).json({
      error: {
        code: 'FORBIDDEN',
        message: 'Only super_admin can invite admin or super_admin users.',
      },
    });
    return;
  }

  // Check if user already exists
  const existingUser = await User.findOne({ email: body.email });
  if (existingUser) {
    res.status(409).json({ error: { code: 'ALREADY_EXISTS', message: 'A user with this email already exists.' } });
    return;
  }

  // Check if there's already a pending invitation for this email
  const existingInvite = await Invitation.findOne({ email: body.email, status: 'pending' });
  if (existingInvite) {
    res.status(409).json({ error: { code: 'ALREADY_INVITED', message: 'A pending invitation for this email already exists.' } });
    return;
  }

  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7); // 7-day expiry

  const invitation = await Invitation.create({
    email: body.email,
    role: body.role,
    teamId: body.teamId || undefined,
    invitedBy: req.user!.userId,
    token,
    status: 'pending',
    expiresAt,
  });

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'invitation.created',
    resource: 'invitation',
    resourceId: invitation._id.toString(),
    ip: ipFromRequest(req),
    riskLevel: 'low',
    meta: { email: maskEmail(body.email), role: body.role },
  });

  // In production, send email with invite link here
  // emailService.sendInvite(body.email, token);

  res.status(201).json({ data: serializeAdminInvitation(invitation) });
}

// ─── Resend invitation ───────────────────────────────────────────────────────

export async function resendInvitation(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const invitation = await Invitation.findById(id);

  if (!invitation) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Invitation not found.' } });
    return;
  }

  if (invitation.status !== 'pending') {
    res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'Can only resend pending invitations.' } });
    return;
  }

  // Regenerate token & extend expiry
  invitation.token = crypto.randomBytes(32).toString('hex');
  invitation.expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await invitation.save();

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'invitation.resent',
    resource: 'invitation',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'low',
    meta: { email: maskEmail(invitation.email) },
  });

  res.json({ data: serializeAdminInvitation(invitation) });
}

// ─── Revoke invitation ───────────────────────────────────────────────────────

export async function revokeInvitation(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const invitation = await Invitation.findById(id);

  if (!invitation) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Invitation not found.' } });
    return;
  }

  if (invitation.status !== 'pending') {
    res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'Can only revoke pending invitations.' } });
    return;
  }

  invitation.status = 'revoked';
  await invitation.save();

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'invitation.revoked',
    resource: 'invitation',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'medium',
    meta: { email: maskEmail(invitation.email) },
  });

  res.json({ data: serializeAdminInvitation(invitation) });
}

