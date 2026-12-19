import { EventEmitter } from 'events';
import https from 'https';
import request from 'supertest';
import { Types } from 'mongoose';
import {
  buildBreachMergeKey,
  ensureBreachCatalogIndexes,
  groupIncomingBreachRecords,
  mergeBreachSourceRecords,
  parseHibpBreachRecord,
  parseXonBreachRecord,
  stripHtmlToPlainText,
} from '@breachradar/shared';
import { createApp } from '../app';
import { breachCatalogService } from '../services/breachCatalog.service';
import { BreachCatalog } from '../models/BreachCatalog';
import { CatalogSyncStatus } from '../models/CatalogSyncStatus';
import {
  getBreachProvider,
  HaveIBeenPwnedCatalogClient,
  hibpCatalogClient,
  HibpNotConfiguredError,
} from '../providers';
import { generateAccessToken } from '../utils/jwt';
import { reportGeneratorService } from '../services/reportGenerator.service';
import { auditBreachCatalog } from '../utils/auditBreachCatalog';
import { runCatalogSyncCli } from '../utils/syncBreachCatalog';
import { WatchlistItem } from '../models/WatchlistItem';
import { Alert } from '../models/Alert';
import { User } from '../models/User';

jest.mock('../models/WatchlistItem', () => ({
  WatchlistItem: { find: jest.fn() },
}));
jest.mock('../models/Alert', () => ({
  Alert: { find: jest.fn() },
}));
jest.mock('../models/User', () => ({
  User: { findById: jest.fn() },
}));

jest.mock('../models/BreachCatalog', () => ({
  BreachCatalog: {
    countDocuments: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    aggregate: jest.fn(),
    bulkWrite: jest.fn(),
    updateOne: jest.fn(),
    collection: {
      updateOne: jest.fn(),
    },
  },
}));

jest.mock('../models/CatalogSyncStatus', () => ({
  CatalogSyncStatus: {
    findOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
  },
}));

jest.mock('../providers', () => {
  const actual = jest.requireActual('../providers');
  return {
    ...actual,
    getBreachProvider: jest.fn(),
    hibpCatalogClient: {
      fetchAllBreaches: jest.fn(),
    },
  };
});

