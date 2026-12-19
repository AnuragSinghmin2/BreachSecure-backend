import { Types } from 'mongoose';
import { WatchlistItem, IWatchlistItemDocument } from '../models/WatchlistItem';
import { Alert } from '../models/Alert';
import { Scan, IScanDocument } from '../models/Scan';
import { SearchHistory } from '../models/SearchHistory';
import { PasswordAudit } from '../models/PasswordAudit';
import { organizationService } from './organization.service';
import { entitlementsService } from './entitlements.service';
import { calculateRiskScore, RISK_SCORE_CONFIG } from '../config/riskScore.config';
import { getRedisClient } from '../config/redis';
import { maskWatchlistValue } from '../utils/encryption';
import { logger } from '../utils/logger';
import {
  DashboardSummaryDto,
  WatchlistCountsDto,
  DashboardCountsDto,
  SearchUsageDto,
  PasswordChecksSummaryDto,
  ExposureOverviewDto,
  ExposureOverTimeDto,
  AlertDto,
  ScanDto,
  RiskScoreInputsDto,
} from '@breachradar/shared';

export class DashboardService {
  private readonly CACHE_TTL_SECONDS = 60;
  private readonly memoryCache = new Map<
    string,
    { data: DashboardSummaryDto; expiresAt: number }
  >();

  /**
   * Retrieves or computes aggregated dashboard summary metrics for the authenticated user.
   * Cached for 60 seconds (Redis if available, with in-memory fallback).
   */
  async getSummary(userId: string, skipCache = false): Promise<DashboardSummaryDto> {
    const cacheKey = `breachradar:dashboard:summary:${userId}`;

    // 1. Check Cache unless explicitly bypassed
    if (!skipCache) {
      const cached = await this.getFromCache(userId, cacheKey);
      if (cached) {
        return cached;
      }
    }

    const ownerObjectId = Types.ObjectId.isValid(userId)
      ? new Types.ObjectId(userId)
      : (userId as any);

    // 2. Dates for time-window calculations
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1, 0, 0, 0, 0);

