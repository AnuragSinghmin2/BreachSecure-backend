import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { AuditLog } from '../../models/AuditLog';
import { User } from '../../models/User';
import { escapeRegex } from '../../utils/listQuery';
import { maskEmail, maskIp } from '../../utils/adminMasking';

function serializeAuditLog(log: any) {
  const rawEmail = log.actor?.email;
  return {
    id: String(log._id),
    timestamp: new Date(log.createdAt).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    createdAt: log.createdAt,
    user: {
      name: log.actor?.name || (rawEmail ? rawEmail.split('@')[0] : 'System'),
      role: log.actor?.role || 'system',
      email: rawEmail ? maskEmail(rawEmail) : 'System',
      avatarBg: 'bg-purple-600/20 text-purple-600 dark:text-purple-300 border border-purple-500/30',
    },
    action: log.action || 'event.logged',
    resourceType: log.resource || 'system',
    resourceTarget: log.resourceId || 'Platform',
    ipAddress: maskIp(log.ip),
    location: 'Recorded IP',
    locationFlag: '🌐',
    riskLevel: log.riskLevel || 'low',
    details: log.meta || {},
  };
}

export async function listAuditLogs(req: Request, res: Response): Promise<void> {
  const { q, action, resource, riskLevel, user, page = '1', limit = '50' } = req.query as Record<
    string,
    string | undefined
  >;

  const filter: Record<string, any> = {};

  if (action && action !== 'all') {
    filter.action = new RegExp(escapeRegex(action.trim()), 'i');
  }
  if (resource && resource !== 'all') {
    filter.resource = new RegExp(escapeRegex(resource.trim()), 'i');
  }
  if (riskLevel && riskLevel !== 'all') {
    filter.riskLevel = riskLevel.toLowerCase();
  }
  const andClauses: Record<string, any>[] = [];
  if (user && user !== 'all') {
    const uRx = new RegExp(escapeRegex(user.trim()), 'i');
    andClauses.push({ $or: [{ 'actor.email': uRx }, { 'actor.name': uRx }, { 'actor.id': uRx }] });
  }
  if (q && q.trim()) {
    const rx = new RegExp(escapeRegex(q.trim()), 'i');
    andClauses.push({
      $or: [
        { action: rx },
        { resource: rx },
        { resourceId: rx },
        { 'actor.email': rx },
        { 'actor.name': rx },
        { ip: rx },
      ],
    });
  }
  if (andClauses.length === 1) {
    Object.assign(filter, andClauses[0]);
  } else if (andClauses.length > 1) {
    filter.$and = andClauses;
  }

  const p = Math.max(1, parseInt(page, 10) || 1);
  const l = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));

  const [docs, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip((p - 1) * l)
      .limit(l)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  res.json({
    data: docs.map(serializeAuditLog),
    meta: {
      page: p,
      limit: l,
      total,
      totalPages: Math.max(1, Math.ceil(total / l) || 1),
    },
  });
}

export async function getAuditLogsSummary(_req: Request, res: Response): Promise<void> {
  const [
    totalEvents,
    activeUsers,
    failedAttempts,
    criticalEvents,
    highEvents,
    mediumEvents,
    lowEvents,
    apiEvents,
    dataChanges,
  ] = await Promise.all([
    AuditLog.countDocuments(),
    User.countDocuments({ status: 'active' }),
    AuditLog.countDocuments({ action: /fail|reject|denied|forbidden|error/i }),
    AuditLog.countDocuments({ riskLevel: 'critical' }),
    AuditLog.countDocuments({ riskLevel: 'high' }),
    AuditLog.countDocuments({ riskLevel: 'medium' }),
    AuditLog.countDocuments({ riskLevel: 'low' }),
    AuditLog.countDocuments({ resource: /api_key|api|integration/i }),
    AuditLog.countDocuments({ action: /update|change|create|delete|patch/i }),
  ]);

  res.json({
    totalEvents,
    activeUsers,
    failedAttempts,
    criticalEvents,
    apiEvents,
    dataChanges,
    deltas: {
      totalEvents: 'AuditLog collection',
      activeUsers: 'Active accounts',
      failedAttempts: 'Failed / rejected',
      criticalEvents: 'Risk = critical',
      apiEvents: 'API & integration actions',
      dataChanges: 'Create / update / delete',
    },
    riskSummary: {
      critical: criticalEvents,
      high: highEvents,
      medium: mediumEvents,
      low: lowEvents,
      info: 0,
    },
  });
}

export async function getAuditLogDetail(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid audit log ID.' } });
    return;
  }

  const doc = await AuditLog.findById(id).lean();
  if (!doc) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Audit event not found.' } });
    return;
  }

  res.json({ data: serializeAuditLog(doc) });
}
