import { Types } from 'mongoose';
import { exposureIntelService } from '../services/exposureIntel.service';
import { Alert, WatchlistItem, Scan, BreachCatalog } from '../models';
import {
  getDarkWebProvider,
  setDarkWebProvider,
  NotConfiguredDarkWebProvider,
} from '../providers/DarkWebProvider';

jest.mock('../models/Alert');
jest.mock('../models/WatchlistItem');
jest.mock('../models/Scan');
jest.mock('../models/BreachCatalog');

describe('Step 12: Leak and Exposure Intelligence & DarkWebProvider', () => {
  const userA = new Types.ObjectId().toString();
  const userB = new Types.ObjectId().toString();

  const A = Alert as any;
  const W = WatchlistItem as any;
  const S = Scan as any;
  const B = BreachCatalog as any;

  beforeEach(() => {
    jest.clearAllMocks();
    setDarkWebProvider(new NotConfiguredDarkWebProvider());
    (exposureIntelService as any).feedCache = null;

    // Default BreachCatalog mocks
    B.countDocuments.mockResolvedValue(540);
    B.aggregate.mockImplementation((pipeline: any[]) => {
      // Differentiate aggregate calls by pipeline structure
      if (pipeline[0]?.$group?._id === null) {
        return Promise.resolve([{ total: 125000000 }]);
      }
      if (pipeline[1]?.$group?._id === '$industry') {
        return Promise.resolve([
          { _id: 'Healthcare', count: 120 },
          { _id: 'Technology', count: 95 },
        ]);
      }
      if (pipeline[1]?.$group?._id === '$dataClasses') {
        return Promise.resolve([
          { _id: 'Passwords', count: 350 },
          { _id: 'Email addresses', count: 480 },
        ]);
      }
      return Promise.resolve([
        { _id: '2024', count: 180 },
        { _id: '2025', count: 210 },
      ]);
    });
  });

  // =========================================================================
  // 1. NOT-CONFIGURED DARK WEB PROVIDER STATE
  // =========================================================================
  describe('NotConfiguredDarkWebProvider', () => {
    it('honestly reports provider_not_configured with explicit guidance', async () => {
      const provider = getDarkWebProvider();
      expect(provider.isConfigured).toBe(false);

      const coverage = await provider.getCoverage();
      expect(coverage.status).toBe('provider_not_configured');
      expect(coverage.supported).toBe(false);
      expect(coverage.message).toContain('Dark web monitoring is not available with the current data source');

      const mentions = await provider.searchMentions('test@corp.com');
      expect(mentions.status).toBe('provider_not_configured');
      expect(mentions.supported).toBe(false);
      expect(mentions.mentions).toEqual([]);
      expect(mentions.message).toContain('A threat-intelligence provider is required');
    });

    it('embeds provider_not_configured notice in exposure intel summary', async () => {
      W.find.mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });
      S.find.mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });
      A.find.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([]),
          }),
        }),
      });

      const summary = await exposureIntelService.getSummary(userA);
      expect(summary.darkWebStatus.status).toBe('provider_not_configured');
      expect(summary.darkWebStatus.notice).toContain('Dark web monitoring is not available with the current data source');
    });
  });

  // =========================================================================
  // 2. NO DATA STATE ("Not enough data yet" - NEVER SHOW CLEAN)
  // =========================================================================
  describe('Data Sufficiency & Honest Scoring', () => {
    it('returns "Not enough data yet" and null score when user has no monitored targets or completed scans', async () => {
      // User has 0 watched items and 0 scans
      W.find.mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });
      S.find.mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });
      A.find.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([]),
          }),
        }),
      });

      const summary = await exposureIntelService.getSummary(userA);

      expect(summary.userExposures.hasData).toBe(false);
      expect(summary.userExposures.riskScore).toBeNull();
      expect(summary.userExposures.riskLabel).toBe('Not enough data yet');
    });

    it('returns "Not enough data yet" when items exist but have never been scanned', async () => {
      // Watched items exist, but scanState is never_scanned and lastCheckedAt is null
      W.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: new Types.ObjectId(), scanState: 'never_scanned', lastCheckedAt: null },
        ]),
      });
      S.find.mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });
      A.find.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([]),
          }),
        }),
      });

      const summary = await exposureIntelService.getSummary(userA);

      expect(summary.userExposures.hasData).toBe(false);
      expect(summary.userExposures.riskScore).toBeNull();
      expect(summary.userExposures.riskLabel).toBe('Not enough data yet');
    });

    it('returns "No known exposure found" with riskScore 0 only after scans complete with 0 alerts', async () => {
      // Scans have completed and items checked
      W.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: new Types.ObjectId(), scanState: 'clean', lastCheckedAt: new Date() },
        ]),
      });
      S.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: new Types.ObjectId(), status: 'completed' },
        ]),
      });
      A.find.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([]),
          }),
        }),
      });

      const summary = await exposureIntelService.getSummary(userA);

      expect(summary.userExposures.hasData).toBe(true);
      expect(summary.userExposures.riskScore).toBe(0);
      expect(summary.userExposures.riskLabel).toBe('No known exposure found');
    });
  });

  // =========================================================================
  // 3. PER-USER ISOLATION
  // =========================================================================
  describe('Per-User Isolation', () => {
    it('strictly isolates alerts and watched items between users', async () => {
      // Mock find to return alerts only when owner matches userA
      A.find.mockImplementation((query: any) => {
        const ownerId = query.owner.toString();
        const alertsForUser =
          ownerId === userA
            ? [
                {
                  _id: new Types.ObjectId(),
                  owner: new Types.ObjectId(userA),
                  breachName: 'Corporate Breach 2024',
                  severity: 'High',
                  status: 'new',
                  isBaseline: false,
                  breachDetails: { dataClasses: ['Email addresses', 'Passwords'] },
                  watchlistItem: { value: 'ceo@acmecorp.com' },
                  createdAt: new Date(),
                },
              ]
            : [];

        return {
          populate: jest.fn().mockReturnValue({
            sort: jest.fn().mockReturnValue({
              lean: jest.fn().mockResolvedValue(alertsForUser),
            }),
          }),
        };
      });

      W.find.mockImplementation((query: any) => {
        const ownerId = query.owner.toString();
        return {
          lean: jest.fn().mockResolvedValue(
            ownerId === userA
              ? [{ _id: new Types.ObjectId(), scanState: 'clean', lastCheckedAt: new Date() }]
              : []
          ),
        };
      });

      S.find.mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });

      // User A sees their own alert
      const summaryA = await exposureIntelService.getSummary(userA);
      expect(summaryA.userExposures.totalAlerts).toBe(1);
      expect(summaryA.userExposures.recentAlerts[0].breachName).toBe('Corporate Breach 2024');

      // User B sees zero alerts and no data
      const summaryB = await exposureIntelService.getSummary(userB);
      expect(summaryB.userExposures.totalAlerts).toBe(0);
      expect(summaryB.userExposures.recentAlerts).toEqual([]);
      expect(summaryB.userExposures.hasData).toBe(false);
    });
  });

  // =========================================================================
  // 4. MASKED EMAILS IN ALL RESPONSES
  // =========================================================================
  describe('Email Masking in Telemetry', () => {
    it('masks all target email addresses in recent alerts (never plaintext)', async () => {
      A.find.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([
              {
                _id: new Types.ObjectId(),
                breachName: 'Dropbox Leak',
                severity: 'Critical',
                status: 'new',
                isBaseline: false,
                breachDetails: { dataClasses: ['Passwords'] },
                watchlistItem: { value: 'alice.johnson@enterprise.io' },
                createdAt: new Date(),
              },
            ]),
          }),
        }),
      });

      W.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: new Types.ObjectId(), lastCheckedAt: new Date(), scanState: 'clean' },
        ]),
      });
      S.find.mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });

      const summary = await exposureIntelService.getSummary(userA);
      const alert = summary.userExposures.recentAlerts[0];

      expect(alert.maskedTarget).toBe('a***n@enterprise.io');
      expect(alert.maskedTarget).not.toContain('alice.johnson');
    });
  });

  // =========================================================================
  // 5. FEED FAILURE HANDLING & 6-HOUR CACHING
  // =========================================================================
  describe('Latest Breaches Feed & Failure Handling', () => {
    it('falls back to local BreachCatalog when xon-pulse endpoint fails', async () => {
      // Mock fetchXonPulse rejection
      jest.spyOn(exposureIntelService as any, 'fetchXonPulse').mockRejectedValue(new Error('Network timeout'));

      B.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([
              {
                _id: new Types.ObjectId(),
                name: 'Catalog Breach 2025',
                breachedDate: '2025-01-10',
                description: 'Local verified incident from catalog.',
                pwnCount: 45000,
                dataClasses: ['Email addresses'],
              },
            ]),
          }),
        }),
      });

      const feedRes = await exposureIntelService.getLatestFeed();

      expect(feedRes.total).toBe(1);
      expect(feedRes.feed[0].title).toBe('Catalog Breach 2025');
      expect(feedRes.source).toBe('BreachRadar Breach Catalog');
    });

    it('returns honest empty state when both xon-pulse and local catalog have no items', async () => {
      jest.spyOn(exposureIntelService as any, 'fetchXonPulse').mockRejectedValue(new Error('Down'));

      B.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([]),
          }),
        }),
      });

      const feedRes = await exposureIntelService.getLatestFeed();

      expect(feedRes.total).toBe(0);
      expect(feedRes.feed).toEqual([]);
      expect(feedRes.source).toBe('Unavailable');
    });

    it('serves subsequent requests from the 6-hour cache without re-fetching', async () => {
      const fetchSpy = jest.spyOn(exposureIntelService as any, 'fetchXonPulse').mockResolvedValue([
        {
          id: 'b1',
          title: 'Pulse Incident',
          date: '2025-02-01',
          summary: 'Live incident',
          source: 'XposedOrNot Pulse Feed',
        },
      ]);

      const res1 = await exposureIntelService.getLatestFeed();
      expect(res1.total).toBe(1);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Second call immediately after should hit cache
      const res2 = await exposureIntelService.getLatestFeed();
      expect(res2.total).toBe(1);
      expect(fetchSpy).toHaveBeenCalledTimes(1); // Not called again!
    });
  });
});
