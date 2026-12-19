import https from 'https';
import mongoose from 'mongoose';
import { Job } from 'bullmq';
import {
  BreachSourceRecord,
  ensureBreachCatalogIndexes,
  groupIncomingBreachRecords,
  mergeBreachSourceRecords,
  parseHibpBreachRecord,
  parseXonBreachRecord,
  SharedOutgoingRateLimiter,
} from '@breachradar/shared';
import { connection } from '../services/redis';

const REQUEST_TIMEOUT_MS = 15000;
const MAX_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 2000;

const xonRateLimiter = new SharedOutgoingRateLimiter(connection as any, {
  keyPrefix: 'breachradar:ratelimit:xposedornot',
  maxPerHour: 60,
  minIntervalMs: 1000,
});

const hibpRateLimiter = new SharedOutgoingRateLimiter(connection as any, {
  keyPrefix: 'breachradar:ratelimit:hibp',
  maxPerHour: 60,
  minIntervalMs: 2000,
});

function parseRetryAfterMs(headerVal: string | string[] | undefined, fallbackMs: number): number {
  if (!headerVal) return fallbackMs;
  const raw = Array.isArray(headerVal) ? headerVal[0] : headerVal;
  const seconds = Number(raw.trim());
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 120_000);
  }
  const dateMs = Date.parse(raw.trim());
  if (!Number.isNaN(dateMs)) {
    return Math.min(Math.max(dateMs - Date.now(), 1000), 120_000);
  }
  return fallbackMs;
}

async function fetchJsonWithRetry(
  url: string,
  userAgent: string,
  limiter: SharedOutgoingRateLimiter
): Promise<any> {
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      await limiter.acquire(connection as any);

      const res = await new Promise<{ status: number; data: any; retryAfter?: string | string[] }>(
        (resolve, reject) => {
          const parsedUrl = new URL(url);
          const req = https.request(
            {
              hostname: parsedUrl.hostname,
              port: parsedUrl.port || 443,
              path: `${parsedUrl.pathname}${parsedUrl.search}`,
              method: 'GET',
              headers: {
                'User-Agent': userAgent,
                Accept: 'application/json',
              },
              timeout: REQUEST_TIMEOUT_MS,
            },
            (response) => {
              const status = response.statusCode || 500;
              const retryAfter = response.headers['retry-after'];
              let raw = '';
              response.setEncoding('utf8');
              response.on('data', (chunk) => {
                raw += chunk;
              });
              response.on('end', () => {
                if (status >= 200 && status < 300) {
                  try {
                    return resolve({ status, data: raw.trim() ? JSON.parse(raw) : null });
                  } catch (err: any) {
                    return reject(new Error(`Invalid JSON from ${parsedUrl.hostname}: ${err.message}`));
                  }
                }
                return resolve({ status, data: null, retryAfter });
              });
            }
          );

          req.on('timeout', () => {
            req.destroy();
            reject(new Error(`Request to ${parsedUrl.hostname} timed out after ${REQUEST_TIMEOUT_MS}ms`));
          });
          req.on('error', (err) => reject(err));
          req.end();
        }
      );

      if (res.status === 429 || res.status >= 500) {
        const defaultDelay = BASE_BACKOFF_MS * Math.pow(2, attempt - 1);
        const delayMs =
          res.status === 429 ? parseRetryAfterMs(res.retryAfter, defaultDelay) : defaultDelay;
        if (attempt < MAX_ATTEMPTS) {
          console.warn(
            `[Worker:CatalogSync] HTTP ${res.status} from ${url} on attempt ${attempt}/${MAX_ATTEMPTS}; retrying in ${delayMs}ms`
          );
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }
        throw new Error(`HTTP ${res.status} from ${url}`);
      }

      if (res.status < 200 || res.status >= 300) {
        throw new Error(`Unexpected HTTP ${res.status} from ${url}`);
      }

      return res.data;
    } catch (err: any) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < MAX_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, BASE_BACKOFF_MS * Math.pow(2, attempt - 1)));
      }
    }
  }

  throw lastError || new Error(`Failed fetching ${url}`);
}

/**
 * Scheduled every-24h worker processor synchronizing both XposedOrNot and Have I Been Pwned catalogs.
 * Never throws away a working source if the other fails; records per-source sync status in MongoDB.
 */
