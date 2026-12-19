import crypto from 'crypto';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app';
import { sanitizeValue } from '../middleware/sanitize.middleware';
import { redactSensitive, redactStringSecrets, sanitizeUrlForLog, logger } from '../utils/logger';
import { AppCache, breachCatalogCache } from '../utils/cache';
import { BreachCatalog } from '../models/BreachCatalog';
import { CatalogSyncStatus } from '../models/CatalogSyncStatus';
import { breachCatalogService } from '../services/breachCatalog.service';
import { billingService } from '../services/billing.service';
import { AuthService } from '../services/auth.service';
import { User } from '../models/User';
import { RefreshToken } from '../models/RefreshToken';
import * as redisConfig from '../config/redis';
import * as envModule from '../config/env';

describe('Step 14: Security, Performance, Caching & Health Hardening', () => {
  const app = createApp();

  beforeEach(() => {
    jest.restoreAllMocks();
    breachCatalogCache.clearMemory();
  });

  // ─── 1. Security Headers & CORS ─────────────────────────────────────────────

  it('sets Helmet security headers and disables x-powered-by', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
  });

  it('allows whitelisted CORS origin and blocks untrusted origins without ACAO or 500', async () => {
    const allowedRes = await request(app)
      .get('/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const blockedRes = await request(app)
      .get('/health')
      .set('Origin', 'https://evil-attacker.example');
    expect(blockedRes.status).toBeLessThan(500);
    expect(blockedRes.status).toBe(200);
    expect(blockedRes.headers['access-control-allow-origin']).toBeUndefined();

    const blockedPreflight = await request(app)
      .options('/api/v1/plans')
      .set('Origin', 'https://evil-attacker.example')
      .set('Access-Control-Request-Method', 'GET');
    expect(blockedPreflight.status).toBeLessThan(500);
    expect(blockedPreflight.headers['access-control-allow-origin']).toBeUndefined();
  });

  // ─── 2. NoSQL Injection & Prototype Pollution Sanitization ───────────────────

  it('strips MongoDB $ operators, dotted keys, prototype pollution keys, and null bytes', () => {
    const malicious = {
      email: 'alice@example.com\0',
      password: { $ne: '' },
      nested: { 'user.role': 'super_admin', safe: 'ok' },
      items: [{ $gt: 0, keep: 42 }],
    } as Record<string, any>;
    Object.defineProperty(malicious, '__proto__', {
      value: { polluted: true },
      enumerable: true,
    });

    const clean = sanitizeValue(malicious) as Record<string, any>;
    expect(clean.email).toBe('alice@example.com');
    expect(clean.password).toEqual({});
    expect(clean.nested).toEqual({ safe: 'ok' });
    expect(clean.items).toEqual([{ keep: 42 }]);
    expect(Object.prototype.hasOwnProperty.call(clean, '__proto__')).toBe(false);
  });

  it('does not alter legitimate strings containing dollar signs, dots, or URLs (no false positives)', () => {
    const legit = {
      priceLabel: '$49.99/mo',
      description: 'Cost is $100.50 USD for 2.5 seats',
      callbackUrl: 'https://example.com/webhooks/v1.0?event=alert.created&mode=live',
      email: 'first.last+security@acme.io',
      tags: ['$priority', 'v1.2.3'],
    };

    const output = sanitizeValue(legit);
    expect(output).toEqual(legit);
  });

  it('preserves Stripe req.rawBody byte-for-byte past sanitizeInput for HMAC verification', async () => {
    const payload = JSON.stringify({
      id: 'evt_raw_test',
      type: 'invoice.paid',
      data: { object: { metadata: { $gt: 0, plan: 'pro' } } },
    });
    const timestamp = Math.floor(Date.now() / 1000);
    const sig = crypto
      .createHmac('sha256', envModule.env.STRIPE_WEBHOOK_SECRET)
      .update(`${timestamp}.${payload}`)
      .digest('hex');

    const webhookSpy = jest
      .spyOn(billingService, 'handleStripeWebhook')
      .mockResolvedValue({ received: true, idempotentDuplicate: false, eventType: 'invoice.paid' });

    const res = await request(app)
      .post('/api/v1/billing/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', `t=${timestamp},v1=${sig}`)
      .send(payload);

    expect(res.status).toBe(200);
    expect(webhookSpy).toHaveBeenCalledTimes(1);
    const capturedRaw = webhookSpy.mock.calls[0][0];
    expect(Buffer.isBuffer(capturedRaw)).toBe(true);
    expect(capturedRaw.toString('utf8')).toBe(payload);
  });

  it('sanitizes incoming HTTP request bodies against $gt/$ne injection before handlers execute', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: { $ne: null },
        password: { $gt: '' },
      });

    // Zod validation receives sanitized {} instead of $ne/$gt operator objects -> clean 400
    expect(res.status).toBe(400);
  });

  // ─── 3. Log Redaction Without Sensitive Data ────────────────────────────────

  it('redacts passwords, tokens, API keys, DB credentials, and URL query tokens from logs', () => {
    const redactedObj = redactSensitive({
      email: 'alice@example.com',
      password: 'MySecretPassword123!',
      accessToken: 'jwt-header.payload.sig',
      nested: {
        hashedKey: 'abc123',
        webhookUrlEncrypted: 'cipher:xyz',
      },
      msg: 'Calling mongodb+srv://admin:SuperPass@cluster.mongodb.net/db with Bearer eyJ123.abc.sig',
    }) as Record<string, any>;

    expect(redactedObj.email).toBe('alice@example.com');
    expect(redactedObj.password).toBe('[REDACTED]');
    expect(redactedObj.accessToken).toBe('[REDACTED]');
    expect(redactedObj.nested.hashedKey).toBe('[REDACTED]');
    expect(redactedObj.nested.webhookUrlEncrypted).toBe('[REDACTED]');
    expect(redactedObj.msg).not.toContain('SuperPass');
    expect(redactedObj.msg).not.toContain('eyJ123.abc.sig');
    expect(redactStringSecrets('key=br_live_998877665544')).toBe('key=br_live_[REDACTED]');
    expect(sanitizeUrlForLog('/api/v1/auth/verify-email?token=secret123&next=home')).toBe(
      '/api/v1/auth/verify-email?token=[REDACTED]&next=home'
    );

    const levelSym = Symbol.for('level');
    const transformed: any = logger.format.transform({
      level: 'info',
      message: 'Connected with Bearer secretJwt123',
      password: 'plain',
      [levelSym]: 'info',
    });
    expect(transformed[levelSym]).toBe('info');
    expect(transformed.password).toBe('[REDACTED]');
    expect(transformed.message).toBe('Connected with Bearer [REDACTED]');
  });

  // ─── 4. Health & Readiness Endpoints ────────────────────────────────────────

  it('GET /health returns 200 and GET /readyz returns 503 when Mongo or Redis is down', async () => {
    const healthRes = await request(app).get('/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.status).toBe('ok');

    jest.spyOn(redisConfig, 'isRedisHealthy').mockResolvedValue(false);
    const readyNoMongo = await request(app).get('/readyz');
    expect(readyNoMongo.status).toBe(503);
    expect(readyNoMongo.body.status).toBe('not_ready');
    expect(readyNoMongo.body.checks.redis).toBe('unavailable');

    const origState = mongoose.connection.readyState;
    const origDb = mongoose.connection.db;
    const origProd = envModule.env.IS_PRODUCTION;
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
    Object.defineProperty(mongoose.connection, 'db', {
      value: { admin: () => ({ ping: async () => ({ ok: 1 }) }) },
      configurable: true,
    });
    (envModule.env as any).IS_PRODUCTION = true;

    try {
      const readyNoRedisProd = await request(app).get('/readyz');
      expect(readyNoRedisProd.status).toBe(503);
      expect(readyNoRedisProd.body.status).toBe('not_ready');
      expect(readyNoRedisProd.body.checks).toEqual({ mongodb: 'ok', redis: 'unavailable' });
    } finally {
      Object.defineProperty(mongoose.connection, 'readyState', { value: origState, configurable: true });
      Object.defineProperty(mongoose.connection, 'db', { value: origDb, configurable: true });
      (envModule.env as any).IS_PRODUCTION = origProd;
    }
  });

  it('GET /api/v1/health/ready returns 200 when MongoDB ping succeeds in non-production', async () => {
    const origState = mongoose.connection.readyState;
    const origDb = mongoose.connection.db;
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
    Object.defineProperty(mongoose.connection, 'db', {
      value: { admin: () => ({ ping: async () => ({ ok: 1 }) }) },
      configurable: true,
    });
    jest.spyOn(redisConfig, 'isRedisHealthy').mockResolvedValue(true);

    try {
      const res = await request(app).get('/api/v1/health/ready');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ready');
      expect(res.body.checks).toEqual({ mongodb: 'ok', redis: 'ok' });
    } finally {
      Object.defineProperty(mongoose.connection, 'readyState', { value: origState, configurable: true });
      Object.defineProperty(mongoose.connection, 'db', { value: origDb, configurable: true });
    }
  });

  // ─── 5. Breach Catalog Caching & Invalidation ───────────────────────────────

  it('evicts oldest entry at memory cache capacity and expires entries after TTL', async () => {
    process.env.ENABLE_CACHE_IN_TEST = 'true';
    jest.spyOn(redisConfig, 'getRedisClient').mockReturnValue(null);
    const cache = new AppCache('step15_cache_test', 2);

    try {
      await cache.set('k1', { v: 1 }, 60);
      await cache.set('k2', { v: 2 }, 60);
      await cache.set('k3', { v: 3 }, 60); // Evicts k1

      expect(await cache.get('k1')).toBeNull();
      expect(await cache.get('k2')).toEqual({ v: 2 });
      expect(await cache.get('k3')).toEqual({ v: 3 });

      const nowSpy = jest.spyOn(Date, 'now');
      nowSpy.mockReturnValue(100_000);
      await cache.set('ttl_key', { fresh: true }, 5);
      expect(await cache.get('ttl_key')).toEqual({ fresh: true });

      nowSpy.mockReturnValue(106_000);
      expect(await cache.get('ttl_key')).toBeNull();
    } finally {
      delete process.env.ENABLE_CACHE_IN_TEST;
    }
  });

  it('caches BreachCatalog getBreachStats results and invalidates cache cleanly', async () => {
    process.env.ENABLE_CACHE_IN_TEST = 'true';
    try {
      const countSpy = jest.spyOn(BreachCatalog, 'countDocuments').mockResolvedValue(10);
      const aggSpy = jest.spyOn(BreachCatalog, 'aggregate').mockResolvedValue([]);
      jest.spyOn(CatalogSyncStatus, 'findOne').mockImplementation((() => ({
        select: () => ({ lean: () => Promise.resolve(null) }),
      })) as any);

      const first = await breachCatalogService.getBreachStats();
      const second = await breachCatalogService.getBreachStats();

      expect(first.totalBreaches).toBe(10);
      expect(second.totalBreaches).toBe(10);
      // Second call served entirely from cache without re-querying DB
      expect(countSpy).toHaveBeenCalledTimes(3);
      expect(aggSpy).toHaveBeenCalledTimes(6);

      await breachCatalogCache.delByPrefix('');
      await breachCatalogService.getBreachStats();
      expect(countSpy).toHaveBeenCalledTimes(6);
    } finally {
      delete process.env.ENABLE_CACHE_IN_TEST;
    }
  });

  // ─── 6. Production Env Secrets Assertions & AuthService Coverage ─────────────

  it('rejects placeholder ENCRYPTION_KEY / HMAC_KEY when validateEnv runs in production', () => {
    const origProd = envModule.env.IS_PRODUCTION;
    const origEnc = envModule.env.ENCRYPTION_KEY;
    const origHmac = envModule.env.HMAC_KEY;
    (envModule.env as any).IS_PRODUCTION = true;
    (envModule.env as any).ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef';
    (envModule.env as any).HMAC_KEY = '';

    try {
      expect(() => envModule.validateEnv()).toThrow(/ENCRYPTION_KEY/);
    } finally {
      (envModule.env as any).IS_PRODUCTION = origProd;
      (envModule.env as any).ENCRYPTION_KEY = origEnc;
      (envModule.env as any).HMAC_KEY = origHmac;
    }
  });

  it('AuthService.resetPassword revokes active refresh sessions and resets lockout counters', async () => {
    const authService = new AuthService();
    const fakeUser: any = {
      _id: new mongoose.Types.ObjectId(),
      email: 'reset@example.com',
      passwordHash: 'oldhash',
      failedLoginAttempts: 4,
      lockoutUntil: new Date(Date.now() + 60_000),
      save: jest.fn().mockResolvedValue(true),
    };

    jest.spyOn(User, 'findOne').mockImplementation((() => ({
      select: jest.fn().mockResolvedValue(fakeUser),
    })) as any);
    const updateManySpy = jest.spyOn(RefreshToken, 'updateMany').mockResolvedValue({ modifiedCount: 2 } as any);

    const ok = await authService.resetPassword('valid-reset-token', 'StrongNewPass#2026!');
    expect(ok).toBe(true);
    expect(fakeUser.failedLoginAttempts).toBe(0);
    expect(fakeUser.lockoutUntil).toBeUndefined();
    expect(fakeUser.passwordHash).toMatch(/^\$2[ab]\$/);
    expect(updateManySpy).toHaveBeenCalledTimes(1);
  });
});
