import { Types } from 'mongoose';
import { scanService } from '../services/scan.service';
import { alertService } from '../services/alert.service';
import { Scan } from '../models/Scan';
import { Alert } from '../models/Alert';
import { WatchlistItem } from '../models/WatchlistItem';
import { User } from '../models/User';
import { SearchHistory } from '../models/SearchHistory';
import * as queueModule from '../queues/monitoringQueue';
import * as providersModule from '../providers';
import { breachCatalogService } from '../services/breachCatalog.service';
import { emailSearchService } from '../services/emailSearch.service';
import { emailService } from '../services/email.service';
import { AppError } from '../middleware/error.middleware';
import {
  SharedOutgoingRateLimiter,
  IRateLimiterRedis,
  validateWorkerEnv,
  REQUIRED_WORKER_ENV_VARS,
} from '@breachradar/shared';

jest.mock('../models/Scan');
jest.mock('../models/Alert');
jest.mock('../models/WatchlistItem');
jest.mock('../models/User');
jest.mock('../models/SearchHistory');
jest.mock('../services/breachCatalog.service');
jest.mock('../services/emailSearch.service');
jest.mock('../services/email.service');
jest.mock('../providers');

describe('Step 6: Monitoring & Alerts Subsystem', () => {
  const userA = new Types.ObjectId().toString();
  const userB = new Types.ObjectId().toString();

  beforeEach(() => {
    jest.clearAllMocks();
    (emailService.sendAlertNotification as jest.Mock)?.mockResolvedValue(true);
  });

  // ---------------------------------------------------------------------------
  // 1. Shared Outgoing Rate Limiter Across Two Processes
  // ---------------------------------------------------------------------------
  describe('1. Shared Limiter Across Two Processes', () => {
    it('coordinates request budgets between backend and worker using shared Redis state', async () => {
      // Shared in-memory mock simulating shared Redis server state across two processes
      const zset = new Map<string, number>();
      let lastRequestVal: string | null = null;

      const mockRedis: IRateLimiterRedis = {
        zremrangebyscore: jest.fn(async (_key: string, _min: string | number, max: string | number) => {
          const maxNum = Number(max);
          for (const [member, score] of zset.entries()) {
            if (score <= maxNum) {
              zset.delete(member);
            }
          }
          return 0;
        }),
        zcard: jest.fn(async (_key: string) => zset.size),
        zrange: jest.fn(async () => []),
        zadd: jest.fn(async (_key: string, score: number, member: string) => {
          zset.set(member, score);
          return 1;
        }),
        expire: jest.fn(async () => 1),
        get: jest.fn(async () => lastRequestVal),
        set: jest.fn(async (_key: string, value: string) => {
          lastRequestVal = value;
          return 'OK';
        }),
      };

      // Process A (e.g. backend) and Process B (e.g. worker)
      const backendLimiter = new SharedOutgoingRateLimiter(mockRedis, {
        maxPerHour: 60,
        minIntervalMs: 10, // short interval for fast unit test
        keyPrefix: 'breachradar:ratelimit:xposedornot',
      });

      const workerLimiter = new SharedOutgoingRateLimiter(mockRedis, {
        maxPerHour: 60,
        minIntervalMs: 10,
        keyPrefix: 'breachradar:ratelimit:xposedornot',
      });

      // Backend acquires 1 request
      await backendLimiter.acquire();
      expect(zset.size).toBe(1);
      expect(mockRedis.zadd).toHaveBeenCalledTimes(1);

      // Worker acquires 1 request against same shared Redis
      await workerLimiter.acquire();
      expect(zset.size).toBe(2);
      expect(mockRedis.zadd).toHaveBeenCalledTimes(2);

      // Check remaining budget
      const remaining = await backendLimiter.getRemaining();
      expect(remaining).toBe(58); // 60 - 2

      // Verify that both processes query the identical shared Redis key
      expect(mockRedis.zcard).toHaveBeenCalledWith('breachradar:ratelimit:xposedornot:window');
    });

    it('falls back safely to in-memory limiting if Redis throws during acquire', async () => {
      const failingRedis: IRateLimiterRedis = {
        zremrangebyscore: jest.fn().mockRejectedValue(new Error('Redis connection lost')),
        zcard: jest.fn().mockRejectedValue(new Error('Redis connection lost')),
        zrange: jest.fn().mockRejectedValue(new Error('Redis connection lost')),
        zadd: jest.fn().mockRejectedValue(new Error('Redis connection lost')),
        expire: jest.fn().mockRejectedValue(new Error('Redis connection lost')),
        get: jest.fn().mockRejectedValue(new Error('Redis connection lost')),
        set: jest.fn().mockRejectedValue(new Error('Redis connection lost')),
      };

      const fallbackLimiter = new SharedOutgoingRateLimiter(failingRedis, {
        maxPerHour: 10,
        minIntervalMs: 5,
      });

      // Must not throw unhandled exception, falls back smoothly to in-memory window
      await expect(fallbackLimiter.acquire()).resolves.not.toThrow();
      const remaining = await fallbackLimiter.getRemaining();
      expect(remaining).toBe(9);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Baseline vs New Alerts
  // ---------------------------------------------------------------------------
  describe('2. Baseline vs New Alerts', () => {
    it('marks first scan findings as isBaseline: true and later scan findings as isBaseline: false', async () => {
      const scanId1 = new Types.ObjectId().toString();
      const mockScanDoc1: any = {
        _id: new Types.ObjectId(scanId1),
        owner: new Types.ObjectId(userA),
        status: 'pending',
        save: jest.fn().mockResolvedValue(true),
      };

      (Scan.findById as jest.Mock).mockResolvedValue(mockScanDoc1);
      (User.findById as jest.Mock).mockResolvedValue({
        _id: new Types.ObjectId(userA),
        email: 'userA@test.com',
        notificationsEnabled: true,
      });

      // First Scan Item (never_scanned, no lastCheckedAt)
      const firstScanItem: any = {
        _id: new Types.ObjectId(),
        owner: new Types.ObjectId(userA),
        type: 'email',
        value: 'firstscan@test.com',
        scanState: 'never_scanned',
        lastCheckedAt: null,
        save: jest.fn().mockResolvedValue(true),
      };

      (WatchlistItem.find as jest.Mock).mockResolvedValueOnce([firstScanItem]);

      const mockProvider1 = {
        lookupEmail: jest.fn().mockResolvedValue({
          rawBreachNames: ['HistoricBreach2021'],
          breaches: [{ name: 'HistoricBreach2021' }],
        }),
      };
      (providersModule.getBreachProvider as jest.Mock).mockReturnValue(mockProvider1);
      (breachCatalogService.enrichBreachNames as jest.Mock).mockResolvedValue([
        {
          name: 'HistoricBreach2021',
          recordsCount: 100000,
          dataClasses: ['Email'],
          breachedDate: '2021-01-01',
          severity: 'Medium',
        },
      ]);
      (emailSearchService.computeSeverity as jest.Mock).mockReturnValue({ label: 'Medium', score: 50 });

      // Mock Alert.create to inspect isBaseline
      let capturedFirstScanBaseline: boolean | undefined;
      (Alert.create as jest.Mock).mockImplementationOnce((payload: any) => {
        capturedFirstScanBaseline = payload.isBaseline;
        return Promise.resolve({ _id: new Types.ObjectId(), ...payload });
      });

      await scanService.processScanJob(scanId1, userA);

      // Verify first scan alert was saved as baseline
      expect(capturedFirstScanBaseline).toBe(true);

      // --- Second Scan (item now has lastCheckedAt, scanState = exposed) ---
      const scanId2 = new Types.ObjectId().toString();
      const mockScanDoc2: any = {
        _id: new Types.ObjectId(scanId2),
        owner: new Types.ObjectId(userA),
        status: 'pending',
        save: jest.fn().mockResolvedValue(true),
      };

      (Scan.findById as jest.Mock).mockResolvedValue(mockScanDoc2);

      const secondScanItem: any = {
        _id: firstScanItem._id,
        owner: new Types.ObjectId(userA),
        type: 'email',
        value: 'firstscan@test.com',
        scanState: 'exposed',
        lastCheckedAt: new Date(Date.now() - 24 * 60 * 60 * 1000), // scanned yesterday
        save: jest.fn().mockResolvedValue(true),
      };

      (WatchlistItem.find as jest.Mock).mockResolvedValueOnce([secondScanItem]);

      const mockProvider2 = {
        lookupEmail: jest.fn().mockResolvedValue({
          rawBreachNames: ['HistoricBreach2021', 'BrandNewBreach2026'],
          breaches: [{ name: 'HistoricBreach2021' }, { name: 'BrandNewBreach2026' }],
        }),
      };
      (providersModule.getBreachProvider as jest.Mock).mockReturnValue(mockProvider2);
      (breachCatalogService.enrichBreachNames as jest.Mock).mockResolvedValue([
        {
          name: 'BrandNewBreach2026',
          recordsCount: 2000000,
          dataClasses: ['Email', 'PasswordHash'],
          breachedDate: '2026-03-01',
          severity: 'High',
        },
      ]);

      let capturedSecondScanBaseline: boolean | undefined;
      (Alert.create as jest.Mock).mockImplementationOnce((payload: any) => {
        capturedSecondScanBaseline = payload.isBaseline;
        return Promise.resolve({ _id: new Types.ObjectId(), ...payload });
      });

      await scanService.processScanJob(scanId2, userA);

      // Verify second scan alert was NOT marked as baseline
      expect(capturedSecondScanBaseline).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. One Summary Email Per Run
  // ---------------------------------------------------------------------------
  describe('3. One Summary Email Per Run', () => {
    it('sends at most ONE consolidated summary email per scan run regardless of finding count', async () => {
      const scanId = new Types.ObjectId().toString();
      const mockScanDoc: any = {
        _id: new Types.ObjectId(scanId),
        owner: new Types.ObjectId(userA),
        status: 'pending',
        save: jest.fn().mockResolvedValue(true),
      };

      (Scan.findById as jest.Mock).mockResolvedValue(mockScanDoc);
      (User.findById as jest.Mock).mockResolvedValue({
        _id: new Types.ObjectId(userA),
        email: 'ceo@test.com',
        notificationsEnabled: true,
      });

      const item1: any = {
        _id: new Types.ObjectId(),
        owner: new Types.ObjectId(userA),
        type: 'email',
        value: 'user1@test.com',
        scanState: 'exposed',
        lastCheckedAt: new Date(),
        save: jest.fn().mockResolvedValue(true),
      };

      const item2: any = {
        _id: new Types.ObjectId(),
        owner: new Types.ObjectId(userA),
        type: 'email',
        value: 'user2@test.com',
        scanState: 'exposed',
        lastCheckedAt: new Date(),
        save: jest.fn().mockResolvedValue(true),
      };

      (WatchlistItem.find as jest.Mock).mockResolvedValue([item1, item2]);

      const mockProvider = {
        lookupEmail: jest.fn().mockResolvedValue({
          rawBreachNames: ['LeakA', 'LeakB'],
          breaches: [{ name: 'LeakA' }, { name: 'LeakB' }],
        }),
      };
      (providersModule.getBreachProvider as jest.Mock).mockReturnValue(mockProvider);
      (breachCatalogService.enrichBreachNames as jest.Mock).mockResolvedValue([
        { name: 'LeakA', severity: 'High' },
        { name: 'LeakB', severity: 'Critical' },
      ]);
      (emailSearchService.computeSeverity as jest.Mock).mockReturnValue({ label: 'High', score: 80 });

      // Mock Alert.create returning new alert each time
      (Alert.create as jest.Mock).mockResolvedValue({ _id: new Types.ObjectId() });

      await scanService.processScanJob(scanId, userA);

      // 4 findings created (2 per item), but exactly ONE consolidated summary email sent
      expect(emailService.sendAlertNotification).toHaveBeenCalledTimes(1);
      const emailArgs = (emailService.sendAlertNotification as jest.Mock).mock.calls[0];
      expect(emailArgs[0]).toBe('ceo@test.com');
      expect(emailArgs[1]).toContain('[BreachRadar Alert] New Breach Exposure(s) Detected');
      expect(emailArgs[2]).toContain('Security Alert: New Exposures Detected');
    });

    it('sends ZERO emails when no breaches are found (clean scan)', async () => {
      const scanId = new Types.ObjectId().toString();
      const mockScanDoc: any = {
        _id: new Types.ObjectId(scanId),
        owner: new Types.ObjectId(userA),
        status: 'pending',
        save: jest.fn().mockResolvedValue(true),
      };

      (Scan.findById as jest.Mock).mockResolvedValue(mockScanDoc);
      (User.findById as jest.Mock).mockResolvedValue({
        _id: new Types.ObjectId(userA),
        email: 'ceo@test.com',
        notificationsEnabled: true,
      });

      const cleanItem: any = {
        _id: new Types.ObjectId(),
        owner: new Types.ObjectId(userA),
        type: 'email',
        value: 'clean@test.com',
        scanState: 'never_scanned',
        save: jest.fn().mockResolvedValue(true),
      };

      (WatchlistItem.find as jest.Mock).mockResolvedValue([cleanItem]);

      const mockProvider = {
        lookupEmail: jest.fn().mockResolvedValue({ rawBreachNames: [], breaches: [] }),
      };
      (providersModule.getBreachProvider as jest.Mock).mockReturnValue(mockProvider);
      (breachCatalogService.enrichBreachNames as jest.Mock).mockResolvedValue([]);
      (emailSearchService.computeSeverity as jest.Mock).mockReturnValue({ label: 'Low', score: 0 });

      await scanService.processScanJob(scanId, userA);

      // Clean run: zero email alerts sent
      expect(emailService.sendAlertNotification).toHaveBeenCalledTimes(0);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Missing Env at Worker Startup
  // ---------------------------------------------------------------------------
  describe('4. Missing Env at Worker Startup', () => {
    it('validates that all required worker environment variables are present and flags missing ones', () => {
      expect(REQUIRED_WORKER_ENV_VARS).toEqual([
        'MONGODB_URI',
        'REDIS_URL',
        'ENCRYPTION_KEY',
        'HMAC_KEY',
        'BREACH_PROVIDER',
      ]);

      // Complete environment
      const completeEnv = {
        MONGODB_URI: 'mongodb://localhost:27017/test',
        REDIS_URL: 'redis://localhost:6379',
        ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        HMAC_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        BREACH_PROVIDER: 'xposedornot',
      };
      const completeRes = validateWorkerEnv(completeEnv);
      expect(completeRes.valid).toBe(true);
      expect(completeRes.missing).toHaveLength(0);

      // Missing MONGODB_URI and REDIS_URL
      const missingDbAndRedis = {
        ...completeEnv,
        MONGODB_URI: '',
        REDIS_URL: '',
      };
      const dbRes = validateWorkerEnv(missingDbAndRedis);
      expect(dbRes.valid).toBe(false);
      expect(dbRes.missing).toContain('MONGODB_URI');
      expect(dbRes.missing).toContain('REDIS_URL');

      // Missing ENCRYPTION_KEY and HMAC_KEY
      const missingKeys = {
        ...completeEnv,
        ENCRYPTION_KEY: '',
        HMAC_KEY: '',
      };
      const keysRes = validateWorkerEnv(missingKeys);
      expect(keysRes.valid).toBe(false);
      expect(keysRes.missing).toContain('ENCRYPTION_KEY');
      expect(keysRes.missing).toContain('HMAC_KEY');

      // Missing BREACH_PROVIDER
      const missingProvider = {
        ...completeEnv,
        BREACH_PROVIDER: '',
      };
      const providerRes = validateWorkerEnv(missingProvider);
      expect(providerRes.valid).toBe(false);
      expect(providerRes.missing).toContain('BREACH_PROVIDER');
    });
  });

  // ---------------------------------------------------------------------------
  // 5. Scan Failed Never Becoming Clean
  // ---------------------------------------------------------------------------
  describe('5. Scan Failed Never Becoming Clean', () => {
    it('marks item as scan_failed with error message when provider throws, never clean', async () => {
      const scanId = new Types.ObjectId().toString();
      const mockScanDoc: any = {
        _id: new Types.ObjectId(scanId),
        owner: new Types.ObjectId(userA),
        status: 'pending',
        save: jest.fn().mockResolvedValue(true),
      };

      (Scan.findById as jest.Mock).mockResolvedValue(mockScanDoc);
      (User.findById as jest.Mock).mockResolvedValue({
        _id: new Types.ObjectId(userA),
        email: 'userA@test.com',
        notificationsEnabled: true,
      });

      const mockItem: any = {
        _id: new Types.ObjectId(),
        owner: new Types.ObjectId(userA),
        type: 'email',
        value: 'failing-target@test.com',
        scanState: 'never_scanned',
        save: jest.fn().mockResolvedValue(true),
      };

      (WatchlistItem.find as jest.Mock).mockResolvedValue([mockItem]);

      // Mock provider to throw network or rate-limit error
      const mockProvider = {
        lookupEmail: jest.fn().mockRejectedValue(new Error('Provider rate limit exceeded (HTTP 429)')),
      };
      (providersModule.getBreachProvider as jest.Mock).mockReturnValue(mockProvider);

      await scanService.processScanJob(scanId, userA);

      // Verify the item state was set to 'scan_failed', NEVER 'clean'
      expect(mockItem.scanState).toBe('scan_failed');
      expect(mockItem.scanError).toBe('Provider rate limit exceeded (HTTP 429)');
      expect(mockItem.save).toHaveBeenCalled();

      // Verify scan document status
      expect(mockScanDoc.status).toBe('failed');
      expect(mockScanDoc.error).toContain('Provider or network unavailable');
    });
  });

  // ---------------------------------------------------------------------------
  // 6. User Isolation
  // ---------------------------------------------------------------------------
  describe('6. User Isolation', () => {
    it('prevents User B from accessing or resolving User A alerts', async () => {
      const alertId = new Types.ObjectId().toString();

      // Alert belongs to User A; query with User B yields null
      (Alert.findOne as jest.Mock).mockReturnValue({
        populate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(null),
        }),
      });

      await expect(
        alertService.markAlertStatus(userB, alertId, 'resolved')
      ).rejects.toThrow(AppError);

      try {
        await alertService.markAlertStatus(userB, alertId, 'resolved');
      } catch (err: any) {
        expect(err.statusCode).toBe(404);
        expect(err.message).toContain('Alert not found or access denied');
      }
    });

    it('filters scan history by authenticated owner ID only', async () => {
      (Scan.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          skip: jest.fn().mockReturnValue({
            limit: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue([]),
            }),
          }),
        }),
      });
      (Scan.countDocuments as jest.Mock).mockResolvedValue(0);

      await scanService.getScanHistory(userA);

      const findQuery = (Scan.find as jest.Mock).mock.calls[0][0];
      expect(findQuery.owner).toEqual(new Types.ObjectId(userA));
    });
  });

  // ---------------------------------------------------------------------------
  // 7. Manual Scan Cooldown Enforcement
  // ---------------------------------------------------------------------------
  describe('7. Manual Scan Cooldown Enforcement', () => {
    it('rejects manual scan with 429 when recent manual scan occurred within 15 minutes', async () => {
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

      const mockRecentScan = {
        _id: new Types.ObjectId(),
        owner: new Types.ObjectId(userA),
        trigger: 'manual',
        startedAt: fiveMinutesAgo,
      };

      (Scan.findOne as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockRecentScan),
        }),
      });

      await expect(scanService.triggerManualScan(userA)).rejects.toThrow(AppError);

      try {
        await scanService.triggerManualScan(userA);
      } catch (err: any) {
        expect(err.statusCode).toBe(429);
        expect(err.message).toContain('Manual scan cooldown active');
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 8. Redis Down Behavior
  // ---------------------------------------------------------------------------
  describe('8. Redis Down Behavior', () => {
    it('returns queue_unavailable status gracefully without throwing 500 when Redis is down', async () => {
      (Scan.findOne as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(null),
        }),
      });

      // Spy on isQueueAvailable to simulate offline Redis
      jest.spyOn(queueModule, 'isQueueAvailable').mockResolvedValue(false);

      const result = await scanService.triggerManualScan(userA);

      expect(result.success).toBe(false);
      expect(result.status).toBe('queue_unavailable');
      expect(result.message).toContain('Monitoring queue service is temporarily offline');
      expect(Scan.create).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // 9. Quota Isolation: Scans Do Not Create SearchHistory Records
  // ---------------------------------------------------------------------------
  describe('9. Quota Isolation: Scans Do Not Consume Search Quota', () => {
    it('confirms watchlist scan processing does NOT create SearchHistory entries or call searchEmail', async () => {
      const scanId = new Types.ObjectId().toString();
      const mockScanDoc: any = {
        _id: new Types.ObjectId(scanId),
        owner: new Types.ObjectId(userA),
        status: 'pending',
        save: jest.fn().mockResolvedValue(true),
      };

      (Scan.findById as jest.Mock).mockResolvedValue(mockScanDoc);
      (User.findById as jest.Mock).mockResolvedValue({
        _id: new Types.ObjectId(userA),
        email: 'user@test.com',
        notificationsEnabled: false,
      });

      const mockItem: any = {
        _id: new Types.ObjectId(),
        owner: new Types.ObjectId(userA),
        type: 'email',
        value: 'isolated-quota@test.com',
        scanState: 'clean',
        save: jest.fn().mockResolvedValue(true),
      };

      (WatchlistItem.find as jest.Mock).mockResolvedValueOnce([mockItem]);

      const mockProvider = {
        lookupEmail: jest.fn().mockResolvedValue({
          rawBreachNames: [],
          breaches: [],
        }),
      };
      (providersModule.getBreachProvider as jest.Mock).mockReturnValue(mockProvider);

      await scanService.processScanJob(scanId, userA);

      // Verify Scan and WatchlistItem were updated
      expect(mockScanDoc.save).toHaveBeenCalled();
      expect(mockItem.save).toHaveBeenCalled();

      // Critically verify SearchHistory was NEVER called and searchEmail was NEVER called
      expect(SearchHistory.create).not.toHaveBeenCalled();
      expect(emailSearchService.searchEmail).not.toHaveBeenCalled();
    });
  });
});
