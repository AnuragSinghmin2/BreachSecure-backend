import crypto from 'crypto';
import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../app';
import { generateAccessToken } from '../utils/jwt';
import { hashApiKey } from '../services/apiKey.service';
import { resetApiKeyMemoryRateLimiter } from '../middleware/apiKeyAuth.middleware';
import { breachCatalogService } from '../services/breachCatalog.service';
import { passwordCheckerService } from '../services/passwordChecker.service';
import { emailSearchService } from '../services/emailSearch.service';
import { domainService } from '../services/domain.service';
import { organizationService } from '../services/organization.service';
import { User } from '../models/User';

// In-memory backing stores for ApiKey & ApiUsageDaily so lifecycle + metering behave faithfully
interface StoredApiKey {
  _id: Types.ObjectId;
  owner: Types.ObjectId;
  name: string;
  prefix: string;
  last4: string;
  hashedKey: string;
  scopes: string[];
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  save: () => Promise<StoredApiKey>;
  toJSON: () => Record<string, any>;
}

interface StoredUsageRow {
  _id: Types.ObjectId;
  owner: Types.ObjectId;
  apiKey: Types.ObjectId;
  date: string;
  requestsCount: number;
  successCount: number;
  errorCount: number;
  rateLimitedCount: number;
  lastEndpoint: string | null;
  lastStatusCode: number | null;
}

const apiKeyStore: StoredApiKey[] = [];
const usageStore: StoredUsageRow[] = [];

function makeApiKeyRecord(data: Partial<StoredApiKey>): StoredApiKey {
  const now = new Date();
  const doc: StoredApiKey = {
    _id: data._id || new Types.ObjectId(),
    owner: data.owner as Types.ObjectId,
    name: data.name || 'Test Key',
    prefix: data.prefix || 'br_live_00000000',
    last4: data.last4 || '0000',
    hashedKey: data.hashedKey || '',
    scopes: data.scopes || ['breaches:read'],
    lastUsedAt: data.lastUsedAt ?? null,
    revokedAt: data.revokedAt ?? null,
    expiresAt: data.expiresAt ?? null,
    createdAt: data.createdAt || now,
    updatedAt: data.updatedAt || now,
    save: async () => {
      doc.updatedAt = new Date();
      return doc;
    },
    toJSON: () => {
      const { hashedKey: _hk, save: _s, toJSON: _t, _id, ...rest } = doc;
      return { id: _id.toString(), ...rest };
    },
  };
  return doc;
}

function matchesOwner(docOwner: Types.ObjectId, filterOwner: any): boolean {
  if (!filterOwner) return true;
  return docOwner.toString() === filterOwner.toString();
}

jest.mock('../models/ApiKey', () => {
  return {
    ApiKey: {
      create: jest.fn(async (input: any) => {
        const doc = makeApiKeyRecord(input);
        apiKeyStore.push(doc);
        return doc;
      }),
      countDocuments: jest.fn(async (filter: any) => {
        const now = new Date();
        return apiKeyStore.filter((k) => {
          if (filter.owner && !matchesOwner(k.owner, filter.owner)) return false;
          if (filter.revokedAt === null && k.revokedAt !== null) return false;
          if (filter.$or) {
            const matchesExp =
              k.expiresAt === null || (k.expiresAt && k.expiresAt.getTime() > now.getTime());
            if (!matchesExp) return false;
          }
          return true;
        }).length;
      }),
      find: jest.fn((filter: any) => ({
        sort: jest.fn(async () => {
          return apiKeyStore
            .filter((k) => (!filter?.owner ? true : matchesOwner(k.owner, filter.owner)))
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        }),
      })),
      findOne: jest.fn(async (filter: any) => {
        return (
          apiKeyStore.find((k) => {
            if (filter._id && k._id.toString() !== filter._id.toString()) return false;
            if (filter.owner && !matchesOwner(k.owner, filter.owner)) return false;
            if (filter.hashedKey && k.hashedKey !== filter.hashedKey) return false;
            return true;
          }) || null
        );
      }),
      updateOne: jest.fn(async (filter: any, update: any) => {
        const target = apiKeyStore.find(
          (k) => filter._id && k._id.toString() === filter._id.toString()
        );
        if (target && update?.$set?.lastUsedAt) {
          target.lastUsedAt = update.$set.lastUsedAt;
        }
        return { matchedCount: target ? 1 : 0, modifiedCount: target ? 1 : 0 };
      }),
    },
  };
});

