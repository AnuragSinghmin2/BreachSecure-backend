import mongoose from 'mongoose';
import {
  BREACH_SOURCE_ATTRIBUTIONS,
  BreachCatalogResponse,
  BreachItem,
  BreachQueryFilter,
  BreachSourceAttribution,
  BreachSourceRecord,
  BreachStats,
  CatalogSyncStatusDto,
  ensureBreachCatalogIndexes,
  groupIncomingBreachRecords,
  mergeBreachSourceRecords,
} from '@breachradar/shared';
import { BreachCatalog, IBreachCatalogDocument } from '../models/BreachCatalog';
import { CatalogSyncStatus } from '../models/CatalogSyncStatus';
import {
  getBreachProvider,
  hibpCatalogClient,
  HibpNotConfiguredError,
  XposedOrNotBreachProvider,
} from '../providers';
import { env } from '../config/env';
import { breachCatalogCache } from '../utils/cache';
import { logger } from '../utils/logger';

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildAttributions(sources: BreachSourceRecord[]): BreachSourceAttribution[] {
  const seen = new Set<string>();
  const list: BreachSourceAttribution[] = [];
  for (const s of sources || []) {
    if (s?.source && BREACH_SOURCE_ATTRIBUTIONS[s.source] && !seen.has(s.source)) {
      seen.add(s.source);
      list.push(BREACH_SOURCE_ATTRIBUTIONS[s.source]);
    }
  }
  return list;
}

export class BreachCatalogService {
  private isSyncing = false;

