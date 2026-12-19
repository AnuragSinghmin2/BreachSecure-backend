import { Request, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { Types } from 'mongoose';
import { ApiKey, ApiKeyEnvironment } from '../../models/ApiKey';
import { ApiUsageDaily } from '../../models/ApiUsageDaily';
import { User } from '../../models/User';
import { AuditLog } from '../../models/AuditLog';
import { PlatformSetting } from '../../models/PlatformSetting';
import { SubscriptionPlan } from '../../models/SubscriptionPlan';
import {
  DEFAULT_API_DAILY_LIMIT,
  DEFAULT_API_RPM_LIMIT,
  PLAN_LIMITS_CONFIG,
} from '../../config/planLimits.config';
import { apiKeyService, hashApiKey, ResolvedApiPlanLimits } from '../../services/apiKey.service';
import { writeAuditSafe, actorFromRequest, ipFromRequest } from '../../utils/audit';
import { escapeRegex, formatRelativeTime } from '../../utils/listQuery';
import { maskEmail, maskIp } from '../../utils/adminMasking';

function utcDateStr(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

function utcDaysAgoStr(daysAgo: number): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return utcDateStr(d);
}

function inferEnvironment(doc: { environment?: string; prefix?: string }): ApiKeyEnvironment {
  if (doc.environment === 'production' || doc.environment === 'staging' || doc.environment === 'development') {
    return doc.environment;
  }
  if (doc.prefix?.startsWith('br_test_')) return 'development';
  if (doc.prefix?.startsWith('br_stg_')) return 'staging';
  return 'production';
}

function tokenPrefixForEnv(env: ApiKeyEnvironment): string {
  if (env === 'development') return 'br_test_';
  if (env === 'staging') return 'br_stg_';
  return 'br_live_';
}

function generateAdminKeyMaterials(env: ApiKeyEnvironment): {
  rawSecretToken: string;
  prefix: string;
  last4: string;
  hashedKey: string;
} {
  const rawSecretToken = `${tokenPrefixForEnv(env)}${crypto.randomBytes(24).toString('hex')}`;
  return {
    rawSecretToken,
    prefix: rawSecretToken.slice(0, 16),
    last4: rawSecretToken.slice(-4),
    hashedKey: hashApiKey(rawSecretToken),
  };
}

function serializeKey(
  k: any,
  usage: {
    requests24h: number;
    requests30d: number;
    errors30d: number;
    rateLimited30d: number;
    lastEndpoint: string | null;
    lastStatusCode: number | null;
  },
  ownerLimits: ResolvedApiPlanLimits
) {
  const now = Date.now();
  const isExpired = Boolean(k.expiresAt && new Date(k.expiresAt).getTime() <= now);
  const derivedStatus = k.revokedAt ? 'revoked' : isExpired ? 'expired' : 'active';
  const environment = inferEnvironment(k);
  const effectiveRpm =
    typeof k.rpmLimitOverride === 'number' && k.rpmLimitOverride > 0
      ? Math.min(ownerLimits.rpmLimit, k.rpmLimitOverride)
      : ownerLimits.rpmLimit;
  const effectiveDaily =
    typeof k.dailyLimitOverride === 'number' && k.dailyLimitOverride > 0
      ? Math.min(ownerLimits.dailyLimit, k.dailyLimitOverride)
      : ownerLimits.dailyLimit;

  const maskedKey = `${k.prefix}••••••••••••${k.last4}`;
  const ownerEmail = k.owner?.email ? maskEmail(k.owner.email) : undefined;

  return {
    id: String(k._id),
    name: k.name,
    keyPrefix: maskedKey,
    maskedKey,
    clientName: k.owner?.name || ownerEmail || 'Platform User',
    ownerEmail,
    ownerRole: k.owner?.role || 'user',
    planSlug: ownerLimits.planSlug,
    environment,
    status: derivedStatus,
    scopes: k.scopes || [],
    requests24h: usage.requests24h,
    requests30d: usage.requests30d,
    errors30d: usage.errors30d,
    rateLimited30d: usage.rateLimited30d,
    lastEndpoint: usage.lastEndpoint,
    lastStatusCode: usage.lastStatusCode,
    rpmLimit: effectiveRpm,
    dailyLimit: effectiveDaily,
    rpmLimitOverride: k.rpmLimitOverride ?? null,
    dailyLimitOverride: k.dailyLimitOverride ?? null,
    rateLimit: `${effectiveRpm.toLocaleString('en-US')} RPM / ${effectiveDaily.toLocaleString('en-US')} day`,
    lastUsed: k.lastUsedAt ? formatRelativeTime(k.lastUsedAt) : 'Never',
    lastUsedAt: k.lastUsedAt ? new Date(k.lastUsedAt).toISOString() : null,
    expiresAt: k.expiresAt ? new Date(k.expiresAt).toISOString() : null,
    revokedAt: k.revokedAt ? new Date(k.revokedAt).toISOString() : null,
    createdOn: new Date(k.createdAt).toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    }),
  };
}

const listApiKeysQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(['all', 'active', 'inactive', 'expired', 'revoked']).default('all'),
  environment: z.enum(['all', 'production', 'staging', 'development']).default('all'),
  scope: z
    .enum(['all', 'breaches:read', 'email:search', 'domain:lookup', 'passwords:check'])
    .default('all'),
  sortBy: z.enum(['createdAt', 'lastUsedAt', 'name']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export async function listApiKeys(req: Request, res: Response): Promise<void> {
  const parsed = listApiKeysQuerySchema.parse(req.query || {});
  const now = new Date();
  const andConditions: Record<string, any>[] = [];

  if (parsed.status === 'revoked') {
    andConditions.push({ revokedAt: { $ne: null } });
  } else if (parsed.status === 'expired' || parsed.status === 'inactive') {
    andConditions.push({ revokedAt: null, expiresAt: { $lte: now } });
  } else if (parsed.status === 'active') {
    andConditions.push({
      revokedAt: null,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    });
  }

  if (parsed.environment === 'production') {
    andConditions.push({
      $or: [
        { environment: 'production' },
        { environment: { $exists: false }, prefix: { $regex: /^br_live_/ } },
      ],
    });
  } else if (parsed.environment === 'staging') {
    andConditions.push({
      $or: [
        { environment: 'staging' },
        { environment: { $exists: false }, prefix: { $regex: /^br_stg_/ } },
      ],
    });
  } else if (parsed.environment === 'development') {
    andConditions.push({
      $or: [
        { environment: 'development' },
        { environment: { $exists: false }, prefix: { $regex: /^br_test_/ } },
      ],
    });
  }

  if (parsed.scope !== 'all') {
    andConditions.push({ scopes: parsed.scope });
  }

  if (parsed.q) {
    const rx = new RegExp(escapeRegex(parsed.q), 'i');
    const matchingUsers = await User.find({ $or: [{ name: rx }, { email: rx }] })
      .select('_id')
      .limit(100)
      .lean();
    const userIds = matchingUsers.map((u: any) => u._id);

    const orClauses: Record<string, any>[] = [
      { name: rx },
      { prefix: rx },
      { last4: rx },
      { scopes: rx },
    ];
    if (userIds.length > 0) {
      orClauses.push({ owner: { $in: userIds } });
    }
    andConditions.push({ $or: orClauses });
  }

  const filter: Record<string, any> = andConditions.length > 0 ? { $and: andConditions } : {};
  const skip = (parsed.page - 1) * parsed.limit;
  const sortField = parsed.sortBy;
  const sortDir = parsed.sortOrder === 'asc' ? 1 : -1;

  const [keysRaw, total] = await Promise.all([
    ApiKey.find(filter)
      .select('-hashedKey')
      .populate('owner', 'name email role')
      .sort({ [sortField]: sortDir, _id: -1 })
      .skip(skip)
      .limit(parsed.limit)
      .lean(),
    ApiKey.countDocuments(filter),
  ]);

  const keyIds = keysRaw
    .map((k: any) => k._id)
    .filter((id: any) => Boolean(id));

  const since24h = utcDaysAgoStr(1);
  const since30d = utcDaysAgoStr(29);

  const usageAgg =
    keyIds.length > 0
      ? await ApiUsageDaily.aggregate([
          { $match: { apiKey: { $in: keyIds }, date: { $gte: since30d } } },
          { $sort: { date: 1, updatedAt: 1 } },
          {
            $group: {
              _id: '$apiKey',
              requests30d: { $sum: '$requestsCount' },
              errors30d: { $sum: '$errorCount' },
              rateLimited30d: { $sum: '$rateLimitedCount' },
              requests24h: {
                $sum: { $cond: [{ $gte: ['$date', since24h] }, '$requestsCount', 0] },
              },
              lastEndpoint: { $last: '$lastEndpoint' },
              lastStatusCode: { $last: '$lastStatusCode' },
            },
          },
        ])
      : [];

  const usageMap = new Map<
    string,
    {
      requests24h: number;
      requests30d: number;
      errors30d: number;
      rateLimited30d: number;
      lastEndpoint: string | null;
      lastStatusCode: number | null;
    }
  >();
  for (const row of usageAgg as any[]) {
    usageMap.set(String(row._id), {
      requests24h: Number(row.requests24h || 0),
      requests30d: Number(row.requests30d || 0),
      errors30d: Number(row.errors30d || 0),
      rateLimited30d: Number(row.rateLimited30d || 0),
      lastEndpoint: row.lastEndpoint || null,
      lastStatusCode: typeof row.lastStatusCode === 'number' ? row.lastStatusCode : null,
    });
  }

  // Resolve plan limits once per distinct owner ObjectId
  const defaultLimits: ResolvedApiPlanLimits = {
    maxKeys: 2,
    dailyLimit: DEFAULT_API_DAILY_LIMIT,
    rpmLimit: DEFAULT_API_RPM_LIMIT,
    planSlug: 'free',
  };
  const ownerLimitsMap = new Map<string, ResolvedApiPlanLimits>();
  const ownerIds = Array.from(
    new Set(
      keysRaw
        .map((k: any) =>
          k.owner?._id
            ? String(k.owner._id)
            : typeof k.owner === 'string' || k.owner instanceof Types.ObjectId
            ? String(k.owner)
            : ''
        )
        .filter((id) => Types.ObjectId.isValid(id))
    )
  );
  await Promise.all(
    ownerIds.map(async (ownerId) => {
      const limits = await apiKeyService.resolvePlanLimits(ownerId);
      ownerLimitsMap.set(ownerId, limits);
    })
  );

  const data = keysRaw.map((k: any) => {
    const ownerId = k.owner?._id
      ? String(k.owner._id)
      : typeof k.owner === 'string' || k.owner instanceof Types.ObjectId
      ? String(k.owner)
      : '';
    const limits = ownerLimitsMap.get(ownerId) || defaultLimits;
    const usage = usageMap.get(String(k._id)) || {
      requests24h: 0,
      requests30d: 0,
      errors30d: 0,
      rateLimited30d: 0,
      lastEndpoint: null,
      lastStatusCode: null,
    };
    return serializeKey(k, usage, limits);
  });

  const totalPages = Math.max(1, Math.ceil(total / parsed.limit));

  res.json({
    data,
    meta: {
      page: parsed.page,
      limit: parsed.limit,
      total,
      totalPages,
    },
  });
}

const summaryQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(30),
});

