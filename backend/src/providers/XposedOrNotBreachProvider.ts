import crypto from 'crypto';
import http from 'http';
import https from 'https';
import { BreachProvider } from './BreachProvider.interface';
import {
  BreachSourceRecord,
  parseXonBreachRecord,
  SharedOutgoingRateLimiter,
  stripHtmlToPlainText,
} from '@breachradar/shared';
import { env } from '../config/env';
import { getRedisClient } from '../config/redis';
import {
  EmailLookupResult,
  DomainLookupResult,
  BreachSearchParams,
  BreachSearchResult,
  PasswordRangeResult,
  BreachRecord,
  BreachSeverity,
} from './types';
import { EmailSearchCache } from '../models/EmailSearchCache';
import { AppError } from '../middleware/error.middleware';
import { logger } from '../utils/logger';

interface RawXonBreach {
  breachID?: string;
  breach?: string;
  domain?: string;
  breachedDate?: string;
  xposed_date?: string;
  addedDate?: string;
  details?: string;
  industry?: string;
  logo?: string;
  passwordRisk?: string;
  exposedData?: string | string[];
  xposed_data?: string | string[];
  exposedRecords?: number;
  xposed_records?: number;
  reference?: string;
  references?: string;
  searchable?: string | boolean;
  verified?: string | boolean;
}



export class XposedOrNotBreachProvider implements BreachProvider {
  readonly name = 'XposedOrNot';
  readonly isConfigured = true;

  private readonly rateLimiter = new SharedOutgoingRateLimiter();
  private readonly baseUrl = 'https://api.xposedornot.com';
  private readonly requestTimeoutMs = 10000;

  getRateLimiter(): SharedOutgoingRateLimiter {
    return this.rateLimiter;
  }

  // In-memory fast cache as Tier 1 before MongoDB Tier 2
  private readonly memCache = new Map<string, { breachNames: string[]; expiresAt: number }>();
  private readonly domainMemCache = new Map<string, { result: DomainLookupResult; expiresAt: number }>();
  private readonly domainBreachesMemCache = new Map<string, { breaches: BreachRecord[]; expiresAt: number }>();

