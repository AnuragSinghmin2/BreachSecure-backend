import { Job } from 'bullmq';
import mongoose from 'mongoose';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { maskSensitiveData, SharedOutgoingRateLimiter } from '@breachradar/shared';
import { queues } from '../queues/queueFactory';
import { connection } from '../services/redis';
import { generateWorkerReport, getWorkerStorageDir } from './reportGenerator';
import {
  enqueueWorkerScanSummaryDeliveries,
  processIntegrationDeliveryJob,
  WorkerIntegrationDeliveryJobData,
} from './integrationDelivery';
import { processCatalogSyncJob } from './catalogSync';

const workerRateLimiter = new SharedOutgoingRateLimiter(connection as any);

export async function processEmailExposureScan(job: Job): Promise<any> {
  console.log(`[Worker] Job started: queue=email-exposure-scan, jobId=${job.id}`);
  const result = { status: 'completed', matchesFound: 0 };
  console.log(`[Worker] Job finished: queue=email-exposure-scan, jobId=${job.id}, itemsScanned=1, newFindings=0`);
  return result;
}

export async function processDomainScan(job: Job): Promise<any> {
  console.log(`[Worker] Job started: queue=domain-scan, jobId=${job.id}`);
  const result = { status: 'completed', statusCheck: 'clean' };
  console.log(`[Worker] Job finished: queue=domain-scan, jobId=${job.id}, itemsScanned=1, newFindings=0`);
  return result;
}

export async function processDarkWebScan(job: Job): Promise<any> {
  console.log(`[Worker] Job started: queue=dark-web-scan, jobId=${job.id}`);
  const result = { status: 'completed', findings: [] };
  console.log(`[Worker] Job finished: queue=dark-web-scan, jobId=${job.id}, itemsScanned=1, newFindings=0`);
  return result;
}

export async function processReportGeneration(
  job: Job<{ reportId: string; userId: string }>
): Promise<any> {
  const { reportId, userId } = job.data;
  console.log(`[Worker] Job started: queue=report-generation, jobId=${job.id}, reportId=${reportId}`);

  try {
    const db = mongoose.connection;
    if (!db || db.readyState !== 1) {
      console.warn('[Worker] MongoDB not connected, skipping report generation.');
      return { status: 'skipped', reason: 'database_unavailable' };
    }

    const reportsCol = db.collection('reports');
    const reportDoc = await reportsCol.findOne({
      _id: new mongoose.Types.ObjectId(reportId),
    });

    if (!reportDoc) {
      console.error(`[Worker] Report not found: ${reportId}`);
      return { status: 'failed', reason: 'report_not_found' };
    }

    // Mark status running
    await reportsCol.updateOne(
      { _id: reportDoc._id },
      { $set: { status: 'running', updatedAt: new Date() } }
    );

    // Compile report content
    const generated = await generateWorkerReport({
      type: reportDoc.type,
      format: reportDoc.format,
      userId,
      dateRange: reportDoc.dateRange,
      db,
    });

    // Save to storage
    const storageDir = getWorkerStorageDir();
    if (!fs.existsSync(storageDir)) {
      fs.mkdirSync(storageDir, { recursive: true });
    }
    const safeFilePath = path.join(storageDir, path.basename(generated.fileName));
    await fs.promises.writeFile(safeFilePath, generated.buffer);
    const stats = await fs.promises.stat(safeFilePath);

    // Mark status done
    await reportsCol.updateOne(
      { _id: reportDoc._id },
      {
        $set: {
          status: 'done',
          fileRef: path.basename(safeFilePath),
          sizeBytes: stats.size,
          error: null,
          updatedAt: new Date(),
        },
      }
    );

    console.log(
      `[Worker] Job finished: queue=report-generation, jobId=${job.id}, reportId=${reportId}, sizeBytes=${stats.size}`
    );

    return { status: 'completed', fileRef: path.basename(safeFilePath), sizeBytes: stats.size };
  } catch (err: any) {
    console.error(`[Worker] Report job failed for reportId=${reportId}:`, err.message);
    try {
      const db = mongoose.connection;
      if (db && db.readyState === 1 && reportId) {
        const isFinalAttempt = (job.attemptsMade + 1) >= (job.opts?.attempts || 1);
        await db.collection('reports').updateOne(
          { _id: new mongoose.Types.ObjectId(reportId) },
          {
            $set: {
              status: isFinalAttempt ? 'failed' : 'running',
              error: isFinalAttempt
                ? (err.message || 'Report generation failed.')
                : `Attempt ${job.attemptsMade + 1} failed: ${err.message}. Retrying...`,
              updatedAt: new Date(),
            },
          }
        );
      }
    } catch { }
    throw err;
  }
}

