import { Types } from 'mongoose';
import { Scan, IScanDocument } from '../models/Scan';
import { WatchlistItem, IWatchlistItemDocument } from '../models/WatchlistItem';
import { User } from '../models/User';
import { getBreachProvider } from '../providers';
import { breachCatalogService } from './breachCatalog.service';
import { emailSearchService } from './emailSearch.service';
import { alertService } from './alert.service';
import { intelFindingService } from './intelFinding.service';
import { integrationDeliveryService } from './integrationDelivery.service';
import { MONITORING_CONFIG } from '../config/monitoring.config';
import { getMonitoringQueue, isQueueAvailable } from '../queues/monitoringQueue';
import { maskWatchlistValue } from '../utils/encryption';
import { AppError } from '../middleware/error.middleware';
import { logger } from '../utils/logger';
import {
  ScanDto,
  ScansQueryFilter,
  ScansListResponse,
  MonitoringOverviewDto,
  ManualScanResponse,
} from '@breachradar/shared';

export class ScanService {
  /**
   * Retrieves aggregated monitoring overview metrics for the current user.
   * Real data only: never fake or mock numbers.
   */
  async getMonitoringOverview(userId: string): Promise<MonitoringOverviewDto> {
    const ownerObjectId = Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : userId;

    const [
      totalTargets,
      activeTargets,
      clean,
      exposed,
      scanFailed,
      notSupported,
      neverScanned,
      lastScan,
      activeScans,
      queueHealthy,
      latestManualScan,
    ] = await Promise.all([
      WatchlistItem.countDocuments({ owner: ownerObjectId }),
      WatchlistItem.countDocuments({ owner: ownerObjectId, status: 'active' }),
      WatchlistItem.countDocuments({ owner: ownerObjectId, scanState: 'clean' }),
      WatchlistItem.countDocuments({ owner: ownerObjectId, scanState: 'exposed' }),
      WatchlistItem.countDocuments({ owner: ownerObjectId, scanState: 'scan_failed' }),
      WatchlistItem.countDocuments({ owner: ownerObjectId, scanState: 'not_supported' }),
      WatchlistItem.countDocuments({
        owner: ownerObjectId,
        scanState: { $in: ['never_scanned', null as any] },
      }),
      Scan.findOne({ owner: ownerObjectId, status: 'completed' })
        .sort({ finishedAt: -1, createdAt: -1 })
        .exec(),
      Scan.countDocuments({
        owner: ownerObjectId,
        status: { $in: ['pending', 'running'] },
      }),
      isQueueAvailable(),
      Scan.findOne({ owner: ownerObjectId, trigger: 'manual' })
        .sort({ startedAt: -1, createdAt: -1 })
        .exec(),
    ]);

    let cooldownRemainingSeconds = 0;
    if (latestManualScan && latestManualScan.startedAt) {
      const elapsed = Date.now() - new Date(latestManualScan.startedAt).getTime();
      if (elapsed < MONITORING_CONFIG.MANUAL_SCAN_COOLDOWN_MS) {
        cooldownRemainingSeconds = Math.ceil(
          (MONITORING_CONFIG.MANUAL_SCAN_COOLDOWN_MS - elapsed) / 1000
        );
      }
    }

    const lastScanAt = lastScan
      ? (lastScan.finishedAt || lastScan.startedAt || lastScan.createdAt).toISOString()
      : null;

    return {
      totalTargets,
      activeTargets,
      clean,
      exposed,
      scanFailed,
      notSupported,
      neverScanned,
      lastScanAt,
      activeScans,
      queueStatus: queueHealthy ? 'online' : 'unavailable',
      cooldownRemainingSeconds: cooldownRemainingSeconds > 0 ? cooldownRemainingSeconds : undefined,
    };
  }