jest.mock('../models/ApiUsageDaily', () => {
  return {
    ApiUsageDaily: {
      aggregate: jest.fn(async (pipeline: any[]) => {
        const match = pipeline.find((s) => s.$match)?.$match || {};
        const groupId = pipeline.find((s) => s.$group)?.$group?._id;
        const today = new Date().toISOString().slice(0, 10);
        const startDate = match.date?.$gte || '';

        const filtered = usageStore.filter((r) => {
          if (match.owner && r.owner.toString() !== match.owner.toString()) return false;
          if (match.apiKey && r.apiKey.toString() !== match.apiKey.toString()) return false;
          if (startDate && r.date < startDate) return false;
          return true;
        });

        if (groupId === null) {
          if (filtered.length === 0) return [];
          return [
            {
              _id: null,
              requests30d: filtered.reduce((s, r) => s + r.requestsCount, 0),
              requestsToday: filtered
                .filter((r) => r.date === today)
                .reduce((s, r) => s + r.requestsCount, 0),
            },
          ];
        }

        const grouped = new Map<string, { _id: Types.ObjectId; requests30d: number; requestsToday: number }>();
        for (const r of filtered) {
          const idStr = r.apiKey.toString();
          const cur = grouped.get(idStr) || { _id: r.apiKey, requests30d: 0, requestsToday: 0 };
          cur.requests30d += r.requestsCount;
          if (r.date === today) cur.requestsToday += r.requestsCount;
          grouped.set(idStr, cur);
        }
        return Array.from(grouped.values());
      }),
      find: jest.fn((filter: any) => {
        const rows = usageStore.filter((r) => {
          if (filter.owner && r.owner.toString() !== filter.owner.toString()) return false;
          if (typeof filter.date === 'string' && r.date !== filter.date) return false;
          if (filter.date?.$gte && r.date < filter.date.$gte) return false;
          return true;
        });
        const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
        const thenable: any = Promise.resolve(sorted);
        thenable.sort = jest.fn(async () => sorted);
        return thenable;
      }),
      findOne: jest.fn(async (filter: any) => {
        return (
          usageStore.find(
            (r) =>
              (!filter.apiKey || r.apiKey.toString() === filter.apiKey.toString()) &&
              (!filter.date || r.date === filter.date)
          ) || null
        );
      }),
      findOneAndUpdate: jest.fn(async (filter: any, update: any) => {
        let row = usageStore.find(
          (r) =>
            r.apiKey.toString() === filter.apiKey.toString() && r.date === filter.date
        );
        if (!row) {
          const ins = update.$setOnInsert || {};
          row = {
            _id: new Types.ObjectId(),
            owner: ins.owner,
            apiKey: ins.apiKey,
            date: ins.date,
            requestsCount: 0,
            successCount: 0,
            errorCount: 0,
            rateLimitedCount: 0,
            lastEndpoint: null,
            lastStatusCode: null,
          };
          usageStore.push(row);
        }
        if (update.$inc) {
          row.requestsCount += update.$inc.requestsCount || 0;
          row.rateLimitedCount += update.$inc.rateLimitedCount || 0;
        }
        if (update.$set) {
          if (update.$set.lastEndpoint !== undefined) row.lastEndpoint = update.$set.lastEndpoint;
          if (update.$set.lastStatusCode !== undefined) row.lastStatusCode = update.$set.lastStatusCode;
        }
        return row;
      }),
      updateOne: jest.fn(async (filter: any, update: any) => {
        const row = usageStore.find(
          (r) =>
            r.apiKey.toString() === filter.apiKey.toString() && r.date === filter.date
        );
        if (row && update.$inc) {
          row.successCount += update.$inc.successCount || 0;
          row.errorCount += update.$inc.errorCount || 0;
        }
        if (row && update.$set?.lastStatusCode !== undefined) {
          row.lastStatusCode = update.$set.lastStatusCode;
        }
        return { matchedCount: row ? 1 : 0, modifiedCount: row ? 1 : 0 };
      }),
    },
  };
});