export async function getApiKeysSummary(req: Request, res: Response): Promise<void> {
  const { days } = summaryQuerySchema.parse(req.query || {});
  const now = new Date();
  const curStart = utcDaysAgoStr(days - 1);
  const prevStart = utcDaysAgoStr(days * 2 - 1);

  const [
    totalKeys,
    activeKeys,
    revokedKeys,
    expiredKeys,
    dailyAgg,
    topKeysAgg,
    ownerKeysAgg,
    recentAuditRaw,
    settingsDoc,
    dbPlans,
  ] = await Promise.all([
    ApiKey.countDocuments(),
    ApiKey.countDocuments({
      revokedAt: null,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    }),
    ApiKey.countDocuments({ revokedAt: { $ne: null } }),
    ApiKey.countDocuments({ revokedAt: null, expiresAt: { $lte: now } }),
    ApiUsageDaily.aggregate([
      { $match: { date: { $gte: prevStart } } },
      {
        $group: {
          _id: '$date',
          requests: { $sum: '$requestsCount' },
          success: { $sum: '$successCount' },
          errors: { $sum: '$errorCount' },
          rateLimits: { $sum: '$rateLimitedCount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    ApiUsageDaily.aggregate([
      { $match: { date: { $gte: curStart } } },
      {
        $group: {
          _id: '$apiKey',
          requests: { $sum: '$requestsCount' },
          errors: { $sum: '$errorCount' },
          rateLimited: { $sum: '$rateLimitedCount' },
        },
      },
      { $sort: { requests: -1 } },
      { $limit: 5 },
    ]),
    ApiUsageDaily.aggregate([
      { $match: { date: { $gte: curStart } } },
      {
        $group: {
          _id: '$owner',
          requests: { $sum: '$requestsCount' },
          errors: { $sum: '$errorCount' },
          rateLimited: { $sum: '$rateLimitedCount' },
        },
      },
      { $sort: { requests: -1 } },
      { $limit: 20 },
    ]),
    AuditLog.find({ resource: 'api_key' })
      .sort({ createdAt: -1 })
      .limit(12)
      .lean(),
    PlatformSetting.findOne({ key: 'global_platform_settings' })
      .select('apiAccess security.ipAllowlist')
      .lean(),
    SubscriptionPlan.find().sort({ monthlyPrice: 1 }).lean(),
  ]);

  let curRequests = 0;
  let curSuccess = 0;
  let curErrors = 0;
  let curRateLimits = 0;
  let prevRequests = 0;

  const byDate = new Map<
    string,
    { requests: number; success: number; errors: number; rateLimited: number }
  >();

  for (const row of dailyAgg as any[]) {
    const dateStr = String(row._id);
    const reqs = Number(row.requests || 0);
    const succ = Number(row.success || 0);
    const errs = Number(row.errors || 0);
    const rls = Number(row.rateLimits || 0);

    if (dateStr >= curStart) {
      curRequests += reqs;
      curSuccess += succ;
      curErrors += errs;
      curRateLimits += rls;
      byDate.set(dateStr, { requests: reqs, success: succ, errors: errs, rateLimited: rls });
    } else {
      prevRequests += reqs;
    }
  }

  // Continuous timeline for the chart
  const timeline: Array<{
    date: string;
    label: string;
    requests: number;
    success: number;
    errors: number;
    rateLimited: number;
  }> = [];
  for (let i = days - 1; i >= 0; i--) {
    const dateStr = utcDaysAgoStr(i);
    const pt = byDate.get(dateStr) || { requests: 0, success: 0, errors: 0, rateLimited: 0 };
    const dt = new Date(`${dateStr}T00:00:00.000Z`);
    const label = dt.toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      timeZone: 'UTC',
    });
    timeline.push({ date: dateStr, label, ...pt });
  }

  const deltaPercent =
    prevRequests > 0 ? Math.round(((curRequests - prevRequests) / prevRequests) * 1000) / 10 : null;
  const successRate =
    curRequests > 0 ? Math.round((curSuccess / curRequests) * 1000) / 10 : null;

  // Hydrate top keys for donut breakdown
  const topKeyIds = (topKeysAgg as any[]).map((r) => r._id).filter(Boolean);
  const topKeyDocs =
    topKeyIds.length > 0
      ? await ApiKey.find({ _id: { $in: topKeyIds } })
          .select('name prefix last4 revokedAt expiresAt')
          .lean()
      : [];
  const topKeyDocMap = new Map<string, any>();
  for (const kd of topKeyDocs as any[]) {
    topKeyDocMap.set(String(kd._id), kd);
  }
  const keyBreakdown = (topKeysAgg as any[])
    .filter((r) => Number(r.requests || 0) > 0)
    .map((r) => {
      const kd = topKeyDocMap.get(String(r._id));
      return {
        id: String(r._id),
        name: kd?.name || 'Deleted Key',
        keyPrefix: kd ? `${kd.prefix}••••${kd.last4}` : '••••',
        requests: Number(r.requests || 0),
        errors: Number(r.errors || 0),
        rateLimited: Number(r.rateLimited || 0),
      };
    });

  // Hydrate owners / applications breakdown
  const ownerIdsFromKeys = await ApiKey.distinct('owner');
  const allOwnerIds = Array.from(
    new Set([...ownerIdsFromKeys.map(String), ...(ownerKeysAgg as any[]).map((o) => String(o._id))])
  ).filter((id) => Types.ObjectId.isValid(id));

  const [ownerUsers, ownerKeyCounts] = await Promise.all([
    allOwnerIds.length > 0
      ? User.find({ _id: { $in: allOwnerIds } })
          .select('name email role status')
          .lean()
      : Promise.resolve([]),
    allOwnerIds.length > 0
      ? ApiKey.aggregate([
          {
            $group: {
              _id: '$owner',
              totalKeys: { $sum: 1 },
              activeKeys: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ['$revokedAt', null] },
                        { $or: [{ $eq: ['$expiresAt', null] }, { $gt: ['$expiresAt', now] }] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ])
      : Promise.resolve([]),
  ]);

  const ownerUsageMap = new Map<string, { requests: number; errors: number; rateLimited: number }>();
  for (const r of ownerKeysAgg as any[]) {
    ownerUsageMap.set(String(r._id), {
      requests: Number(r.requests || 0),
      errors: Number(r.errors || 0),
      rateLimited: Number(r.rateLimited || 0),
    });
  }
  const ownerKeyCountMap = new Map<string, { totalKeys: number; activeKeys: number }>();
  for (const r of ownerKeyCounts as any[]) {
    ownerKeyCountMap.set(String(r._id), {
      totalKeys: Number(r.totalKeys || 0),
      activeKeys: Number(r.activeKeys || 0),
    });
  }

  const ownerBreakdown = await Promise.all(
    (ownerUsers as any[]).map(async (u) => {
      const uid = String(u._id);
      const limits = await apiKeyService.resolvePlanLimits(uid);
      const kc = ownerKeyCountMap.get(uid) || { totalKeys: 0, activeKeys: 0 };
      const usage = ownerUsageMap.get(uid) || { requests: 0, errors: 0, rateLimited: 0 };
      return {
        ownerId: uid,
        name: u.name,
        email: maskEmail(u.email),
        role: u.role,
        status: u.status,
        planSlug: limits.planSlug,
        maxKeys: limits.maxKeys,
        rpmLimit: limits.rpmLimit,
        dailyLimit: limits.dailyLimit,
        totalKeys: kc.totalKeys,
        activeKeys: kc.activeKeys,
        requests: usage.requests,
        errors: usage.errors,
        rateLimited: usage.rateLimited,
      };
    })
  );
  ownerBreakdown.sort((a, b) => b.requests - a.requests || b.activeKeys - a.activeKeys);

  const recentActivity = (recentAuditRaw as any[]).map((a) => ({
    id: String(a._id),
    action: a.action,
    targetKey: a.meta?.name ? `${a.meta.name} (${a.meta.prefix || ''}••••${a.meta.last4 || ''})` : a.resourceId || 'API Key',
    actorEmail: a.actor?.email ? maskEmail(a.actor.email) : 'System',
    ip: a.ip ? maskIp(a.ip) : 'N/A',
    riskLevel: a.riskLevel || 'medium',
    time: formatRelativeTime(a.createdAt),
    createdAt: a.createdAt,
  }));

  // Build real plan tiers (from SubscriptionPlan DB docs overlaid on PLAN_LIMITS_CONFIG defaults)
  const slugOrder = ['free', 'starter', 'professional', 'enterprise'];
  const dbPlanBySlug = new Map<string, any>();
  for (const p of dbPlans as any[]) {
    if (p.slug) dbPlanBySlug.set(String(p.slug).toLowerCase(), p);
  }
  const planTiers = slugOrder.map((slug) => {
    const cfg = PLAN_LIMITS_CONFIG[slug];
    const db = dbPlanBySlug.get(slug);
    return {
      slug,
      name: db?.name || slug.charAt(0).toUpperCase() + slug.slice(1),
      maxKeys: cfg.apiKeyLimit,
      rpmLimit: cfg.apiRpmLimit,
      dailyLimit: cfg.apiDailyLimit,
      monthlyPrice: typeof db?.monthlyPrice === 'number' ? db.monthlyPrice : null,
      isActive: db?.isActive ?? true,
    };
  });

  const policy = {
    apiAccessEnabled: (settingsDoc as any)?.apiAccess?.apiAccess ?? true,
    apiRateLimitMode: (settingsDoc as any)?.apiAccess?.apiRateLimit || 'Plan-based',
    apiKeyExpiryPolicy: (settingsDoc as any)?.apiAccess?.apiKeyExpiry || '365 Days',
    ipAllowlistEnabled: Boolean((settingsDoc as any)?.security?.ipAllowlist),
  };

  res.json({
    days,
    totalKeys,
    activeKeys,
    revokedKeys,
    expiredKeys,
    requestsCount: curRequests,
    requestsThisMonth: curRequests.toLocaleString('en-US'),
    rateLimitHits: curRateLimits.toLocaleString('en-US'),
    rateLimitHitsCount: curRateLimits,
    errorsThisMonth: curErrors,
    successRate,
    deltaPercent,
    avgResponseTime: successRate !== null ? `${successRate}%` : 'No traffic',
    timeline,
    keyBreakdown,
    ownerBreakdown,
    recentActivity,
    planTiers,
    policy,
    deltas: {
      totalKeys: `${revokedKeys} revoked · ${expiredKeys} expired`,
      activeKeys: `${totalKeys > 0 ? Math.round((activeKeys / totalKeys) * 100) : 0}% active`,
      requestsThisMonth:
        deltaPercent !== null
          ? `${deltaPercent >= 0 ? '+' : ''}${deltaPercent}% vs prior ${days}d`
          : `Last ${days} UTC days`,
      rateLimitHits: 'HTTP 429 responses',
      errorsThisMonth: 'HTTP 4xx/5xx responses',
      avgResponseTime: curRequests > 0 ? `${curSuccess.toLocaleString('en-US')} succeeded` : 'No API calls yet',
    },
  });
}

const createAdminApiKeySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  ownerId: z.string().trim().optional(),
  ownerEmail: z.string().trim().email().optional().or(z.literal('')),
  environment: z.enum(['production', 'staging', 'development']).default('production'),
  scopes: z
    .array(z.enum(['breaches:read', 'email:search', 'domain:lookup', 'passwords:check']))
    .min(1, 'Select at least one API scope')
    .default(['breaches:read']),
  expiresInDays: z.union([z.coerce.number().int().min(1).max(3650), z.null()]).optional(),
  rpmLimitOverride: z.union([z.coerce.number().int().min(1).max(10000), z.null()]).optional(),
  dailyLimitOverride: z.union([z.coerce.number().int().min(1).max(1000000), z.null()]).optional(),
});

export async function createApiKey(req: Request, res: Response): Promise<void> {
  const body = createAdminApiKeySchema.parse(req.body || {});
  let ownerId =
    body.ownerId && Types.ObjectId.isValid(body.ownerId)
      ? body.ownerId
      : req.user?.userId;

  if (body.ownerEmail) {
    const targetUser = await User.findOne({ email: body.ownerEmail.toLowerCase() })
      .select('_id')
      .lean();
    if (!targetUser) {
      res.status(404).json({
        error: { code: 'OWNER_NOT_FOUND', message: `No user found with email ${body.ownerEmail}.` },
      });
      return;
    }
    ownerId = String(targetUser._id);
  }

  if (!ownerId || !Types.ObjectId.isValid(ownerId)) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid owner user ID is required.' } });
    return;
  }

  const { rawSecretToken, prefix, last4, hashedKey } = generateAdminKeyMaterials(body.environment);
  const expiresAt =
    typeof body.expiresInDays === 'number' && body.expiresInDays > 0
      ? new Date(Date.now() + body.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

  const created = await ApiKey.create({
    owner: ownerId,
    name: body.name,
    prefix,
    last4,
    hashedKey,
    scopes: Array.from(new Set(body.scopes)),
    environment: body.environment,
    rpmLimitOverride: body.rpmLimitOverride ?? null,
    dailyLimitOverride: body.dailyLimitOverride ?? null,
    expiresAt,
  });

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'api_key.created',
    resource: 'api_key',
    resourceId: String(created._id),
    ip: ipFromRequest(req),
    riskLevel: 'high',
    meta: {
      name: created.name,
      prefix: created.prefix,
      last4: created.last4,
      environment: body.environment,
      scopes: created.scopes,
      rpmLimitOverride: body.rpmLimitOverride ?? null,
      dailyLimitOverride: body.dailyLimitOverride ?? null,
    },
  });

  const maskedKey = `${created.prefix}••••••••••••${created.last4}`;
  res.status(201).json({
    success: true,
    data: {
      id: String(created._id),
      name: created.name,
      keyPrefix: maskedKey,
      maskedKey,
      environment: body.environment,
      status: 'active',
      scopes: created.scopes,
      rpmLimitOverride: body.rpmLimitOverride ?? null,
      dailyLimitOverride: body.dailyLimitOverride ?? null,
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

const updateAdminApiKeySchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  scopes: z
    .array(z.enum(['breaches:read', 'email:search', 'domain:lookup', 'passwords:check']))
    .min(1)
    .optional(),
  rpmLimitOverride: z.union([z.coerce.number().int().min(1).max(10000), z.null()]).optional(),
  dailyLimitOverride: z.union([z.coerce.number().int().min(1).max(1000000), z.null()]).optional(),
});

export async function updateApiKey(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid API key ID.' } });
    return;
  }

  const body = updateAdminApiKeySchema.parse(req.body || {});
  const doc = await ApiKey.findById(id).select('-hashedKey');
  if (!doc) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API key not found.' } });
    return;
  }
  if (doc.revokedAt) {
    res.status(400).json({ error: { code: 'REVOKED', message: 'Cannot modify a revoked API key.' } });
    return;
  }

  if (body.name !== undefined) doc.name = body.name;
  if (body.scopes !== undefined) doc.scopes = Array.from(new Set(body.scopes));
  if (body.rpmLimitOverride !== undefined) doc.rpmLimitOverride = body.rpmLimitOverride;
  if (body.dailyLimitOverride !== undefined) doc.dailyLimitOverride = body.dailyLimitOverride;

  await doc.save();

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'api_key.updated',
    resource: 'api_key',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'medium',
    meta: {
      name: doc.name,
      scopes: doc.scopes,
      rpmLimitOverride: doc.rpmLimitOverride ?? null,
      dailyLimitOverride: doc.dailyLimitOverride ?? null,
    },
  });

  res.json({
    success: true,
    data: {
      id: String(doc._id),
      name: doc.name,
      scopes: doc.scopes,
      rpmLimitOverride: doc.rpmLimitOverride ?? null,
      dailyLimitOverride: doc.dailyLimitOverride ?? null,
    },
  });
}

export async function rotateApiKey(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid API key ID.' } });
    return;
  }

  const doc = await ApiKey.findById(id);
  if (!doc) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API key not found.' } });
    return;
  }
  if (doc.revokedAt) {
    res.status(400).json({
      error: { code: 'REVOKED', message: 'Cannot rotate a revoked API key. Generate a new key instead.' },
    });
    return;
  }

  const env = inferEnvironment(doc);
  const { rawSecretToken, prefix, last4, hashedKey } = generateAdminKeyMaterials(env);
  doc.prefix = prefix;
  doc.last4 = last4;
  doc.hashedKey = hashedKey;
  await doc.save();

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'api_key.rotated',
    resource: 'api_key',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'high',
    meta: { name: doc.name, prefix: doc.prefix, last4: doc.last4, environment: env },
  });

  const maskedKey = `${doc.prefix}••••••••••••${doc.last4}`;
  res.json({
    success: true,
    message: 'API key rotated. Copy the new secret now — the previous key is immediately invalid.',
    data: {
      id: String(doc._id),
      name: doc.name,
      keyPrefix: maskedKey,
      maskedKey,
      scopes: doc.scopes,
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