  /**
   * Enforces manual scan cooldown and queues a scan job.
   * If Redis is down, gracefully returns queue_unavailable without crashing.
   */
  async triggerManualScan(userId: string): Promise<ManualScanResponse> {
    const ownerObjectId = Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : userId;

    // 1. Cooldown Enforcement: Check latest manual scan
    const latestManualScan = await Scan.findOne({ owner: ownerObjectId, trigger: 'manual' })
      .sort({ startedAt: -1, createdAt: -1 })
      .exec();

    if (latestManualScan && latestManualScan.startedAt) {
      const elapsed = Date.now() - new Date(latestManualScan.startedAt).getTime();
      if (elapsed < MONITORING_CONFIG.MANUAL_SCAN_COOLDOWN_MS) {
        const remainingSeconds = Math.ceil(
          (MONITORING_CONFIG.MANUAL_SCAN_COOLDOWN_MS - elapsed) / 1000
        );
        const remainingMinutes = Math.ceil(remainingSeconds / 60);
        throw new AppError(
          429,
          `Manual scan cooldown active. Please wait ${remainingMinutes} minute(s) before running another scan.`
        );
      }
    }

    // 2. Redis / Queue Availability Check
    const queueHealthy = await isQueueAvailable();
    if (!queueHealthy) {
      logger.warn(`[ScanService] Manual scan requested by user ${userId} while queue is offline.`);
      return {
        success: false,
        status: 'queue_unavailable',
        message:
          'Monitoring queue service is temporarily offline. Background scanning will resume automatically once connection is restored.',
      };
    }

    // 3. Create Scan Document
    const scan = await Scan.create({
      owner: ownerObjectId,
      trigger: 'manual',
      status: 'pending',
      startedAt: new Date(),
      itemsScanned: 0,
      newFindings: 0,
    });

    // 4. Enqueue BullMQ job
    try {
      const queue = getMonitoringQueue();
      await queue.add(
        'manual-scan',
        {
          scanId: scan._id.toString(),
          userId: ownerObjectId.toString(),
        },
        {
          jobId: `scan-${scan._id.toString()}`,
        }
      );

      logger.info(`[ScanService] Enqueued manual scan job ${scan._id} for user ${userId}`);

      return {
        success: true,
        message: 'Watchlist scan initiated successfully and added to queue.',
        scan: this.mapToDto(scan),
        status: 'queued',
        cooldownSeconds: Math.ceil(MONITORING_CONFIG.MANUAL_SCAN_COOLDOWN_MS / 1000),
      };
    } catch (err: any) {
      logger.error(`[ScanService] Failed to enqueue manual scan job: ${err.message}`);
      scan.status = 'failed';
      scan.error = `Queue connection failed: ${err.message}`;
      scan.finishedAt = new Date();
      await scan.save();

      return {
        success: false,
        status: 'queue_unavailable',
        message:
          'Monitoring queue service is temporarily offline. Background scanning will resume automatically once connection is restored.',
      };
    }
  }

