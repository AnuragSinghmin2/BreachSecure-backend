import axios from 'axios';
import { PasswordRangeResponse, PasswordRangeSuffix, PasswordAuditRecord } from '@breachradar/shared';
import { getRedisClient } from '../config/redis';
import { getBreachProvider } from '../providers';
import { PasswordAudit } from '../models/PasswordAudit';
import { logger } from '../utils/logger';

// In-memory fallback cache (used when Redis is not available)
const inMemoryCache = new Map<string, { data: PasswordRangeResponse; expiresAt: number }>();
const CACHE_TTL_SECONDS = 900; // 15 minutes

export class PasswordCheckerService {
  private readonly baseUrl = 'https://api.pwnedpasswords.com/range';

  /**
   * Queries the Pwned Passwords range endpoint for hash suffixes matching the 5-character SHA-1 prefix.
   * Utilizes Redis or in-memory caching to minimize outbound latency and external network requests.
   */
  async lookupRange(prefix: string): Promise<PasswordRangeResponse> {
    const cleanPrefix = prefix.trim().toUpperCase();
    const cacheKey = `pwd:range:${cleanPrefix}`;

    // 1. Check Redis cache
    const redis = getRedisClient();
    if (redis) {
      try {
        const cached = await redis.get(cacheKey);
        if (cached) {
          logger.debug(`[PasswordChecker] Cache hit (Redis) for prefix: ${cleanPrefix}`);
          return JSON.parse(cached) as PasswordRangeResponse;
        }
      } catch (err) {
        logger.warn(`[PasswordChecker] Redis get error: ${err instanceof Error ? err.message : err}`);
      }
    } else {
      // Check in-memory fallback cache
      const memCached = inMemoryCache.get(cleanPrefix);
      if (memCached && memCached.expiresAt > Date.now()) {
        logger.debug(`[PasswordChecker] Cache hit (Memory) for prefix: ${cleanPrefix}`);
        return memCached.data;
      }
    }

    // 2. Fetch from Pwned Passwords Range API
    let rawData: string;
    try {
      const response = await axios.get<string>(`${this.baseUrl}/${cleanPrefix}`, {
        headers: {
          'Add-Padding': 'true',
          'User-Agent': 'BreachRadar-Password-Checker/1.0',
        },
        timeout: 6000,
        responseType: 'text',
      });
      rawData = response.data;
    } catch (err) {
      logger.warn(
        `[PasswordChecker] External HIBP call failed (${err instanceof Error ? err.message : err}), falling back to breach provider.`
      );
      const fallback = await getBreachProvider().lookupPasswordRange(cleanPrefix);
      return {
        prefix: cleanPrefix,
        suffixes: fallback.suffixes,
      };
    }

    // 3. Parse suffix lines
    const lines = rawData.split(/\r?\n/);
    const suffixes: PasswordRangeSuffix[] = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      const [suffixPart, countPart] = trimmed.split(':');
      if (!suffixPart) continue;

      const count = parseInt(countPart || '0', 10);
      // Omit padding entries where count === 0
      if (count > 0) {
        suffixes.push({
          suffix: suffixPart.trim().toUpperCase(),
          count,
        });
      }
    }

    const result: PasswordRangeResponse = {
      prefix: cleanPrefix,
      suffixes,
    };

    // 4. Save to cache
    if (redis) {
      try {
        await redis.set(cacheKey, JSON.stringify(result), 'EX', CACHE_TTL_SECONDS);
      } catch (err) {
        logger.warn(`[PasswordChecker] Redis set error: ${err instanceof Error ? err.message : err}`);
      }
    } else {
      inMemoryCache.set(cleanPrefix, {
        data: result,
        expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000,
      });
    }

    return result;
  }

  /**
   * Persists a privacy-preserving audit entry for the authenticated user.
   * STRICT: NEVER saves the password, full hash, or prefix. Only timestamp and outcome metrics.
   */
  async recordAudit(
    userId: string,
    metadata: {
      isPwned: boolean;
      breachCount: number;
      strengthScore?: number;
      strengthLabel?: string;
    }
  ): Promise<PasswordAuditRecord> {
    const doc = await PasswordAudit.create({
      userId,
      checkedAt: new Date(),
      isPwned: metadata.isPwned,
      breachCount: metadata.breachCount,
      strengthScore: metadata.strengthScore,
      strengthLabel: metadata.strengthLabel,
    });

    return {
      id: doc._id.toString(),
      checkedAt: doc.checkedAt.toISOString(),
      isPwned: doc.isPwned,
      breachCount: doc.breachCount,
      strengthScore: doc.strengthScore,
      strengthLabel: doc.strengthLabel,
    };
  }

  /**
   * Retrieves the authenticated user's recent password audit history.
   */
  async getHistory(userId: string, limit = 10): Promise<PasswordAuditRecord[]> {
    const records = await PasswordAudit.find({ userId })
      .sort({ checkedAt: -1 })
      .limit(Math.min(50, Math.max(1, limit)));

    return records.map((r) => ({
      id: r._id.toString(),
      checkedAt: r.checkedAt.toISOString(),
      isPwned: r.isPwned,
      breachCount: r.breachCount,
      strengthScore: r.strengthScore,
      strengthLabel: r.strengthLabel,
    }));
  }

  /**
   * Clears in-memory cache (helper for tests).
   */
  clearMemoryCache(): void {
    inMemoryCache.clear();
  }
}

export const passwordCheckerService = new PasswordCheckerService();
