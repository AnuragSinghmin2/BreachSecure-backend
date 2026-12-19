import crypto from 'crypto';
import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../app';
import { generateAccessToken } from '../utils/jwt';
import { resetApiKeyMemoryRateLimiter } from '../middleware/apiKeyAuth.middleware';
import { apiKeyService, hashApiKey } from '../services/apiKey.service';
import { breachCatalogService } from '../services/breachCatalog.service';
import { ApiKey } from '../models/ApiKey';
import { ApiUsageDaily } from '../models/ApiUsageDaily';
import { User } from '../models/User';
import { AuditLog } from '../models/AuditLog';
import { PlatformSetting } from '../models/PlatformSetting';
import { SubscriptionPlan } from '../models/SubscriptionPlan';

function makeChain(result: any) {
  const chain: any = {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    populate: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(result),
    exec: jest.fn().mockResolvedValue(result),
    then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

describe('Admin API Access (/admin/api-access) End-to-End Integration', () => {
  const app = createApp();
  const userId = new Types.ObjectId().toString();
  const adminId = new Types.ObjectId().toString();
  const superAdminId = new Types.ObjectId().toString();

  const userToken = generateAccessToken({ userId, email: 'user@example.com', role: 'user' });
  const adminToken = generateAccessToken({ userId: adminId, email: 'admin@example.com', role: 'admin' });
  const superAdminToken = generateAccessToken({
    userId: superAdminId,
    email: 'super@example.com',
    role: 'super_admin',
  });

  let auditEntries: any[] = [];
  let keysStore: any[] = [];

  beforeEach(() => {
    jest.restoreAllMocks();
    resetApiKeyMemoryRateLimiter();
    auditEntries = [];
    keysStore = [];

    jest.spyOn(AuditLog, 'create').mockImplementation((async (doc: any) => {
      const saved = { _id: new Types.ObjectId(), ...doc, createdAt: new Date() };
      auditEntries.push(saved);
      return saved;
    }) as any);
  });

  describe('RBAC & Authorization', () => {
    it('blocks standard user with 403 and blocks plain admin on key mutations', async () => {
      const userListRes = await request(app)
        .get('/api/admin/api-keys')
        .set('Authorization', `Bearer ${userToken}`);
      expect(userListRes.status).toBe(403);

      jest.spyOn(ApiKey, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(ApiKey, 'countDocuments').mockResolvedValue(0);

      const adminListRes = await request(app)
        .get('/api/admin/api-keys')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminListRes.status).toBe(200);

      const createRes = await request(app)
        .post('/api/admin/api-keys')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Blocked Key', scopes: ['breaches:read'] });
      expect(createRes.status).toBe(403);

      const keyId = new Types.ObjectId().toString();
      const patchRes = await request(app)
        .patch(`/api/admin/api-keys/${keyId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Updated' });
      expect(patchRes.status).toBe(403);

      const rotateRes = await request(app)
        .post(`/api/admin/api-keys/${keyId}/rotate`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(rotateRes.status).toBe(403);

      const revokeRes = await request(app)
        .post(`/api/admin/api-keys/${keyId}/revoke`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(revokeRes.status).toBe(403);
    });
  });

  describe('Key Creation, Hashing, Rotation, Update & Revocation', () => {
    it('creates keys with environment prefixes, hashes SHA-256, updates scopes/limits, rotates, and revokes with AuditLog', async () => {
      jest.spyOn(User, 'findOne').mockImplementation((() =>
        makeChain({ _id: new Types.ObjectId(userId) })) as any);
      jest.spyOn(ApiKey, 'create').mockImplementation((async (input: any) => {
        const doc: any = {
          _id: new Types.ObjectId(),
          ...input,
          lastUsedAt: null,
          revokedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          save: jest.fn().mockImplementation(async function (this: any) {
            this.updatedAt = new Date();
            return this;
          }),
        };
        keysStore.push(doc);
        return doc;
      }) as any);

      // 1. Create staging key assigned by ownerEmail with custom RPM override
      const createRes = await request(app)
        .post('/api/admin/api-keys')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: 'Staging SIEM',
          ownerEmail: 'user@example.com',
          environment: 'staging',
          scopes: ['breaches:read', 'domain:lookup'],
          expiresInDays: 90,
          rpmLimitOverride: 15,
          dailyLimitOverride: 500,
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.rawSecretToken).toMatch(/^br_stg_/);
      expect(createRes.body.data.environment).toBe('staging');
      expect(createRes.body.data.rpmLimitOverride).toBe(15);
      expect(createRes.body.data.dailyLimitOverride).toBe(500);
      expect(JSON.stringify(createRes.body.data)).not.toContain(createRes.body.rawSecretToken);
      expect(keysStore[0].hashedKey).toBe(
        crypto.createHash('sha256').update(createRes.body.rawSecretToken).digest('hex')
      );

      const keyId = String(keysStore[0]._id);

      // 2. PATCH scopes & rate limit overrides
      jest.spyOn(ApiKey, 'findById').mockImplementation(((id: string) => {
        const found = keysStore.find((k) => String(k._id) === String(id)) || null;
        return makeChain(found);
      }) as any);

      const patchRes = await request(app)
        .patch(`/api/admin/api-keys/${keyId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: 'Staging SIEM v2',
          scopes: ['breaches:read', 'passwords:check'],
          rpmLimitOverride: 10,
        });

      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.name).toBe('Staging SIEM v2');
      expect(patchRes.body.data.scopes).toEqual(['breaches:read', 'passwords:check']);
      expect(patchRes.body.data.rpmLimitOverride).toBe(10);

      // 3. Rotate key -> new br_stg_ token & updated SHA-256 hash
      const oldHash = keysStore[0].hashedKey;
      const rotateRes = await request(app)
        .post(`/api/admin/api-keys/${keyId}/rotate`)
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(rotateRes.status).toBe(200);
      expect(rotateRes.body.rawSecretToken).toMatch(/^br_stg_/);
      expect(rotateRes.body.rawSecretToken).not.toBe(createRes.body.rawSecretToken);
      expect(keysStore[0].hashedKey).not.toBe(oldHash);
      expect(keysStore[0].hashedKey).toBe(hashApiKey(rotateRes.body.rawSecretToken));

      // 4. Revoke key -> rejects subsequent rotation/update with 400
      jest.spyOn(ApiKey, 'findByIdAndUpdate').mockImplementation(((id: string, update: any) => {
        const found = keysStore.find((k) => String(k._id) === String(id));
        if (!found) return makeChain(null);
        found.revokedAt = update.$set.revokedAt;
        return makeChain(found);
      }) as any);

      const revokeRes = await request(app)
        .post(`/api/admin/api-keys/${keyId}/revoke`)
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(revokeRes.status).toBe(200);

      const rotateAfterRevoke = await request(app)
        .post(`/api/admin/api-keys/${keyId}/rotate`)
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(rotateAfterRevoke.status).toBe(400);

      expect(auditEntries.map((a) => a.action)).toEqual([
        'api_key.created',
        'api_key.updated',
        'api_key.rotated',
        'api_key.revoked',
      ]);
    });
  });

  describe('Server-side Search, Filters, Pagination & Real Summary', () => {
    it('supports pagination, status/environment/scope filters, owner search, and masks emails', async () => {
      const ownerObjId = new Types.ObjectId();
      const keyObjId = new Types.ObjectId();

      const userFindSpy = jest.spyOn(User, 'find').mockImplementation((() =>
        makeChain([{ _id: ownerObjId }])) as any);
      const keyFindSpy = jest.spyOn(ApiKey, 'find').mockImplementation((() =>
        makeChain([
          {
            _id: keyObjId,
            name: 'Prod Collector',
            prefix: 'br_live_abcd1234',
            last4: 'wxyz',
            environment: 'production',
            scopes: ['breaches:read', 'email:search'],
            rpmLimitOverride: 50,
            dailyLimitOverride: null,
            owner: { _id: ownerObjId, name: 'Alice Ops', email: 'alice.ops@corp.io', role: 'admin' },
            lastUsedAt: new Date(),
            revokedAt: null,
            expiresAt: null,
            createdAt: new Date(),
          },
        ])) as any);
      jest.spyOn(ApiKey, 'countDocuments').mockResolvedValue(25);
      jest.spyOn(ApiUsageDaily, 'aggregate').mockResolvedValue([
        {
          _id: keyObjId,
          requests30d: 42,
          errors30d: 2,
          rateLimited30d: 1,
          requests24h: 12,
          lastEndpoint: '/api/v1/public/breaches',
          lastStatusCode: 200,
        },
      ]);
      jest.spyOn(apiKeyService, 'resolvePlanLimits').mockResolvedValue({
        maxKeys: 15,
        dailyLimit: 10000,
        rpmLimit: 300,
        planSlug: 'professional',
      });

      const res = await request(app)
        .get('/api/admin/api-keys?page=2&limit=10&status=active&environment=production&scope=breaches:read&q=alice+[test]')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(userFindSpy).toHaveBeenCalled();
      expect(keyFindSpy).toHaveBeenCalled();
      expect(res.body.meta).toEqual({
        page: 2,
        limit: 10,
        total: 25,
        totalPages: 3,
      });
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]).toMatchObject({
        name: 'Prod Collector',
        clientName: 'Alice Ops',
        ownerEmail: 'a***@corp.io',
        planSlug: 'professional',
        environment: 'production',
        status: 'active',
        requests24h: 12,
        requests30d: 42,
        rpmLimit: 50,
        dailyLimit: 10000,
        rateLimit: '50 RPM / 10,000 day',
      });
      expect(JSON.stringify(res.body)).not.toContain('alice.ops@corp.io');
    });

    it('computes summary KPIs, deltaPercent, timeline, keyBreakdown, ownerBreakdown & recentActivity from DB', async () => {
      const ownerObjId = new Types.ObjectId();
      const keyObjId = new Types.ObjectId();
      const today = new Date().toISOString().slice(0, 10);

      jest
        .spyOn(ApiKey, 'countDocuments')
        .mockResolvedValueOnce(4) // totalKeys
        .mockResolvedValueOnce(3) // activeKeys
        .mockResolvedValueOnce(1) // revokedKeys
        .mockResolvedValueOnce(0); // expiredKeys

      jest
        .spyOn(ApiUsageDaily, 'aggregate')
        .mockResolvedValueOnce([
          { _id: today, requests: 20, success: 18, errors: 1, rateLimits: 1 },
        ])
        .mockResolvedValueOnce([{ _id: keyObjId, requests: 20, errors: 1, rateLimited: 1 }])
        .mockResolvedValueOnce([{ _id: ownerObjId, requests: 20, errors: 1, rateLimited: 1 }]);

      jest.spyOn(ApiKey, 'distinct').mockResolvedValue([ownerObjId]);
      jest.spyOn(ApiKey, 'aggregate').mockResolvedValueOnce([{ _id: ownerObjId, totalKeys: 4, activeKeys: 3 }]);
      jest.spyOn(ApiKey, 'find').mockImplementation((() =>
        makeChain([{ _id: keyObjId, name: 'Gateway Key', prefix: 'br_live_11112222', last4: '9999' }])) as any);
      jest.spyOn(User, 'find').mockImplementation((() =>
        makeChain([{ _id: ownerObjId, name: 'Bob', email: 'bob@acme.org', role: 'admin', status: 'active' }])) as any);
      jest.spyOn(AuditLog, 'find').mockImplementation((() =>
        makeChain([
          {
            _id: new Types.ObjectId(),
            action: 'api_key.created',
            actor: { email: 'super@example.com' },
            ip: '203.0.113.9',
            riskLevel: 'high',
            meta: { name: 'Gateway Key', prefix: 'br_live_11112222', last4: '9999' },
            createdAt: new Date(),
          },
        ])) as any);
      jest.spyOn(PlatformSetting, 'findOne').mockImplementation((() =>
        makeChain({
          apiAccess: { apiAccess: true, apiRateLimit: 'Plan-based', apiKeyExpiry: '365 Days' },
          security: { ipAllowlist: false },
        })) as any);
      jest.spyOn(SubscriptionPlan, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(apiKeyService, 'resolvePlanLimits').mockResolvedValue({
        maxKeys: 5,
        dailyLimit: 1000,
        rpmLimit: 60,
        planSlug: 'starter',
      });

      const res = await request(app)
        .get('/api/admin/api-keys/summary?days=7')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.totalKeys).toBe(4);
      expect(res.body.activeKeys).toBe(3);
      expect(res.body.requestsCount).toBe(20);
      expect(res.body.errorsThisMonth).toBe(1);
      expect(res.body.rateLimitHitsCount).toBe(1);
      expect(res.body.successRate).toBe(90);
      expect(res.body.timeline).toHaveLength(7);
      expect(res.body.keyBreakdown[0].name).toBe('Gateway Key');
      expect(res.body.ownerBreakdown[0].email).toBe('b***@acme.org');
      expect(res.body.recentActivity[0].actorEmail).toBe('s***@example.com');
      expect(res.body.recentActivity[0].ip).toBe('203.0.113.***');
      expect(JSON.stringify(res.body)).not.toContain('bob@acme.org');
      expect(JSON.stringify(res.body)).not.toContain('203.0.113.9');
    });
  });

  describe('Per-Key Rate Limit Override Enforcement on Public API', () => {
    it('enforces rpmLimitOverride cleanly with 429 and Retry-After headers', async () => {
      const rawKey = `br_live_${crypto.randomBytes(24).toString('hex')}`;
      const ownerId = new Types.ObjectId();
      const keyId = new Types.ObjectId();

      jest.spyOn(ApiKey, 'findOne').mockResolvedValue({
        _id: keyId,
        owner: ownerId,
        name: 'Strict Key',
        prefix: rawKey.slice(0, 16),
        last4: rawKey.slice(-4),
        hashedKey: hashApiKey(rawKey),
        scopes: ['breaches:read'],
        rpmLimitOverride: 2,
        dailyLimitOverride: 100,
        revokedAt: null,
        expiresAt: null,
      } as any);
      jest.spyOn(User, 'findById').mockImplementation((() =>
        makeChain({ _id: ownerId, email: 'owner@test.io', role: 'user', status: 'active' })) as any);
      jest.spyOn(apiKeyService, 'resolvePlanLimits').mockResolvedValue({
        maxKeys: 15,
        dailyLimit: 10000,
        rpmLimit: 300,
        planSlug: 'professional',
      });
      jest.spyOn(apiKeyService, 'getTodayRequestCountForKey').mockResolvedValue(0);
      jest.spyOn(apiKeyService, 'incrementRequestUsage').mockResolvedValue(new Date().toISOString().slice(0, 10));
      jest.spyOn(apiKeyService, 'recordResponseOutcome').mockResolvedValue(undefined);
      const rlSpy = jest.spyOn(apiKeyService, 'recordRateLimitedHit').mockResolvedValue(undefined);
      jest.spyOn(breachCatalogService, 'getBreaches').mockResolvedValue({
        breaches: [],
        pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
        syncStatus: null,
      } as any);

      const r1 = await request(app).get('/api/v1/public/breaches').set('X-API-Key', rawKey);
      const r2 = await request(app).get('/api/v1/public/breaches').set('X-API-Key', rawKey);
      const r3 = await request(app).get('/api/v1/public/breaches').set('X-API-Key', rawKey);

      expect(r1.status).toBe(200);
      expect(r1.headers['x-ratelimit-limit']).toBe('2');
      expect(r2.status).toBe(200);
      expect(r3.status).toBe(429);
      expect(r3.body.error).toBe('rate_limit_exceeded');
      expect(r3.headers['retry-after']).toBeDefined();
      expect(rlSpy).toHaveBeenCalledTimes(1);
    });
  });
});