  /**
   * Core scan processor executed by worker or background handler.
   * Scans all active verified email watchlist items for a user.
   * Rules:
   * 1. A scan failure must NEVER be shown as 'clean'. Item state becomes 'scan_failed' with reason.
   * 2. Domain and keyword items evaluate to 'not_supported' honestly.
   */
  async processScanJob(scanId: string, userId: string): Promise<void> {
    const ownerObjectId = Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : userId;
    const scan = await Scan.findById(scanId);
    if (!scan) {
      logger.error(`[ScanService] Scan ${scanId} not found for job processing.`);
      return;
    }

    scan.status = 'running';
    await scan.save();

    const user = await User.findById(ownerObjectId);
    const notificationsEnabled = user?.notificationsEnabled !== false;
    const userEmail = user?.email;

    // Fetch all active watchlist items for this user
    const items = await WatchlistItem.find({ owner: ownerObjectId, status: 'active' });

    let itemsScanned = 0;
    let newFindings = 0;
    let failedCount = 0;
    const discoveredBreachNames: string[] = [];
    const affectedMaskedTargets = new Set<string>();
    let isRunBaseline = false;

    logger.info(`[ScanService] Starting scan job ${scanId}: targetCount=${items.length}`);

    for (const item of items) {
      const isItemFirstScan = !item.lastCheckedAt || item.scanState === 'never_scanned';

      // Rule 2: Domain and keyword/brand items
      if (item.type !== 'email') {
        if (item.type === 'keyword') {
          if (isItemFirstScan) isRunBaseline = true;
          try {
            const intelRes = await intelFindingService.scanSingleWatchlistItem(item, {
              isBaseline: isItemFirstScan,
              updateWatchlistState: true,
            });
            if (!intelRes.supported) {
              item.scanState = 'not_supported';
              item.scanError = 'Keyword monitoring requires an active Threat-Intel provider';
              await item.save();
              continue;
            }
            if (intelRes.alertsCreated > 0) {
              newFindings += intelRes.alertsCreated;
              for (const f of intelRes.findings) {
                discoveredBreachNames.push(f.title);
              }
              const masked = maskWatchlistValue(item.type, item.value);
              if (masked) affectedMaskedTargets.add(masked);
            }
            itemsScanned += 1;
            continue;
          } catch (kwErr: any) {
            failedCount += 1;
            item.scanState = 'scan_failed';
            item.scanError = kwErr.message || 'Keyword intelligence scan failed';
            await item.save();
            itemsScanned += 1;
            continue;
          }
        }

        if (item.type === 'domain') {
          if (isItemFirstScan) isRunBaseline = true;
          const hasApiKey = Boolean(process.env.XPOSEDORNOT_API_KEY?.trim());
          const isVerified = item.status === 'verified' || item.status === 'active';

          // Run passive OSINT & CT/paste correlation even without commercial domain account key
          let passiveFindingsCount = 0;
          try {
            const intelRes = await intelFindingService.scanSingleWatchlistItem(item, {
              isBaseline: isItemFirstScan,
              updateWatchlistState: false,
            });
            passiveFindingsCount = intelRes.findings.length;
            if (intelRes.alertsCreated > 0) {
              newFindings += intelRes.alertsCreated;
              for (const f of intelRes.findings) {
                discoveredBreachNames.push(f.title);
              }
              const masked = maskWatchlistValue(item.type, item.value);
              if (masked) affectedMaskedTargets.add(masked);
            }
          } catch {
            // Non-fatal for domain passive intel
          }

          if (!hasApiKey) {
            item.lastCheckedAt = new Date();
            item.lastResultCount = passiveFindingsCount;
            item.scanState = passiveFindingsCount > 0 ? 'exposed' : 'not_supported';
            item.scanError =
              passiveFindingsCount > 0
                ? undefined
                : isVerified
                ? 'Account-level domain monitoring requires XPOSEDORNOT_API_KEY (passive OSINT scanned)'
                : 'Domain must be verified before account-level monitoring can run';
            await item.save();
            itemsScanned += 1;
            continue;
          }

          // If API key is present and domain is verified, scan through lookupDomain
          try {
            const provider = getBreachProvider();
            const domainResult = await provider.lookupDomain(item.value);
            const findingCount = (domainResult.accounts?.length || 0) + passiveFindingsCount;
            item.lastCheckedAt = new Date();
            item.lastResultCount = findingCount;
            item.scanState = findingCount > 0 ? 'exposed' : 'clean';
            item.riskLevel = findingCount > 0 ? 'High' : 'No Risk';
            item.scanError = undefined;
            await item.save();
            itemsScanned += 1;
            continue;
          } catch (domErr: any) {
            failedCount += 1;
            item.scanState = 'scan_failed';
            item.scanError = domErr.message || 'Domain scan failed';
            await item.save();
            itemsScanned += 1;
            continue;
          }
        }

        item.scanState = 'not_supported';
        item.scanError = 'IP watchlist auto-scanning requires a configured commercial feed';
        await item.save();
        continue;
      }

      // Check if this is the first scan for this item (= baseline)
      if (isItemFirstScan) {
        isRunBaseline = true;
      }

      // Email target processing
      try {
        const rawEmail = item.value;
        const provider = getBreachProvider();
        const lookupResult = await provider.lookupEmail(rawEmail);

        const rawNames = lookupResult.rawBreachNames || lookupResult.breaches.map((b) => b.name);
        const enrichedBreaches = await breachCatalogService.enrichBreachNames(rawNames);
        const { label: severityLabel } = emailSearchService.computeSeverity(enrichedBreaches);

        // Update item scan status
        item.lastCheckedAt = new Date();
        item.lastResultCount = enrichedBreaches.length;
        item.riskLevel =
          severityLabel === 'Critical' || severityLabel === 'High'
            ? 'High'
            : severityLabel === 'Medium'
            ? 'Medium'
            : 'No Risk';

        // Set explicit scanState: exposed if breaches exist, clean if 0 breaches
        item.scanState = enrichedBreaches.length > 0 ? 'exposed' : 'clean';
        item.scanError = undefined;
        await item.save();

        // Create alerts for findings (deduplication via unique index)
        for (const breach of enrichedBreaches) {
          try {
            const isNew = await alertService.createAlertIfNew(
              item,
              breach,
              { isBaseline: isItemFirstScan }
            );
            if (isNew) {
              newFindings += 1;
              discoveredBreachNames.push(breach.name);
              const masked = maskWatchlistValue(item.type, item.value);
              if (masked) {
                affectedMaskedTargets.add(masked);
              }
            }
          } catch (alertErr: any) {
            logger.warn(`[ScanService] Alert creation notice: ${alertErr.message}`);
          }
        }

        // Also enrich email targets with paste/intel findings when configured
        try {
          const intelRes = await intelFindingService.scanSingleWatchlistItem(item, {
            isBaseline: isItemFirstScan,
            updateWatchlistState: false,
          });
          if (intelRes.alertsCreated > 0) {
            newFindings += intelRes.alertsCreated;
            for (const f of intelRes.findings) {
              discoveredBreachNames.push(f.title);
            }
          }
        } catch {
          // Non-fatal
        }

        itemsScanned += 1;
      } catch (itemErr: any) {
        // Rule 1: A scan failure must NEVER be shown as 'clean'.
        failedCount += 1;
        item.scanState = 'scan_failed';
        item.scanError = itemErr.message || 'Exposure lookup failed';
        await item.save();
        itemsScanned += 1;
        logger.error(`[ScanService] Monitored target scan failed: ${itemErr.message}`);
      }
    }

    // Send at most ONE consolidated summary email per scan run
    if (notificationsEnabled && userEmail && newFindings > 0) {
      await alertService.sendScanSummaryEmail(userEmail, {
        isBaselineRun: isRunBaseline,
        findingsCount: newFindings,
        itemsCount: itemsScanned,
        sampleBreaches: [...new Set(discoveredBreachNames)],
      });
    }

    // Queue at most ONE summary notification per enabled integration (never per baseline alert)
    if (newFindings > 0) {
      try {
        await integrationDeliveryService.enqueueScanSummaryDeliveries({
          userId: ownerObjectId.toString(),
          scanId,
          trigger: scan.trigger === 'scheduled' ? 'scheduled' : 'manual',
          isBaselineRun: isRunBaseline,
          itemsScanned,
          findingsCount: newFindings,
          affectedTargets: Array.from(affectedMaskedTargets),
          breaches: [...new Set(discoveredBreachNames)],
        });
      } catch (intErr: any) {
        logger.warn(`[ScanService] Integration delivery enqueue notice: ${intErr.message}`);
      }
    }

    scan.finishedAt = new Date();
    scan.itemsScanned = itemsScanned;
    scan.newFindings = newFindings;

    if (failedCount > 0 && failedCount === itemsScanned) {
      scan.status = 'failed';
      scan.error = 'All target scan lookups failed. Provider or network unavailable.';
    } else if (failedCount > 0) {
      scan.status = 'partial';
      scan.error = `${failedCount} item lookup(s) failed.`;
    } else {
      scan.status = 'completed';
      scan.error = null;
    }

    await scan.save();
    logger.info(
      `[ScanService] Scan job ${scanId} finished with status ${scan.status}. Items: ${itemsScanned}, New findings: ${newFindings}`
    );
  }