  /**
   * Synchronizes BreachCatalog from BOTH XposedOrNot and Have I Been Pwned (/api/v3/breaches).
   * - Respects 24h staleness window unless force=true.
   * - Merges and deduplicates by normalized domain + breach year + normalized name.
   * - Keeps both source records in `sources` with per-source `firstSeenAt` and `lastSyncedAt`.
   * - Excludes HIBP `IsRetired` records.
   * - If one source fails, keeps serving the other and records honest per-source status in CatalogSyncStatus.
   */
  async syncCatalog(force = false): Promise<{
    synced: number;
    total: number;
    status?: string;
    sources?: {
      xposedornot: {
        status: string;
        fetched: number;
        inserted: number;
        updated: number;
        merged: number;
        failed: number;
        error: string | null;
      };
      haveibeenpwned: {
        status: string;
        fetched: number;
        inserted: number;
        updated: number;
        merged: number;
        failed: number;
        retiredExcluded: number;
        error: string | null;
      };
    };
  }> {
    if (this.isSyncing) {
      logger.info('[BreachCatalog] Sync already in progress, skipping duplicate invocation.');
      const count = await BreachCatalog.countDocuments();
      return { synced: 0, total: count };
    }

    try {
      this.isSyncing = true;
      const count = await BreachCatalog.countDocuments();
      const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

      const latestRecord = await BreachCatalog.findOne().sort({ syncedAt: -1 }).exec();
      const existingStatusDoc = await CatalogSyncStatus.findOne({ key: 'global_breach_catalog' })
        .exec()
        .catch(() => null);

      const lastSuccess = existingStatusDoc?.lastSuccessAt || latestRecord?.syncedAt || null;
      const needsSync = force || count === 0 || !lastSuccess || lastSuccess < twentyFourHoursAgo;

      if (!needsSync) {
        logger.info(`[BreachCatalog] Catalog is up-to-date (${count} breaches). Last synced at ${lastSuccess}`);
        return { synced: 0, total: count, status: existingStatusDoc?.status || 'idle' };
      }

      logger.info('[BreachCatalog] Starting dual-source catalog synchronization (XposedOrNot + HIBP)...');

      // Ensure legacy unique `name_1` index is dropped safely and `mergeKey_1` unique index exists
      try {
        await ensureBreachCatalogIndexes((BreachCatalog as any).collection, logger);
      } catch (idxErr: any) {
        logger.warn(`[BreachCatalog] Index migration notice: ${idxErr?.message || idxErr}`);
      }

      const now = new Date();
      const nowIso = now.toISOString();

      let xonRecords: BreachSourceRecord[] = [];
      let xonError: string | null = null;
      let xonSucceeded = false;

      let hibpRecords: BreachSourceRecord[] = [];
      let hibpRawFetched = 0;
      let hibpRetiredExcluded = 0;
      let hibpError: string | null = null;
      let hibpStatus: 'succeeded' | 'failed' | 'not_configured' = 'failed';

      // 1. Fetch Source A: XposedOrNot (or active non-XON test provider)
      try {
        const provider = getBreachProvider();
        if (provider instanceof XposedOrNotBreachProvider) {
          xonRecords = await provider.fetchFullCatalogSourceRecords();
        } else {
          const fallbackRes = await provider.searchBreaches({ limit: 1000 });
          xonRecords = fallbackRes.breaches.map((b) => ({
            source: 'xposedornot' as const,
            sourceName: b.name,
            title: b.title ?? b.name,
            domain: b.domain ?? null,
            breachedDate: b.breachDate ?? null,
            addedDate: b.addedDate ?? null,
            modifiedDate: b.modifiedDate ?? null,
            recordsCount: b.pwnCount ?? null,
            description: b.description ?? null,
            dataClasses: b.dataClasses || [],
            industry: b.industry ?? null,
            passwordRisk: b.passwordRisk ?? null,
            reference: b.reference ?? null,
            isVerified: Boolean(b.isVerified),
            isFabricated: Boolean(b.isFabricated),
            isSensitive: Boolean(b.isSensitive),
            isRetired: Boolean(b.isRetired),
            isSpamList: Boolean(b.isSpamList),
            firstSeenAt: nowIso,
            lastSyncedAt: nowIso,
          }));
        }
        xonSucceeded = true;
      } catch (err: any) {
        xonError = err instanceof Error ? err.message : String(err);
        logger.warn(`[BreachCatalog] XposedOrNot sync failed (continuing with HIBP): ${xonError}`);
      }

      // 2. Fetch Source B: Have I Been Pwned /api/v3/breaches (fail fast when User-Agent env is missing/empty)
      const configuredUserAgent = (
        process.env.BREACH_INTEL_USER_AGENT !== undefined
          ? process.env.BREACH_INTEL_USER_AGENT
          : env.BREACH_INTEL_USER_AGENT
      ).trim();

      if (!configuredUserAgent) {
        hibpStatus = 'not_configured';
        hibpError =
          'BREACH_INTEL_USER_AGENT env variable is missing or empty; Have I Been Pwned source disabled.';
        logger.error(`[BreachCatalog] ${hibpError}`);
      } else if (env.BREACH_PROVIDER === 'none') {
        hibpStatus = 'not_configured';
        hibpError = 'BREACH_PROVIDER is set to "none".';
      } else {
        try {
          const hibpResult = await hibpCatalogClient.fetchAllBreaches({
            userAgent: configuredUserAgent,
          });
          hibpRecords = hibpResult.records;
          hibpRawFetched = hibpResult.rawFetchedCount;
          hibpRetiredExcluded = hibpResult.retiredExcludedCount;
          hibpStatus = 'succeeded';
        } catch (err: any) {
          if (err instanceof HibpNotConfiguredError) {
            hibpStatus = 'not_configured';
            hibpError = err.message;
            logger.error(`[BreachCatalog] ${hibpError}`);
          } else {
            hibpStatus = 'failed';
            hibpError = err instanceof Error ? err.message : String(err);
            logger.warn(`[BreachCatalog] HIBP sync failed (continuing with XposedOrNot): ${hibpError}`);
          }
        }
      }

      // 3. Deduplicate and group incoming records against existing DB docs
      // Rule: merge when normalized domain & normalized name match and years differ by <= 1.
      let existingDocs: any[] = [];
      try {
        const findRes: any = BreachCatalog.find({});
        if (findRes) {
          if (typeof findRes.select === 'function') {
            existingDocs = await findRes
              .select('mergeKey normalizedDomain breachYear normalizedName name domain breachedDate sources')
              .lean();
          } else if (typeof findRes.lean === 'function') {
            existingDocs = await findRes.lean();
          } else {
            existingDocs = await findRes;
          }
        }
      } catch {
        existingDocs = [];
      }
      if (!Array.isArray(existingDocs)) existingDocs = [];

      const existingKeySet = new Set<string>(
        existingDocs.map((d: any) => String(d?.mergeKey || '')).filter(Boolean)
      );

      const grouped = groupIncomingBreachRecords(
        [...xonRecords, ...hibpRecords],
        existingDocs
      );

      let ingestedCount = 0;
      let xonInserted = 0;
      let xonUpdated = 0;
      let xonMerged = 0;
      let xonWriteFailures = 0;
      let hibpInserted = 0;
      let hibpUpdated = 0;
      let hibpMerged = 0;
      let hibpWriteFailures = 0;
      let bulkErrorSummary: string | null = null;

      interface PreparedWriteMeta {
        mergeKey: string;
        hasXon: boolean;
        hasHibp: boolean;
        isNewDoc: boolean;
        isMergedBoth: boolean;
      }

      if (grouped.length > 0) {
        const bulkOps: any[] = [];
        const opsMeta: PreparedWriteMeta[] = [];

        for (const group of grouped) {
          const isNewDoc = !existingKeySet.has(group.mergeKey);
          const merged = mergeBreachSourceRecords(
            group.mergeKey,
            group.existingSources,
            group.incomingSources
          );
          const hasXon = group.incomingSources.some((s) => s.source === 'xposedornot');
          const hasHibp = group.incomingSources.some((s) => s.source === 'haveibeenpwned');
          const isMergedBoth = merged.sources.length >= 2;

          bulkOps.push({
            updateOne: {
              filter: { mergeKey: group.mergeKey },
              update: {
                $set: {
                  ...merged,
                  syncedAt: now,
                },
              },
              upsert: true,
            },
          });
          opsMeta.push({
            mergeKey: group.mergeKey,
            hasXon,
            hasHibp,
            isNewDoc,
            isMergedBoth,
          });
        }

        const chunkSize = 1000;
        for (let i = 0; i < bulkOps.length; i += chunkSize) {
          const chunkOps = bulkOps.slice(i, i + chunkSize);
          const chunkMeta = opsMeta.slice(i, i + chunkSize);

          try {
            await BreachCatalog.bulkWrite(chunkOps, { ordered: false });
            for (const m of chunkMeta) {
              ingestedCount += 1;
              if (m.hasXon) {
                if (m.isNewDoc) xonInserted += 1;
                else xonUpdated += 1;
                if (m.isMergedBoth) xonMerged += 1;
              }
              if (m.hasHibp) {
                if (m.isNewDoc) hibpInserted += 1;
                else hibpUpdated += 1;
                if (m.isMergedBoth) hibpMerged += 1;
              }
            }
          } catch (bulkErr: any) {
            const writeErrors: any[] = Array.isArray(bulkErr?.writeErrors)
              ? bulkErr.writeErrors
              : Array.isArray(bulkErr?.result?.result?.writeErrors)
                ? bulkErr.result.result.writeErrors
                : [];

            bulkErrorSummary = bulkErr?.message || 'Bulk write partial failure';
            logger.warn(`[BreachCatalog] bulkWrite partial/error: ${bulkErrorSummary}`);

            if (writeErrors.length > 0) {
              const failedIndices = new Set<number>();
              for (const we of writeErrors) {
                const idx = typeof we?.index === 'number' ? we.index : -1;
                if (idx >= 0 && idx < chunkMeta.length) {
                  failedIndices.add(idx);
                }
              }

              for (let k = 0; k < chunkMeta.length; k++) {
                const m = chunkMeta[k];
                if (failedIndices.has(k)) {
                  if (m.hasXon) xonWriteFailures += 1;
                  if (m.hasHibp) hibpWriteFailures += 1;
                } else {
                  ingestedCount += 1;
                  if (m.hasXon) {
                    if (m.isNewDoc) xonInserted += 1;
                    else xonUpdated += 1;
                    if (m.isMergedBoth) xonMerged += 1;
                  }
                  if (m.hasHibp) {
                    if (m.isNewDoc) hibpInserted += 1;
                    else hibpUpdated += 1;
                    if (m.isMergedBoth) hibpMerged += 1;
                  }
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

      // 4. Persist honest CatalogSyncStatus document
      const newTotal = await BreachCatalog.countDocuments().catch(() => 0);

      const xonWritten = xonInserted + xonUpdated;
      const xonFinalStatus: 'succeeded' | 'partial' | 'failed' = !xonSucceeded
        ? 'failed'
        : xonWriteFailures === 0
          ? 'succeeded'
          : xonWritten > 0
            ? 'partial'
            : 'failed';
      const xonFailedCount = !xonSucceeded ? Math.max(1, xonRecords.length) : xonWriteFailures;
      const xonFinalError = xonError || (xonWriteFailures > 0 ? bulkErrorSummary : null);

      const hibpWritten = hibpInserted + hibpUpdated;
      const hibpFinalStatus: 'succeeded' | 'partial' | 'failed' | 'not_configured' =
        hibpStatus === 'not_configured'
          ? 'not_configured'
          : hibpStatus !== 'succeeded'
            ? 'failed'
            : hibpWriteFailures === 0
              ? 'succeeded'
              : hibpWritten > 0
                ? 'partial'
                : 'failed';
      const hibpFailedCount =
        hibpStatus === 'not_configured'
          ? 0
          : hibpStatus !== 'succeeded'
            ? Math.max(1, hibpRawFetched || 1)
            : hibpWriteFailures;
      const hibpFinalError = hibpError || (hibpWriteFailures > 0 ? bulkErrorSummary : null);

      const xonAnySuccess = xonFinalStatus === 'succeeded' || xonFinalStatus === 'partial';
      const hibpAnySuccess = hibpFinalStatus === 'succeeded' || hibpFinalStatus === 'partial';

      const overallStatus: 'succeeded' | 'partial' | 'failed' =
        xonFinalStatus === 'succeeded' && hibpFinalStatus === 'succeeded'
          ? 'succeeded'
          : xonAnySuccess || hibpAnySuccess
            ? 'partial'
            : 'failed';

      await CatalogSyncStatus.findOneAndUpdate(
        { key: 'global_breach_catalog' },
        {
          $set: {
            key: 'global_breach_catalog',
            status: overallStatus,
            lastSyncAt: now,
            ...(xonAnySuccess || hibpAnySuccess ? { lastSuccessAt: now } : {}),
            totalCatalogCount: newTotal,
            'sources.xposedornot': {
              source: 'xposedornot',
              status: xonFinalStatus,
              lastAttemptAt: now,
              ...(xonAnySuccess
                ? { lastSuccessAt: now }
                : existingStatusDoc?.sources?.xposedornot?.lastSuccessAt
                  ? { lastSuccessAt: existingStatusDoc.sources.xposedornot.lastSuccessAt }
                  : { lastSuccessAt: null }),
              lastError: xonFinalError,
              fetchedCount: xonRecords.length,
              ingestedCount: xonWritten,
              retiredExcludedCount: 0,
            },
            'sources.haveibeenpwned': {
              source: 'haveibeenpwned',
              status: hibpFinalStatus,
              lastAttemptAt: now,
              ...(hibpAnySuccess
                ? { lastSuccessAt: now }
                : existingStatusDoc?.sources?.haveibeenpwned?.lastSuccessAt
                  ? { lastSuccessAt: existingStatusDoc.sources.haveibeenpwned.lastSuccessAt }
                  : { lastSuccessAt: null }),
              lastError: hibpFinalError,
              fetchedCount: hibpRawFetched,
              ingestedCount: hibpWritten,
              retiredExcludedCount: hibpRetiredExcluded,
            },
          },
        },
        { upsert: true, new: true }
      ).catch((statusErr) => {
        logger.warn(`[BreachCatalog] Could not save CatalogSyncStatus: ${statusErr?.message}`);
      });

      logger.info(
        `[BreachCatalog] Sync (${overallStatus}): ${ingestedCount} merged records written, ${newTotal} total in DB.`
      );

      await breachCatalogCache.delByPrefix('');

      return {
        synced: ingestedCount,
        total: newTotal,
        status: overallStatus,
        sources: {
          xposedornot: {
            status: xonFinalStatus,
            fetched: xonRecords.length,
            inserted: xonInserted,
            updated: xonUpdated,
            merged: xonMerged,
            failed: xonFailedCount,
            error: xonFinalError,
          },
          haveibeenpwned: {
            status: hibpFinalStatus,
            fetched: hibpRawFetched,
            inserted: hibpInserted,
            updated: hibpUpdated,
            merged: hibpMerged,
            failed: hibpFailedCount,
            retiredExcluded: hibpRetiredExcluded,
            error: hibpFinalError,
          },
        },
      };
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error(`[BreachCatalog] Catalog sync failed: ${msg}`);
      const count = await BreachCatalog.countDocuments().catch(() => 0);
      return {
        synced: 0,
        total: count,
        status: 'failed',
        sources: {
          xposedornot: {
            status: 'failed',
            fetched: 0,
            inserted: 0,
            updated: 0,
            merged: 0,
            failed: 1,
            error: msg,
          },
          haveibeenpwned: {
            status: 'failed',
            fetched: 0,
            inserted: 0,
            updated: 0,
            merged: 0,
            failed: 1,
            retiredExcluded: 0,
            error: msg,
          },
        },
      };
    } finally {
      this.isSyncing = false;
    }
  }

  /**
   * Returns persisted catalog sync status purely from MongoDB (never triggers external requests).
   */
  async getSyncStatus(): Promise<CatalogSyncStatusDto> {
    const cached = await breachCatalogCache.get<CatalogSyncStatusDto>('sync_status');
    if (cached) return cached;

    const [doc, totalCount] = await Promise.all([
      CatalogSyncStatus.findOne({ key: 'global_breach_catalog' }).lean().catch(() => null),
      BreachCatalog.countDocuments().catch(() => 0),
    ]);

    const d = doc as any;
    const result: CatalogSyncStatusDto = {
      status: d?.status || 'idle',
      lastSyncAt: d?.lastSyncAt ? new Date(d.lastSyncAt).toISOString() : null,
      lastSuccessAt: d?.lastSuccessAt ? new Date(d.lastSuccessAt).toISOString() : null,
      totalCatalogCount: typeof totalCount === 'number' ? totalCount : d?.totalCatalogCount || 0,
      sources: {
        xposedornot: {
          source: 'xposedornot',
          status: d?.sources?.xposedornot?.status || 'never_synced',
          lastAttemptAt: d?.sources?.xposedornot?.lastAttemptAt
            ? new Date(d.sources.xposedornot.lastAttemptAt).toISOString()
            : null,
          lastSuccessAt: d?.sources?.xposedornot?.lastSuccessAt
            ? new Date(d.sources.xposedornot.lastSuccessAt).toISOString()
            : null,
          lastError: d?.sources?.xposedornot?.lastError || null,
          fetchedCount: d?.sources?.xposedornot?.fetchedCount || 0,
          ingestedCount: d?.sources?.xposedornot?.ingestedCount || 0,
          retiredExcludedCount: d?.sources?.xposedornot?.retiredExcludedCount || 0,
        },
        haveibeenpwned: {
          source: 'haveibeenpwned',
          status: d?.sources?.haveibeenpwned?.status || 'never_synced',
          lastAttemptAt: d?.sources?.haveibeenpwned?.lastAttemptAt
            ? new Date(d.sources.haveibeenpwned.lastAttemptAt).toISOString()
            : null,
          lastSuccessAt: d?.sources?.haveibeenpwned?.lastSuccessAt
            ? new Date(d.sources.haveibeenpwned.lastSuccessAt).toISOString()
            : null,
          lastError: d?.sources?.haveibeenpwned?.lastError || null,
          fetchedCount: d?.sources?.haveibeenpwned?.fetchedCount || 0,
          ingestedCount: d?.sources?.haveibeenpwned?.ingestedCount || 0,
          retiredExcludedCount: d?.sources?.haveibeenpwned?.retiredExcludedCount || 0,
        },
      },
    };
    await breachCatalogCache.set('sync_status', result, 60);
    return result;
  }

  /**
   * Queries breaches strictly from MongoDB with escaped regexes, full filters, sort, and pagination.
   * Normal users never trigger external API calls here.
   */
  async getBreaches(filter: BreachQueryFilter): Promise<BreachCatalogResponse> {
    const sortedFilterKey = Object.keys(filter || {})
      .sort()
      .reduce<Record<string, unknown>>((acc, k) => {
        const val = (filter as Record<string, unknown>)[k];
        if (val !== undefined && val !== '') acc[k] = val;
        return acc;
      }, {});
    const cacheKey = `list:${JSON.stringify(sortedFilterKey)}`;
    const cached = await breachCatalogCache.get<BreachCatalogResponse>(cacheKey);
    if (cached) return cached;

    const query: any = { isRetired: { $ne: true } };

    // 1. Keyword search (name, title, domain, industry, description)
    if (filter.search && filter.search.trim()) {
      const escaped = escapeRegex(filter.search.trim());
      query.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { title: { $regex: escaped, $options: 'i' } },
        { domain: { $regex: escaped, $options: 'i' } },
        { industry: { $regex: escaped, $options: 'i' } },
        { description: { $regex: escaped, $options: 'i' } },
      ];
    }

    // 2. Source filter
    if (filter.source && filter.source !== 'All') {
      query['sources.source'] = filter.source;
    }

    // 3. Industry filter
    if (filter.industry && filter.industry !== 'All') {
      query.industry = { $regex: new RegExp(`^${escapeRegex(filter.industry.trim())}$`, 'i') };
    }

    // 4. Severity filter
    if (filter.severity && filter.severity !== 'All') {
      query.severity = filter.severity;
    }

    // 5. Data class filter
    if (filter.dataClass && filter.dataClass !== 'All') {
      query.dataClasses = { $regex: new RegExp(escapeRegex(filter.dataClass.trim()), 'i') };
    }

    // 6. Year or Year Range filter
    if (filter.year && filter.year !== 'All') {
      query.breachedDate = { $regex: new RegExp(`^${escapeRegex(filter.year.trim())}`) };
    } else if (filter.yearFrom || filter.yearTo) {
      query.breachedDate = {
        ...(filter.yearFrom ? { $gte: filter.yearFrom.trim() } : {}),
        ...(filter.yearTo ? { $lte: `${filter.yearTo.trim()}\uffff` } : {}),
      };
    }

    // 7. Record count range filter
    if (filter.minRecords !== undefined || filter.maxRecords !== undefined) {
      query.recordsCount = {
        ...(filter.minRecords !== undefined ? { $gte: Number(filter.minRecords) } : {}),
        ...(filter.maxRecords !== undefined ? { $lte: Number(filter.maxRecords) } : {}),
      };
    }

    // 8. Verified & Sensitive flag filters
    if (filter.verified === 'verified') {
      query.isVerified = true;
    } else if (filter.verified === 'unverified') {
      query.isVerified = false;
    }

    if (filter.sensitive === 'sensitive') {
      query.isSensitive = true;
    } else if (filter.sensitive === 'standard') {
      query.isSensitive = false;
    }

    // 9. Fabricated & SpamList explicit exclusions if requested
    if (filter.includeFabricated === false) {
      query.isFabricated = { $ne: true };
    }
    if (filter.includeSpamList === false) {
      query.isSpamList = { $ne: true };
    }

    // Sorting
    const sort: any = {};
    const sortOrder = filter.sortOrder === 'asc' ? 1 : -1;
    if (filter.sortBy === 'records') {
      sort.recordsCount = sortOrder;
    } else if (filter.sortBy === 'name') {
      sort.name = sortOrder;
    } else {
      sort.breachedDate = sortOrder;
    }

    const page = Math.max(1, Number(filter.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(filter.limit) || 10));
    const skip = (page - 1) * limit;

    const [total, breachesDocs, recordsAgg, statusDoc] = await Promise.all([
      BreachCatalog.countDocuments(query),
      BreachCatalog.find(query).sort(sort).skip(skip).limit(limit).exec(),
      BreachCatalog.aggregate([
        { $match: query },
        { $group: { _id: null, totalRecords: { $sum: { $ifNull: ['$recordsCount', 0] } } } },
      ]),
      CatalogSyncStatus.findOne({ key: 'global_breach_catalog' })
        .select('lastSuccessAt lastSyncAt')
        .lean()
        .catch(() => null),
    ]);

    const totalRecordsSum = recordsAgg.length > 0 ? recordsAgg[0].totalRecords : 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const sDoc = statusDoc as any;
    const lastSyncedAt = sDoc?.lastSuccessAt
      ? new Date(sDoc.lastSuccessAt).toISOString()
      : sDoc?.lastSyncAt
        ? new Date(sDoc.lastSyncAt).toISOString()
        : null;

    const responsePayload: BreachCatalogResponse = {
      total,
      page,
      limit,
      totalPages,
      totalRecordsSum,
      breaches: breachesDocs.map((doc) => this.mapDocumentToBreachItem(doc)),
      lastSyncedAt,
    };
    await breachCatalogCache.set(cacheKey, responsePayload, 300);
    return responsePayload;
  }

  /**
   * Retrieves single breach by MongoDB ID, mergeKey, or case-insensitive name.
   */
  async getBreachByName(identifier: string): Promise<BreachItem | null> {
    const clean = identifier.trim();
    const cacheKey = `item:${clean.toLowerCase()}`;
    const cached = await breachCatalogCache.get<BreachItem>(cacheKey);
    if (cached) return cached;

    const escaped = escapeRegex(clean);
    const orConditions: any[] = [
      { mergeKey: clean },
      { name: { $regex: new RegExp(`^${escaped}$`, 'i') } },
      { 'sources.sourceName': { $regex: new RegExp(`^${escaped}$`, 'i') } },
    ];
    if (mongoose.Types.ObjectId.isValid(clean) && clean.length === 24) {
      orConditions.unshift({ _id: clean });
    }

    const doc = await BreachCatalog.findOne({
      isRetired: { $ne: true },
      $or: orConditions,
    }).exec();

    if (!doc) return null;
    const item = this.mapDocumentToBreachItem(doc);
    await breachCatalogCache.set(cacheKey, item, 300);
    return item;
  }

  /**
   * Computes aggregate catalog statistics directly from MongoDB.
   * - Excludes IsRetired always, and excludes IsFabricated & IsSpamList by default unless includeNoise=true.
   * - Computes TRUE distinct count of dataClasses separately from the top-8 chart limit.
   */
  async getBreachStats(options?: {
    includeNoise?: boolean;
    includeFabricated?: boolean;
    includeSpamList?: boolean;
  }): Promise<BreachStats> {
    const includeFab = Boolean(options?.includeNoise || options?.includeFabricated);
    const includeSpam = Boolean(options?.includeNoise || options?.includeSpamList);
    const statsCacheKey = `stats:${includeFab ? 1 : 0}:${includeSpam ? 1 : 0}`;
    const cached = await breachCatalogCache.get<BreachStats>(statsCacheKey);
    if (cached) return cached;

    const statsMatch: any = { isRetired: { $ne: true } };
    if (!includeFab) {
      statsMatch.isFabricated = { $ne: true };
    }
    if (!includeSpam) {
      statsMatch.isSpamList = { $ne: true };
    }

    const [
      totalBreaches,
      recordsAgg,
      totalDataClassesAgg,
      dataClassesAgg,
      industryAgg,
      yearAgg,
      sourceCountsAgg,
      excludedFabricated,
      excludedSpamList,
      syncStatusDoc,
    ] = await Promise.all([
      BreachCatalog.countDocuments(statsMatch),
      BreachCatalog.aggregate([
        { $match: statsMatch },
        { $group: { _id: null, total: { $sum: { $ifNull: ['$recordsCount', 0] } } } },
      ]),
      BreachCatalog.aggregate([
        { $match: statsMatch },
        { $unwind: '$dataClasses' },
        { $group: { _id: '$dataClasses' } },
        { $count: 'total' },
      ]),
      BreachCatalog.aggregate([
        { $match: statsMatch },
        { $unwind: '$dataClasses' },
        { $group: { _id: '$dataClasses', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 8 },
      ]),
      BreachCatalog.aggregate([
        {
          $match: {
            ...statsMatch,
            industry: { $nin: [null, '', 'General', 'Unclassified'] },
          },
        },
        { $group: { _id: '$industry', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 8 },
      ]),
      BreachCatalog.aggregate([
        { $match: { ...statsMatch, breachedDate: { $nin: [null, ''] } } },
        {
          $project: {
            year: { $substrCP: ['$breachedDate', 0, 4] },
            recordsCount: { $ifNull: ['$recordsCount', 0] },
          },
        },
        { $match: { year: { $regex: /^[12][0-9]{3}$/ } } },
        {
          $group: {
            _id: '$year',
            count: { $sum: 1 },
            recordsCount: { $sum: '$recordsCount' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      BreachCatalog.aggregate([
        { $match: statsMatch },
        {
          $project: {
            hasHibp: { $in: ['haveibeenpwned', { $ifNull: ['$sources.source', []] }] },
            hasXon: { $in: ['xposedornot', { $ifNull: ['$sources.source', []] }] },
          },
        },
        {
          $group: {
            _id: null,
            xposedornot: { $sum: { $cond: ['$hasXon', 1, 0] } },
            haveibeenpwned: { $sum: { $cond: ['$hasHibp', 1, 0] } },
            merged: { $sum: { $cond: [{ $and: ['$hasHibp', '$hasXon'] }, 1, 0] } },
          },
        },
      ]),
      BreachCatalog.countDocuments({ isRetired: { $ne: true }, isFabricated: true }).catch(() => 0),
      BreachCatalog.countDocuments({ isRetired: { $ne: true }, isSpamList: true }).catch(() => 0),
      CatalogSyncStatus.findOne({ key: 'global_breach_catalog' })
        .select('lastSuccessAt lastSyncAt')
        .lean()
        .catch(() => null),
    ]);

    const totalRecords = recordsAgg.length > 0 ? recordsAgg[0].total : 0;
    const totalDataClasses =
      totalDataClassesAgg.length > 0 && typeof totalDataClassesAgg[0].total === 'number'
        ? totalDataClassesAgg[0].total
        : dataClassesAgg.length;

    const topDataClasses = dataClassesAgg.map((item) => ({
      label: item._id,
      count: item.count,
      percentage: totalBreaches > 0 ? `${((item.count / totalBreaches) * 100).toFixed(1)}%` : '0%',
    }));

    const topIndustries = industryAgg
      .filter((item) => Boolean(item._id))
      .map((item) => ({
        label: item._id,
        count: item.count,
      }));

    const breachesByYear = (yearAgg || []).map((item) => ({
      year: item._id,
      count: item.count,
      recordsCount: item.recordsCount || 0,
    }));

    const sc = sourceCountsAgg.length > 0 ? sourceCountsAgg[0] : {};
    const statusAny = syncStatusDoc as any;
    const lastSyncedAt = statusAny?.lastSuccessAt
      ? new Date(statusAny.lastSuccessAt).toISOString()
      : statusAny?.lastSyncAt
        ? new Date(statusAny.lastSyncAt).toISOString()
        : null;

    const statsPayload: BreachStats = {
      totalBreaches,
      totalRecords,
      totalDataClasses,
      topDataClasses,
      topIndustries,
      breachesByYear,
      sourceCounts: {
        xposedornot: sc.xposedornot || 0,
        haveibeenpwned: sc.haveibeenpwned || 0,
        merged: sc.merged || 0,
      },
      excludedCounts: {
        fabricated: excludedFabricated || 0,
        spamList: excludedSpamList || 0,
      },
      includeNoise: includeFab || includeSpam,
      lastSyncedAt,
    };
    await breachCatalogCache.set(statsCacheKey, statsPayload, 300);
    return statsPayload;
  }

  /**
   * Enriches raw breach names with authentic catalog details without inventing missing fields.
   */
  async enrichBreachNames(breachNames: string[]): Promise<BreachItem[]> {
    if (!breachNames || breachNames.length === 0) return [];

    const uniqueNames = Array.from(new Set(breachNames.map((n) => n.trim()).filter(Boolean)));
    const escapedRegexes = uniqueNames.map((n) => new RegExp(`^${escapeRegex(n)}$`, 'i'));

    const catalogDocs = await BreachCatalog.find({
      isRetired: { $ne: true },
      $or: [{ name: { $in: escapedRegexes } }, { 'sources.sourceName': { $in: escapedRegexes } }],
    }).exec();

    const docMap = new Map<string, IBreachCatalogDocument>();
    for (const doc of catalogDocs) {
      docMap.set(doc.name.toLowerCase(), doc);
      for (const s of doc.sources || []) {
        if (s.sourceName) {
          docMap.set(s.sourceName.toLowerCase(), doc);
        }
      }
    }

    return uniqueNames.map((name) => {
      const match = docMap.get(name.toLowerCase());
      if (match) {
        return this.mapDocumentToBreachItem(match);
      }

      // Truthful minimal record for unindexed breach: never invent date, industry, description, or dataClasses
      return {
        id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name,
        title: name,
        domain: null,
        breachedDate: null,
        addedDate: null,
        recordsCount: null,
        description: null,
        dataClasses: [],
        industry: null,
        severity: 'Medium' as const,
        isVerified: false,
        sources: [],
        attributions: [],
      };
    });
  }

  private mapDocumentToBreachItem(doc: IBreachCatalogDocument): BreachItem {
    const sources = Array.isArray(doc.sources) ? doc.sources : [];
    const attributions = buildAttributions(sources);

    return {
      id: doc._id.toString(),
      mergeKey: doc.mergeKey,
      name: doc.name,
      title: doc.title ?? doc.name,
      domain: doc.domain ?? null,
      breachedDate: doc.breachedDate ?? null,
      addedDate: doc.addedDate ?? null,
      modifiedDate: doc.modifiedDate ?? null,
      recordsCount: typeof doc.recordsCount === 'number' ? doc.recordsCount : null,
      description: doc.description ?? null,
      dataClasses: doc.dataClasses || [],
      industry: doc.industry ?? null,
      passwordRisk: doc.passwordRisk ?? null,
      reference: doc.reference ?? null,
      severity: doc.severity,
      isVerified: Boolean(doc.isVerified),
      isFabricated: Boolean(doc.isFabricated),
      isSensitive: Boolean(doc.isSensitive),
      isSpamList: Boolean(doc.isSpamList),
      sources,
      attributions,
    };
  }
}

export const breachCatalogService = new BreachCatalogService();