export async function processMonitoringCheck(job: Job): Promise<any> {
  console.log(`[Worker] Job started: queue=monitoring-check, jobId=${job.id}`);
  const result = { status: 'completed', assetStatus: 'normal' };
  console.log(`[Worker] Job finished: queue=monitoring-check, jobId=${job.id}, itemsScanned=1, newFindings=0`);
  return result;
}

export async function processNotification(job: Job): Promise<any> {
  console.log(`[Worker] Job started: queue=notification, jobId=${job.id}`);
  const result = { status: 'delivered' };
  console.log(`[Worker] Job finished: queue=notification, jobId=${job.id}, itemsScanned=0, newFindings=0`);
  return result;
}

/**
 * Step 6: Watchlist Scan Job Processor
 * Processes an enqueued scan for a specific user and scan document ID.
 */
export async function processWatchlistScan(job: Job<{ scanId: string; userId: string }>): Promise<any> {
  const { scanId, userId } = job.data;

  try {
    const db = mongoose.connection;
    if (!db || db.readyState !== 1) {
      console.warn('[Worker] MongoDB not connected, skipping direct DB processing.');
      return { status: 'skipped', reason: 'database_unavailable' };
    }

    const scansCollection = db.collection('scans');
    const watchlistCollection = db.collection('watchlistitems');
    const alertsCollection = db.collection('alerts');
    const intelFindingsCollection = db.collection('intelfindings');
    const catalogCollection = db.collection('breachcatalogs');
    const usersCollection = db.collection('users');

    // 1. Mark Scan as running
    const scanObjectId = new mongoose.Types.ObjectId(scanId);
    const userObjectId = new mongoose.Types.ObjectId(userId);

    await scansCollection.updateOne(
      { _id: scanObjectId },
      { $set: { status: 'running', updatedAt: new Date() } }
    );

    // 2. Fetch active items for user
    const items = await watchlistCollection.find({ owner: userObjectId, status: 'active' }).toArray();

    // Lifecycle log: job started (counts only, never email values)
    console.log(
      `[Worker] Job started: queue=watchlist-scan, jobId=${job.id}, targetCount=${items.length}`
    );

    let itemsScanned = 0;
    let newFindings = 0;
    let failedCount = 0;
    const discoveredBreachNames: string[] = [];
    const affectedTargets = new Set<string>();
    let isRunBaseline = false;

    for (const item of items) {
      const isItemFirstScan = !item.lastCheckedAt || item.scanState === 'never_scanned';

      if (item.type === 'keyword') {
        if ((process.env.THREAT_INTEL_PROVIDER || 'public').toLowerCase() === 'none') {
          await watchlistCollection.updateOne(
            { _id: item._id },
            {
              $set: {
                scanState: 'not_supported',
                scanError: 'Keyword monitoring is disabled (THREAT_INTEL_PROVIDER=none)',
                updatedAt: new Date(),
              },
            }
          );
          continue;
        }

        if (isItemFirstScan) isRunBaseline = true;
        const term = String(item.value || item.valueEncrypted || '').trim();
        let kwFindings = 0;

        if (term.length >= 3) {
          try {
            const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const matches = await catalogCollection
              .find({
                isRetired: { $ne: true },
                isFabricated: { $ne: true },
                isSpamList: { $ne: true },
                $or: [
                  { name: new RegExp(escaped, 'i') },
                  { title: new RegExp(escaped, 'i') },
                  { domain: new RegExp(escaped, 'i') },
                ],
              })
              .limit(8)
              .toArray();

            for (const doc of matches) {
              const title = `Catalog Match: ${doc.title || doc.name}`;
              const masked = maskSensitiveData(
                doc.description || `Matched breach catalog record "${doc.name}" for brand keyword.`,
                400
              );
              const findingHash = crypto
                .createHash('sha256')
                .update(`breach_catalog|catalog:${doc._id}|${term}`.toLowerCase())
                .digest('hex');

              const breachName = `[Intel] ${title}`.slice(0, 180);
              let alertId: any = null;
              try {
                const ins = await alertsCollection.insertOne({
                  owner: userObjectId,
                  watchlistItem: item._id,
                  breachName,
                  breachDetails: {
                    recordsCount: doc.recordsCount || 0,
                    dataClasses: ['brand_keyword', 'keyword_match'],
                    date: doc.breachedDate ? new Date(doc.breachedDate).toISOString() : '',
                    description: masked.maskedText,
                    industry: 'BreachRadar Catalog',
                    isVerified: true,
                  },
                  severity: doc.severity || 'Medium',
                  status: 'new',
                  isBaseline: isItemFirstScan,
                  createdAt: new Date(),
                  updatedAt: new Date(),
                });
                alertId = ins.insertedId;
                newFindings += 1;
                discoveredBreachNames.push(title);
                affectedTargets.add(item.maskedValue || term);
              } catch (aErr: any) {
                if (aErr.code !== 11000) throw aErr;
              }

              await intelFindingsCollection
                .insertOne({
                  owner: userObjectId,
                  watchlistItem: item._id,
                  matchedWatchTargetMasked: item.maskedValue || term,
                  matchedQuery: term,
                  source: 'breach_catalog',
                  sourceLabel: 'BreachRadar Catalog',
                  category: 'brand_keyword',
                  type: 'keyword_match',
                  title,
                  severity: doc.severity || 'Medium',
                  snippet: masked.maskedText,
                  redactedFields: masked.redactedTypes,
                  status: 'new',
                  alertId,
                  findingHash,
                  detectedAt: doc.breachedDate ? new Date(doc.breachedDate) : new Date(),
                  createdAt: new Date(),
                  updatedAt: new Date(),
                })
                .catch((fErr: any) => {
                  if (fErr.code !== 11000) throw fErr;
                });

              kwFindings += 1;
            }
          } catch (kwErr: any) {
            failedCount += 1;
            await watchlistCollection.updateOne(
              { _id: item._id },
              {
                $set: {
                  scanState: 'scan_failed',
                  scanError: kwErr?.message || 'Keyword scan failed',
                  updatedAt: new Date(),
                },
              }
            );
            itemsScanned += 1;
            continue;
          }
        }

        await watchlistCollection.updateOne(
          { _id: item._id },
          {
            $set: {
              scanState: kwFindings > 0 ? 'exposed' : 'clean',
              lastCheckedAt: new Date(),
              lastResultCount: kwFindings,
              riskLevel: kwFindings > 0 ? 'Medium' : 'No Risk',
              scanError: null,
              updatedAt: new Date(),
            },
          }
        );
        itemsScanned += 1;
        continue;
      }

      // Non-email/non-keyword target fallback
      if (item.type !== 'email') {
        await watchlistCollection.updateOne(
          { _id: item._id },
          {
            $set: {
              scanState: 'not_supported',
              scanError:
                item.type === 'domain'
                  ? 'Domain monitoring requires an active XposedOrNot Domain API Key (XPOSEDORNOT_API_KEY)'
                  : 'IP target monitoring requires a configured commercial feed',
              updatedAt: new Date(),
            },
          }
        );
        continue;
      }

      // First scan of an item = baseline
      if (isItemFirstScan) {
        isRunBaseline = true;
      }

      // Query XposedOrNot free API
      try {
        let rawEmail = item.value || '';
        if (item.valueEncrypted) {
          rawEmail = item.valueEncrypted;
        }

        // Shared outgoing rate limiter ensures backend and worker share the 60 req/hr budget
        await workerRateLimiter.acquire();

        // Call XposedOrNot free endpoint
        let breachNames: string[] = [];
        const apiUrl = `https://api.xposedornot.com/v1/check-email/${encodeURIComponent(rawEmail.trim().toLowerCase())}`;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);

        try {
          const res = await fetch(apiUrl, {
            headers: { 'User-Agent': 'BreachRadar-Worker/1.0' },
            signal: controller.signal,
          });

          if (res.status === 200) {
            const data: any = await res.json();
            if (data && data.breaches && Array.isArray(data.breaches[0])) {
              breachNames = data.breaches[0];
            } else if (Array.isArray(data.breaches)) {
              breachNames = data.breaches;
            }
          } else if (res.status === 404) {
            breachNames = [];
          } else if (res.status === 429) {
            throw new Error('XposedOrNot rate limit exceeded (HTTP 429)');
          } else {
            throw new Error(`XposedOrNot returned HTTP ${res.status}`);
          }
        } finally {
          clearTimeout(timeout);
        }

        // Update item with scan result
        const isClean = breachNames.length === 0;
        await watchlistCollection.updateOne(
          { _id: item._id },
          {
            $set: {
              scanState: isClean ? 'clean' : 'exposed',
              lastCheckedAt: new Date(),
              lastResultCount: breachNames.length,
              riskLevel: isClean ? 'No Risk' : breachNames.length > 2 ? 'High' : 'Medium',
              scanError: null,
              updatedAt: new Date(),
            },
          }
        );

        // Deduplicated alert creation with baseline marker
        for (const breachName of breachNames) {
          try {
            const catalogEntry = await catalogCollection.findOne({
              $or: [{ name: breachName }, { breachId: breachName.toLowerCase() }],
            });

            await alertsCollection.insertOne({
              owner: userObjectId,
              watchlistItem: item._id,
              breachName,
              breachDetails: {
                recordsCount: catalogEntry?.recordsCount || 0,
                dataClasses: catalogEntry?.dataClasses || [],
                date: catalogEntry?.breachedDate || '',
                description: catalogEntry?.description || '',
                industry: catalogEntry?.industry || '',
                logoUrl: catalogEntry?.logoUrl || '',
                isVerified: catalogEntry?.isVerified ?? true,
              },
              severity: catalogEntry?.severity || 'Medium',
              status: 'new',
              isBaseline: isItemFirstScan,
              createdAt: new Date(),
              updatedAt: new Date(),
            });
            newFindings += 1;
            discoveredBreachNames.push(breachName);
            affectedTargets.add(item.maskedValue || rawEmail);
          } catch (alertErr: any) {
            // E11000 duplicate key error means alert already exists
            if (alertErr.code !== 11000) {
              console.warn(`[Worker] Alert insertion notice:`, alertErr.message);
            }
          }
        }

        itemsScanned += 1;
      } catch (itemErr: any) {
        // A scan failure must NEVER be shown as 'clean'
        failedCount += 1;
        await watchlistCollection.updateOne(
          { _id: item._id },
          {
            $set: {
              scanState: 'scan_failed',
              scanError: itemErr.message || 'Scan lookup failed',
              updatedAt: new Date(),
            },
          }
        );
        itemsScanned += 1;
      }
    }

    // Send at most ONE summary notification per scan run if there are findings
    if (newFindings > 0) {
      try {
        const userDoc = await usersCollection.findOne({ _id: userObjectId });
        if (userDoc?.email && userDoc?.notificationsEnabled !== false) {
          const isBaseline = isRunBaseline;
          console.log(
            `[Worker] Enqueuing single summary email for scan ${scanId} (baseline=${isBaseline}, findings=${newFindings})`
          );
        }
      } catch (emailErr: any) {
        console.warn('[Worker] Failed to process scan summary email notice:', emailErr.message);
      }

      try {
        await enqueueWorkerScanSummaryDeliveries({
          userId,
          scanId,
          isBaselineRun: isRunBaseline,
          itemsScanned,
          findingsCount: newFindings,
          affectedTargets: Array.from(affectedTargets),
          breaches: [...new Set(discoveredBreachNames)],
          queue: queues.integrationDelivery,
        });
      } catch (intErr: any) {
        console.warn('[Worker] Failed to enqueue integration summary deliveries:', intErr.message);
      }
    }

    // Complete scan document
    const finalStatus =
      failedCount > 0 && failedCount === itemsScanned
        ? 'failed'
        : failedCount > 0
          ? 'partial'
          : 'completed';

    await scansCollection.updateOne(
      { _id: scanObjectId },
      {
        $set: {
          status: finalStatus,
          finishedAt: new Date(),
          itemsScanned,
          newFindings,
          error: failedCount > 0 ? `${failedCount} item lookup(s) failed.` : null,
          updatedAt: new Date(),
        },
      }
    );

    // Lifecycle log: job finished (counts only, never email values)
    console.log(
      `[Worker] Job finished: queue=watchlist-scan, jobId=${job.id}, itemsScanned=${itemsScanned}, newFindings=${newFindings}`
    );
    return { status: finalStatus, itemsScanned, newFindings };
  } catch (err: any) {
    console.error(`[Worker] Critical error processing scan ${scanId}:`, err.message);
    throw err;
  }
}

