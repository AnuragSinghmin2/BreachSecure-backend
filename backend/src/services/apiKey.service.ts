import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  ApiKeyDailyUsagePoint,
  ApiKeyDto,
  ApiKeyListResponse,
  ApiKeyStatus,
  ApiKeyUsageResponse,
  CreateApiKeyInput,
  CreateApiKeyResponse,
} from '@breachradar/shared';
import { ApiKey, IApiKeyDocument } from '../models/ApiKey';
import { ApiUsageDaily } from '../models/ApiUsageDaily';
import { organizationService } from './organization.service';
import { entitlementsService } from './entitlements.service';
import {
  DEFAULT_API_DAILY_LIMIT,
  DEFAULT_API_KEY_LIMIT,
  DEFAULT_API_RPM_LIMIT,
  PLAN_LIMITS_CONFIG,
} from '../config/planLimits.config';
import { AppError } from '../middleware/error.middleware';

export interface ResolvedApiPlanLimits {
  maxKeys: number;
  dailyLimit: number;
  rpmLimit: number;
  planSlug: string;
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey, 'utf8').digest('hex');
}

export function generateApiKeyMaterials(): {
  plainTextKey: string;
  prefix: string;
  last4: string;
  hashedKey: string;
} {
  const plainTextKey = `br_live_${crypto.randomBytes(24).toString('hex')}`;
  return {
    plainTextKey,
    prefix: plainTextKey.slice(0, 16),
    last4: plainTextKey.slice(-4),
    hashedKey: hashApiKey(plainTextKey),
  };
}

export function formatUtcDateString(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

function getDateDaysAgoUtc(daysAgo: number): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return formatUtcDateString(d);
}

export function deriveApiKeyStatus(doc: Pick<IApiKeyDocument, 'revokedAt' | 'expiresAt'>): ApiKeyStatus {
  if (doc.revokedAt) return 'revoked';
  if (doc.expiresAt && new Date(doc.expiresAt).getTime() <= Date.now()) return 'expired';
  return 'active';
}

export class ApiKeyService {
  mapToDto(
    doc: IApiKeyDocument,
    stats?: { requestsToday?: number; requests30d?: number }
  ): ApiKeyDto {
    return {
      id: doc._id.toString(),
      owner: doc.owner.toString(),
      name: doc.name,
      prefix: doc.prefix,
      maskedKey: `${doc.prefix}••••${doc.last4}`,
      scopes: doc.scopes,
      status: deriveApiKeyStatus(doc),
      lastUsedAt: doc.lastUsedAt ? new Date(doc.lastUsedAt).toISOString() : null,
      revokedAt: doc.revokedAt ? new Date(doc.revokedAt).toISOString() : null,
      expiresAt: doc.expiresAt ? new Date(doc.expiresAt).toISOString() : null,
      requestsToday: stats?.requestsToday ?? 0,
      requests30d: stats?.requests30d ?? 0,
      createdAt: new Date(doc.createdAt).toISOString(),
      updatedAt: new Date(doc.updatedAt).toISOString(),
    };
  }

  async resolvePlanLimits(userId: string): Promise<ResolvedApiPlanLimits> {
    const resolved = await entitlementsService.resolveForUser(userId);
    return {
      maxKeys: resolved.limits.apiKeys,
      dailyLimit: resolved.limits.apiDailyLimit,
      rpmLimit: resolved.limits.apiRpmLimit,
      planSlug: resolved.planSlug,
    };
  }

  private async getOwnedKeyOrThrow(userId: string, keyId: string): Promise<IApiKeyDocument> {
    if (!mongoose.Types.ObjectId.isValid(keyId)) {
      throw new AppError(400, 'Invalid API key ID.');
    }
    const doc = await ApiKey.findOne({
      _id: new mongoose.Types.ObjectId(keyId),
      owner: new mongoose.Types.ObjectId(userId),
    });
    if (!doc) {
      throw new AppError(404, 'API key not found.');
    }
    return doc;
  }

  async createApiKey(userId: string, input: CreateApiKeyInput): Promise<CreateApiKeyResponse> {
    const ownerId = new mongoose.Types.ObjectId(userId);
    const [activeCount, limits] = await Promise.all([
      ApiKey.countDocuments({
        owner: ownerId,
        revokedAt: null,
        $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
      }),
      this.resolvePlanLimits(userId),
    ]);

    if (activeCount >= limits.maxKeys) {
      throw new AppError(
        403,
        `Active API key limit reached (${limits.maxKeys} for ${limits.planSlug} plan). Revoke an existing key or upgrade your plan.`
      );
    }

    const { plainTextKey, prefix, last4, hashedKey } = generateApiKeyMaterials();
    let expiresAt: Date | null = null;
    if (typeof input.expiresInDays === 'number' && input.expiresInDays > 0) {
      expiresAt = new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000);
    }

