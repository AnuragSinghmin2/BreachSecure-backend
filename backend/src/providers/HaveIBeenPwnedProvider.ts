import https from 'https';
import {
  BreachSourceRecord,
  parseHibpBreachRecord,
  SharedOutgoingRateLimiter,
} from '@breachradar/shared';
import { env } from '../config/env';
import { getRedisClient } from '../config/redis';
import { logger } from '../utils/logger';

export interface HibpCatalogFetchResult {
  records: BreachSourceRecord[];
  rawFetchedCount: number;
  retiredExcludedCount: number;
}

export function parseRetryAfterMs(headerVal: string | string[] | undefined, fallbackMs: number): number {
  if (!headerVal) return fallbackMs;
  const raw = Array.isArray(headerVal) ? headerVal[0] : headerVal;
  const trimmed = raw.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 120_000);
  }
  const targetDate = Date.parse(trimmed);
  if (!Number.isNaN(targetDate)) {
    return Math.min(Math.max(targetDate - Date.now(), 1000), 120_000);
  }
  return fallbackMs;
}

/**
 * Have I Been Pwned (API v3) unauthenticated all-breaches catalog client.
 * - Requires descriptive User-Agent header.
 * - Honors rate limits via SharedOutgoingRateLimiter + Retry-After exponential backoff on 429.
 * - Excludes IsRetired entries and never stores LogoPath images.
 * - Attribution mandatory under CC BY 4.0 (https://haveibeenpwned.com).
 */
export class HibpNotConfiguredError extends Error {
  constructor(message = 'BREACH_INTEL_USER_AGENT env variable is missing or empty; HIBP source disabled.') {
    super(message);
    this.name = 'HibpNotConfiguredError';
  }
}

export class HaveIBeenPwnedCatalogClient {
  private readonly rateLimiter = new SharedOutgoingRateLimiter({
    keyPrefix: 'breachradar:ratelimit:hibp',
    maxPerHour: 60,
    minIntervalMs: 2000,
  });

  private readonly requestTimeoutMs = 15000;
  private readonly maxAttempts = 3;

  getRateLimiter(): SharedOutgoingRateLimiter {
    return this.rateLimiter;
  }

  private async sleep(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async httpGetJson(
    url: string,
    userAgent: string
  ): Promise<{ status: number; data: any; retryAfterHeader?: string | string[] }> {
    const redis = getRedisClient();
    await this.rateLimiter.acquire(redis as any);

    return new Promise((resolve, reject) => {
      const parsedUrl = new URL(url);
      const req = https.request(
        {
          hostname: parsedUrl.hostname,
          port: parsedUrl.port || 443,
          path: `${parsedUrl.pathname}${parsedUrl.search}`,
          method: 'GET',
          headers: {
            'User-Agent': userAgent,
            Accept: 'application/json',
          },
          timeout: this.requestTimeoutMs,
        },
        (res) => {
          const status = res.statusCode || 500;
          const retryAfterHeader = res.headers['retry-after'];
          let raw = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            raw += chunk;
          });
          res.on('end', () => {
            if (status >= 200 && status < 300) {
              try {
                const parsed = raw.trim() ? JSON.parse(raw) : [];
                return resolve({ status, data: parsed });
              } catch (err) {
                return reject(
                  new Error(
                    `Failed to parse HIBP JSON response: ${err instanceof Error ? err.message : err}`
                  )
                );
              }
            }
            return resolve({ status, data: null, retryAfterHeader });
          });
        }
      );

      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`HIBP request timed out after ${this.requestTimeoutMs}ms`));
      });

      req.on('error', (err) => reject(err));
      req.end();
    });
  }

  async fetchAllBreaches(options?: {
    url?: string;
    userAgent?: string;
    baseBackoffMs?: number;
  }): Promise<HibpCatalogFetchResult> {
    const url = options?.url || env.HIBP_BREACHES_URL;
    const rawUa =
      options?.userAgent !== undefined
        ? options.userAgent
        : process.env.BREACH_INTEL_USER_AGENT ?? env.BREACH_INTEL_USER_AGENT;
    const userAgent = (rawUa || '').trim();
    const baseBackoffMs = options?.baseBackoffMs ?? 2000;

    // Fail fast before any HTTP request or retry loop when User-Agent is missing/empty
    if (!userAgent) {
      throw new HibpNotConfiguredError();
    }

    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      try {
        const res = await this.httpGetJson(url, userAgent);

        if (res.status === 429 || res.status >= 500) {
          const defaultDelay = baseBackoffMs * Math.pow(2, attempt - 1);
          const delayMs =
            res.status === 429 ? parseRetryAfterMs(res.retryAfterHeader, defaultDelay) : defaultDelay;

          const errMsg = `HIBP catalog request failed with HTTP ${res.status}`;
          if (attempt < this.maxAttempts) {
            logger.warn(
              `[HIBP] ${errMsg} on attempt ${attempt}/${this.maxAttempts}; retrying in ${delayMs}ms.`
            );
            await this.sleep(delayMs);
            continue;
          }
          throw new Error(errMsg);
        }

        if (res.status < 200 || res.status >= 300) {
          throw new Error(`HIBP catalog endpoint returned HTTP ${res.status}`);
        }

        if (!Array.isArray(res.data)) {
          throw new Error('Unexpected HIBP catalog response format (expected JSON array).');
        }

        const nowIso = new Date().toISOString();
        const records: BreachSourceRecord[] = [];
        let retiredExcludedCount = 0;

        for (const item of res.data) {
          if (item && item.IsRetired === true) {
            retiredExcludedCount += 1;
            continue;
          }
          const parsed = parseHibpBreachRecord(item, nowIso);
          if (parsed) {
            records.push(parsed);
          }
        }

        logger.info(
          `[HIBP] Fetched ${res.data.length} raw entries (${records.length} active, ${retiredExcludedCount} retired excluded).`
        );

        return {
          records,
          rawFetchedCount: res.data.length,
          retiredExcludedCount,
        };
      } catch (err: any) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt < this.maxAttempts) {
          const delayMs = baseBackoffMs * Math.pow(2, attempt - 1);
          logger.warn(
            `[HIBP] Catalog fetch error on attempt ${attempt}/${this.maxAttempts}: ${lastError.message}; retrying in ${delayMs}ms.`
          );
          await this.sleep(delayMs);
        }
      }
    }

    throw lastError || new Error('Failed to fetch Have I Been Pwned catalog.');
  }
}

export const hibpCatalogClient = new HaveIBeenPwnedCatalogClient();
