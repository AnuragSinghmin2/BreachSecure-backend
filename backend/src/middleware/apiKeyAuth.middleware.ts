import { Request, Response, NextFunction } from 'express';
import { ApiKeyScope } from '@breachradar/shared';
import { ApiKey } from '../models/ApiKey';
import { User } from '../models/User';
import { apiKeyService, hashApiKey, ResolvedApiPlanLimits } from '../services/apiKey.service';
import { getRedisClient } from '../config/redis';

export interface AuthenticatedApiKeyContext {
  id: string;
  ownerId: string;
  ownerEmail: string;
  ownerRole: string;
  name: string;
  prefix: string;
  scopes: ApiKeyScope[];
  limits: ResolvedApiPlanLimits;
}

declare global {
  namespace Express {
    interface Request {
      apiKey?: AuthenticatedApiKeyContext;
    }
  }
}

// In-memory per-key sliding 60-second fallback when Redis is disconnected or running unit tests
const memoryRpmBuckets = new Map<string, { count: number; resetAtMs: number }>();

export function resetApiKeyMemoryRateLimiter(): void {
  memoryRpmBuckets.clear();
}

async function incrementKeyRpmWindow(
  keyId: string
): Promise<{ count: number; retryAfterSeconds: number; resetEpochSeconds: number }> {
  const now = Date.now();
  const minuteBucket = Math.floor(now / 60000);
  const resetAtMs = (minuteBucket + 1) * 60000;
  const resetEpochSeconds = Math.ceil(resetAtMs / 1000);
  const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - now) / 1000));

  try {
    const redis = getRedisClient();
    if (redis && redis.status === 'ready') {
      const redisKey = `breachradar:apirpm:${keyId}:${minuteBucket}`;
      const count = await redis.incr(redisKey);
      if (count === 1) {
        await redis.expire(redisKey, 65);
      }
      return { count, retryAfterSeconds, resetEpochSeconds };
    }
  } catch {
    // Fall back to in-memory counter if Redis is unavailable
  }

  const memKey = `${keyId}:${minuteBucket}`;
  const existing = memoryRpmBuckets.get(memKey);
  if (!existing || existing.resetAtMs <= now) {
    memoryRpmBuckets.set(memKey, { count: 1, resetAtMs });
    // Prune expired buckets opportunistically
    if (memoryRpmBuckets.size > 500) {
      for (const [k, v] of memoryRpmBuckets.entries()) {
        if (v.resetAtMs <= now) memoryRpmBuckets.delete(k);
      }
    }
    return { count: 1, retryAfterSeconds, resetEpochSeconds };
  }

  existing.count += 1;
  return { count: existing.count, retryAfterSeconds, resetEpochSeconds };
}

function extractApiKeyFromRequest(req: Request): string | null {
  const xApiKey = req.headers['x-api-key'];
  if (typeof xApiKey === 'string' && xApiKey.trim()) {
    return xApiKey.trim();
  }
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token.startsWith('br_')) {
      return token;
    }
  }
  return null;
}

/**
 * Authenticates Public API requests via X-API-Key or Authorization: Bearer br_...
 * Enforces revocation/expiration, plan-based per-key RPM + daily quotas, and usage metering.
 */