export async function processCatalogSyncJob(job: Job): Promise<any> {
  console.log(`[Worker] Job started: queue=catalog-sync, jobId=${job.id}`);

  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection not ready in worker');
  }

  const catalogCol = db.collection('breachcatalogs');
  const statusCol = db.collection('catalogsyncstatuses');

  try {
    await ensureBreachCatalogIndexes(catalogCol as any, console);
  } catch (idxErr: any) {
    console.warn('[Worker:CatalogSync] Index migration notice:', idxErr?.message || idxErr);
  }

  const configuredUserAgent = process.env.BREACH_INTEL_USER_AGENT?.trim() || '';
  const xonUserAgent = configuredUserAgent || 'BreachRadar-ThreatIntel/1.0 (+https://breachradar.io)';
  const xonUrl = 'https://api.xposedornot.com/v1/breaches';
  const hibpUrl =
    process.env.HIBP_BREACHES_URL?.trim() || 'https://haveibeenpwned.com/api/v3/breaches';

  const now = new Date();
  const nowIso = now.toISOString();

  const existingStatus = await statusCol.findOne({ key: 'global_breach_catalog' }).catch(() => null);

  let xonRecords: BreachSourceRecord[] = [];
  let xonError: string | null = null;
  let xonOk = false;

  let hibpRecords: BreachSourceRecord[] = [];
  let hibpRawCount = 0;
  let hibpRetiredExcluded = 0;
  let hibpError: string | null = null;
  let hibpStatus: 'succeeded' | 'failed' | 'not_configured' = 'failed';

  if (process.env.BREACH_PROVIDER !== 'none' && process.env.BREACH_PROVIDER !== 'local') {
    try {
      const data = await fetchJsonWithRetry(xonUrl, xonUserAgent, xonRateLimiter);
      const list = data?.exposedBreaches || data?.breaches || [];
      if (Array.isArray(list)) {
        xonRecords = list
          .map((item) => parseXonBreachRecord(item, nowIso))
          .filter((r): r is BreachSourceRecord => r !== null);
      }
      xonOk = true;
    } catch (err: any) {
      xonError = err?.message || String(err);
      console.warn(`[Worker:CatalogSync] XposedOrNot sync failed: ${xonError}`);
    }

    if (!configuredUserAgent) {
      hibpStatus = 'not_configured';
      hibpError =
        'BREACH_INTEL_USER_AGENT env variable is missing or empty; Have I Been Pwned source disabled.';
      console.error(`[Worker:CatalogSync] ${hibpError}`);
    } else {
      try {
        const hibpRaw = await fetchJsonWithRetry(hibpUrl, configuredUserAgent, hibpRateLimiter);
        if (!Array.isArray(hibpRaw)) {
          throw new Error('HIBP response was not an array');
        }
        hibpRawCount = hibpRaw.length;
        for (const item of hibpRaw) {
          if (item?.IsRetired === true) {
            hibpRetiredExcluded += 1;
            continue;
          }
          const parsed = parseHibpBreachRecord(item, nowIso);
          if (parsed) hibpRecords.push(parsed);
        }
        hibpStatus = 'succeeded';
      } catch (err: any) {
        hibpStatus = 'failed';
        hibpError = err?.message || String(err);
        console.warn(`[Worker:CatalogSync] HIBP sync failed: ${hibpError}`);
      }
    }
  } else {
    hibpStatus = 'not_configured';
    hibpError = `BREACH_PROVIDER=${process.env.BREACH_PROVIDER} disables live HIBP sync.`;
  }

  const existingDocs = await catalogCol
    .find(
      {},
      {
        projection: {
          mergeKey: 1,
          normalizedDomain: 1,
          breachYear: 1,
          normalizedName: 1,
          name: 1,
          domain: 1,
          breachedDate: 1,
          sources: 1,
        },
      }
    )
    .toArray();
  const existingKeySet = new Set<string>(
    existingDocs.map((d: any) => String(d?.mergeKey || '')).filter(Boolean)
  );

  const grouped = groupIncomingBreachRecords([...xonRecords, ...hibpRecords], existingDocs as any);

  let xonWritten = 0;
  let xonWriteFailures = 0;
  let hibpWritten = 0;
  let hibpWriteFailures = 0;
  let bulkErrMsg: string | null = null;

  if (grouped.length > 0) {
    const chunkSize = 1000;
    const bulkOps: any[] = [];
    const opsMeta: Array<{ hasXon: boolean; hasHibp: boolean }> = [];

    for (const g of grouped) {
      const merged = mergeBreachSourceRecords(g.mergeKey, g.existingSources, g.incomingSources);
      const hasXon = g.incomingSources.some((s) => s.source === 'xposedornot');
      const hasHibp = g.incomingSources.some((s) => s.source === 'haveibeenpwned');
      bulkOps.push({
        updateOne: {
          filter: { mergeKey: g.mergeKey },
          update: {
            $set: {
              ...merged,
              syncedAt: now,
              updatedAt: now,
            },
            ...(existingKeySet.has(g.mergeKey) ? {} : { $setOnInsert: { createdAt: now } }),
          },
          upsert: true,
        },
      });
      opsMeta.push({ hasXon, hasHibp });
    }

    for (let i = 0; i < bulkOps.length; i += chunkSize) {
      const chunkOps = bulkOps.slice(i, i + chunkSize);
      const chunkMeta = opsMeta.slice(i, i + chunkSize);
      try {
        await catalogCol.bulkWrite(chunkOps, { ordered: false });
        for (const m of chunkMeta) {
          if (m.hasXon) xonWritten += 1;
          if (m.hasHibp) hibpWritten += 1;
        }
      } catch (bulkErr: any) {
        bulkErrMsg = bulkErr?.message || 'Bulk write partial error';
        const writeErrors: any[] = Array.isArray(bulkErr?.writeErrors)
          ? bulkErr.writeErrors
          : Array.isArray(bulkErr?.result?.result?.writeErrors)
            ? bulkErr.result.result.writeErrors
            : [];
        if (writeErrors.length > 0) {
          const failedIndices = new Set<number>(
            writeErrors.map((we: any) => (typeof we?.index === 'number' ? we.index : -1))
          );
          for (let k = 0; k < chunkMeta.length; k++) {
            const m = chunkMeta[k];
            if (failedIndices.has(k)) {
              if (m.hasXon) xonWriteFailures += 1;
              if (m.hasHibp) hibpWriteFailures += 1;
            } else {
              if (m.hasXon) xonWritten += 1;
              if (m.hasHibp) hibpWritten += 1;
            }
          }
        } else {
          for (const m of chunkMeta) {
            if (m.hasXon) xonWriteFailures += 1;
            if (m.hasHibp) hibpWriteFailures += 1;
          }
        }
      }
    }
  }

  const totalCatalogCount = await catalogCol.countDocuments();
  const xonFinalStatus = !xonOk
    ? 'failed'
    : xonWriteFailures === 0
      ? 'succeeded'
      : xonWritten > 0
        ? 'partial'
        : 'failed';
  const hibpFinalStatus =
    hibpStatus === 'not_configured'
      ? 'not_configured'
      : hibpStatus !== 'succeeded'
        ? 'failed'
        : hibpWriteFailures === 0
          ? 'succeeded'
          : hibpWritten > 0
            ? 'partial'
            : 'failed';

  const xonAnyOk = xonFinalStatus === 'succeeded' || xonFinalStatus === 'partial';
  const hibpAnyOk = hibpFinalStatus === 'succeeded' || hibpFinalStatus === 'partial';
  const overallStatus =
    xonFinalStatus === 'succeeded' && hibpFinalStatus === 'succeeded'
      ? 'succeeded'
      : xonAnyOk || hibpAnyOk
        ? 'partial'
        : 'failed';

  await statusCol.updateOne(
    { key: 'global_breach_catalog' },
    {
      $set: {
        key: 'global_breach_catalog',
        status: overallStatus,
        lastSyncAt: now,
        ...(xonAnyOk || hibpAnyOk ? { lastSuccessAt: now } : {}),
        totalCatalogCount,
        updatedAt: now,
        'sources.xposedornot': {
          source: 'xposedornot',
          status: xonFinalStatus,
          lastAttemptAt: now,
          lastSuccessAt: xonAnyOk ? now : existingStatus?.sources?.xposedornot?.lastSuccessAt || null,
          lastError: xonError || (xonWriteFailures > 0 ? bulkErrMsg : null),
          fetchedCount: xonRecords.length,
          ingestedCount: xonWritten,
          retiredExcludedCount: 0,
        },
        'sources.haveibeenpwned': {
          source: 'haveibeenpwned',
          status: hibpFinalStatus,
          lastAttemptAt: now,
          lastSuccessAt: hibpAnyOk ? now : existingStatus?.sources?.haveibeenpwned?.lastSuccessAt || null,
          lastError: hibpError || (hibpWriteFailures > 0 ? bulkErrMsg : null),
          fetchedCount: hibpRawCount,
          ingestedCount: hibpWritten,
          retiredExcludedCount: hibpRetiredExcluded,
        },
      },
      $setOnInsert: {
        createdAt: now,
      },
    },
    { upsert: true }
  );

  console.log(
    `[Worker] Job finished: queue=catalog-sync, status=${overallStatus}, merged=${grouped.length}, total=${totalCatalogCount}`
  );
  return { status: overallStatus, synced: xonWritten + hibpWritten, total: totalCatalogCount };
}
