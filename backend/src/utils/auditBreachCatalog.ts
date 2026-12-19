import { buildBreachMergeKey, computeBreachSeverityFromDataClasses } from '@breachradar/shared';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { BreachCatalog } from '../models/BreachCatalog';
import { breachCatalogService } from '../services/breachCatalog.service';
import { logger } from './logger';

export interface CatalogAuditProblemCounts {
  dateEqualsSyncTime: number;
  defaultEmailDataClass: number;
  inventedIndustry: number;
  inventedDescription: number;
  hasLogoUrl: number;
}

export interface CatalogAuditSummary {
  fixMode: boolean;
  totalScanned: number;
  affectedRecords: number;
  problems: CatalogAuditProblemCounts;
  resyncedTotal: number | null;
  fixedRecords: number;
}

const INVENTED_INDUSTRIES = new Set(['general', 'unclassified', 'unknown', 'n/a']);

function isTimestampClose(candidateDateStr: unknown, refDateVal: unknown): boolean {
  if (typeof candidateDateStr !== 'string' || !candidateDateStr.trim() || !refDateVal) {
    return false;
  }
  const trimmed = candidateDateStr.trim();
  // Pure YYYY-MM-DD (no time component) is unlikely to be new Date().toISOString(),
  // unless we compare full ISO timestamps generated during old fallback syncs.
  if (!trimmed.includes('T')) {
    return false;
  }
  const candidateMs = Date.parse(trimmed);
  const refMs = refDateVal instanceof Date ? refDateVal.getTime() : Date.parse(String(refDateVal));
  if (Number.isNaN(candidateMs) || Number.isNaN(refMs)) {
    return false;
  }
  return Math.abs(candidateMs - refMs) <= 2 * 60 * 1000;
}

function isInventedDescription(desc: unknown): boolean {
  if (typeof desc !== 'string') return false;
  const trimmed = desc.trim();
  return (
    /^Breach intelligence logged in XposedOrNot index\.?$/i.test(trimmed) ||
    /^Security breach involving .+ credentials\.?$/i.test(trimmed)
  );
}

function isDefaultEmailDataClass(doc: any): boolean {
  const dcs = doc?.dataClasses;
  if (!Array.isArray(dcs) || dcs.length !== 1 || dcs[0] !== 'Email addresses') {
    return false;
  }
  const sources = Array.isArray(doc?.sources) ? doc.sources : [];
  if (sources.length === 0) {
    return true;
  }
  return sources.every((s: any) => !Array.isArray(s?.dataClasses) || s.dataClasses.length === 0);
}

export function detectCatalogDocProblems(doc: any): {
  dateEqualsSyncTime: boolean;
  defaultEmailDataClass: boolean;
  inventedIndustry: boolean;
  inventedDescription: boolean;
  hasLogoUrl: boolean;
} {
  const dateEqualsSyncTime =
    isTimestampClose(doc?.breachedDate, doc?.syncedAt) ||
    isTimestampClose(doc?.breachedDate, doc?.createdAt) ||
    isTimestampClose(doc?.breachedDate, doc?.addedDate);

  const defaultEmailDataClass = isDefaultEmailDataClass(doc);

  const inventedIndustry =
    typeof doc?.industry === 'string' &&
    INVENTED_INDUSTRIES.has(doc.industry.trim().toLowerCase());

  const inventedDescription = isInventedDescription(doc?.description);

  const hasLogoUrl =
    doc?.logoUrl !== undefined && doc?.logoUrl !== null && String(doc.logoUrl).trim() !== '';

  return {
    dateEqualsSyncTime,
    defaultEmailDataClass,
    inventedIndustry,
    inventedDescription,
    hasLogoUrl,
  };
}

/**
 * Audits existing BreachCatalog records for previously invented/fallback values:
 * - breachedDate equal to sync time
 * - ["Email addresses"] fallback data class without source backing
 * - "General" / "Unclassified" industry
 * - invented descriptions ("Breach intelligence logged in XposedOrNot index.", etc.)
 * - stored logoUrl field
 *
 * Dry-run by default. With `--fix`, re-syncs from configured sources first so authentic
 * values overwrite stale ones, then nulls/unsets any remaining invented fields without
 * inventing replacement values.
 */