export async function authenticateApiKey(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawKey = extractApiKeyFromRequest(req);
    if (!rawKey || !rawKey.startsWith('br_')) {
      res.status(401).json({
        success: false,
        message: 'API key required. Pass your key via X-API-Key or Authorization: Bearer <key>.',
      });
      return;
    }

    const hashedKey = hashApiKey(rawKey);
    const keyDoc = await ApiKey.findOne({ hashedKey });

    if (!keyDoc) {
      res.status(401).json({
        success: false,
        message: 'Invalid API key.',
      });
      return;
    }

    if (keyDoc.revokedAt) {
      res.status(401).json({
        success: false,
        message: 'API key has been revoked.',
      });
      return;
    }

    if (keyDoc.expiresAt && new Date(keyDoc.expiresAt).getTime() <= Date.now()) {
      res.status(401).json({
        success: false,
        message: 'API key has expired.',
      });
      return;
    }

    const ownerDoc = await User.findById(keyDoc.owner).select('email role status');
    if (!ownerDoc) {
      res.status(401).json({
        success: false,
        message: 'API key owner account no longer exists.',
      });
      return;
    }
    if ((ownerDoc as any).status === 'suspended') {
      res.status(403).json({
        success: false,
        message: 'API key owner account is suspended.',
      });
      return;
    }

    const keyId = keyDoc._id.toString();
    const ownerId = keyDoc.owner.toString();
    const endpoint = req.baseUrl + req.path;

    const [planLimits, todayKeyCount, rpmState] = await Promise.all([
      apiKeyService.resolvePlanLimits(ownerId),
      apiKeyService.getTodayRequestCountForKey(keyId),
      incrementKeyRpmWindow(keyId),
    ]);

    const limits: ResolvedApiPlanLimits = {
      ...planLimits,
      rpmLimit:
        typeof (keyDoc as any).rpmLimitOverride === 'number' && (keyDoc as any).rpmLimitOverride > 0
          ? Math.min(planLimits.rpmLimit, (keyDoc as any).rpmLimitOverride)
          : planLimits.rpmLimit,
      dailyLimit:
        typeof (keyDoc as any).dailyLimitOverride === 'number' && (keyDoc as any).dailyLimitOverride > 0
          ? Math.min(planLimits.dailyLimit, (keyDoc as any).dailyLimitOverride)
          : planLimits.dailyLimit,
    };

    const rpmRemaining = Math.max(0, limits.rpmLimit - rpmState.count);
    const dailyRemainingBefore = Math.max(0, limits.dailyLimit - todayKeyCount);

    res.setHeader('X-RateLimit-Limit', String(limits.rpmLimit));
    res.setHeader('X-RateLimit-Remaining', String(rpmRemaining));
    res.setHeader('X-RateLimit-Reset', String(rpmState.resetEpochSeconds));
    res.setHeader('X-RateLimit-Daily-Limit', String(limits.dailyLimit));
    res.setHeader(
      'X-RateLimit-Daily-Remaining',
      String(Math.max(0, dailyRemainingBefore - 1))
    );

    if (rpmState.count > limits.rpmLimit) {
      await apiKeyService.recordRateLimitedHit(keyId, ownerId, endpoint);
      res.setHeader('Retry-After', String(rpmState.retryAfterSeconds));
      res.status(429).json({
        success: false,
        error: 'rate_limit_exceeded',
        message: `Per-minute rate limit (${limits.rpmLimit} req/min for ${limits.planSlug} plan) exceeded. Retry in ${rpmState.retryAfterSeconds}s.`,
        retryAfterSeconds: rpmState.retryAfterSeconds,
      });
      return;
    }

    if (todayKeyCount >= limits.dailyLimit) {
      await apiKeyService.recordRateLimitedHit(keyId, ownerId, endpoint);
      res.setHeader('Retry-After', '3600');
      res.status(429).json({
        success: false,
        error: 'daily_quota_exceeded',
        message: `Daily API quota (${limits.dailyLimit} req/day for ${limits.planSlug} plan) reached.`,
      });
      return;
    }

    // Meter request synchronously before executing handler so subsequent checks immediately reflect +1 usage
    const usageDate = await apiKeyService.incrementRequestUsage(keyId, ownerId, endpoint);

    res.once('finish', () => {
      void apiKeyService.recordResponseOutcome(keyId, usageDate, res.statusCode || 200);
    });

    req.apiKey = {
      id: keyId,
      ownerId,
      ownerEmail: ownerDoc.email,
      ownerRole: ownerDoc.role || 'user',
      name: keyDoc.name,
      prefix: keyDoc.prefix,
      scopes: keyDoc.scopes,
      limits,
    };

    req.user = {
      userId: ownerId,
      email: ownerDoc.email,
      role: (ownerDoc.role as any) || 'user',
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireApiScope(requiredScope: ApiKeyScope) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.apiKey) {
      res.status(401).json({
        success: false,
        message: 'API key authentication required.',
      });
      return;
    }

    if (!req.apiKey.scopes.includes(requiredScope)) {
      res.status(403).json({
        success: false,
        message: `Insufficient API key scope. Required scope: ${requiredScope}`,
      });
      return;
    }

    next();
  };
}
