import { Types } from 'mongoose';
import { Alert, IAlertDocument } from '../models/Alert';
import { IWatchlistItemDocument } from '../models/WatchlistItem';
import { emailService } from './email.service';
import { maskWatchlistValue } from '../utils/encryption';
import { AppError } from '../middleware/error.middleware';
import { logger } from '../utils/logger';
import {
  AlertDto,
  AlertsQueryFilter,
  AlertsListResponse,
  AlertSeverityLevel,
  AlertStatusState,
  BreachItem,
} from '@breachradar/shared';

export class AlertService {
  /**
   * Creates an alert if one does not already exist for this user, item, and breach.
   * Leverages the compound unique index { owner: 1, watchlistItem: 1, breachName: 1 } for deduplication.
   * Returns true if newly created, false if already alerted.
   */
  async createAlertIfNew(
    item: IWatchlistItemDocument,
    breach: BreachItem,
    userEmailOrOptions?: string | { isBaseline?: boolean; userEmail?: string; notificationsEnabled?: boolean },
    _notificationsEnabled?: boolean,
    _isBaselineFlag?: boolean
  ): Promise<boolean> {
    try {
      const isBaseline =
        typeof userEmailOrOptions === 'object' && userEmailOrOptions !== null
          ? Boolean(userEmailOrOptions.isBaseline)
          : Boolean(_isBaselineFlag);

      const severity: AlertSeverityLevel =
        breach.severity === 'Critical'
          ? 'Critical'
          : breach.severity === 'High'
          ? 'High'
          : breach.severity === 'Medium'
          ? 'Medium'
          : 'Low';

      await Alert.create({
        owner: item.owner,
        watchlistItem: item._id,
        breachName: breach.name,
        breachDetails: {
          recordsCount: breach.recordsCount || 0,
          dataClasses: breach.dataClasses || [],
          date: breach.breachedDate || undefined,
          description: breach.description || undefined,
          industry: breach.industry || undefined,
          isVerified: breach.isVerified ?? false,
        },
        severity,
        status: 'new',
        isBaseline,
      });

      logger.info(
        `[Alerts] New exposure alert created for item ${item._id} (${breach.name}) owned by user ${item.owner} (baseline: ${isBaseline})`
      );

      return true;
    } catch (err: any) {
      // Duplicate key error (E11000) means an alert already exists for this breach and item
      if (err.code === 11000) {
        return false;
      }
      logger.error(`[Alerts] Error creating alert for breach ${breach.name}: ${err.message}`);
      throw err;
    }
  }

  /**
   * Links a masked Threat-Intel / OSINT finding to the Step 6 Alert pipeline,
   * preserving compound deduplication { owner, watchlistItem, breachName }.
   */
  async createAlertFromIntelFinding(
    item: IWatchlistItemDocument,
    finding: {
      title: string;
      severity: AlertSeverityLevel;
      snippet: string;
      sourceLabel: string;
      category: string;
      type: string;
      detectedAt: Date;
    },
    opts?: { isBaseline?: boolean }
  ): Promise<{ alertId: string | null; created: boolean }> {
    const breachName = `[Intel] ${finding.title}`.slice(0, 180);
    const isBaseline = Boolean(opts?.isBaseline);

    try {
      const created = await Alert.create({
        owner: item.owner,
        watchlistItem: item._id,
        breachName,
        breachDetails: {
          recordsCount: 0,
          dataClasses: [finding.category, finding.type],
          date: finding.detectedAt.toISOString(),
          description: finding.snippet,
          industry: finding.sourceLabel,
          isVerified: true,
        },
        severity: finding.severity,
        status: 'new',
        isBaseline,
      });

      logger.info(
        `[Alerts] Intel alert created for item ${item._id} (${breachName}) owned by user ${item.owner}`
      );
      return { alertId: created._id.toString(), created: true };
    } catch (err: any) {
      if (err?.code === 11000) {
        const existing = await Alert.findOne({
          owner: item.owner,
          watchlistItem: item._id,
          breachName,
        })
          .select('_id')
          .lean();
        return { alertId: existing?._id ? existing._id.toString() : null, created: false };
      }
      logger.error(`[Alerts] Error linking alert for intel finding "${breachName}": ${err.message}`);
      throw err;
    }
  }