export async function auditBreachCatalog(options?: {
  fix?: boolean;
  resync?: boolean;
}): Promise<CatalogAuditSummary> {
  const fixMode = Boolean(options?.fix);
  const shouldResync = options?.resync ?? true;
  let resyncedTotal: number | null = null;

  if (fixMode && shouldResync) {
    logger.info('[CatalogAudit] --fix enabled: re-syncing catalog from sources first...');
    const syncRes = await breachCatalogService.syncCatalog(true);
    resyncedTotal = syncRes.total;
    logger.info(
      `[CatalogAudit] Re-sync finished (status=${syncRes.status || 'completed'}, synced=${syncRes.synced}, total=${syncRes.total}).`
    );
  }

  const findRes: any = BreachCatalog.find({});
  const docs: any[] =
    findRes && typeof findRes.lean === 'function' ? await findRes.lean() : await findRes;

  const problems: CatalogAuditProblemCounts = {
    dateEqualsSyncTime: 0,
    defaultEmailDataClass: 0,
    inventedIndustry: 0,
    inventedDescription: 0,
    hasLogoUrl: 0,
  };

  let affectedRecords = 0;
  let fixedRecords = 0;

  for (const doc of docs) {
    const flags = detectCatalogDocProblems(doc);
    const hasAny =
      flags.dateEqualsSyncTime ||
      flags.defaultEmailDataClass ||
      flags.inventedIndustry ||
      flags.inventedDescription ||
      flags.hasLogoUrl;

    if (!hasAny) continue;

    affectedRecords += 1;
    if (flags.dateEqualsSyncTime) problems.dateEqualsSyncTime += 1;
    if (flags.defaultEmailDataClass) problems.defaultEmailDataClass += 1;
    if (flags.inventedIndustry) problems.inventedIndustry += 1;
    if (flags.inventedDescription) problems.inventedDescription += 1;
    if (flags.hasLogoUrl) problems.hasLogoUrl += 1;

    if (!fixMode) continue;

    const $set: Record<string, any> = {};
    const $unset: Record<string, any> = {};

    if (flags.dateEqualsSyncTime) {
      $set.breachedDate = null;
      $set.breachYear = '';
      if (doc.name) {
        $set.mergeKey = buildBreachMergeKey({
          domain: doc.domain ?? null,
          breachedDate: null,
          name: doc.name,
        });
      }
    }

    if (flags.defaultEmailDataClass) {
      $set.dataClasses = [];
      $set.severity = computeBreachSeverityFromDataClasses([]);
    }

    if (flags.inventedIndustry) {
      $set.industry = null;
    }

    if (flags.inventedDescription) {
      $set.description = null;
    }

    if (flags.hasLogoUrl) {
      $unset.logoUrl = '';
    }

    const updateDoc: Record<string, any> = {};
    if (Object.keys($set).length > 0) updateDoc.$set = $set;
    if (Object.keys($unset).length > 0) updateDoc.$unset = $unset;

    if (Object.keys(updateDoc).length > 0) {
      if (typeof (BreachCatalog as any).collection?.updateOne === 'function') {
        await (BreachCatalog as any).collection.updateOne({ _id: doc._id }, updateDoc);
      } else {
        await BreachCatalog.updateOne({ _id: doc._id }, updateDoc);
      }
      fixedRecords += 1;
    }
  }

  console.log('\n=== BreachCatalog Audit Summary ===');
  console.log(`Mode:                       ${fixMode ? 'FIX' : 'DRY-RUN'}`);
  console.log(`Total scanned:              ${docs.length}`);
  console.log(`Records with problems:      ${affectedRecords}`);
  console.log(`  - dateEqualsSyncTime:     ${problems.dateEqualsSyncTime}`);
  console.log(`  - defaultEmailDataClass:  ${problems.defaultEmailDataClass}`);
  console.log(`  - inventedIndustry:       ${problems.inventedIndustry}`);
  console.log(`  - inventedDescription:    ${problems.inventedDescription}`);
  console.log(`  - hasLogoUrl:             ${problems.hasLogoUrl}`);
  if (fixMode) {
    console.log(`Records cleaned/updated:    ${fixedRecords}`);
  }

  return {
    fixMode,
    totalScanned: docs.length,
    affectedRecords,
    problems,
    resyncedTotal,
    fixedRecords,
  };
}

async function runCli(): Promise<void> {
  const fix = process.argv.slice(2).includes('--fix');
  await connectDatabase();
  try {
    await auditBreachCatalog({ fix });
  } finally {
    await disconnectDatabase();
  }
}

if (require.main === module) {
  runCli()
    .then(() => process.exit(0))
    .catch((err) => {
      logger.error(`[CatalogAudit] Fatal error: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    });
}