    // 3. Parallel Aggregations across internal MongoDB collections
    const [
      watchlistStateAgg,
      activeWatchlistCount,
      unreadAlertsCount,
      baselineAlertsCount,
      resolvedAlertsCount,
      criticalAlertsCount,
      highAlertsCount,
      uniqueBreaches,
      topDataClassesAgg,
      monthlyAlertsAgg,
      searchesThisMonth,
      planSearchLimit,
      passwordTotalCount,
      passwordPwnedCount,
      recentAlertDocs,
      recentScanDocs,
    ] = await Promise.all([
      // a. Watchlist states aggregation
      WatchlistItem.aggregate<{ _id: string; count: number }>([
        { $match: { owner: ownerObjectId } },
        { $group: { _id: '$scanState', count: { $sum: 1 } } },
      ]),

      // b. Active watchlist targets count
      WatchlistItem.countDocuments({ owner: ownerObjectId, status: 'active' }),

      // c. Unread new alerts (non-baseline)
      Alert.countDocuments({
        owner: ownerObjectId,
        status: 'new',
        isBaseline: { $ne: true },
      }),

      // d. Baseline alerts
      Alert.countDocuments({
        owner: ownerObjectId,
        isBaseline: true,
      }),

      // e. Resolved alerts
      Alert.countDocuments({
        owner: ownerObjectId,
        status: 'resolved',
      }),

      // f. Critical severity alerts
      Alert.countDocuments({
        owner: ownerObjectId,
        severity: 'Critical',
      }),

      // g. High severity alerts
      Alert.countDocuments({
        owner: ownerObjectId,
        severity: 'High',
      }),

      // h. Unique breaches count
      Alert.distinct('breachName', { owner: ownerObjectId }),

      // i. Top data classes across user's alerts
      Alert.aggregate<{ _id: string; count: number }>([
        { $match: { owner: ownerObjectId } },
        { $unwind: '$breachDetails.dataClasses' },
        {
          $group: {
            _id: '$breachDetails.dataClasses',
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 5 },
      ]),

      // j. Monthly alerts grouping for the last 6 months (baseline vs new)
      Alert.aggregate<{
        _id: { year: number; month: number; isBaseline: boolean };
        count: number;
      }>([
        {
          $match: {
            owner: ownerObjectId,
            createdAt: { $gte: sixMonthsAgo },
          },
        },
        {
          $group: {
            _id: {
              year: { $year: '$createdAt' },
              month: { $month: '$createdAt' },
              isBaseline: { $ifNull: ['$isBaseline', false] },
            },
            count: { $sum: 1 },
          },
        },
      ]),

      // k. Email searches performed in the current calendar month
      SearchHistory.countDocuments({
        userId: ownerObjectId,
        searchedAt: { $gte: startOfMonth },
      }),

      // l. User's plan search quota limit
      this.resolveSearchQuotaLimit(userId),

      // m. Password checks total metadata
      PasswordAudit.countDocuments({ userId: ownerObjectId }),

      // n. Password checks found in leaks (isPwned: true)
      PasswordAudit.countDocuments({ userId: ownerObjectId, isPwned: true }),

      // o. Recent 5 alerts
      Alert.find({ owner: ownerObjectId })
        .sort({ createdAt: -1 })
        .limit(5)
        .populate('watchlistItem')
        .exec(),

      // p. Recent 5 scans
      Scan.find({ owner: ownerObjectId })
        .sort({ startedAt: -1, createdAt: -1 })
        .limit(5)
        .exec(),
    ]);

    // 4. Map Watchlist Counts
    const countsMap: Record<string, number> = {};
    let totalWatchlist = 0;
    for (const item of watchlistStateAgg) {
      countsMap[item._id] = item.count;
      totalWatchlist += item.count;
    }

    const cleanCount = countsMap['clean'] || 0;
    const exposedCount = countsMap['exposed'] || 0;
    const scanFailedCount = countsMap['scan_failed'] || 0;
    const notSupportedCount = countsMap['not_supported'] || 0;
    const neverScannedCount = countsMap['never_scanned'] || 0;

    const watchlistCounts: WatchlistCountsDto = {
      total: totalWatchlist,
      active: activeWatchlistCount,
      clean: cleanCount,
      exposed: exposedCount,
      scanFailed: scanFailedCount,
      notSupported: notSupportedCount,
      neverScanned: neverScannedCount,
    };

    const counts: DashboardCountsDto = {
      watchlist: watchlistCounts,
      unreadAlerts: unreadAlertsCount,
      baselineAlerts: baselineAlertsCount,
      resolvedAlerts: resolvedAlertsCount,
    };

    // 5. Map Searches & Quota
    const quotaRemaining = Math.max(0, planSearchLimit - searchesThisMonth);
    const searches: SearchUsageDto = {
      thisMonth: searchesThisMonth,
      quotaLimit: planSearchLimit,
      quotaRemaining,
    };

    // 6. Map Password Audits
    const passwordChecks: PasswordChecksSummaryDto = {
      total: passwordTotalCount,
      pwned: passwordPwnedCount,
      clean: Math.max(0, passwordTotalCount - passwordPwnedCount),
    };

    // 7. Map Exposure Overview
    const topDataClasses = topDataClassesAgg.map((item) => ({
      name: item._id,
      count: item.count,
    }));

    const exposureOverview: ExposureOverviewDto = {
      itemsExposed: exposedCount,
      totalBreaches: uniqueBreaches.length,
      topDataClasses,
    };

    // 8. Map Exposures Over Time (continuous 6 months)
    const exposuresOverTime = this.buildContinuousMonthlyTimeline(
      sixMonthsAgo,
      now,
      monthlyAlertsAgg
    );

    // 9. Map Recent Activity
    const recentAlerts: AlertDto[] = recentAlertDocs.map((doc) => this.mapAlertToDto(doc));
    const recentScans: ScanDto[] = recentScanDocs.map((doc) => this.mapScanToDto(doc));

    // 10. Risk Score Calculation
    // Extract sensitive data classes present in user's findings
    const allDataClassNames = topDataClasses.map((d) => d.name.toLowerCase());
    const matchedSensitiveClasses = RISK_SCORE_CONFIG.SENSITIVE_DATA_KEYWORDS.filter((keyword) =>
      allDataClassNames.some((dc) => dc.includes(keyword))
    );

    const scannedItems = cleanCount + exposedCount;
    const riskInputs: RiskScoreInputsDto = {
      scannedItems,
      exposedItems: exposedCount,
      cleanItems: cleanCount,
      unreadNewAlerts: unreadAlertsCount,
      criticalAlerts: criticalAlertsCount,
      highAlerts: highAlertsCount,
      sensitiveDataClassesCount: matchedSensitiveClasses.length,
      sensitiveDataClasses: matchedSensitiveClasses,
    };

    const riskScore = calculateRiskScore(riskInputs);

    const summary: DashboardSummaryDto = {
      counts,
      searches,
      passwordChecks,
      exposureOverview,
      exposuresOverTime,
      recentAlerts,
      recentScans,
      riskScore,
      cachedAt: new Date().toISOString(),
    };

    // 11. Write to Cache (60s TTL)
    await this.setInCache(userId, cacheKey, summary);

    return summary;
  }

  /**
   * Resolves the user's monthly search limit via central entitlementsService,
   * defaulting to 25 for free tier.
   */
  private async resolveSearchQuotaLimit(userId: string): Promise<number> {
    const resolved = await entitlementsService.resolveForUser(userId);
    return resolved.limits.searches;
  }

  /**
   * Constructs continuous month-by-month buckets for the last 6 months.
   */
  private buildContinuousMonthlyTimeline(
    startDate: Date,
    endDate: Date,
    rawAgg: Array<{
      _id: { year: number; month: number; isBaseline: boolean };
      count: number;
    }>
  ): ExposureOverTimeDto[] {
    const monthNames = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];