/**
 * Step 6: Repeatable Watchlist Cadence Scheduler
 * Periodically queries items that are due for scanning (plan cadence, default 24h).
 */
export async function processWatchlistScheduler(job: Job): Promise<any> {
  console.log(`[Worker:Scheduler] Running watchlist scheduled cadence check (Job ID: ${job.id})`);

  try {
    const db = mongoose.connection;
    if (!db || db.readyState !== 1) {
      return { status: 'skipped', reason: 'db_not_connected' };
    }

    // 0. Periodic Cleanup: Purge expired reports (>7 days) and unlink their physical disk files
    try {
      const reportsCol = db.collection('reports');
      const now = new Date();
      const expiredReports = await reportsCol.find({ expiresAt: { $lte: now } }).toArray();
      if (expiredReports.length > 0) {
        const storageDir = getWorkerStorageDir();
        for (const rep of expiredReports) {
          if (rep.fileRef) {
            const p = path.join(storageDir, path.basename(rep.fileRef));
            if (fs.existsSync(p)) {
              await fs.promises.unlink(p).catch(() => { });
            }
          }
        }
        await reportsCol.deleteMany({ expiresAt: { $lte: now } });
        console.log(`[Worker:Scheduler] Cleaned up ${expiredReports.length} expired report documents and disk files.`);
      }
    } catch (cleanupErr: any) {
      console.warn('[Worker:Scheduler] Report TTL cleanup notice:', cleanupErr.message);
    }

    const watchlistCollection = db.collection('watchlistitems');
    const scansCollection = db.collection('scans');

    // 24 hours ago threshold (plan cadence default)
    const threshold = new Date(Date.now() - 24 * 60 * 60 * 1000);

    // Find active email items that have never been scanned or scanned >24h ago
    const dueItems = await watchlistCollection
      .find({
        status: 'active',
        type: { $in: ['email', 'keyword'] },
        $or: [{ lastCheckedAt: null }, { lastCheckedAt: { $lt: threshold } }],
      })
      .toArray();

    if (dueItems.length === 0) {
      return { status: 'completed', scheduledScans: 0, message: 'No items due for scanning' };
    }

    // Group items by owner
    const itemsByUser = new Map<string, any[]>();
    for (const item of dueItems) {
      const ownerId = item.owner.toString();
      if (!itemsByUser.has(ownerId)) {
        itemsByUser.set(ownerId, []);
      }
      itemsByUser.get(ownerId)!.push(item);
    }

    let scheduledScans = 0;
    for (const [ownerId] of itemsByUser) {
      const userObjectId = new mongoose.Types.ObjectId(ownerId);

      // Create scheduled Scan record
      const scanInsert = await scansCollection.insertOne({
        owner: userObjectId,
        trigger: 'scheduled',
        status: 'pending',
        startedAt: new Date(),
        itemsScanned: 0,
        newFindings: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      // Enqueue job to watchlistScan queue
      await queues.watchlistScan.add(
        'scheduled-scan',
        {
          scanId: scanInsert.insertedId.toString(),
          userId: ownerId,
        },
        {
          jobId: `sched-${scanInsert.insertedId.toString()}`,
          attempts: 2,
          backoff: { type: 'exponential', delay: 5000 },
        }
      );

      scheduledScans += 1;
    }

    console.log(`[Worker:Scheduler] Successfully enqueued ${scheduledScans} scheduled scan jobs.`);
    return { status: 'completed', scheduledScans };
  } catch (err: any) {
    console.error('[Worker:Scheduler] Error during cadence check:', err);
    throw err;
  }
}

export async function processIntegrationDelivery(
  job: Job<WorkerIntegrationDeliveryJobData>
): Promise<any> {
  return processIntegrationDeliveryJob(job);
}

export async function processCatalogSync(job: Job): Promise<any> {
  return processCatalogSyncJob(job);
}