  /**
   * Sends at most ONE consolidated summary email per scan run.
   * On first scan: sends a baseline summary (if findings were identified).
   * On later scans: sends a new breach notification summary (if new findings were identified).
   */
  async sendScanSummaryEmail(
    userEmail: string,
    summary: {
      isBaselineRun: boolean;
      findingsCount: number;
      itemsCount: number;
      sampleBreaches: string[];
    }
  ): Promise<boolean> {
    if (!userEmail || summary.findingsCount === 0) {
      return false;
    }

    const isBaseline = summary.isBaselineRun;
    const subject = isBaseline
      ? `[BreachRadar] Initial Watchlist Baseline: ${summary.findingsCount} Existing Exposure(s) Found`
      : `[BreachRadar Alert] New Breach Exposure(s) Detected (${summary.findingsCount} finding${summary.findingsCount > 1 ? 's' : ''})`;

    const breachListStr = summary.sampleBreaches.slice(0, 5).map((b) => `• ${b}`).join('\n');
    const extraCount =
      summary.sampleBreaches.length > 5 ? `\n...and ${summary.sampleBreaches.length - 5} more` : '';

    const text = isBaseline
      ? `Watchlist Initial Baseline Report\n\n` +
        `We completed the initial baseline scan across ${summary.itemsCount} monitored item(s).\n` +
        `Total existing exposures identified: ${summary.findingsCount}\n\n` +
        `Exposures recorded:\n${breachListStr}${extraCount}\n\n` +
        `These breaches have been recorded as your historical baseline. Future scans will only notify you if NEW breaches occur.\n\n` +
        `Review details on your dashboard: https://breachradar.io/alerts`
      : `Security Alert: New Exposures Detected\n\n` +
        `Our continuous monitoring identified ${summary.findingsCount} NEW breach exposure(s) across your monitored targets:\n\n` +
        `${breachListStr}${extraCount}\n\n` +
        `Recommended Actions:\n` +
        `1. Change passwords immediately for affected accounts.\n` +
        `2. Enable two-factor authentication (2FA) wherever available.\n` +
        `3. Review threat details on your BreachRadar dashboard: https://breachradar.io/alerts`;

    try {
      await emailService.sendAlertNotification(userEmail, subject, text);
      logger.info(
        `[Alerts] Consolidated scan summary email sent to ${userEmail} (baseline: ${isBaseline}, findings: ${summary.findingsCount})`
      );
      return true;
    } catch (err: any) {
      logger.warn(`[Alerts] Failed to send scan summary email to ${userEmail}: ${err.message}`);
      return false;
    }
  }

  /**
   * Lists alerts for a user with filters, search, and pagination.
   */
  async listAlerts(userId: string, filter: AlertsQueryFilter = {}): Promise<AlertsListResponse> {
    const ownerObjectId = Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : userId;
    const query: any = { owner: ownerObjectId };

    if (filter.status && filter.status !== 'all') {
      query.status = filter.status;
    }

    if (filter.severity && filter.severity !== 'all') {
      query.severity = filter.severity;
    }

    if (filter.search && filter.search.trim()) {
      const term = filter.search.trim();
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.breachName = { $regex: escaped, $options: 'i' };
    }

    const sort: any = {};
    const sortOrder = filter.sortOrder === 'asc' ? 1 : -1;
    if (filter.sortBy === 'severity') {
      sort.severity = sortOrder;
    } else if (filter.sortBy === 'breachName') {
      sort.breachName = sortOrder;
    } else {
      sort.createdAt = sortOrder;
    }

    const page = Math.max(1, Number(filter.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(filter.limit) || 10));
    const skip = (page - 1) * limit;

    const [alertsDocs, total, unreadCount] = await Promise.all([
      Alert.find(query)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .populate('watchlistItem')
        .exec(),
      Alert.countDocuments(query),
      Alert.countDocuments({ owner: ownerObjectId, status: 'new' }),
    ]);

    const alerts: AlertDto[] = alertsDocs.map((doc) => this.mapToDto(doc));

    return {
      alerts,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      unreadCount,
    };
  }

  /**
   * Updates an alert's status (read or resolved).
   * Enforces user isolation: users can only update their own alerts.
   */
  async markAlertStatus(
    userId: string,
    alertId: string,
    status: AlertStatusState
  ): Promise<AlertDto> {
    const ownerObjectId = Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : userId;
    const alert = await Alert.findOne({ _id: alertId, owner: ownerObjectId })
      .populate('watchlistItem')
      .exec();

    if (!alert) {
      throw new AppError(404, 'Alert not found or access denied.');
    }

    alert.status = status;
    await alert.save();

    return this.mapToDto(alert);
  }

  /**
   * Marks multiple or all alerts as read.
   */
  async bulkMarkRead(
    userId: string,
    alertIds?: string[],
    all?: boolean
  ): Promise<{ count: number }> {
    const ownerObjectId = Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : userId;
    const query: any = { owner: ownerObjectId, status: 'new' };

    if (!all && alertIds && alertIds.length > 0) {
      query._id = { $in: alertIds };
    }

    const res = await Alert.updateMany(query, { $set: { status: 'read' } });
    return { count: res.modifiedCount || 0 };
  }

  /**
   * Returns a lightweight unread count for sidebar badges.
   */
  async getUnreadCount(userId: string): Promise<number> {
    const ownerObjectId = Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : userId;
    return Alert.countDocuments({ owner: ownerObjectId, status: 'new' });
  }

  /**
   * Maps an Alert document to an AlertDto.
   */
  private mapToDto(doc: any): AlertDto {
    const item = doc.watchlistItem as IWatchlistItemDocument | undefined;
    const rawValue = item ? item.value : 'Unknown Asset';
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
}

export const alertService = new AlertService();
