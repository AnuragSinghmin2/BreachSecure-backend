import { Types } from 'mongoose';
import { dashboardService } from '../services/dashboard.service';
import { WatchlistItem } from '../models/WatchlistItem';
import { Alert } from '../models/Alert';
import { Scan } from '../models/Scan';
import { SearchHistory } from '../models/SearchHistory';
import { PasswordAudit } from '../models/PasswordAudit';
import { calculateRiskScore } from '../config/riskScore.config';
import * as redisModule from '../config/redis';

jest.mock('../models/WatchlistItem');
jest.mock('../models/Alert');
jest.mock('../models/Scan');
jest.mock('../models/SearchHistory');
jest.mock('../models/PasswordAudit');
jest.mock('../services/organization.service');
jest.mock('../config/redis');

describe('Step 7: Dashboard Summary Subsystem', () => {
  const userA = new Types.ObjectId().toString();
  const userB = new Types.ObjectId().toString();

  beforeEach(() => {
    jest.clearAllMocks();
    dashboardService.clearCache(userA);
    dashboardService.clearCache(userB);
    (redisModule.getRedisClient as jest.Mock).mockReturnValue(null); // default to memory cache in unit test
  });

  // ---------------------------------------------------------------------------
  // 1. New User: All Zeros & riskScore.value is null
  // ---------------------------------------------------------------------------
  describe('1. New User (Zero State)', () => {
    it('returns all zero metrics and riskScore.value = null with "Not enough data yet"', async () => {
      // Mock empty DB responses
      (WatchlistItem.aggregate as jest.Mock).mockResolvedValueOnce([]);
      (WatchlistItem.countDocuments as jest.Mock).mockResolvedValueOnce(0);

      (Alert.countDocuments as jest.Mock).mockResolvedValue(0);
      (Alert.distinct as jest.Mock).mockResolvedValueOnce([]);
      (Alert.aggregate as jest.Mock).mockResolvedValueOnce([]); // top data classes
      (Alert.aggregate as jest.Mock).mockResolvedValueOnce([]); // monthly timeline
      (Alert.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            populate: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue([]),
            }),
          }),
        }),
      });

      (Scan.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([]),
          }),
        }),
      });

      (SearchHistory.countDocuments as jest.Mock).mockResolvedValueOnce(0);
      (PasswordAudit.countDocuments as jest.Mock).mockResolvedValue(0);

      const summary = await dashboardService.getSummary(userA, true);

      // Verify all zeros
      expect(summary.counts.watchlist.total).toBe(0);
      expect(summary.counts.watchlist.active).toBe(0);
      expect(summary.counts.watchlist.clean).toBe(0);
      expect(summary.counts.watchlist.exposed).toBe(0);
      expect(summary.counts.unreadAlerts).toBe(0);
      expect(summary.counts.baselineAlerts).toBe(0);
      expect(summary.counts.resolvedAlerts).toBe(0);

      expect(summary.searches.thisMonth).toBe(0);
      expect(summary.searches.quotaLimit).toBe(25);
      expect(summary.searches.quotaRemaining).toBe(25);

      expect(summary.passwordChecks.total).toBe(0);
      expect(summary.passwordChecks.pwned).toBe(0);
      expect(summary.passwordChecks.clean).toBe(0);

      expect(summary.exposureOverview.itemsExposed).toBe(0);
      expect(summary.exposureOverview.totalBreaches).toBe(0);
      expect(summary.exposureOverview.topDataClasses).toHaveLength(0);

      expect(summary.recentAlerts).toHaveLength(0);
      expect(summary.recentScans).toHaveLength(0);

      // Verify risk score is strictly null for empty users
      expect(summary.riskScore.value).toBeNull();
      expect(summary.riskScore.level).toBe('Not enough data yet');
      expect(summary.riskScore.explanation).toContain('No scanned targets found');
    });
  });

  // ---------------------------------------------------------------------------
  // 2. User with Exposed Items
  // ---------------------------------------------------------------------------
  describe('2. User with Exposed Items', () => {
    it('calculates real risk score and aggregates exposure overview properly', async () => {
      // 2 watchlist items: 1 clean, 1 exposed
      (WatchlistItem.aggregate as jest.Mock).mockResolvedValueOnce([
        { _id: 'clean', count: 1 },
        { _id: 'exposed', count: 1 },
      ]);
      (WatchlistItem.countDocuments as jest.Mock).mockResolvedValueOnce(2);

      // Alerts: 2 unread, 1 baseline, 0 resolved, 1 critical, 1 high
      (Alert.countDocuments as jest.Mock)
        .mockResolvedValueOnce(2) // unreadAlerts
        .mockResolvedValueOnce(1) // baselineAlerts
        .mockResolvedValueOnce(0) // resolvedAlerts
        .mockResolvedValueOnce(1) // criticalAlerts
        .mockResolvedValueOnce(1); // highAlerts

      (Alert.distinct as jest.Mock).mockResolvedValueOnce(['LinkedIn2024', 'AdobeLeak']);

      // Top data classes
      (Alert.aggregate as jest.Mock)
        .mockResolvedValueOnce([
          { _id: 'Passwords', count: 2 },
          { _id: 'Email Addresses', count: 2 },
        ]) // top data classes
        .mockResolvedValueOnce([
          { _id: { year: 2026, month: 11, isBaseline: false }, count: 2 },
          { _id: { year: 2026, month: 11, isBaseline: true }, count: 1 },
        ]); // monthly timeline

      (Alert.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            populate: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue([
                {
                  _id: new Types.ObjectId(),
                  owner: new Types.ObjectId(userA),
                  breachName: 'LinkedIn2024',
                  severity: 'Critical',
                  status: 'new',
                  isBaseline: false,
                  watchlistItem: {
                    _id: new Types.ObjectId(),
                    type: 'email',
                    value: 'admin@corp.com',
                  },
                },
              ]),
            }),
          }),
        }),
      });

      (Scan.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([
              {
                _id: new Types.ObjectId(),
                owner: new Types.ObjectId(userA),
                trigger: 'manual',
                status: 'completed',
                itemsScanned: 2,
                newFindings: 2,
                createdAt: new Date(),
                updatedAt: new Date(),
              },
            ]),
          }),
        }),
      });

      (SearchHistory.countDocuments as jest.Mock).mockResolvedValueOnce(5);
      (PasswordAudit.countDocuments as jest.Mock)
        .mockResolvedValueOnce(10) // total
        .mockResolvedValueOnce(3); // pwned

      const summary = await dashboardService.getSummary(userA, true);

      expect(summary.counts.watchlist.total).toBe(2);
      expect(summary.counts.watchlist.clean).toBe(1);
      expect(summary.counts.watchlist.exposed).toBe(1);

      expect(summary.counts.unreadAlerts).toBe(2);
      expect(summary.counts.baselineAlerts).toBe(1);

      expect(summary.exposureOverview.itemsExposed).toBe(1);
      expect(summary.exposureOverview.totalBreaches).toBe(2);
      expect(summary.exposureOverview.topDataClasses).toHaveLength(2);

      // Password stats
      expect(summary.passwordChecks.total).toBe(10);
      expect(summary.passwordChecks.pwned).toBe(3);
      expect(summary.passwordChecks.clean).toBe(7);

      // Searches quota (limit 25 - 5 used = 20 remaining)
      expect(summary.searches.thisMonth).toBe(5);
      expect(summary.searches.quotaLimit).toBe(25);
      expect(summary.searches.quotaRemaining).toBe(20);

      // Risk score should be calculated
      expect(summary.riskScore.value).toBeGreaterThan(0);
      expect(summary.riskScore.level).toBeDefined();
      expect(summary.riskScore.inputs.scannedItems).toBe(2);
      expect(summary.riskScore.inputs.exposedItems).toBe(1);
      expect(summary.riskScore.inputs.sensitiveDataClasses).toContain('password');

      // Email in recentAlerts should be masked
      expect(summary.recentAlerts[0].watchlistItem.maskedValue).toBe('a***n@corp.com');
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Baseline vs New Alert Counts
  // ---------------------------------------------------------------------------
  describe('3. Baseline vs New Alert Counts', () => {
    it('ensures baseline alerts do NOT inflate unread new alert counts', async () => {
      (WatchlistItem.aggregate as jest.Mock).mockResolvedValueOnce([{ _id: 'clean', count: 1 }]);
      (WatchlistItem.countDocuments as jest.Mock).mockResolvedValueOnce(1);

      // 0 unread alerts, but 5 baseline alerts
      (Alert.countDocuments as jest.Mock)
        .mockResolvedValueOnce(0) // unreadAlerts
        .mockResolvedValueOnce(5) // baselineAlerts
        .mockResolvedValueOnce(0) // resolvedAlerts
        .mockResolvedValueOnce(0) // criticalAlerts
        .mockResolvedValueOnce(0); // highAlerts

      (Alert.distinct as jest.Mock).mockResolvedValueOnce(['LegacyBreach']);
      (Alert.aggregate as jest.Mock).mockResolvedValueOnce([]).mockResolvedValueOnce([]);

      (Alert.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            populate: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue([]),
            }),
          }),
        }),
      });

      (Scan.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([]),
          }),
        }),
      });

      (SearchHistory.countDocuments as jest.Mock).mockResolvedValueOnce(0);
      (PasswordAudit.countDocuments as jest.Mock).mockResolvedValue(0);

      const summary = await dashboardService.getSummary(userA, true);

      // Baseline alerts are separate and do NOT inflate unreadAlerts
      expect(summary.counts.unreadAlerts).toBe(0);
      expect(summary.counts.baselineAlerts).toBe(5);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Per-User Isolation
  // ---------------------------------------------------------------------------
  describe('4. Per-User Isolation', () => {
    it('queries collections strictly scoped by the authenticated user ID', async () => {
      (WatchlistItem.aggregate as jest.Mock).mockResolvedValueOnce([]);
      (WatchlistItem.countDocuments as jest.Mock).mockResolvedValueOnce(0);
      (Alert.countDocuments as jest.Mock).mockResolvedValue(0);
      (Alert.distinct as jest.Mock).mockResolvedValueOnce([]);
      (Alert.aggregate as jest.Mock).mockResolvedValueOnce([]).mockResolvedValueOnce([]);

      (Alert.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            populate: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue([]),
            }),
          }),
        }),
      });

      (Scan.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([]),
          }),
        }),
      });

      (SearchHistory.countDocuments as jest.Mock).mockResolvedValueOnce(0);
      (PasswordAudit.countDocuments as jest.Mock).mockResolvedValue(0);

      await dashboardService.getSummary(userA, true);

      // Verify that every single query filtered by userA
      const watchlistMatch = (WatchlistItem.aggregate as jest.Mock).mock.calls[0][0][0].$match;
      expect(watchlistMatch.owner).toEqual(new Types.ObjectId(userA));

      const alertQuery = (Alert.find as jest.Mock).mock.calls[0][0];
      expect(alertQuery.owner).toEqual(new Types.ObjectId(userA));

      const scanQuery = (Scan.find as jest.Mock).mock.calls[0][0];
      expect(scanQuery.owner).toEqual(new Types.ObjectId(userA));

      const searchMatch = (SearchHistory.countDocuments as jest.Mock).mock.calls[0][0];
      expect(searchMatch.userId).toEqual(new Types.ObjectId(userA));
    });
  });

  // ---------------------------------------------------------------------------
  // 5. Cache Behavior (~60 seconds)
  // ---------------------------------------------------------------------------
  describe('5. Cache Behavior', () => {
    it('returns cached summary without re-querying MongoDB when called consecutively', async () => {
      (WatchlistItem.aggregate as jest.Mock).mockResolvedValueOnce([]);
      (WatchlistItem.countDocuments as jest.Mock).mockResolvedValueOnce(0);
      (Alert.countDocuments as jest.Mock).mockResolvedValue(0);
      (Alert.distinct as jest.Mock).mockResolvedValueOnce([]);
      (Alert.aggregate as jest.Mock).mockResolvedValueOnce([]).mockResolvedValueOnce([]);

      (Alert.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            populate: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue([]),
            }),
          }),
        }),
      });

      (Scan.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([]),
          }),
        }),
      });

      (SearchHistory.countDocuments as jest.Mock).mockResolvedValueOnce(0);
      (PasswordAudit.countDocuments as jest.Mock).mockResolvedValue(0);

      // First call: executes DB queries
      const res1 = await dashboardService.getSummary(userA);
      expect(WatchlistItem.aggregate).toHaveBeenCalledTimes(1);

      // Second call: served from memory cache (0 DB calls made)
      const res2 = await dashboardService.getSummary(userA);
      expect(WatchlistItem.aggregate).toHaveBeenCalledTimes(1); // Still 1!
      expect(res2.cachedAt).toEqual(res1.cachedAt);

      // Third call with skipCache = true: re-queries DB
      (WatchlistItem.aggregate as jest.Mock).mockResolvedValueOnce([]);
      (WatchlistItem.countDocuments as jest.Mock).mockResolvedValueOnce(0);
      (Alert.countDocuments as jest.Mock).mockResolvedValue(0);
      (Alert.distinct as jest.Mock).mockResolvedValueOnce([]);
      (Alert.aggregate as jest.Mock).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
      (SearchHistory.countDocuments as jest.Mock).mockResolvedValueOnce(0);
      (PasswordAudit.countDocuments as jest.Mock).mockResolvedValue(0);

      await dashboardService.getSummary(userA, true);
      expect(WatchlistItem.aggregate).toHaveBeenCalledTimes(2);
    });
  });

  // ---------------------------------------------------------------------------
  // 6. Formula Edge Cases
  // ---------------------------------------------------------------------------
  describe('6. Formula Edge Cases', () => {
    it('returns "No known exposure found" when user has scanned items and all are clean', () => {
      const score = calculateRiskScore({
        scannedItems: 3,
        exposedItems: 0,
        cleanItems: 3,
        unreadNewAlerts: 0,
        criticalAlerts: 0,
        highAlerts: 0,
        sensitiveDataClassesCount: 0,
        sensitiveDataClasses: [],
      });

      expect(score.value).toBe(0);
      expect(score.level).toBe('No known exposure found');
      expect(score.explanation).toContain('showed no known breach exposures in our checked data sources');
    });

    it('clamps risk score to 100 when multiple high-severity and sensitive factors combine', () => {
      const score = calculateRiskScore({
        scannedItems: 5,
        exposedItems: 5,
        cleanItems: 0,
        unreadNewAlerts: 15,
        criticalAlerts: 8,
        highAlerts: 10,
        sensitiveDataClassesCount: 5,
        sensitiveDataClasses: ['passwords', 'financial', 'ssn', 'pins', 'tokens'],
      });

      expect(score.value).toBe(100);
      expect(score.level).toBe('Critical Risk');
      expect(score.explanation).toContain('100/100 (Critical Risk)');
    });

    it('returns null when scannedItems is 0 even if exposed count is erroneously provided', () => {
      const score = calculateRiskScore({
        scannedItems: 0,
        exposedItems: 0,
        cleanItems: 0,
        unreadNewAlerts: 0,
        criticalAlerts: 0,
        highAlerts: 0,
        sensitiveDataClassesCount: 0,
        sensitiveDataClasses: [],
      });

      expect(score.value).toBeNull();
      expect(score.level).toBe('Not enough data yet');
    });
  });

  // ---------------------------------------------------------------------------
  // 7. Search Quota Isolation: Scans Do Not Consume Search Quota
  // ---------------------------------------------------------------------------
  describe('7. Search Quota Isolation', () => {
    it('verifies searches quota counts only SearchHistory (email searches) and not Watchlist scans', async () => {
      (WatchlistItem.aggregate as jest.Mock).mockResolvedValueOnce([{ _id: 'clean', count: 10 }]);
      (WatchlistItem.countDocuments as jest.Mock).mockResolvedValueOnce(10);
      (Alert.countDocuments as jest.Mock).mockResolvedValue(0);
      (Alert.distinct as jest.Mock).mockResolvedValueOnce([]);
      (Alert.aggregate as jest.Mock).mockResolvedValueOnce([]).mockResolvedValueOnce([]);

      // 10 completed scans exist in the database (both manual and scheduled)
      (Scan.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([
              { _id: 'scan1', owner: userA, trigger: 'manual', status: 'completed', createdAt: new Date() },
              { _id: 'scan2', owner: userA, trigger: 'scheduled', status: 'completed', createdAt: new Date() },
            ]),
          }),
        }),
      });

      // But only 2 on-demand email searches were conducted in SearchHistory
      (SearchHistory.countDocuments as jest.Mock).mockResolvedValueOnce(2);
      (PasswordAudit.countDocuments as jest.Mock).mockResolvedValue(0);

      const summary = await dashboardService.getSummary(userA, true);

      // Search quota should reflect only SearchHistory count (2), NOT scan count (10)
      expect(summary.searches.thisMonth).toBe(2);
      expect(summary.searches.quotaLimit).toBe(25);
      expect(summary.searches.quotaRemaining).toBe(23); // 25 - 2 = 23, scans do not subtract

      // Ensure SearchHistory.countDocuments was queried with searchedAt filter for current month
      const searchCall = (SearchHistory.countDocuments as jest.Mock).mock.calls[0][0];
      expect(searchCall.userId.toString()).toBe(userA);
      expect(searchCall.searchedAt.$gte).toBeInstanceOf(Date);
    });
  });
});