  /**
   * Helper to perform HTTP POST with timeout, headers and status handling.
   */
  private async postJson<T>(
    url: string,
    headers: Record<string, string>,
    body?: string
  ): Promise<{ status: number; data: T | null; retryAfter?: number }> {
    const redis = getRedisClient();
    await this.rateLimiter.acquire(redis as any);

    return new Promise((resolve, reject) => {
      const parsedUrl = new URL(url);
      const isHttps = parsedUrl.protocol === 'https:';
      const client = isHttps ? https : http;

      const options = {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || (isHttps ? 443 : 80),
        path: parsedUrl.pathname + parsedUrl.search,
        method: 'POST',
        headers: {
          'User-Agent': env.BREACH_INTEL_USER_AGENT || 'BreachRadar/1.0 (+https://breachradar.io)',
          Accept: 'application/json',
          ...headers,
        },
        timeout: this.requestTimeoutMs,
      };

      const req = client.request(options, (res) => {
        const statusCode = res.statusCode || 500;
        const retryAfterHeader = res.headers['retry-after'];
        const retryAfter = retryAfterHeader ? parseInt(retryAfterHeader as string, 10) || 60 : undefined;

        let rawData = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          rawData += chunk;
        });

        res.on('end', () => {
          if (statusCode === 401) {
            return resolve({ status: 401, data: null });
          }

          if (statusCode === 404) {
            return resolve({ status: 404, data: null });
          }

          if (statusCode === 429) {
            return resolve({ status: 429, data: null, retryAfter: retryAfter || 60 });
          }

          if (statusCode >= 200 && statusCode < 300) {
            try {
              const parsed = rawData.trim() ? JSON.parse(rawData) : null;
              return resolve({ status: statusCode, data: parsed });
            } catch (err) {
              return reject(
                new Error(
                  `Failed to parse JSON response from ${url}: ${err instanceof Error ? err.message : err}`
                )
              );
            }
          }

          return resolve({ status: statusCode, data: null });
        });
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`Request to XposedOrNot timed out after ${this.requestTimeoutMs}ms`));
      });

      req.on('error', (err) => {
        reject(err);
      });

      if (body) {
        req.write(body);
      }
      req.end();
    });
  }

  /**
   * Helper to perform HTTP GET with timeout, headers and 404/429 status handling.
   */
  private async fetchJson<T>(url: string): Promise<{ status: number; data: T | null; retryAfter?: number }> {
    const redis = getRedisClient();
    await this.rateLimiter.acquire(redis as any);

    return new Promise((resolve, reject) => {
      const parsedUrl = new URL(url);
      const isHttps = parsedUrl.protocol === 'https:';
      const client = isHttps ? https : http;

      const options = {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || (isHttps ? 443 : 80),
        path: parsedUrl.pathname + parsedUrl.search,
        method: 'GET',
        headers: {
          'User-Agent': env.BREACH_INTEL_USER_AGENT || 'BreachRadar/1.0 (+https://breachradar.io)',
          Accept: 'application/json',
        },
        timeout: this.requestTimeoutMs,
      };

      const req = client.request(options, (res) => {
        const statusCode = res.statusCode || 500;
        const retryAfterHeader = res.headers['retry-after'];
        const retryAfter = retryAfterHeader ? parseInt(retryAfterHeader as string, 10) || 60 : undefined;

        let rawData = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          rawData += chunk;
        });

        res.on('end', () => {
          if (statusCode === 404) {
            return resolve({ status: 404, data: null });
          }

          if (statusCode === 429) {
            return resolve({ status: 429, data: null, retryAfter: retryAfter || 60 });
          }

          if (statusCode >= 200 && statusCode < 300) {
            try {
              const parsed = JSON.parse(rawData);
              return resolve({ status: statusCode, data: parsed });
            } catch (err) {
              return reject(new Error(`Failed to parse JSON response from ${url}: ${err instanceof Error ? err.message : err}`));
            }
          }

          return reject(new Error(`XposedOrNot API request failed with status ${statusCode}: ${rawData.slice(0, 200)}`));
        });
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`Request to XposedOrNot timed out after ${this.requestTimeoutMs}ms`));
      });

      req.on('error', (err) => {
        reject(err);
      });

      req.end();
    });
  }

  /**
   * Generates a privacy-preserving SHA-256 hash of a lowercase email.
   * Plaintext emails are never stored in cache or audit logs.
   */
  private hashEmail(email: string): string {
    return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
  }

  /**
   * Queries breaches for an email from the free XposedOrNot check-email endpoint.
   * Employs a 24-hour SHA-256 cache, rate limiting, and HTTP 429 handling.
   */
  async lookupEmail(email: string): Promise<EmailLookupResult> {
    const normalizedEmail = email.trim().toLowerCase();
    const emailHash = this.hashEmail(normalizedEmail);
    const now = Date.now();

    // 1. Check in-memory Tier 1 cache
    const inMem = this.memCache.get(emailHash);
    if (inMem && inMem.expiresAt > now) {
      logger.debug(`[XposedOrNot] Memory cache hit for email hash: ${emailHash.slice(0, 10)}...`);
      return {
        found: inMem.breachNames.length > 0,
        email: normalizedEmail,
        breachCount: inMem.breachNames.length,
        breaches: [],
        rawBreachNames: inMem.breachNames,
      };
    }

    // 2. Check MongoDB Tier 2 cache
    try {
      const cached = await EmailSearchCache.findOne({
        emailHash,
        expiresAt: { $gt: new Date() },
      }).exec();

      if (cached) {
        logger.debug(`[XposedOrNot] MongoDB cache hit for email hash: ${emailHash.slice(0, 10)}...`);
        this.memCache.set(emailHash, {
          breachNames: cached.breachNames,
          expiresAt: cached.expiresAt.getTime(),
        });

        return {
          found: cached.breachNames.length > 0,
          email: normalizedEmail,
          breachCount: cached.breachNames.length,
          breaches: [],
          rawBreachNames: cached.breachNames,
        };
      }
    } catch (dbErr) {
      logger.warn(`[XposedOrNot] Cache query warning: ${dbErr instanceof Error ? dbErr.message : dbErr}`);
    }

    // 3. Query XposedOrNot Free API
    const targetUrl = `${this.baseUrl}/v1/check-email/${encodeURIComponent(normalizedEmail)}`;
    let breachNames: string[] = [];

    try {
      const res = await this.fetchJson<{ breaches?: string[] | string[][] }>(targetUrl);

      if (res.status === 429) {
        const retry = res.retryAfter || 60;
        throw new AppError(429, `XposedOrNot rate limit reached. Please retry in ${retry} seconds.`);
      }

      if (res.status === 404 || !res.data) {
        // Clean email, 0 breaches found
        breachNames = [];
      } else if (res.data.breaches) {
        // XposedOrNot returns [["Breach1", "Breach2"]] or flat array ["Breach1", "Breach2"]
        if (Array.isArray(res.data.breaches)) {
          if (res.data.breaches.length > 0 && Array.isArray(res.data.breaches[0])) {
            breachNames = (res.data.breaches[0] as string[]).map((b) => String(b).trim()).filter(Boolean);
          } else {
            breachNames = (res.data.breaches as string[]).map((b) => String(b).trim()).filter(Boolean);
          }
        }
      }
    } catch (err: any) {
      if (err instanceof AppError) throw err;
      logger.error(`[XposedOrNot] lookupEmail error: ${err.message}`);
      throw new AppError(502, `Failed to query breach intelligence provider: ${err.message}`);
    }

    // 4. Cache result for 24 hours
    const ttlMs = 24 * 60 * 60 * 1000;
    const expiresAt = new Date(Date.now() + ttlMs);

    this.memCache.set(emailHash, {
      breachNames,
      expiresAt: expiresAt.getTime(),
    });

    try {
      await EmailSearchCache.findOneAndUpdate(
        { emailHash },
        {
          emailHash,
          breachNames,
          breachCount: breachNames.length,
          cachedAt: new Date(),
          expiresAt,
        },
        { upsert: true, new: true }
      ).exec();
    } catch (cacheErr) {
      logger.warn(`[XposedOrNot] Failed to persist email search cache: ${cacheErr instanceof Error ? cacheErr.message : cacheErr}`);
    }

    return {
      found: breachNames.length > 0,
      email: normalizedEmail,
      breachCount: breachNames.length,
      breaches: [],
      rawBreachNames: breachNames,
    };
  }

  /**
   * Masks email address (e.g. j***e@domain.com) for privacy protection.
   * Plaintext emails are never logged or stored.
   */
  private maskEmail(email: string): string {
    const trimmed = (email || '').trim().toLowerCase();
    const atIndex = trimmed.indexOf('@');
    if (atIndex <= 1) return `***${trimmed.slice(atIndex)}`;

    const userPart = trimmed.slice(0, atIndex);
    const domainPart = trimmed.slice(atIndex);

    if (userPart.length <= 2) {
      return `${userPart[0]}***${domainPart}`;
    }

    return `${userPart[0]}***${userPart[userPart.length - 1]}${domainPart}`;
  }

  /**
   * Queries exposed accounts for a verified domain using XposedOrNot Domain API.
   * Requires XPOSEDORNOT_API_KEY environment variable. If missing, returns needs_api_key.
   * Employs shared Redis rate limiting and a 24-hour cache.
   * Emails are masked (a***@domain) and never logged in plaintext.
   *
   * COMMERCIAL & COMPLIANCE NOTE:
   * Serving third-party user domains through a single shared XposedOrNot API key may
   * violate the provider's terms of service. The /v1/domain-breaches/ endpoint only
   * returns data for domains verified in the XposedOrNot account that owns the API key.
   * Offering domain monitoring to arbitrary third-party users through one central API key
   * requires a direct commercial agreement with XposedOrNot before production/commercial launch.
   */
  async lookupDomain(domain: string): Promise<DomainLookupResult> {
    const normalizedDomain = domain.trim().toLowerCase();
    const apiKey = process.env.XPOSEDORNOT_API_KEY?.trim();

    if (!apiKey) {
      logger.info(
        `[XposedOrNot] XPOSEDORNOT_API_KEY not configured. Domain account lookup for ${normalizedDomain} returns needs_api_key state.`
      );
      return {
        found: false,
        domain: normalizedDomain,
        breachCount: 0,
        breaches: [],
        supported: false,
        status: 'needs_api_key',
        error: 'needs_api_key',
        message:
          'Domain account exposure checks require a valid XposedOrNot Domain API key. Configure XPOSEDORNOT_API_KEY in your environment to enable employee exposure checks.',
        accounts: [],
        employeeCountExposed: 0,
      };
    }

    // Check fast Tier-1 memory cache (24 hours)
    const cached = this.domainMemCache.get(normalizedDomain);
    if (cached && cached.expiresAt > Date.now()) {
      logger.debug(`[XposedOrNot] Memory cache hit for domain lookup: ${normalizedDomain}`);
      return cached.result;
    }

    const url = `${this.baseUrl}/v1/domain-breaches/`;
    logger.info(`[XposedOrNot] Querying verified domain breaches for: ${normalizedDomain}`);

    try {
      const res = await this.postJson<{
        Error?: string;
        SearchPass?: string;
        metrics?: {
          Breach_Summary?: { Total_Breaches?: number; Total_Records?: number };
          Breaches_Details?: Array<{
            breach?: string;
            domain?: string;
            email?: string;
            details?: string;
            industry?: string;
            password_risk?: string | boolean;
            xposed_data?: string | string[];
            breached_date?: string;
          }>;
          domain_summary?: Record<string, number>;
        };
      }>(url, {
        'x-api-key': apiKey,
        'Content-Length': '0',
      });

      if (res.status === 401) {
        logger.warn(
          `[XposedOrNot] 401 Unauthorized for domain lookup (${normalizedDomain}): Invalid API key or domain not verified on XposedOrNot.`
        );
        return {
          found: false,
          domain: normalizedDomain,
          breachCount: 0,
          breaches: [],
          supported: true,
          status: 'api_unauthorized',
          message:
            'Invalid XposedOrNot Domain API key or domain is not verified under your XposedOrNot dashboard.',
          accounts: [],
          employeeCountExposed: 0,
        };
      }

      if (res.status === 429) {
        logger.warn(`[XposedOrNot] 429 Rate limited for domain lookup (${normalizedDomain}).`);
        return {
          found: false,
          domain: normalizedDomain,
          breachCount: 0,
          breaches: [],
          supported: true,
          status: 'rate_limited',
          message: `XposedOrNot domain rate limit reached. Please retry in ${res.retryAfter || 60} seconds.`,
          accounts: [],
          employeeCountExposed: 0,
        };
      }

      const details = res.data?.metrics?.Breaches_Details || [];
      // Filter records that match this domain (case-insensitive)
      const matchingDetails = details.filter((d) => {
        const itemDomain = (d.domain || '').toLowerCase();
        const emailDomain = (d.email || '').split('@')[1]?.toLowerCase();
        return (
          itemDomain === normalizedDomain ||
          emailDomain === normalizedDomain ||
          normalizedDomain.endsWith(`.${itemDomain}`)
        );
      });

      // If domain is not part of the verified domains in the API response or has no data:
      // NEVER present empty data as "no exposed accounts" or "clean".
      if (matchingDetails.length === 0) {
        logger.info(
          `[XposedOrNot] Domain ${normalizedDomain} has no verified metrics in provider response. Returning not_available_for_domain.`
        );
        const unavailableResult: DomainLookupResult = {
          found: false,
          domain: normalizedDomain,
          breachCount: 0,
          breaches: [],
          supported: false,
          status: 'not_available_for_domain',
          error: 'not_available_for_domain',
          message:
            'We could not check exposed accounts for this domain with the current data source. The domain is not verified in the upstream provider account.',
          accounts: [],
          employeeCountExposed: 0,
        };

        // Cache negative lookup for 1 hour to prevent flooding
        this.domainMemCache.set(normalizedDomain, {
          result: unavailableResult,
          expiresAt: Date.now() + 60 * 60 * 1000,
        });

        return unavailableResult;
      }

      const accounts = matchingDetails.map((item) => {
        const rawDataClasses = item.xposed_data;
        const dataClasses = Array.isArray(rawDataClasses)
          ? rawDataClasses
          : typeof rawDataClasses === 'string'
          ? rawDataClasses.split(';').map((s) => s.trim()).filter(Boolean)
          : [];

        return {
          maskedEmail: this.maskEmail(item.email || ''),
          breachName: item.breach || 'Unknown Breach',
          domain: item.domain || normalizedDomain,
          breachedDate: item.breached_date,
          xposedData: dataClasses,
          passwordRisk: item.password_risk === 'true' || item.password_risk === true,
          details: item.details,
        };
      });

      const uniqueMaskedEmails = new Set(accounts.map((a) => a.maskedEmail));
      const totalExposed = uniqueMaskedEmails.size;
      const totalBreaches = new Set(accounts.map((a) => a.breachName)).size;

      const result: DomainLookupResult = {
        found: true,
        domain: normalizedDomain,
        breachCount: totalBreaches,
        breaches: [],
        supported: true,
        status: 'verified_available',
        message: `Found ${accounts.length} exposed credential record(s) across ${uniqueMaskedEmails.size} employee mailbox(es).`,
        accounts,
        employeeCountExposed: totalExposed,
      };

      // Cache for 24 hours
      this.domainMemCache.set(normalizedDomain, {
        result,
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      });

      return result;
    } catch (error: any) {
      logger.error(`[XposedOrNot] Domain lookup error for ${normalizedDomain}: ${error.message}`);
      return {
        found: false,
        domain: normalizedDomain,
        breachCount: 0,
        breaches: [],
        supported: true,
        status: 'error',
        error: error.message,
        message: `Failed to query domain exposures: ${error.message || 'Network error'}`,
        accounts: [],
        employeeCountExposed: 0,
      };
    }
  }

  /**
   * Queries the free public XposedOrNot domain breaches endpoint (/v1/breaches?domain=<domain>).
   * Returns real historical breach incidents where the specified domain was compromised.
   */
  async lookupDomainBreaches(domain: string): Promise<BreachRecord[]> {
    const normalizedDomain = (domain || '').trim().toLowerCase();
    if (!normalizedDomain) return [];

    // Check fast Tier-1 memory cache (1 hour)
    const cached = this.domainBreachesMemCache.get(normalizedDomain);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.breaches;
    }

    const url = `${this.baseUrl}/v1/breaches?domain=${encodeURIComponent(normalizedDomain)}`;
    try {
      const res = await this.fetchJson<{
        status?: string;
        message?: string | null;
        exposedBreaches?: RawXonBreach[];
      }>(url);

      if (res.status === 404 || res.data?.status === 'Not Found' || !res.data?.exposedBreaches) {
        this.domainBreachesMemCache.set(normalizedDomain, {
          breaches: [],
          expiresAt: Date.now() + 60 * 60 * 1000,
        });
        return [];
      }

      const list = res.data.exposedBreaches;
      const mapped = list.map((item) => this.mapRawBreach(item));

      this.domainBreachesMemCache.set(normalizedDomain, {
        breaches: mapped,
        expiresAt: Date.now() + 60 * 60 * 1000,
      });

      return mapped;
    } catch (err: any) {
      logger.warn(`[XposedOrNot] lookupDomainBreaches failed for ${normalizedDomain}: ${err.message}`);
      return [];
    }
  }

  /**
   * Fetches the entire public catalog of breaches from XposedOrNot (/v1/breaches)
   * with exponential backoff retry respecting Retry-After on HTTP 429.
   */
  async fetchFullCatalogRaw(options?: { baseBackoffMs?: number }): Promise<RawXonBreach[]> {
    const url = `${this.baseUrl}/v1/breaches`;
    const maxAttempts = 3;
    const baseBackoffMs = options?.baseBackoffMs ?? 2000;
    logger.info(`[XposedOrNot] Fetching complete public breach catalog from ${url}...`);

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const res = await this.fetchJson<{ exposedBreaches?: RawXonBreach[]; breaches?: RawXonBreach[] }>(url);

        if (res.status === 429 || res.status >= 500) {
          const delayMs =
            res.status === 429 && res.retryAfter
              ? Math.min(res.retryAfter * 1000, 120_000)
              : baseBackoffMs * Math.pow(2, attempt - 1);

          if (attempt < maxAttempts) {
            logger.warn(
              `[XposedOrNot] Catalog request HTTP ${res.status} (attempt ${attempt}/${maxAttempts}), retrying in ${delayMs}ms.`
            );
            await new Promise((r) => setTimeout(r, delayMs));
            continue;
          }

          if (res.status === 429) {
            throw new AppError(
              429,
              `XposedOrNot rate limit reached while fetching catalog. Retry in ${res.retryAfter || 60} seconds.`
            );
          }
          throw new Error(`XposedOrNot catalog request failed with HTTP ${res.status}`);
        }

        const rawList: RawXonBreach[] = res.data?.exposedBreaches || res.data?.breaches || [];
        logger.info(`[XposedOrNot] Ingested ${rawList.length} raw breaches from XposedOrNot catalog.`);
        return rawList;
      } catch (err) {
        if (err instanceof AppError || attempt >= maxAttempts) {
          throw err;
        }
        const delayMs = baseBackoffMs * Math.pow(2, attempt - 1);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }

    return [];
  }

  async fetchFullCatalog(options?: { baseBackoffMs?: number }): Promise<BreachRecord[]> {
    const rawList = await this.fetchFullCatalogRaw(options);
    return rawList.map((item) => this.mapRawBreach(item));
  }

  async fetchFullCatalogSourceRecords(options?: {
    baseBackoffMs?: number;
  }): Promise<BreachSourceRecord[]> {
    const rawList = await this.fetchFullCatalogRaw(options);
    const nowIso = new Date().toISOString();
    return rawList
      .map((item) => parseXonBreachRecord(item, nowIso))
      .filter((r): r is BreachSourceRecord => r !== null);
  }

  /**
   * Implements BreachProvider searchBreaches interface over the catalog.
   */
  async searchBreaches(params: BreachSearchParams): Promise<BreachSearchResult> {
    const catalog = await this.fetchFullCatalog();
    let filtered = catalog;

    if (params.query) {
      const q = params.query.toLowerCase();
      filtered = filtered.filter(
        (b) =>
          b.name.toLowerCase().includes(q) ||
          (b.domain || '').toLowerCase().includes(q) ||
          (b.description || '').toLowerCase().includes(q)
      );
    }

    if (params.domain) {
      const d = params.domain.toLowerCase();
      filtered = filtered.filter((b) => (b.domain || '').toLowerCase().includes(d));
    }

    if (params.dataClass) {
      const dc = params.dataClass.toLowerCase();
      filtered = filtered.filter((b) => b.dataClasses.some((c) => c.toLowerCase().includes(dc)));
    }

    if (params.severity) {
      filtered = filtered.filter((b) => b.severity === params.severity);
    }

    const page = Math.max(1, params.page || 1);
    const limit = Math.max(1, Math.min(100, params.limit || 20));
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const paginated = filtered.slice((page - 1) * limit, page * limit);

    return {
      total,
      page,
      limit,
      totalPages,
      breaches: paginated,
    };
  }

  /**
   * k-Anonymity password range lookup via api.pwnedpasswords.com
   */
  async lookupPasswordRange(prefix: string): Promise<PasswordRangeResult> {
    const cleanPrefix = prefix.trim().toUpperCase();
    if (!/^[0-9A-F]{5}$/.test(cleanPrefix)) {
      throw new AppError(400, 'Hash prefix must be exactly 5 hexadecimal characters.');
    }

    return new Promise((resolve, reject) => {
      const options = {
        hostname: 'api.pwnedpasswords.com',
        path: `/range/${cleanPrefix}`,
        method: 'GET',
        headers: {
          'User-Agent': 'BreachRadar/1.0 (+https://breachradar.io)',
          'Add-Padding': 'true',
        },
        timeout: 8000,
      };

      const req = https.request(options, (res) => {
        let rawData = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          rawData += chunk;
        });

        res.on('end', () => {
          if (res.statusCode !== 200) {
            return reject(new Error(`Pwned Passwords API returned HTTP ${res.statusCode}`));
          }

          const suffixes: Array<{ suffix: string; count: number }> = [];
          const lines = rawData.split('\r\n');

          for (const line of lines) {
            const parts = line.split(':');
            if (parts.length === 2) {
              const suffix = parts[0].trim();
              const count = parseInt(parts[1].trim(), 10);
              if (suffix && !isNaN(count) && count > 0) {
                suffixes.push({ suffix, count });
              }
            }
          }

          resolve({
            hashPrefix: cleanPrefix,
            totalMatches: suffixes.length,
            isPwned: suffixes.length > 0,
            suffixes,
          });
        });
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Password range request timed out'));
      });

      req.on('error', (err) => reject(err));
      req.end();
    });
  }

  /**
   * Maps a raw XposedOrNot catalog item to BreachRecord without inventing missing fields or storing logos.
   */
  private mapRawBreach(raw: RawXonBreach): BreachRecord {
    const name = (raw.breachID || raw.breach || 'Unknown Breach').trim();
    const rawDomain = (raw.domain || '').toLowerCase().trim();
    const domain = rawDomain || null;
    const rawDate = raw.breachedDate || raw.xposed_date;
    const dateStr = rawDate && String(rawDate).trim() ? String(rawDate).trim() : null;
    const addedStr = raw.addedDate && String(raw.addedDate).trim() ? String(raw.addedDate).trim() : null;
    const rawCount: unknown =
      raw.exposedRecords !== undefined && raw.exposedRecords !== null
        ? raw.exposedRecords
        : raw.xposed_records;
    const parsedCount =
      rawCount !== undefined && rawCount !== null && String(rawCount).trim() !== ''
        ? Number(rawCount)
        : NaN;
    const records = Number.isFinite(parsedCount) && parsedCount >= 0 ? parsedCount : null;
    const descText = raw.details ? stripHtmlToPlainText(String(raw.details)) : '';
    const description = descText || null;
    const isVerified = raw.verified === 'Yes' || raw.verified === true;

    const rawInd = raw.industry ? String(raw.industry).trim() : '';
    const industry =
      rawInd && !['unknown', 'unclassified', 'n/a', 'none'].includes(rawInd.toLowerCase())
        ? rawInd
        : null;

    // Parse data classes accurately (leave empty when not reported)
    let dataClasses: string[] = [];
    const exposedRaw = raw.exposedData || raw.xposed_data;
    if (Array.isArray(exposedRaw)) {
      dataClasses = exposedRaw.map((s) => String(s).trim()).filter(Boolean);
    } else if (typeof exposedRaw === 'string') {
      dataClasses = exposedRaw
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean);
    }

    dataClasses = Array.from(new Set(dataClasses));
    const severity = this.computeBreachSeverity(dataClasses);

    return {
      id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name,
      title: name,
      domain,
      breachDate: dateStr,
      addedDate: addedStr,
      pwnCount: records,
      description,
      dataClasses,
      severity,
      industry,
      isVerified,
      isFabricated: false,
      isSensitive: false,
      isRetired: false,
      isSpamList: false,
      sampleExposedFields: dataClasses.slice(0, 5),
    };
  }

  /**
   * Computes severity for an individual breach based on its exposed data classes.
   */
  private computeBreachSeverity(dataClasses: string[]): BreachSeverity {
    const lower = dataClasses.map((c) => c.toLowerCase());

    const criticalKeywords = [
      'password',
      'plain',
      'bank',
      'credit',
      'financial',
      'ssn',
      'social security',
      'passport',
      'private key',
      'crypto',
    ];
    const highKeywords = ['hash', 'phone', 'address', 'physical', 'health', 'medical', 'identity'];
    const mediumKeywords = ['username', 'ip', 'birth', 'dob', 'security question', 'employer'];

    if (criticalKeywords.some((k) => lower.some((c) => c.includes(k)))) {
      return 'Critical';
    }
    if (highKeywords.some((k) => lower.some((c) => c.includes(k)))) {
      return 'High';
    }
    if (mediumKeywords.some((k) => lower.some((c) => c.includes(k)))) {
      return 'Medium';
    }
    return 'Low';
  }
}