    const result: ExposureOverTimeDto[] = [];
    const current = new Date(startDate.getFullYear(), startDate.getMonth(), 1);

    while (current <= endDate) {
      const year = current.getFullYear();
      const month = current.getMonth() + 1; // 1-indexed

      let newAlerts = 0;
      let baselineAlerts = 0;

      for (const row of rawAgg) {
        if (row._id.year === year && row._id.month === month) {
          if (row._id.isBaseline) {
            baselineAlerts += row.count;
          } else {
            newAlerts += row.count;
          }
        }
      }

      result.push({
        period: `${monthNames[month - 1]} ${year}`,
        newAlerts,
        baselineAlerts,
        total: newAlerts + baselineAlerts,
      });

      current.setMonth(current.getMonth() + 1);
    }

    return result;
  }

  /**
   * Maps an Alert document to an AlertDto with email masking applied.
   */
  private mapAlertToDto(doc: any): AlertDto {
    const item = doc.watchlistItem as IWatchlistItemDocument | undefined;
    const rawValue = item ? item.value : 'Asset';
    const itemType = item ? item.type : 'email';
    const masked = item ? maskWatchlistValue(itemType, rawValue) : rawValue;

    return {
      id: doc._id.toString(),
      owner: doc.owner.toString(),
      watchlistItem: {
        id: item ? item._id.toString() : doc.watchlistItem?.toString() || '',
        type: itemType,
        value: rawValue,
        maskedValue: masked,
      },
      breachName: doc.breachName,
      breachDetails: {
        recordsCount: doc.breachDetails?.recordsCount || 0,
        dataClasses: doc.breachDetails?.dataClasses || [],
        date: doc.breachDetails?.date || '',
        description: doc.breachDetails?.description || '',
        industry: doc.breachDetails?.industry || '',
        logoUrl: doc.breachDetails?.logoUrl || '',
        isVerified: doc.breachDetails?.isVerified ?? true,
      },
      severity: doc.severity,
      status: doc.status,
      isBaseline: doc.isBaseline ?? false,
      createdAt: doc.createdAt ? doc.createdAt.toISOString() : new Date().toISOString(),
      updatedAt: doc.updatedAt ? doc.updatedAt.toISOString() : new Date().toISOString(),
    };
  }

  /**
   * Maps a Scan document to a ScanDto.
   */
  private mapScanToDto(doc: IScanDocument): ScanDto {
    return {
      id: doc._id ? doc._id.toString() : '',
      owner: doc.owner ? doc.owner.toString() : '',
      trigger: doc.trigger,
      status: doc.status,
      startedAt: doc.startedAt
        ? doc.startedAt.toISOString()
        : doc.createdAt
          ? doc.createdAt.toISOString()
          : new Date().toISOString(),
      finishedAt: doc.finishedAt ? doc.finishedAt.toISOString() : null,
      itemsScanned: doc.itemsScanned || 0,
      newFindings: doc.newFindings || 0,
      error: doc.error || null,
      createdAt: doc.createdAt ? doc.createdAt.toISOString() : new Date().toISOString(),
      updatedAt: doc.updatedAt
        ? doc.updatedAt.toISOString()
        : doc.createdAt
          ? doc.createdAt.toISOString()
          : new Date().toISOString(),
    };
  }

  /**
   * Retrieves summary from Redis cache or in-memory fallback.
   */
  private async getFromCache(
    userId: string,
    cacheKey: string
  ): Promise<DashboardSummaryDto | null> {
    const redis = getRedisClient();
    if (redis) {
      try {
        const cachedStr = await redis.get(cacheKey);
        if (cachedStr) {
          return JSON.parse(cachedStr);
        }
      } catch (err: any) {
        logger.warn(`[Dashboard] Redis cache read failed: ${err.message}`);
      }
    }

    const memEntry = this.memoryCache.get(userId);
    if (memEntry && Date.now() < memEntry.expiresAt) {
      return memEntry.data;
    }

    return null;
  }

  /**
   * Stores summary in Redis cache and in-memory fallback.
   */
  private async setInCache(
    userId: string,
    cacheKey: string,
    data: DashboardSummaryDto
  ): Promise<void> {
    const redis = getRedisClient();
    if (redis) {
      try {
        await redis.set(cacheKey, JSON.stringify(data), 'EX', this.CACHE_TTL_SECONDS);
      } catch (err: any) {
        logger.warn(`[Dashboard] Redis cache write failed: ${err.message}`);
      }
    }

    this.memoryCache.set(userId, {
      data,
      expiresAt: Date.now() + this.CACHE_TTL_SECONDS * 1000,
    });
  }

  /**
   * Clears cached summary for a user (useful in tests or when new scans complete).
   */
  async clearCache(userId: string): Promise<void> {
    const cacheKey = `breachradar:dashboard:summary:${userId}`;
    const redis = getRedisClient();
    if (redis) {
      try {
        await redis.del(cacheKey);
      } catch {
        // ignore
      }
    }
    this.memoryCache.delete(userId);
  }
}

export const dashboardService = new DashboardService();