describe('Step 3b: Multi-Source Data Breaches Catalog', () => {
  const BC = BreachCatalog as any;
  const CSS = CatalogSyncStatus as any;
  const app = createApp();
  const userToken = generateAccessToken({
    userId: new Types.ObjectId().toString(),
    role: 'user',
    email: 'viewer@example.com',
  });
  const adminToken = generateAccessToken({
    userId: new Types.ObjectId().toString(),
    role: 'admin',
    email: 'admin@example.com',
  });

  beforeEach(() => {
    jest.clearAllMocks();
    CSS.findOne.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(null),
      exec: jest.fn().mockResolvedValue(null),
    });
    CSS.findOneAndUpdate.mockResolvedValue({});
  });

  // =========================================================================
  // 1. Merge & Deduplication Logic + Truthful Field Parsing
  // =========================================================================
  describe('1. Merge Key, Deduplication & Conflicting Values', () => {
    it('builds deterministic merge key from normalized domain + breach year + normalized name', () => {
      const k1 = buildBreachMergeKey({
        domain: 'HTTPS://www.Adobe.com/login',
        breachedDate: '2013-10-04',
        name: 'Adobe',
      });
      const k2 = buildBreachMergeKey({
        domain: 'adobe.com',
        breachedDate: '2013-10-04T00:00:00Z',
        name: 'Adobe!',
      });
      expect(k1).toBe('adobe.com::2013::adobe');
      expect(k1).toBe(k2);

      expect(
        buildBreachMergeKey({ domain: '', breachedDate: null, name: 'Collection #1' })
      ).toBe('nodomain::noyear::collection1');
    });

    it('keeps both source records when counts/dates differ and preserves per-source firstSeenAt', () => {
      const t1 = '2026-01-01T00:00:00.000Z';
      const t2 = '2026-01-02T00:00:00.000Z';
      const mergeKey = 'adobe.com::2013::adobe';

      const existingHibp = parseHibpBreachRecord(
        {
          Name: 'Adobe',
          Title: 'Adobe Systems',
          Domain: 'adobe.com',
          BreachDate: '2013-10-04',
          AddedDate: '2013-12-04T00:00:00Z',
          PwnCount: 152445165,
          Description: 'In October 2013, <b>153 million</b> Adobe accounts were breached.',
          DataClasses: ['Email addresses', 'Passwords'],
          IsVerified: true,
          IsSensitive: false,
          IsRetired: false,
          IsFabricated: false,
          IsSpamList: false,
          LogoPath: 'https://haveibeenpwned.com/Content/Images/PwnedLogos/Adobe.png',
        },
        t1
      )!;

      const incomingHibp = { ...existingHibp, firstSeenAt: t2, lastSyncedAt: t2 };
      const incomingXon = parseXonBreachRecord(
        {
          breachID: 'Adobe',
          domain: 'adobe.com',
          breachedDate: '2013-10-01',
          exposedRecords: 153000000,
          exposedData: 'Email addresses; Password hints',
          industry: 'Software',
          logo: 'https://xposedornot.com/adobe.png',
          verified: true,
        },
        t2
      )!;

      const merged = mergeBreachSourceRecords(
        mergeKey,
        [existingHibp],
        [incomingHibp, incomingXon]
      );

      expect(merged.sources).toHaveLength(2);
      const hibpRec = merged.sources.find((s) => s.source === 'haveibeenpwned')!;
      const xonRec = merged.sources.find((s) => s.source === 'xposedornot')!;

      // Conflicting counts & dates kept transparently per source
      expect(hibpRec.recordsCount).toBe(152445165);
      expect(xonRec.recordsCount).toBe(153000000);
      expect(hibpRec.breachedDate).toBe('2013-10-04');
      expect(xonRec.breachedDate).toBe('2013-10-01');

      // Per-source firstSeenAt preserved, lastSyncedAt updated
      expect(hibpRec.firstSeenAt).toBe(t1);
      expect(hibpRec.lastSyncedAt).toBe(t2);
      expect(xonRec.firstSeenAt).toBe(t2);

      // Unioned dataClasses, industry from XON, sanitized plain-text description, NO logoUrl
      expect(merged.dataClasses).toEqual(['Email addresses', 'Passwords', 'Password hints']);
      expect(merged.industry).toBe('Software');
      expect(merged.description).toBe('In October 2013, 153 million Adobe accounts were breached.');
      expect((merged as any).logoUrl).toBeUndefined();
    });

    it('never invents dates, industry, or dataClasses when missing from raw sources', () => {
      const parsedXon = parseXonBreachRecord(
        {
          breachID: 'MinimalXon',
          domain: '',
          exposedRecords: null,
        },
        '2026-01-01T00:00:00.000Z'
      )!;

      expect(parsedXon.domain).toBeNull();
      expect(parsedXon.breachedDate).toBeNull();
      expect(parsedXon.addedDate).toBeNull();
      expect(parsedXon.industry).toBeNull();
      expect(parsedXon.recordsCount).toBeNull();
      expect(parsedXon.description).toBeNull();
      expect(parsedXon.dataClasses).toEqual([]);
      expect((parsedXon as any).logoUrl).toBeUndefined();

      expect(stripHtmlToPlainText('<p>Alert &amp; <a href="x">Link</a></p>')).toBe(
        'Alert & Link'
      );
    });
  });

  // =========================================================================
  // 2. HIBP Parsing, Flag Handling & Retry-After Backoff
  // =========================================================================
  describe('2. HIBP API v3 Client Parsing & Retry-After Handling', () => {
    let httpsReqSpy: jest.SpyInstance;

    afterEach(() => {
      httpsReqSpy?.mockRestore();
    });

    it('excludes IsRetired, preserves Sensitive/Fabricated/SpamList, sends User-Agent, and respects Retry-After on 429', async () => {
      const client = new HaveIBeenPwnedCatalogClient();
      const acquireSpy = jest
        .spyOn(client.getRateLimiter(), 'acquire')
        .mockResolvedValue(undefined);

      let callCount = 0;
      const capturedHeaders: any[] = [];

      httpsReqSpy = jest.spyOn(https, 'request').mockImplementation((opts: any, cb: any) => {
        callCount += 1;
        capturedHeaders.push(opts.headers);
        const req = new EventEmitter() as any;
        req.destroy = jest.fn();
        req.end = jest.fn(() => {
          const res = new EventEmitter() as any;
          res.setEncoding = jest.fn();
          if (callCount === 1) {
            res.statusCode = 429;
            res.headers = { 'retry-after': '0' };
            cb(res);
            process.nextTick(() => res.emit('end'));
          } else {
            res.statusCode = 200;
            res.headers = {};
            const payload = JSON.stringify([
              {
                Name: 'RetiredBreach',
                Title: 'Old Retired',
                Domain: 'retired.example',
                BreachDate: '2011-01-01',
                PwnCount: 1000,
                DataClasses: ['Email addresses'],
                IsVerified: true,
                IsFabricated: false,
                IsSensitive: false,
                IsRetired: true,
                IsSpamList: false,
                LogoPath: 'https://haveibeenpwned.com/logo.png',
              },
              {
                Name: 'SensitiveSite',
                Title: 'Sensitive Breach',
                Domain: 'sens.example',
                BreachDate: '2022-05-10',
                AddedDate: '2022-06-01T00:00:00Z',
                PwnCount: 55000,
                Description: 'Breach description.',
                DataClasses: ['Email addresses', 'Passwords'],
                IsVerified: true,
                IsFabricated: false,
                IsSensitive: true,
                IsRetired: false,
                IsSpamList: false,
                LogoPath: 'https://haveibeenpwned.com/sens.png',
              },
              {
                Name: 'FakeLeak',
                Title: 'Fake Leak',
                Domain: '',
                BreachDate: '2021-02-02',
                PwnCount: 999,
                DataClasses: ['Email addresses'],
                IsVerified: false,
                IsFabricated: true,
                IsSensitive: false,
                IsRetired: false,
                IsSpamList: false,
              },
              {
                Name: 'SpamDump',
                Title: 'Spam List',
                Domain: '',
                BreachDate: '2020-08-08',
                PwnCount: 40000,
                DataClasses: ['Email addresses'],
                IsVerified: true,
                IsFabricated: false,
                IsSensitive: false,
                IsRetired: false,
                IsSpamList: true,
              },
            ]);
            cb(res);
            process.nextTick(() => {
              res.emit('data', payload);
              res.emit('end');
            });
          }
        });
        return req;
      });

      const result = await client.fetchAllBreaches({
        userAgent: 'BreachRadar-TestAgent/1.0',
        baseBackoffMs: 1,
      });

      expect(acquireSpy).toHaveBeenCalledTimes(2);
      expect(callCount).toBe(2);
      expect(capturedHeaders[0]['User-Agent']).toBe('BreachRadar-TestAgent/1.0');
      expect(result.rawFetchedCount).toBe(4);
      expect(result.retiredExcludedCount).toBe(1);
      expect(result.records).toHaveLength(3);

      expect(result.records.find((r) => r.sourceName === 'RetiredBreach')).toBeUndefined();
      const sensitive = result.records.find((r) => r.sourceName === 'SensitiveSite')!;
      expect(sensitive.isSensitive).toBe(true);
      expect((sensitive as any).logoPath).toBeUndefined();
      expect((sensitive as any).logoUrl).toBeUndefined();
      expect(result.records.find((r) => r.sourceName === 'FakeLeak')?.isFabricated).toBe(true);
      expect(result.records.find((r) => r.sourceName === 'SpamDump')?.isSpamList).toBe(true);
    });
  });

  // =========================================================================
  // 3. Dual-Source Sync Resilience (Partial Failures & 24h Skip)
  // =========================================================================
  describe('3. Dual-Source syncCatalog Resilience', () => {
    it('continues serving & ingesting XposedOrNot when HIBP fails, recording partial status', async () => {
      BC.countDocuments.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
      BC.findOne.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      });
      BC.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([]),
      });
      BC.bulkWrite.mockResolvedValue({ upsertedCount: 1 });

      (getBreachProvider as jest.Mock).mockReturnValue({
        name: 'MockProvider',
        searchBreaches: jest.fn().mockResolvedValue({
          breaches: [
            {
              id: 'canva',
              name: 'Canva',
              title: 'Canva',
              domain: 'canva.com',
              breachDate: '2019-05-24',
              addedDate: null,
              pwnCount: 137000000,
              description: 'Canva breach',
              dataClasses: ['Email addresses', 'Passwords'],
              severity: 'High',
              industry: 'Design',
              isVerified: true,
              isFabricated: false,
              isSensitive: false,
              isRetired: false,
              isSpamList: false,
            },
          ],
        }),
      });

      const origUa = process.env.BREACH_INTEL_USER_AGENT;
      process.env.BREACH_INTEL_USER_AGENT = 'BreachRadar-Test/1.0';
      try {
        (hibpCatalogClient.fetchAllBreaches as jest.Mock).mockRejectedValue(
          new Error('HIBP upstream timeout')
        );

        const res = await breachCatalogService.syncCatalog(true);

        expect(res.status).toBe('partial');
        expect(res.synced).toBe(1);
        expect(BC.bulkWrite).toHaveBeenCalledTimes(1);
        expect(CSS.findOneAndUpdate).toHaveBeenCalledWith(
          { key: 'global_breach_catalog' },
          expect.objectContaining({
            $set: expect.objectContaining({
              status: 'partial',
              'sources.xposedornot': expect.objectContaining({ status: 'succeeded', ingestedCount: 1 }),
              'sources.haveibeenpwned': expect.objectContaining({
                status: 'failed',
                lastError: 'HIBP upstream timeout',
              }),
            }),
          }),
          expect.any(Object)
        );
      } finally {
        if (origUa !== undefined) process.env.BREACH_INTEL_USER_AGENT = origUa;
        else delete process.env.BREACH_INTEL_USER_AGENT;
      }
    });

    it('fails fast and marks HIBP not_configured when BREACH_INTEL_USER_AGENT is missing or empty', async () => {
      const client = new HaveIBeenPwnedCatalogClient();
      const httpSpy = jest.spyOn(https, 'request');
      await expect(client.fetchAllBreaches({ userAgent: '   ' })).rejects.toThrow(
        HibpNotConfiguredError
      );
      expect(httpSpy).not.toHaveBeenCalled();
      httpSpy.mockRestore();

      BC.countDocuments.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
      BC.findOne.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      });
      BC.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([]),
      });
      BC.bulkWrite.mockResolvedValue({ upsertedCount: 1 });

      (getBreachProvider as jest.Mock).mockReturnValue({
        name: 'MockProvider',
        searchBreaches: jest.fn().mockResolvedValue({
          breaches: [
            {
              id: 'canva',
              name: 'Canva',
              domain: 'canva.com',
              breachDate: '2019-05-24',
              pwnCount: 100,
              dataClasses: ['Email addresses'],
              severity: 'High',
              isVerified: true,
            },
          ],
        }),
      });

      const origUa = process.env.BREACH_INTEL_USER_AGENT;
      process.env.BREACH_INTEL_USER_AGENT = '';
      try {
        const res = await breachCatalogService.syncCatalog(true);
        expect(hibpCatalogClient.fetchAllBreaches).not.toHaveBeenCalled();
        expect(res.sources?.haveibeenpwned.status).toBe('not_configured');
        expect(CSS.findOneAndUpdate).toHaveBeenCalledWith(
          { key: 'global_breach_catalog' },
          expect.objectContaining({
            $set: expect.objectContaining({
              'sources.haveibeenpwned': expect.objectContaining({
                status: 'not_configured',
              }),
            }),
          }),
          expect.any(Object)
        );
      } finally {
        if (origUa !== undefined) process.env.BREACH_INTEL_USER_AGENT = origUa;
        else delete process.env.BREACH_INTEL_USER_AGENT;
      }
    });

    it('skips sync if catalog was synced less than 24 hours ago', async () => {
      BC.countDocuments.mockResolvedValue(500);
      BC.findOne.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({ syncedAt: new Date() }),
      });

      const result = await breachCatalogService.syncCatalog(false);
      expect(result.synced).toBe(0);
      expect(result.total).toBe(500);
      expect(BC.bulkWrite).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 4. Stats Computation, True Asset Count & Unindexed Enrichment
  // =========================================================================
  describe('4. Stats Correctness & Truthful Enrichment', () => {
    it('excludes fabricated and spam lists by default and computes true uncapped totalDataClasses', async () => {
      BC.countDocuments
        .mockResolvedValueOnce(400) // totalBreaches (noise excluded)
        .mockResolvedValueOnce(12) // excludedFabricated
        .mockResolvedValueOnce(8); // excludedSpamList

      BC.aggregate
        .mockResolvedValueOnce([{ total: 12000000000 }]) // totalRecords
        .mockResolvedValueOnce([{ total: 42 }]) // true distinct totalDataClasses (> 8!)
        .mockResolvedValueOnce([
          { _id: 'Email addresses', count: 350 },
          { _id: 'Passwords', count: 280 },
        ]) // topDataClasses (limit 8)
        .mockResolvedValueOnce([
          { _id: 'Technology', count: 120 },
          { _id: 'Retail', count: 85 },
        ]) // topIndustries
        .mockResolvedValueOnce([
          { _id: '2013', count: 10, recordsCount: 500000 },
          { _id: '2024', count: 35, recordsCount: 900000 },
        ]) // breachesByYear
        .mockResolvedValueOnce([{ xposedornot: 300, haveibeenpwned: 250, merged: 150 }]); // sourceCounts

      const stats = await breachCatalogService.getBreachStats({ includeNoise: false });

      expect(BC.countDocuments).toHaveBeenCalledWith(
        expect.objectContaining({
          isRetired: { $ne: true },
          isFabricated: { $ne: true },
          isSpamList: { $ne: true },
        })
      );
      expect(stats.totalBreaches).toBe(400);
      expect(stats.totalRecords).toBe(12000000000);
      expect(stats.totalDataClasses).toBe(42);
      expect(stats.topDataClasses).toHaveLength(2);
      expect(stats.breachesByYear).toHaveLength(2);
      expect(stats.sourceCounts).toEqual({
        xposedornot: 300,
        haveibeenpwned: 250,
        merged: 150,
      });
      expect(stats.excludedCounts).toEqual({ fabricated: 12, spamList: 8 });
    });

    it('returns null (not invented strings/dates) when enriching an unindexed breach', async () => {
      BC.find.mockReturnValue({
        exec: jest.fn().mockResolvedValue([]),
      });

      const enriched = await breachCatalogService.enrichBreachNames(['UnknownLeak2025']);
      expect(enriched).toHaveLength(1);
      expect(enriched[0].name).toBe('UnknownLeak2025');
      expect(enriched[0].domain).toBeNull();
      expect(enriched[0].breachedDate).toBeNull();
      expect(enriched[0].industry).toBeNull();
      expect(enriched[0].recordsCount).toBeNull();
      expect(enriched[0].description).toBeNull();
      expect(enriched[0].dataClasses).toEqual([]);
      expect(enriched[0].isVerified).toBe(false);
    });
  });

  // =========================================================================
  // 5. REST Endpoints: Query Validation, Escaping, Attribution & Admin Auth
  // =========================================================================
  describe('5. REST API Validation, Regex Escaping, Attributions & Admin Guard', () => {
    it('validates query parameters cleanly (rejects invalid yearFrom > yearTo and minRecords > maxRecords)', async () => {
      const badYearRes = await request(app).get('/api/v1/breaches?yearFrom=2025&yearTo=2020');
      expect(badYearRes.status).toBe(400);

      const badRecRes = await request(app).get('/api/v1/breaches?minRecords=5000&maxRecords=100');
      expect(badRecRes.status).toBe(400);

      const badSourceRes = await request(app).get('/api/v1/breaches?source[$ne]=xposedornot');
      expect(badSourceRes.status).toBe(400);
    });

    it('escapes regex metacharacters to prevent ReDoS/NoSQL injection and returns source attributions without calling external APIs', async () => {
      const mockDoc = {
        _id: new Types.ObjectId(),
        mergeKey: 'adobe.com::2013::adobe',
        name: 'Adobe',
        title: 'Adobe Systems',
        domain: 'adobe.com',
        breachedDate: '2013-10-04',
        addedDate: '2013-12-04',
        description: 'Compromised accounts',
        industry: null,
        dataClasses: ['Email addresses', 'Passwords'],
        recordsCount: 152445165,
        severity: 'Critical',
        isVerified: true,
        isFabricated: false,
        isSensitive: false,
        isSpamList: false,
        sources: [
          {
            source: 'haveibeenpwned',
            sourceName: 'Adobe',
            recordsCount: 152445165,
            firstSeenAt: '2026-01-01T00:00:00.000Z',
            lastSyncedAt: '2026-01-01T00:00:00.000Z',
          },
          {
            source: 'xposedornot',
            sourceName: 'Adobe',
            recordsCount: 153000000,
            firstSeenAt: '2026-01-01T00:00:00.000Z',
            lastSyncedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      };

      BC.countDocuments.mockResolvedValue(1);
      BC.find.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([mockDoc]),
      });
      BC.aggregate.mockResolvedValue([{ totalRecords: 152445165 }]);

      const maliciousSearch = 'a(b)+[c].*$';
      const res = await request(app).get(
        `/api/v1/breaches?search=${encodeURIComponent(maliciousSearch)}&source=haveibeenpwned&verified=verified&sensitive=standard`
      );

      expect(res.status).toBe(200);
      expect(getBreachProvider).not.toHaveBeenCalled();
      expect(hibpCatalogClient.fetchAllBreaches).not.toHaveBeenCalled();

      const findQuery = BC.find.mock.calls[0][0];
      expect(findQuery.$or[0].name.$regex).toBe('a\\(b\\)\\+\\[c\\]\\.\\*\\$');
      expect(findQuery['sources.source']).toBe('haveibeenpwned');
      expect(findQuery.isVerified).toBe(true);
      expect(findQuery.isSensitive).toBe(false);

      const breach = res.body.data.breaches[0];
      expect(breach.attributions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            source: 'haveibeenpwned',
            label: 'Have I Been Pwned',
            url: 'https://haveibeenpwned.com',
            license: 'CC BY 4.0',
          }),
          expect.objectContaining({
            source: 'xposedornot',
            label: 'XposedOrNot',
            url: 'https://xposedornot.com',
          }),
        ])
      );
    });

    it('returns sync status from DB via GET /api/v1/breaches/sync-status without external network calls', async () => {
      CSS.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          status: 'partial',
          lastSyncAt: new Date('2026-12-01T10:00:00Z'),
          lastSuccessAt: new Date('2026-12-01T10:00:00Z'),
          sources: {
            xposedornot: { status: 'succeeded', ingestedCount: 500, fetchedCount: 500 },
            haveibeenpwned: {
              status: 'failed',
              lastError: 'HTTP 429',
              ingestedCount: 0,
              fetchedCount: 0,
            },
          },
        }),
      });
      BC.countDocuments.mockResolvedValue(500);

      const res = await request(app).get('/api/v1/breaches/sync-status');
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('partial');
      expect(res.body.data.totalCatalogCount).toBe(500);
      expect(res.body.data.sources.haveibeenpwned.lastError).toBe('HTTP 429');
      expect(hibpCatalogClient.fetchAllBreaches).not.toHaveBeenCalled();
    });

    it('enforces admin-only RBAC on POST /api/v1/breaches/sync', async () => {
      const unauth = await request(app).post('/api/v1/breaches/sync');
      expect(unauth.status).toBe(401);

      const userForbidden = await request(app)
        .post('/api/v1/breaches/sync')
        .set('Authorization', `Bearer ${userToken}`);
      expect(userForbidden.status).toBe(403);

      BC.countDocuments.mockResolvedValue(10);
      BC.findOne.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({ syncedAt: new Date() }),
      });

      const adminOk = await request(app)
        .post('/api/v1/breaches/sync')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminOk.status).toBe(200);
    });

    it('includes HIBP CC BY 4.0 and XposedOrNot attribution in generated reports', async () => {
      (User.findById as jest.Mock).mockReturnValue({
        lean: jest.fn().mockResolvedValue({ email: 'viewer@example.com' }),
      });
      (WatchlistItem.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockResolvedValue([]),
      });
      (Alert.find as jest.Mock).mockReturnValue({
        populate: jest.fn().mockReturnValue({
          sort: jest.fn().mockResolvedValue([]),
        }),
      });

      const report = await reportGeneratorService.generateReport({
        reportId: new Types.ObjectId().toString(),
        userId: new Types.ObjectId().toString(),
        type: 'exposure_summary',
        format: 'csv',
      });

      const csvText = report.buffer.toString('utf8');
      expect(csvText).toContain('Source: Have I Been Pwned');
      expect(csvText).toContain('https://haveibeenpwned.com');
      expect(csvText).toContain('CC BY 4.0');
      expect(csvText).toContain('Source: XposedOrNot');
      expect(csvText).toContain('https://xposedornot.com');
    });
  });

  // =========================================================================
  // 6. Catalog Audit Cleanup (--fix) & CLI Sync Exit Codes
  // =========================================================================
  describe('6. Catalog Audit Script & CLI Sync Script', () => {
    it('detects all invented catalog problems in dry-run without writing and nulls/unsets them in --fix mode', async () => {
      const syncTime = new Date('2026-11-01T10:00:00.000Z');
      const dirtyDoc = {
        _id: new Types.ObjectId(),
        name: 'LegacyFallbackLeak',
        domain: 'legacy.example',
        breachedDate: '2026-11-01T10:00:05.000Z', // matches syncedAt!
        syncedAt: syncTime,
        createdAt: syncTime,
        dataClasses: ['Email addresses'], // fallback without source backing
        industry: 'General',
        description: 'Breach intelligence logged in XposedOrNot index.',
        logoUrl: 'https://legacy.example/logo.png',
        sources: [],
      };
      const cleanDoc = {
        _id: new Types.ObjectId(),
        name: 'AuthenticBreach',
        domain: 'authentic.example',
        breachedDate: '2020-05-12',
        syncedAt: syncTime,
        dataClasses: ['Email addresses', 'Passwords'],
        industry: 'Software',
        description: 'Confirmed incident.',
        sources: [
          {
            source: 'haveibeenpwned',
            sourceName: 'AuthenticBreach',
            dataClasses: ['Email addresses', 'Passwords'],
            firstSeenAt: syncTime.toISOString(),
            lastSyncedAt: syncTime.toISOString(),
          },
        ],
      };

      BC.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([dirtyDoc, cleanDoc]),
      });

      const drySummary = await auditBreachCatalog({ fix: false, resync: false });
      expect(drySummary.fixMode).toBe(false);
      expect(drySummary.totalScanned).toBe(2);
      expect(drySummary.affectedRecords).toBe(1);
      expect(drySummary.problems).toEqual({
        dateEqualsSyncTime: 1,
        defaultEmailDataClass: 1,
        inventedIndustry: 1,
        inventedDescription: 1,
        hasLogoUrl: 1,
      });
      expect(BC.collection.updateOne).not.toHaveBeenCalled();

      BC.collection.updateOne.mockResolvedValue({ modifiedCount: 1 });
      const fixSummary = await auditBreachCatalog({ fix: true, resync: false });
      expect(fixSummary.fixMode).toBe(true);
      expect(fixSummary.fixedRecords).toBe(1);
      expect(BC.collection.updateOne).toHaveBeenCalledWith(
        { _id: dirtyDoc._id },
        {
          $set: expect.objectContaining({
            breachedDate: null,
            breachYear: '',
            dataClasses: [],
            industry: null,
            description: null,
          }),
          $unset: { logoUrl: '' },
        }
      );
    });

    it('runs CLI sync with per-source counts and returns exitCode 1 when both sources fail', async () => {
      const syncSpy = jest.spyOn(breachCatalogService, 'syncCatalog').mockResolvedValueOnce({
        synced: 2,
        total: 100,
        status: 'partial',
        sources: {
          xposedornot: {
            status: 'succeeded',
            fetched: 50,
            inserted: 1,
            updated: 49,
            merged: 10,
            failed: 0,
            error: null,
          },
          haveibeenpwned: {
            status: 'failed',
            fetched: 0,
            inserted: 0,
            updated: 0,
            merged: 0,
            failed: 1,
            retiredExcluded: 0,
            error: 'Network error',
          },
        },
      });

      const partialOut = await runCatalogSyncCli();
      expect(partialOut.exitCode).toBe(0);
      expect(partialOut.status).toBe('partial');

      syncSpy.mockResolvedValueOnce({
        synced: 0,
        total: 100,
        status: 'failed',
        sources: {
          xposedornot: {
            status: 'failed',
            fetched: 0,
            inserted: 0,
            updated: 0,
            merged: 0,
            failed: 1,
            error: 'XON error',
          },
          haveibeenpwned: {
            status: 'failed',
            fetched: 0,
            inserted: 0,
            updated: 0,
            merged: 0,
            failed: 1,
            retiredExcluded: 0,
            error: 'HIBP error',
          },
        },
      });

      const failOut = await runCatalogSyncCli();
      expect(failOut.exitCode).toBe(1);
      expect(failOut.status).toBe('failed');
      syncSpy.mockRestore();
    });
  });

  // =========================================================================
  // 7. Legacy Index Migration, ±1 Year Merge & Partial BulkWrite Failures
  // =========================================================================
  describe('7. Legacy Index Migration, ±1 Year Merge & Partial BulkWrite Failures', () => {
    it('merges records with matching domain & name when years differ by <= 1 (CTARS) and keeps > 1 year apart separate (Evite)', () => {
      const t = '2026-12-02T00:00:00.000Z';
      const incoming = [
        // CTARS: XON 2022 vs HIBP 2021 -> |2022 - 2021| === 1 -> SHOULD MERGE
        parseXonBreachRecord(
          {
            breachID: 'CTARS',
            domain: 'ctars.com.au',
            breachedDate: '2022-05-01T00:00:00+00:00',
            exposedRecords: 14000,
          },
          t
        )!,
        parseHibpBreachRecord(
          {
            Name: 'CTARS',
            Title: 'CTARS',
            Domain: 'ctars.com.au',
            BreachDate: '2021-05-21',
            PwnCount: 15000,
            DataClasses: ['Email addresses'],
            IsVerified: true,
          },
          t
        )!,
        // Evite: XON 2019 vs HIBP 2013 -> |2019 - 2013| === 6 > 1 -> STAY SEPARATE
        parseXonBreachRecord(
          {
            breachID: 'Evite',
            domain: 'evite.com',
            breachedDate: '2019-04-01T00:00:00+00:00',
            exposedRecords: 100000000,
          },
          t
        )!,
        parseHibpBreachRecord(
          {
            Name: 'Evite',
            Title: 'Evite',
            Domain: 'evite.com',
            BreachDate: '2013-08-11',
            PwnCount: 10100000,
            DataClasses: ['Email addresses'],
            IsVerified: true,
          },
          t
        )!,
      ];

      const groups = groupIncomingBreachRecords(incoming, []);
      expect(groups).toHaveLength(3);

      const ctars = groups.find((g) => g.mergeKey === 'ctars.com.au::2021::ctars')!;
      expect(ctars).toBeDefined();
      expect(ctars.incomingSources).toHaveLength(2);

      const evite2013 = groups.find((g) => g.mergeKey === 'evite.com::2013::evite')!;
      const evite2019 = groups.find((g) => g.mergeKey === 'evite.com::2019::evite')!;
      expect(evite2013.incomingSources).toHaveLength(1);
      expect(evite2019.incomingSources).toHaveLength(1);
    });

    it('drops legacy unique name_1 index, creates non-unique name_1 + unique mergeKey_1, and backfills legacy CyrusOne doc', async () => {
      const cyrusLegacyId = new Types.ObjectId();
      const fakeCollection = {
        indexes: jest.fn().mockResolvedValue([
          { name: '_id_', key: { _id: 1 } },
          { name: 'name_1', key: { name: 1 }, unique: true },
        ]),
        dropIndex: jest.fn().mockResolvedValue({ ok: 1 }),
        createIndex: jest.fn().mockResolvedValue('ok'),
        find: jest
          .fn()
          // 1st find: legacy docs missing mergeKey
          .mockReturnValueOnce({
            toArray: jest.fn().mockResolvedValue([
              {
                _id: cyrusLegacyId,
                name: 'CyrusOne',
                domain: 'cyrusone.com',
                breachedDate: '2026-08-01T00:00:00+00:00',
              },
            ]),
          })
          // 2nd find: existing claimed mergeKeys
          .mockReturnValueOnce({
            toArray: jest.fn().mockResolvedValue([]),
          }),
        updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
        deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 }),
      };

      const migrationRes = await ensureBreachCatalogIndexes(fakeCollection);
      expect(migrationRes.droppedLegacyUniqueName).toBe(true);
      expect(migrationRes.backfilledCount).toBe(1);
      expect(fakeCollection.dropIndex).toHaveBeenCalledWith('name_1');
      expect(fakeCollection.createIndex).toHaveBeenCalledWith(
        { name: 1 },
        expect.objectContaining({ name: 'name_1', unique: false })
      );
      expect(fakeCollection.createIndex).toHaveBeenCalledWith(
        { mergeKey: 1 },
        expect.objectContaining({ name: 'mergeKey_1', unique: true })
      );
      expect(fakeCollection.updateOne).toHaveBeenCalledWith(
        { _id: cyrusLegacyId },
        {
          $set: {
            mergeKey: 'cyrusone.com::2026::cyrusone',
            normalizedDomain: 'cyrusone.com',
            breachYear: '2026',
            normalizedName: 'cyrusone',
          },
        }
      );
    });

    it('uses ordered:false bulkWrite and reports honest per-source partial failure counts when one record fails', async () => {
      BC.countDocuments.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
      BC.findOne.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      });
      BC.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([
          {
            _id: new Types.ObjectId(),
            mergeKey: 'cyrusone.com::2026::cyrusone',
            normalizedDomain: 'cyrusone.com',
            breachYear: '2026',
            normalizedName: 'cyrusone',
            name: 'CyrusOne',
            domain: 'cyrusone.com',
            breachedDate: '2026-08-01T00:00:00+00:00',
            sources: [],
          },
        ]),
      });

      // HIBP puts CyrusOne + BadRecord; XON puts CyrusOne
      (getBreachProvider as jest.Mock).mockReturnValue({
        name: 'MockProvider',
        searchBreaches: jest.fn().mockResolvedValue({
          breaches: [
            {
              id: 'cyrusone',
              name: 'CyrusOne',
              domain: 'cyrusone.com',
              breachDate: '2026-08-01T00:00:00+00:00',
              pwnCount: 1000,
              dataClasses: ['Email addresses'],
              severity: 'Low',
              isVerified: true,
            },
          ],
        }),
      });

      const origUa = process.env.BREACH_INTEL_USER_AGENT;
      process.env.BREACH_INTEL_USER_AGENT = 'BreachRadar-Test/1.0';
      try {
        (hibpCatalogClient.fetchAllBreaches as jest.Mock).mockResolvedValue({
          rawFetchedCount: 2,
          retiredExcludedCount: 0,
          records: [
            parseHibpBreachRecord(
              {
                Name: 'CyrusOne',
                Domain: 'cyrusone.com',
                BreachDate: '2026-08-05',
                PwnCount: 1200,
                DataClasses: ['Email addresses'],
                IsVerified: true,
              },
              '2026-12-02T00:00:00Z'
            )!,
            parseHibpBreachRecord(
              {
                Name: 'BadRecord',
                Domain: 'bad.example',
                BreachDate: '2025-01-01',
                PwnCount: 500,
                DataClasses: ['Email addresses'],
                IsVerified: true,
              },
              '2026-12-02T00:00:00Z'
            )!,
          ],
        });

        // Index 0 = CyrusOne (existing, updates), Index 1 = BadRecord (fails write)
        BC.bulkWrite.mockImplementationOnce(async (ops: any[], opts: any) => {
          expect(opts).toEqual({ ordered: false });
          expect(ops).toHaveLength(2);
          const err: any = new Error('Bulk write partial failure');
          err.writeErrors = [{ index: 1, errmsg: 'Simulated write error on BadRecord' }];
          throw err;
        });

        const res = await breachCatalogService.syncCatalog(true);

        expect(res.status).toBe('partial');
        expect(res.sources?.xposedornot).toEqual(
          expect.objectContaining({
            status: 'succeeded',
            fetched: 1,
            updated: 1,
            merged: 1,
            failed: 0,
          })
        );
        expect(res.sources?.haveibeenpwned).toEqual(
          expect.objectContaining({
            status: 'partial',
            fetched: 2,
            updated: 1,
            merged: 1,
            failed: 1,
          })
        );
      } finally {
        if (origUa !== undefined) process.env.BREACH_INTEL_USER_AGENT = origUa;
        else delete process.env.BREACH_INTEL_USER_AGENT;
      }
    });
  });
});
