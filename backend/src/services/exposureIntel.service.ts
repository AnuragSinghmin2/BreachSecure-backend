import https from 'https';
import { Types } from 'mongoose';
import {
  ExposureIntelSummaryResponse,
  ExposureIntelFeedResponse,
  LatestBreachFeedItem,
  DarkWebMentionsResult,
} from '@breachradar/shared';
import { Alert, WatchlistItem, Scan, BreachCatalog } from '../models';
import { maskWatchlistValue } from '../utils/encryption';
import { getDarkWebProvider } from '../providers/DarkWebProvider';
import { logger } from '../utils/logger';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

export class ExposureIntelService {
  private feedCache: CacheEntry<ExposureIntelFeedResponse> | null = null;
  private readonly FEED_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

  /**
   * Helper that masks email or target strings for user display.
   */
  private maskTarget(value: string): string {
    const trimmed = (value || '').trim();
    if (trimmed.includes('@')) {
      return maskWatchlistValue('email', trimmed);
    }
    return maskWatchlistValue('domain', trimmed);
  }

  /**
   * Generates the comprehensive Exposure Intelligence summary:
   * (a) User's own exposures from watchlist scans & alerts (baseline separate from new).
   * (b) Catalog statistics from BreachCatalog (top industries, top data types, timeline).
   * (c) Honest Dark Web provider status ("provider_not_configured").
   *
   * NEVER shows a risk score, "clean" or "low risk" when there is no data. Uses "Not enough data yet".
   */
  async getSummary(userId: string): Promise<ExposureIntelSummaryResponse> {
    const ownerObjectId = new Types.ObjectId(userId);

    // 1. Fetch user data in parallel
    const [alerts, watchedItems, scans] = await Promise.all([
      Alert.find({ owner: ownerObjectId })
        .populate('watchlistItem')
        .sort({ createdAt: -1 })
        .lean(),
      WatchlistItem.find({ owner: ownerObjectId }).lean(),
      Scan.find({ owner: ownerObjectId }).lean(),
    ]);

    // 2. Evaluate data sufficiency
    // Check if user has monitored targets and if any scans have executed
    const hasWatchedItems = watchedItems.length > 0;
    const hasCompletedScans =
      scans.some((s) => s.status === 'completed') ||
      watchedItems.some((w) => w.lastCheckedAt != null && w.scanState !== 'never_scanned');

    const hasData = hasWatchedItems && hasCompletedScans;

    // 3. Compute Risk Metrics honestly
    let riskScore: number | null = null;
    let riskLabel = 'Not enough data yet';

    const newAlerts = alerts.filter((a: any) => !a.isBaseline);
    const baselineAlerts = alerts.filter((a: any) => a.isBaseline);
    const resolvedAlerts = alerts.filter((a: any) => a.status === 'resolved');
    const unreadNewAlerts = newAlerts.filter((a: any) => a.status === 'new');

    if (hasData) {
      if (alerts.length === 0) {
        riskScore = 0;
        riskLabel = 'No known exposure found';
      } else {
        // Calculate score weighted by unread new alerts and overall severity
        let score = 0;
        for (const alert of unreadNewAlerts) {
          switch (alert.severity) {
            case 'Critical':
              score += 35;
              break;
            case 'High':
              score += 25;
              break;
            case 'Medium':
              score += 15;
              break;
            case 'Low':
              score += 5;
              break;
          }
        }
        // Base penalty if baseline leaks exist
        if (baselineAlerts.length > 0 && score === 0) {
          score = 15;
        }

        riskScore = Math.min(100, Math.max(10, score));
        if (riskScore >= 75) {
          riskLabel = 'Critical';
        } else if (riskScore >= 50) {
          riskLabel = 'High Risk';
        } else if (riskScore >= 25) {
          riskLabel = 'Moderate';
        } else {
          riskLabel = 'Low Risk';
        }
      }
    }

    // 4. Aggregate top exposed data classes from user's alerts
    const dataClassFreqMap: Record<string, number> = {};
    for (const a of alerts as any[]) {
      const dcs = a.breachDetails?.dataClasses || [];
      if (Array.isArray(dcs)) {
        for (const dc of dcs) {
          const trimmed = String(dc).trim();
          if (trimmed) {
            dataClassFreqMap[trimmed] = (dataClassFreqMap[trimmed] || 0) + 1;
          }
        }
      }
    }

    const topExposedDataClasses = Object.entries(dataClassFreqMap)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    // 5. Recent alerts list with masked targets
    const recentAlerts = (alerts as any[]).slice(0, 10).map((a) => {
      const rawTarget = a.watchlistItem?.value || a.breachName;
      return {
        id: a._id.toString(),
        maskedTarget: this.maskTarget(rawTarget),
        breachName: a.breachName,
        detectedAt: a.createdAt ? new Date(a.createdAt).toISOString() : new Date().toISOString(),
        severity: a.severity,
        isBaseline: Boolean(a.isBaseline),
        dataClasses: a.breachDetails?.dataClasses || [],
      };
    });

    // 6. Aggregate Global Catalog Statistics from BreachCatalog
    const [totalBreaches, totalRecordsAgg, topIndustriesAgg, topDataClassesAgg, breachesByYearAgg] =
      await Promise.all([
        BreachCatalog.countDocuments(),
        BreachCatalog.aggregate([
          { $group: { _id: null, total: { $sum: '$pwnCount' } } },
        ]),
        BreachCatalog.aggregate([
          { $match: { industry: { $exists: true, $ne: '' } } },
          { $group: { _id: '$industry', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 6 },
        ]),
        BreachCatalog.aggregate([
          { $unwind: '$dataClasses' },
          { $group: { _id: '$dataClasses', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 8 },
        ]),
        BreachCatalog.aggregate([
          { $match: { breachedDate: { $exists: true, $ne: '' } } },
          {
            $project: {
              year: { $substr: ['$breachedDate', 0, 4] },
            },
          },
          { $match: { year: { $regex: /^[12][0-9]{3}$/ } } },
          { $group: { _id: '$year', count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ]),
      ]);

    const totalRecords = totalRecordsAgg[0]?.total || 0;
    const topIndustries = topIndustriesAgg.map((item: any) => ({
      industry: item._id,
      count: item.count,
    }));
    const topDataClasses = topDataClassesAgg.map((item: any) => ({
      dataClass: item._id,
      count: item.count,
    }));
    const breachesByYear = breachesByYearAgg.map((item: any) => ({
      year: item._id,
      count: item.count,
    }));

    // 7. Dark Web Threat Intelligence Status
    const darkWebProvider = getDarkWebProvider();
    const coverage = await darkWebProvider.getCoverage();

    return {
      userExposures: {
        hasData,
        riskScore,
        riskLabel,
        totalAlerts: alerts.length,
        newAlertsCount: newAlerts.length,
        baselineAlertsCount: baselineAlerts.length,
        resolvedAlertsCount: resolvedAlerts.length,
        watchedItemsCount: watchedItems.length,
        scannedItemsCount: watchedItems.filter((w) => w.lastCheckedAt != null).length,
        topExposedDataClasses,
        recentAlerts,
      },
      catalogStats: {
        totalBreaches,
        totalRecords,
        topIndustries,
        topDataClasses,
        breachesByYear,
      },
      darkWebStatus: {
        status: coverage.status,
        message: coverage.message,
        notice:
          coverage.status === 'provider_not_configured'
            ? 'Dark web monitoring is not available with the current data source. A threat-intelligence provider is required.'
            : coverage.message,
      },
    };
  }

  /**
   * Retrieves the Latest Breaches feed.
   * First queries the official XposedOrNot activity feed (/v1/xon-pulse).
   * Caches response for 6 hours.
   * If unavailable or network offline, gracefully falls back to recent BreachCatalog records
   * with an honest label, or an empty state. Never generates fake items.
   */
  async getLatestFeed(): Promise<ExposureIntelFeedResponse> {
    // 1. Check in-memory 6-hour cache
    if (this.feedCache && this.feedCache.expiresAt > Date.now()) {
      logger.debug('[ExposureIntel] Serving breach feed from 6-hour cache.');
      return this.feedCache.data;
    }

    // 2. Fetch from XposedOrNot /v1/xon-pulse
    try {
      const pulseItems = await this.fetchXonPulse();
      if (pulseItems.length > 0) {
        const result: ExposureIntelFeedResponse = {
          feed: pulseItems,
          total: pulseItems.length,
          source: 'XposedOrNot Pulse Feed',
          cachedAt: new Date().toISOString(),
        };

        this.feedCache = {
          data: result,
          expiresAt: Date.now() + this.FEED_CACHE_TTL_MS,
        };

        logger.info(`[ExposureIntel] Cached ${pulseItems.length} breach items from XposedOrNot xon-pulse.`);
        return result;
      }
    } catch (err: any) {
      logger.warn(`[ExposureIntel] xon-pulse lookup failed (${err.message}). Falling back to local catalog.`);
    }

    // 3. Fallback: Recent records from synchronized BreachCatalog
    try {
      const catalogDocs = await BreachCatalog.find()
        .sort({ addedDate: -1, breachedDate: -1 })
        .limit(15)
        .lean();

      if (catalogDocs.length > 0) {
        const feed: LatestBreachFeedItem[] = catalogDocs.map((doc: any) => ({
          id: doc._id.toString(),
          title: doc.name,
          date: doc.breachedDate || 'Unknown',
          summary:
            doc.description ||
            `Exposed approximately ${doc.pwnCount?.toLocaleString() || 'N/A'} records. Compromised classes: ${(doc.dataClasses || []).join(', ')}.`,
          url: doc.reference || undefined,
          source: 'BreachRadar Breach Catalog',
        }));

        const result: ExposureIntelFeedResponse = {
          feed,
          total: feed.length,
          source: 'BreachRadar Breach Catalog',
          cachedAt: new Date().toISOString(),
        };

        this.feedCache = {
          data: result,
          expiresAt: Date.now() + this.FEED_CACHE_TTL_MS,
        };

        return result;
      }
    } catch (catalogErr: any) {
      logger.error(`[ExposureIntel] Catalog fallback failed: ${catalogErr.message}`);
    }

    // 4. Honest empty state if both feeds are empty
    return {
      feed: [],
      total: 0,
      source: 'Unavailable',
      cachedAt: new Date().toISOString(),
    };
  }

  /**
   * Helper fetching /v1/xon-pulse over HTTPS with a strict 6-second timeout.
   */
  private fetchXonPulse(): Promise<LatestBreachFeedItem[]> {
    return new Promise((resolve, reject) => {
      const req = https.get('https://api.xposedornot.com/v1/xon-pulse', { timeout: 6000 }, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`XposedOrNot returned status code ${res.statusCode}`));
        }

        let rawData = '';
        res.on('data', (chunk) => {
          rawData += chunk;
        });

        res.on('end', () => {
          try {
            const parsed = JSON.parse(rawData);
            const items = parsed?.data;
            if (Array.isArray(items)) {
              const mapped: LatestBreachFeedItem[] = items.map((item: any, idx: number) => ({
                id: item.title ? `${item.title}-${idx}` : `feed-${idx}`,
                title: item.title || 'Data Breach',
                date: item.date || 'Recent',
                summary: item.summary || 'Incident reported by intelligence feed.',
                url: item.url || 'https://xposedornot.com/',
                source: 'XposedOrNot Pulse Feed',
              }));
              return resolve(mapped);
            }
            return resolve([]);
          } catch (e: any) {
            reject(new Error(`Failed to parse xon-pulse JSON: ${e.message}`));
          }
        });
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error('xon-pulse request timed out after 6000ms'));
      });

      req.on('error', (err) => {
        reject(err);
      });
    });
  }

  /**
   * Searches dark web mentions via the DarkWebProvider.
   * Currently returns provider_not_configured.
   */
  async searchMentions(userId: string, query: string): Promise<DarkWebMentionsResult> {
    const provider = getDarkWebProvider();
    return provider.searchMentions(query);
  }
}

export const exposureIntelService = new ExposureIntelService();