jest.mock('../models/User');
jest.mock('../services/organization.service', () => ({
  organizationService: {
    getOrganizationForUser: jest.fn().mockResolvedValue(null),
    getSubscriptionForOrg: jest.fn().mockResolvedValue(null),
  },
}));
jest.mock('../services/breachCatalog.service', () => ({
  breachCatalogService: {
    getBreaches: jest.fn(),
    getBreachStats: jest.fn(),
    getBreachByName: jest.fn(),
  },
}));
jest.mock('../services/passwordChecker.service', () => ({
  passwordCheckerService: {
    lookupRange: jest.fn(),
  },
}));
jest.mock('../services/emailSearch.service', () => ({
  emailSearchService: {
    searchEmail: jest.fn(),
  },
}));
jest.mock('../services/domain.service', () => ({
  domainService: {
    searchDomain: jest.fn(),
  },
}));

describe('Step 9: API Access Keys, Public API & Usage Metering', () => {
  const app = createApp();
  const userAId = new Types.ObjectId().toString();
  const userBId = new Types.ObjectId().toString();
  const userAToken = generateAccessToken({ userId: userAId, role: 'user', email: 'alice@example.com' });
  const userBToken = generateAccessToken({ userId: userBId, role: 'user', email: 'bob@example.com' });

  beforeEach(() => {
    apiKeyStore.length = 0;
    usageStore.length = 0;
    resetApiKeyMemoryRateLimiter();
    jest.clearAllMocks();

    (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue(null);
    (organizationService.getSubscriptionForOrg as jest.Mock).mockResolvedValue(null);

    (User.findById as jest.Mock).mockImplementation((id: any) => ({
      select: jest.fn().mockResolvedValue({
        _id: id,
        email: id.toString() === userAId ? 'alice@example.com' : 'bob@example.com',
        role: 'user',
        status: 'active',
      }),
    }));

    (breachCatalogService.getBreachStats as jest.Mock).mockResolvedValue({
      totalBreaches: 1176,
      totalExposedAccounts: 14000000000,
    });

    (breachCatalogService.getBreachByName as jest.Mock).mockImplementation(async (id: string) =>
      id.toLowerCase() === 'adobe'
        ? { name: 'Adobe', title: 'Adobe', domain: 'adobe.com', pwnCount: 152445165 }
        : null
    );

    (breachCatalogService.getBreaches as jest.Mock).mockResolvedValue({
      breaches: [
        {
          name: 'Adobe',
          title: 'Adobe',
          domain: 'adobe.com',
          breachDate: '2013-10-04',
          pwnCount: 152445165,
        },
      ],
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    });

    (passwordCheckerService.lookupRange as jest.Mock).mockResolvedValue({
      prefix: '5BAA6',
      count: 1,
      source: 'hibp-range',
    });

    (emailSearchService.searchEmail as jest.Mock).mockResolvedValue({
      email: 'alice@example.com',
      exposed: true,
      breachCount: 1,
    });

    (domainService.searchDomain as jest.Mock).mockResolvedValue({
      domain: 'example.com',
      verified: false,
    });
  });

  it('creates an API key, returns plaintext once, and stores only its SHA-256 hash', async () => {
    const createRes = await request(app)
      .post('/api/v1/api-keys')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        name: 'CI Security Scanner',
        scopes: ['breaches:read', 'passwords:check'],
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);

    const { apiKey, plainTextKey } = createRes.body.data;
    expect(plainTextKey).toMatch(/^br_live_[a-f0-9]{48}$/);
    expect(apiKey.name).toBe('CI Security Scanner');
    expect(apiKey.status).toBe('active');
    expect(apiKey.scopes).toEqual(['breaches:read', 'passwords:check']);
    expect(apiKey.maskedKey).toContain('••••');
    expect(apiKey).not.toHaveProperty('hashedKey');
    expect(apiKey).not.toHaveProperty('plainTextKey');

    // Stored record has only SHA-256 hash, never plaintext
    expect(apiKeyStore).toHaveLength(1);
    const expectedHash = crypto.createHash('sha256').update(plainTextKey, 'utf8').digest('hex');
    expect(apiKeyStore[0].hashedKey).toBe(expectedHash);
    expect(apiKeyStore[0].hashedKey).toBe(hashApiKey(plainTextKey));
    expect(apiKeyStore[0].hashedKey).not.toBe(plainTextKey);

    // Listing keys must never return hashedKey or plaintext
    const listRes = await request(app)
      .get('/api/v1/api-keys')
      .set('Authorization', `Bearer ${userAToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.keys).toHaveLength(1);
    expect(listRes.body.data.keys[0]).not.toHaveProperty('hashedKey');
    expect(listRes.body.data.keys[0]).not.toHaveProperty('plainTextKey');
  });

  it('authenticates /api/v1/public requests, meters usage per call, and enforces scopes', async () => {
    const createRes = await request(app)
      .post('/api/v1/api-keys')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        name: 'Breach Feed Key',
        scopes: ['breaches:read'],
      });

    const plainKey = createRes.body.data.plainTextKey;
    const keyId = createRes.body.data.apiKey.id;

    // 1. Valid scoped public request succeeds via X-API-Key
    const breachRes = await request(app)
      .get('/api/v1/public/breaches?limit=5')
      .set('X-API-Key', plainKey);

    expect(breachRes.status).toBe(200);
    expect(breachRes.body.success).toBe(true);
    expect(breachRes.body.data.breaches).toHaveLength(1);
    expect(breachRes.headers['x-ratelimit-limit']).toBe('20');
    expect(breachRes.headers['x-ratelimit-remaining']).toBe('19');
    expect(breachRes.headers['x-ratelimit-daily-limit']).toBe('100');

    // 2. Bearer br_... format works on /api/v1/public/usage
    const usageSelfRes = await request(app)
      .get('/api/v1/public/usage')
      .set('Authorization', `Bearer ${plainKey}`);

    expect(usageSelfRes.status).toBe(200);
    expect(usageSelfRes.body.data.todayRequests).toBe(2);

    // 3. Usage endpoint on JWT management API shows increased count = 2 and lastUsedAt populated
    const statsRes = await request(app)
      .get('/api/v1/api-keys/usage?days=7')
      .set('Authorization', `Bearer ${userAToken}`);

    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.todayRequests).toBe(2);
    expect(statsRes.body.data.totalRequests).toBe(2);
    expect(statsRes.body.data.perKey[0].keyId).toBe(keyId);
    expect(statsRes.body.data.perKey[0].todayRequests).toBe(2);
    expect(statsRes.body.data.perKey[0].lastUsedAt).not.toBeNull();

    // 4. Out-of-scope endpoint fails with 403
    const forbiddenRes = await request(app)
      .post('/api/v1/public/passwords/range')
      .set('X-API-Key', plainKey)
      .send({ prefix: '5BAA6' });

    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.message).toMatch(/Insufficient API key scope/i);
  });

  it('rotates a key (old key immediately returns 401, new key succeeds) and revokes a key (401)', async () => {
    const createRes = await request(app)
      .post('/api/v1/api-keys')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        name: 'Rotatable Key',
        scopes: ['breaches:read', 'passwords:check'],
      });

    const originalKey = createRes.body.data.plainTextKey;
    const keyId = createRes.body.data.apiKey.id;

    // Initial call works
    const okBefore = await request(app)
      .get('/api/v1/public/breaches')
      .set('X-API-Key', originalKey);
    expect(okBefore.status).toBe(200);

    // Rotate key
    const rotateRes = await request(app)
      .post(`/api/v1/api-keys/${keyId}/rotate`)
      .set('Authorization', `Bearer ${userAToken}`);

    expect(rotateRes.status).toBe(200);
    const rotatedKey = rotateRes.body.data.plainTextKey;
    expect(rotatedKey).toMatch(/^br_live_[a-f0-9]{48}$/);
    expect(rotatedKey).not.toBe(originalKey);

    // Old key fails with 401
    const oldRejected = await request(app)
      .get('/api/v1/public/breaches')
      .set('X-API-Key', originalKey);
    expect(oldRejected.status).toBe(401);

    // New key works
    const newAccepted = await request(app)
      .post('/api/v1/public/passwords/range')
      .set('X-API-Key', rotatedKey)
      .send({ prefix: '5BAA6' });
    expect(newAccepted.status).toBe(200);

    // Revoke key
    const revokeRes = await request(app)
      .post(`/api/v1/api-keys/${keyId}/revoke`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.data.status).toBe('revoked');

    // Revoked key fails with 401
    const revokedRejected = await request(app)
      .get('/api/v1/public/breaches')
      .set('X-API-Key', rotatedKey);
    expect(revokedRejected.status).toBe(401);
    expect(revokedRejected.body.message).toMatch(/revoked/i);
  });

  it('rejects expired and missing API keys with 401', async () => {
    const missingRes = await request(app).get('/api/v1/public/breaches');
    expect(missingRes.status).toBe(401);

    const expiredSecret = 'br_live_' + 'a'.repeat(48);
    apiKeyStore.push(
      makeApiKeyRecord({
        owner: new Types.ObjectId(userAId),
        name: 'Expired Key',
        prefix: expiredSecret.slice(0, 16),
        last4: 'aaaa',
        hashedKey: hashApiKey(expiredSecret),
        scopes: ['breaches:read'],
        expiresAt: new Date(Date.now() - 60_000),
      })
    );

    const expiredRes = await request(app)
      .get('/api/v1/public/breaches')
      .set('X-API-Key', expiredSecret);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.message).toMatch(/expired/i);
  });

  it('enforces plan key-count limit (403) and per-key RPM rate limit (429)', async () => {
    // Free tier allows max 2 active keys and 20 RPM
    const r1 = await request(app)
      .post('/api/v1/api-keys')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ name: 'Key 1', scopes: ['breaches:read'] });
    const r2 = await request(app)
      .post('/api/v1/api-keys')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ name: 'Key 2', scopes: ['breaches:read'] });
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);

    // 3rd active key blocked by plan limit
    const r3 = await request(app)
      .post('/api/v1/api-keys')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ name: 'Key 3', scopes: ['breaches:read'] });
    expect(r3.status).toBe(403);

    // Send 20 requests within limit, then 21st hits 429
    const key1 = r1.body.data.plainTextKey;
    for (let i = 0; i < 20; i++) {
      const ok = await request(app)
        .get('/api/v1/public/breaches')
        .set('X-API-Key', key1);
      expect(ok.status).toBe(200);
    }

    const limited = await request(app)
      .get('/api/v1/public/breaches')
      .set('X-API-Key', key1);
    expect(limited.status).toBe(429);
    expect(limited.body.error).toBe('rate_limit_exceeded');
    expect(limited.headers['retry-after']).toBeDefined();
  });

  it('enforces daily quota limit (429) and cross-user key isolation (404)', async () => {
    const createRes = await request(app)
      .post('/api/v1/api-keys')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ name: 'User A Private Key', scopes: ['breaches:read'] });

    const keyId = createRes.body.data.apiKey.id;
    const keySecret = createRes.body.data.plainTextKey;

    // Cross-user rotate/revoke must return 404
    const crossRotate = await request(app)
      .post(`/api/v1/api-keys/${keyId}/rotate`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(crossRotate.status).toBe(404);

    const crossRevoke = await request(app)
      .post(`/api/v1/api-keys/${keyId}/revoke`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(crossRevoke.status).toBe(404);

    // Seed today's usage at free plan dailyLimit = 100
    usageStore.push({
      _id: new Types.ObjectId(),
      owner: new Types.ObjectId(userAId),
      apiKey: new Types.ObjectId(keyId),
      date: new Date().toISOString().slice(0, 10),
      requestsCount: 100,
      successCount: 100,
      errorCount: 0,
      rateLimitedCount: 0,
      lastEndpoint: '/api/v1/public/breaches',
      lastStatusCode: 200,
    });

    const quotaRes = await request(app)
      .get('/api/v1/public/breaches')
      .set('X-API-Key', keySecret);
    expect(quotaRes.status).toBe(429);
    expect(quotaRes.body.error).toBe('daily_quota_exceeded');
  });

  it('serves all remaining public endpoints, enforces scopes on each, and supports DELETE revoke', async () => {
    const createRes = await request(app)
      .post('/api/v1/api-keys')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        name: 'Full Scope Key',
        scopes: ['breaches:read', 'email:search', 'domain:lookup', 'passwords:check'],
      });

    const fullKey = createRes.body.data.plainTextKey;
    const keyId = createRes.body.data.apiKey.id;

    const statsRes = await request(app)
      .get('/api/v1/public/breaches/stats')
      .set('X-API-Key', fullKey);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.totalBreaches).toBe(1176);

    const detailRes = await request(app)
      .get('/api/v1/public/breaches/Adobe')
      .set('X-API-Key', fullKey);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.name).toBe('Adobe');

    const notFoundRes = await request(app)
      .get('/api/v1/public/breaches/NonExistentBreach123')
      .set('X-API-Key', fullKey);
    expect(notFoundRes.status).toBe(404);

    const emailRes = await request(app)
      .post('/api/v1/public/email/lookup')
      .set('X-API-Key', fullKey)
      .send({ email: 'alice@example.com' });
    expect(emailRes.status).toBe(200);
    expect(emailRes.body.data.email).toBe('alice@example.com');
    expect(emailSearchService.searchEmail).toHaveBeenCalledWith(
      expect.objectContaining({ id: userAId, email: 'alice@example.com' }),
      'alice@example.com',
      undefined,
      false
    );

    const domainRes = await request(app)
      .post('/api/v1/public/domain/lookup')
      .set('X-API-Key', fullKey)
      .send({ domain: 'example.com' });
    expect(domainRes.status).toBe(200);
    expect(domainRes.body.data.domain).toBe('example.com');

    // Limited key without email:search or domain:lookup fails with 403
    const narrowRes = await request(app)
      .post('/api/v1/api-keys')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ name: 'Readonly Key', scopes: ['breaches:read'] });
    const narrowKey = narrowRes.body.data.plainTextKey;

    const noEmailScope = await request(app)
      .post('/api/v1/public/email/lookup')
      .set('X-API-Key', narrowKey)
      .send({ email: 'alice@example.com' });
    expect(noEmailScope.status).toBe(403);

    const noDomainScope = await request(app)
      .post('/api/v1/public/domain/lookup')
      .set('X-API-Key', narrowKey)
      .send({ domain: 'example.com' });
    expect(noDomainScope.status).toBe(403);

    // DELETE /:id revokes key immediately
    const delRes = await request(app)
      .delete(`/api/v1/api-keys/${keyId}`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.status).toBe('revoked');

    const afterDelete = await request(app)
      .get('/api/v1/public/breaches/stats')
      .set('X-API-Key', fullKey);
    expect(afterDelete.status).toBe(401);
  });

  it('blocks suspended accounts from using API keys with 403', async () => {
    const createRes = await request(app)
      .post('/api/v1/api-keys')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ name: 'Suspended Owner Key', scopes: ['breaches:read'] });
    const keySecret = createRes.body.data.plainTextKey;

    (User.findById as jest.Mock).mockImplementationOnce(() => ({
      select: jest.fn().mockResolvedValue({
        _id: userAId,
        email: 'alice@example.com',
        role: 'user',
        status: 'suspended',
      }),
    }));

    const suspendedRes = await request(app)
      .get('/api/v1/public/breaches')
      .set('X-API-Key', keySecret);
    expect(suspendedRes.status).toBe(403);
    expect(suspendedRes.body.message).toMatch(/suspended/i);
  });

  it('enforces exact Free, Starter, Professional, and Enterprise plan limits and downgrades canceled subscriptions', async () => {
    const tierExpectations = [
      { slug: 'free', dbApiLimit: 0, maxKeys: 2, dailyLimit: 100, rpmLimit: 20 },
      { slug: 'starter', dbApiLimit: 500, maxKeys: 5, dailyLimit: 1000, rpmLimit: 60 },
      { slug: 'professional', dbApiLimit: 5000, maxKeys: 15, dailyLimit: 10000, rpmLimit: 300 },
      { slug: 'enterprise', dbApiLimit: 100000, maxKeys: 50, dailyLimit: 100000, rpmLimit: 1200 },
    ];

    const orgId = new Types.ObjectId().toString();
    (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue({
      _id: orgId,
    });

    for (const tier of tierExpectations) {
      apiKeyStore.length = 0;
      usageStore.length = 0;
      resetApiKeyMemoryRateLimiter();

      (organizationService.getSubscriptionForOrg as jest.Mock).mockResolvedValue({
        status: 'active',
        planId: { slug: tier.slug, apiLimit: tier.dbApiLimit },
      });

      const listRes = await request(app)
        .get('/api/v1/api-keys')
        .set('Authorization', `Bearer ${userAToken}`);

      expect(listRes.status).toBe(200);
      expect(listRes.body.data.limits).toEqual({
        maxKeys: tier.maxKeys,
        dailyLimit: tier.dailyLimit,
        rpmLimit: tier.rpmLimit,
        planSlug: tier.slug,
      });

      // Seed maxKeys active keys in store and confirm creating +1 returns 403
      let activeSecret = '';
      for (let i = 0; i < tier.maxKeys; i++) {
        const secret = `br_live_${tier.slug.slice(0, 4).padEnd(4, '0')}${String(i).padStart(44, '0')}`;
        if (i === 0) activeSecret = secret;
        apiKeyStore.push(
          makeApiKeyRecord({
            owner: new Types.ObjectId(userAId),
            name: `${tier.slug}-${i}`,
            prefix: secret.slice(0, 16),
            last4: secret.slice(-4),
            hashedKey: hashApiKey(secret),
            scopes: ['breaches:read'],
          })
        );
      }

      const overLimitCreate = await request(app)
        .post('/api/v1/api-keys')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ name: 'Over Limit', scopes: ['breaches:read'] });
      expect(overLimitCreate.status).toBe(403);

      // Verify X-RateLimit headers reflect tier limits
      const pubRes = await request(app)
        .get('/api/v1/public/breaches')
        .set('X-API-Key', activeSecret);
      expect(pubRes.status).toBe(200);
      expect(pubRes.headers['x-ratelimit-limit']).toBe(String(tier.rpmLimit));
      expect(pubRes.headers['x-ratelimit-daily-limit']).toBe(String(tier.dailyLimit));
    }

    // Canceled enterprise subscription falls back to free limits
    (organizationService.getSubscriptionForOrg as jest.Mock).mockResolvedValue({
      status: 'canceled',
      planId: { slug: 'enterprise', apiLimit: 100000 },
    });
    const canceledList = await request(app)
      .get('/api/v1/api-keys')
      .set('Authorization', `Bearer ${userAToken}`);
    expect(canceledList.body.data.limits).toEqual({
      maxKeys: 2,
      dailyLimit: 100,
      rpmLimit: 20,
      planSlug: 'free',
    });
  });
});
