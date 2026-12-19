import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { User } from '../../models/User';
import { AuditLog } from '../../models/AuditLog';
import { VerificationRequest } from '../../models/VerificationRequest';
import { LewUser } from '../../models/LewUser';
import { SupportTicket } from '../../models/SupportTicket';
import { Report } from '../../models/Report';
import { Invitation } from '../../models/Invitation';
import { actorFromRequest, ipFromRequest, writeAuditSafe } from '../../utils/audit';

const revealPiiSchema = z.object({
  resource: z.enum([
    'user',
    'audit_log',
    'verification_request',
    'lew_user',
    'support_ticket',
    'report',
    'invitation',
  ]),
  id: z.string().trim().min(1, 'Resource ID is required'),
});

export async function revealAdminPii(req: Request, res: Response): Promise<void> {
  const { resource, id } = revealPiiSchema.parse(req.body || {});
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid resource ID.' } });
    return;
  }

  const revealed: Record<string, string> = {};

  switch (resource) {
    case 'user': {
      const doc = await User.findById(id).select('email').lean();
      if (!doc) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found.' } });
        return;
      }
      revealed.email = doc.email || '';
      break;
    }
    case 'invitation': {
      const doc = await Invitation.findById(id).select('email').lean();
      if (!doc) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Invitation not found.' } });
        return;
      }
      revealed.email = doc.email || '';
      break;
    }
    case 'audit_log': {
      const doc = (await AuditLog.findById(id).select('actor.email ip').lean()) as any;
      if (!doc) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Audit log not found.' } });
        return;
      }
      revealed.email = doc.actor?.email || '';
      revealed.ipAddress = doc.ip || 'N/A';
      break;
    }
    case 'verification_request': {
      const doc = await VerificationRequest.findById(id).select('email idProofNumber').lean();
      if (!doc) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Verification request not found.' } });
        return;
      }
      revealed.email = doc.email || '';
      revealed.idProofNumber = doc.idProofNumber || '';
      break;
    }
    case 'lew_user': {
      const doc = await LewUser.findById(id).select('email idProofNumber').lean();
      if (!doc) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'LEW user not found.' } });
        return;
      }
      revealed.email = doc.email || '';
      revealed.idProofNumber = doc.idProofNumber || '';
      break;
    }
    case 'support_ticket': {
      const doc = await SupportTicket.findById(id).select('requesterEmail').lean();
      if (!doc) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Support ticket not found.' } });
        return;
      }
      revealed.requesterEmail = doc.requesterEmail || '';
      break;
    }
    case 'report': {
      const doc = (await Report.findById(id).populate('owner', 'email').lean()) as any;
      if (!doc) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Report not found.' } });
        return;
      }
      revealed.email = doc.owner?.email || '';
      break;
    }
  }

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'pii.revealed',
    resource,
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'high',
    meta: {
      fields: Object.keys(revealed),
    },
  });

  res.json({ data: revealed });
}