  /**
   * Retrieves paginated scan history for the user.
   */
  async getScanHistory(userId: string, filter: ScansQueryFilter = {}): Promise<ScansListResponse> {
    const ownerObjectId = Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : userId;
    const query: any = { owner: ownerObjectId };

    if (filter.status && filter.status !== 'all') {
      query.status = filter.status;
    }

    if (filter.trigger && filter.trigger !== 'all') {
      query.trigger = filter.trigger;
    }

    const sort: any = {};
    const sortOrder = filter.sortOrder === 'asc' ? 1 : -1;
    if (filter.sortBy === 'startedAt') {
      sort.startedAt = sortOrder;
    } else {
      sort.createdAt = sortOrder;
    }

    const page = Math.max(1, Number(filter.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(filter.limit) || 10));
    const skip = (page - 1) * limit;

    const [scansDocs, total] = await Promise.all([
      Scan.find(query).sort(sort).skip(skip).limit(limit).exec(),
      Scan.countDocuments(query),
    ]);

    const scans: ScanDto[] = scansDocs.map((doc) => this.mapToDto(doc));

    return {
      scans,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Maps a Scan Mongoose document to a ScanDto.
   */
  private mapToDto(doc: IScanDocument): ScanDto {
    return {
      id: doc._id.toString(),
      owner: doc.owner.toString(),
      trigger: doc.trigger,
      status: doc.status,
      startedAt: doc.startedAt ? doc.startedAt.toISOString() : doc.createdAt.toISOString(),
      finishedAt: doc.finishedAt ? doc.finishedAt.toISOString() : null,
      itemsScanned: doc.itemsScanned || 0,
      newFindings: doc.newFindings || 0,
      error: doc.error || null,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  }
}

export const scanService = new ScanService();