    const doc = await ApiKey.create({
      owner: ownerId,
      name: input.name.trim(),
      prefix,
      last4,
      hashedKey,
      scopes: input.scopes,
      lastUsedAt: null,
      revokedAt: null,
      expiresAt,
    });

    return {
      apiKey: this.mapToDto(doc, { requestsToday: 0, requests30d: 0 }),
      plainTextKey,
    };
  }

  async listApiKeys(userId: string, page = 1, limit = 100): Promise<ApiKeyListResponse> {
    const ownerId = new mongoose.Types.ObjectId(userId);
    const today = formatUtcDateString();
    const thirtyDaysAgo = getDateDaysAgoUtc(29);
    const safePage = Math.max(1, page);
    const safeLimit = Math.max(1, Math.min(100, limit));
    const skip = (safePage - 1) * safeLimit;

    let findQuery: any = ApiKey.find({ owner: ownerId }).sort({ createdAt: -1 });
    if (findQuery && typeof findQuery.skip === 'function' && typeof findQuery.limit === 'function') {
      findQuery = findQuery.skip(skip).limit(safeLimit);
    }

    const [rawDocs, limits, usageAgg] = await Promise.all([
      findQuery,
      this.resolvePlanLimits(userId),
      ApiUsageDaily.aggregate([
        { $match: { owner: ownerId, date: { $gte: thirtyDaysAgo } } },
        {
          $group: {
            _id: '$apiKey',
            requests30d: { $sum: '$requestsCount' },
            requestsToday: {
              $sum: { $cond: [{ $eq: ['$date', today] }, '$requestsCount', 0] },
            },
          },
        },
      ]).catch(() => []),
    ]);

    const docs = Array.isArray(rawDocs) ? rawDocs.slice(0, safeLimit) : [];
    const usageMap = new Map<string, { requestsToday: number; requests30d: number }>();
    for (const row of usageAgg as any[]) {
      if (row?._id) {
        usageMap.set(row._id.toString(), {
          requestsToday: row.requestsToday || 0,
          requests30d: row.requests30d || 0,
        });
      }
    }

    const keys = docs.map((d: any) => this.mapToDto(d, usageMap.get(d._id.toString())));
    const activeCount = keys.filter((k: any) => k.status === 'active').length;

    return {
      keys,
      total: keys.length,
      activeCount,
      limits,
    };
  }

  async rotateApiKey(userId: string, keyId: string): Promise<CreateApiKeyResponse> {
    const doc = await this.getOwnedKeyOrThrow(userId, keyId);
    if (doc.revokedAt) {
      throw new AppError(400, 'Cannot rotate a revoked API key. Create a new key instead.');
    }

    const { plainTextKey, prefix, last4, hashedKey } = generateApiKeyMaterials();
    doc.prefix = prefix;
    doc.last4 = last4;
    doc.hashedKey = hashedKey;
    await doc.save();

    const today = formatUtcDateString();
    const thirtyDaysAgo = getDateDaysAgoUtc(29);
    const usageAgg = await ApiUsageDaily.aggregate([
      { $match: { apiKey: doc._id, date: { $gte: thirtyDaysAgo } } },
      {
        $group: {
          _id: null,
          requests30d: { $sum: '$requestsCount' },
          requestsToday: {
            $sum: { $cond: [{ $eq: ['$date', today] }, '$requestsCount', 0] },
          },
        },
      },
    ]).catch(() => []);

    const stats = usageAgg[0] || { requestsToday: 0, requests30d: 0 };
    return {
      apiKey: this.mapToDto(doc, stats),
      plainTextKey,
    };
  }

  async revokeApiKey(userId: string, keyId: string): Promise<ApiKeyDto> {
    const doc = await this.getOwnedKeyOrThrow(userId, keyId);
    if (!doc.revokedAt) {
      doc.revokedAt = new Date();
      await doc.save();
    }
    return this.mapToDto(doc);
  }

  async getUsageStats(userId: string, days = 30): Promise<ApiKeyUsageResponse> {
    const safeDays = Math.max(1, Math.min(90, days));
    const ownerId = new mongoose.Types.ObjectId(userId);
    const today = formatUtcDateString();
    const startDate = getDateDaysAgoUtc(safeDays - 1);

    const [limits, keys, dailyRows] = await Promise.all([
      this.resolvePlanLimits(userId),
      ApiKey.find({ owner: ownerId }).sort({ createdAt: -1 }),
      ApiUsageDaily.find({ owner: ownerId, date: { $gte: startDate } }).sort({ date: 1 }),
    ]);

    // Build continuous UTC daily series for the requested window
    const byDate = new Map<string, ApiKeyDailyUsagePoint>();
    for (let i = safeDays - 1; i >= 0; i--) {
      const dateStr = getDateDaysAgoUtc(i);
      byDate.set(dateStr, {
        date: dateStr,
        requestsCount: 0,
        successCount: 0,
        errorCount: 0,
        rateLimitedCount: 0,
      });
    }

    const perKeyTotals = new Map<string, { today: number; total: number }>();
    let totalRequests = 0;
    let todayRequests = 0;
    let successRequests = 0;
    let errorRequests = 0;
    let rateLimitedRequests = 0;

    for (const row of dailyRows) {
      totalRequests += row.requestsCount || 0;
      successRequests += row.successCount || 0;
      errorRequests += row.errorCount || 0;
      rateLimitedRequests += row.rateLimitedCount || 0;
      if (row.date === today) {
        todayRequests += row.requestsCount || 0;
      }

      const point = byDate.get(row.date);
      if (point) {
        point.requestsCount += row.requestsCount || 0;
        point.successCount += row.successCount || 0;
        point.errorCount += row.errorCount || 0;
        point.rateLimitedCount += row.rateLimitedCount || 0;
      }

      const kId = row.apiKey.toString();
      const prev = perKeyTotals.get(kId) || { today: 0, total: 0 };
      prev.total += row.requestsCount || 0;
      if (row.date === today) {
        prev.today += row.requestsCount || 0;
      }
      perKeyTotals.set(kId, prev);
    }

    return {
      days: safeDays,
      totalRequests,
      todayRequests,
      successRequests,
      errorRequests,
      rateLimitedRequests,
      limits: {
        dailyLimit: limits.dailyLimit,
        rpmLimit: limits.rpmLimit,
        planSlug: limits.planSlug,
      },
      timeline: Array.from(byDate.values()),
      perKey: keys.map((k) => {
        const totals = perKeyTotals.get(k._id.toString()) || { today: 0, total: 0 };
        return {
          keyId: k._id.toString(),
          name: k.name,
          prefix: k.prefix,
          status: deriveApiKeyStatus(k),
          todayRequests: totals.today,
          totalRequests: totals.total,
          lastUsedAt: k.lastUsedAt ? new Date(k.lastUsedAt).toISOString() : null,
        };
      }),
    };
  }

  async getTodayRequestCountForKey(keyId: string): Promise<number> {
    const doc = await ApiUsageDaily.findOne({
      apiKey: new mongoose.Types.ObjectId(keyId),
      date: formatUtcDateString(),
    });
    return doc?.requestsCount || 0;
  }

  async getTodayRequestCountForOwner(ownerId: string): Promise<number> {
    const rows = await ApiUsageDaily.find({
      owner: new mongoose.Types.ObjectId(ownerId),
      date: formatUtcDateString(),
    });
    return rows.reduce((sum, r) => sum + (r.requestsCount || 0), 0);
  }

  /**
   * Atomically increments daily request count & updates lastUsedAt BEFORE route execution
   * so subsequent stats queries observe accurate metered counts immediately with zero race condition.
   */
  async incrementRequestUsage(
    keyId: string,
    ownerId: string,
    endpoint: string
  ): Promise<string> {
    const date = formatUtcDateString();
    const keyObj = new mongoose.Types.ObjectId(keyId);
    const ownerObj = new mongoose.Types.ObjectId(ownerId);

    await Promise.all([
      ApiKey.updateOne({ _id: keyObj }, { $set: { lastUsedAt: new Date() } }),
      ApiUsageDaily.findOneAndUpdate(
        { apiKey: keyObj, date },
        {
          $setOnInsert: { owner: ownerObj, apiKey: keyObj, date },
          $inc: { requestsCount: 1 },
          $set: { lastEndpoint: endpoint },
        },
        { upsert: true, new: true }
      ),
    ]);
    return date;
  }

  async recordResponseOutcome(
    keyId: string,
    date: string,
    statusCode: number
  ): Promise<void> {
    try {
      const keyObj = new mongoose.Types.ObjectId(keyId);
      const isSuccess = statusCode < 400;
      const isRateLimited = statusCode === 429;
      await ApiUsageDaily.updateOne(
        { apiKey: keyObj, date },
        {
          $inc: {
            successCount: isSuccess ? 1 : 0,
            errorCount: !isSuccess && !isRateLimited ? 1 : 0,
          },
          $set: { lastStatusCode: statusCode },
        }
      );
    } catch {
      // Non-fatal outcome counter update
    }
  }

  async recordRateLimitedHit(
    keyId: string,
    ownerId: string,
    endpoint: string
  ): Promise<void> {
    const date = formatUtcDateString();
    const keyObj = new mongoose.Types.ObjectId(keyId);
    const ownerObj = new mongoose.Types.ObjectId(ownerId);

    await Promise.all([
      ApiKey.updateOne({ _id: keyObj }, { $set: { lastUsedAt: new Date() } }),
      ApiUsageDaily.findOneAndUpdate(
        { apiKey: keyObj, date },
        {
          $setOnInsert: { owner: ownerObj, apiKey: keyObj, date },
          $inc: { requestsCount: 1, rateLimitedCount: 1 },
          $set: { lastEndpoint: endpoint, lastStatusCode: 429 },
        },
        { upsert: true, new: true }
      ),
    ]);
  }
}

export const apiKeyService = new ApiKeyService();
