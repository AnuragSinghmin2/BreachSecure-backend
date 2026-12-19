import { Request, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { Types } from 'mongoose';
import { ApiKey, ALLOWED_API_KEY_SCOPES } from '../../models/ApiKey';
import { ApiUsageDaily } from '../../models/ApiUsageDaily';
import { writeAuditSafe, actorFromRequest, ipFromRequest } from '../../utils/audit';
import { escapeRegex, formatRelativeTime } from '../../utils/listQuery';

export async function listApiKeys(req: Request, res: Response): Promise<void> {
  const { q, status } = req.query as {
    q?: string;
    status?: string;
  };

  const filter: Record<string, any> = {};
  if (status && status !== 'all') {
    if (status === 'revoked') filter.revokedAt = { $ne: null };
    else if (status === 'active') filter.revokedAt = null;
  }
  if (q && q.trim()) {
    const rx = new RegExp(escapeRegex(q.trim()), 'i');
    filter.$or = [{ name: rx }, { prefix: rx }, { last4: rx }];
  }

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const [keysRaw, usage24hAgg] = await Promise.all([
    ApiKey.find(filter)
      .select('-hashedKey')
      .populate('owner', 'name email')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
    ApiUsageDaily.aggregate([
      { $match: { date: { $gte: since24h } } },
      { $group: { _id: '$apiKey', requests: { $sum: '$requestsCount' } } },
    ]),
  ]);

  const usageMap = new Map<string, number>();
  for (const row of usage24hAgg) {
    usageMap.set(String(row._id), Number(row.requests || 0));
  }

  const data = keysRaw.map((k: any) => {
    const isExpired = Boolean(k.expiresAt && new Date(k.expiresAt) < new Date());
    const derivedStatus = k.revokedAt ? 'revoked' : isExpired ? 'inactive' : 'active';
    return {
      id: String(k._id),
      name: k.name,
      keyPrefix: `${k.prefix}••••••••••••${k.last4}`,
      clientName: k.owner?.name || k.owner?.email || 'Platform User',
      environment: k.prefix?.startsWith('br_live_') ? 'production' : 'development',
      status: derivedStatus,
      scopes: k.scopes,
      requests24h: usageMap.get(String(k._id)) || 0,
      rateLimit: 'Plan-based',
      lastUsed: k.lastUsedAt ? formatRelativeTime(k.lastUsedAt) : 'Never',
      createdOn: new Date(k.createdAt).toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric',
      }),
    };
  });

  res.json({
    data,
    meta: {
      page: 1,
      limit: data.length,
      total: data.length,
      totalPages: 1,
    },
  });
}

export async function getApiKeysSummary(_req: Request, res: Response): Promise<void> {
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  const monthPrefix = monthStart.toISOString().slice(0, 10);

  const [totalKeys, activeKeys, revokedKeys, usageAgg] = await Promise.all([
    ApiKey.countDocuments(),
    ApiKey.countDocuments({
      revokedAt: null,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    }),
    ApiKey.countDocuments({ revokedAt: { $ne: null } }),
    ApiUsageDaily.aggregate([
      { $match: { date: { $gte: monthPrefix } } },
      {
        $group: {
          _id: null,
          requests: { $sum: '$requestsCount' },
          errors: { $sum: '$errorCount' },
          rateLimits: { $sum: '$rateLimitedCount' },
        },
      },
    ]),
  ]);

  const stats = usageAgg[0] || { requests: 0, errors: 0, rateLimits: 0 };

  res.json({
    totalKeys,
    activeKeys,
    revokedKeys,
    requestsThisMonth: Number(stats.requests || 0).toLocaleString('en-US'),
    rateLimitHits: Number(stats.rateLimits || 0).toLocaleString('en-US'),
    errorsThisMonth: Number(stats.errors || 0),
    avgResponseTime: 'Plan-enforced',
    deltas: {
      totalKeys: `${revokedKeys} revoked`,
      activeKeys: `${totalKeys > 0 ? Math.round((activeKeys / totalKeys) * 100) : 0}% active`,
      requestsThisMonth: 'Current UTC month',
      rateLimitHits: 'HTTP 429 responses',
      errorsThisMonth: 'HTTP 4xx/5xx',
      avgResponseTime: 'Live DB',
    },
  });
}

const createAdminApiKeySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  ownerId: z.string().optional(),
  scopes: z.array(z.enum(['breaches:read', 'email:search', 'domain:lookup', 'passwords:check'])).min(1).optional(),
  expiresInDays: z.coerce.number().int().min(1).max(365).optional(),
});

export async function createApiKey(req: Request, res: Response): Promise<void> {
  const body = createAdminApiKeySchema.parse(req.body || {});
  const ownerId =
    body.ownerId && Types.ObjectId.isValid(body.ownerId)
      ? body.ownerId
      : req.user?.userId;

  if (!ownerId || !Types.ObjectId.isValid(ownerId)) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid owner user ID is required.' } });
    return;
  }

  const rawSecretToken = `br_live_${crypto.randomBytes(24).toString('hex')}`;
  const hashedKey = crypto.createHash('sha256').update(rawSecretToken).digest('hex');
  const prefix = rawSecretToken.slice(0, 12);
  const last4 = rawSecretToken.slice(-4);
  const expiresAt = body.expiresInDays
    ? new Date(Date.now() + body.expiresInDays * 24 * 60 * 60 * 1000)
    : null;

  const created = await ApiKey.create({
    owner: ownerId,
    name: body.name,
    prefix,
    last4,
    hashedKey,
    scopes: body.scopes || [ALLOWED_API_KEY_SCOPES[0]],
    expiresAt,
  });

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'api_key.created',
    resource: 'api_key',
    resourceId: String(created._id),
    ip: ipFromRequest(req),
    riskLevel: 'high',
    meta: { name: created.name, prefix: created.prefix, last4: created.last4, scopes: created.scopes },
  });

  res.status(201).json({
    success: true,
    data: {
      id: String(created._id),
      name: created.name,
      keyPrefix: `${created.prefix}••••••••••••${created.last4}`,
      status: 'active',
      scopes: created.scopes,
      requests24h: 0,
      lastUsed: 'Never',
      createdOn: new Date(created.createdAt).toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric',
      }),
    },
    rawSecretToken,
  });
}

export async function revokeApiKey(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid API key ID.' } });
    return;
  }

  const doc = await ApiKey.findByIdAndUpdate(
    id,
    { $set: { revokedAt: new Date() } },
    { new: true }
  ).select('-hashedKey');

  if (!doc) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API key not found.' } });
    return;
  }

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'api_key.revoked',
    resource: 'api_key',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'high',
    meta: { name: doc.name, prefix: doc.prefix, last4: doc.last4 },
  });

  res.json({ success: true, message: 'API key revoked.' });
}
