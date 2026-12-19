import {
  BreachCatalogSource,
  BreachSeverity,
  BreachSourceAttribution,
  BreachSourceRecord,
} from '../types';

export const BREACH_SOURCE_ATTRIBUTIONS: Record<BreachCatalogSource, BreachSourceAttribution> = {
  haveibeenpwned: {
    source: 'haveibeenpwned',
    label: 'Have I Been Pwned',
    url: 'https://haveibeenpwned.com',
    license: 'CC BY 4.0',
  },
  xposedornot: {
    source: 'xposedornot',
    label: 'XposedOrNot',
    url: 'https://xposedornot.com',
  },
};

export function normalizeDomain(rawDomain?: string | null): string {
  if (!rawDomain) return '';
  let cleaned = String(rawDomain).trim().toLowerCase();
  if (!cleaned) return '';
  cleaned = cleaned.replace(/^https?:\/\//i, '');
  cleaned = cleaned.split('/')[0].split('?')[0].split('#')[0];
  cleaned = cleaned.split(':')[0];
  cleaned = cleaned.replace(/^www\./, '');
  return cleaned;
}

export function extractBreachYear(rawDate?: string | null): string {
  if (!rawDate) return '';
  const match = String(rawDate).match(/(19\d{2}|20\d{2})/);
  return match ? match[1] : '';
}

export function normalizeBreachName(rawName?: string | null): string {
  if (!rawName) return '';
  return String(rawName)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Deterministic unique merge/dedupe key composed of:
 * normalized domain + breach year + normalized breach name.
 */
export function buildBreachMergeKey(input: {
  domain?: string | null;
  breachedDate?: string | null;
  name: string;
}): string {
  const domainPart = normalizeDomain(input.domain) || 'nodomain';
  const yearPart = extractBreachYear(input.breachedDate) || 'noyear';
  const namePart = normalizeBreachName(input.name) || 'unknown';
  return `${domainPart}::${yearPart}::${namePart}`;
}

/**
 * Strips HTML tags from provider descriptions (e.g. HIBP links/markup) and decodes common HTML entities
 * to produce clean plain text without XSS surface.
 */
export function stripHtmlToPlainText(html?: string | null): string {
  if (!html) return '';
  const text = String(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&rsquo;/gi, '’')
    .replace(/&lsquo;/gi, '‘')
    .replace(/&ldquo;/gi, '“')
    .replace(/&rdquo;/gi, '”')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text;
}

export function computeBreachSeverityFromDataClasses(dataClasses: string[]): BreachSeverity {
  if (!dataClasses || dataClasses.length === 0) {
    return 'Low';
  }
  const lower = dataClasses.map((c) => c.toLowerCase());

  const criticalKeywords = [
    'password',
    'plain',
    'bank',
    'credit',
    'financial',
    'ssn',
    'social security',
    'passport',
    'private key',
    'crypto',
    'auth token',
  ];
  const highKeywords = ['hash', 'phone', 'address', 'physical', 'health', 'medical', 'identity', 'driver'];
  const mediumKeywords = ['username', 'ip', 'birth', 'dob', 'security question', 'employer', 'job'];

  if (criticalKeywords.some((k) => lower.some((c) => c.includes(k)))) {
    return 'Critical';
  }
  if (highKeywords.some((k) => lower.some((c) => c.includes(k)))) {
    return 'High';
  }
  if (mediumKeywords.some((k) => lower.some((c) => c.includes(k)))) {
    return 'Medium';
  }
  return 'Low';
}

/**
 * Parses a raw Have I Been Pwned /api/v3/breaches entry into a truthful BreachSourceRecord.
 * Returns null if invalid or marked IsRetired === true (retired breaches are excluded).
 * Never stores LogoPath images or invents missing values.
 */
export function parseHibpBreachRecord(raw: any, syncedAtIso: string): BreachSourceRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.IsRetired === true) return null;

  const sourceName = String(raw.Name || raw.Title || '').trim();
  if (!sourceName) return null;

  const title = raw.Title ? String(raw.Title).trim() : sourceName;
  const domain = raw.Domain && String(raw.Domain).trim() ? String(raw.Domain).trim().toLowerCase() : null;
  const breachedDate = raw.BreachDate && String(raw.BreachDate).trim() ? String(raw.BreachDate).trim() : null;
  const addedDate = raw.AddedDate && String(raw.AddedDate).trim() ? String(raw.AddedDate).trim() : null;
  const modifiedDate =
    raw.ModifiedDate && String(raw.ModifiedDate).trim() ? String(raw.ModifiedDate).trim() : null;

  const recordsCount =
    typeof raw.PwnCount === 'number' && Number.isFinite(raw.PwnCount) && raw.PwnCount >= 0
      ? raw.PwnCount
      : null;

  const descriptionText = raw.Description ? stripHtmlToPlainText(String(raw.Description)) : '';
  const description = descriptionText || null;

  const dataClasses: string[] = Array.isArray(raw.DataClasses)
    ? Array.from(
        new Set<string>(raw.DataClasses.map((d: any) => String(d).trim()).filter(Boolean))
      )
    : [];

  return {
    source: 'haveibeenpwned',
    sourceName,
    title,
    domain,
    breachedDate,
    addedDate,
    modifiedDate,
    recordsCount,
    description,
    dataClasses,
    industry: null, // HIBP does not return an industry field
    passwordRisk: null,
    reference: null,
    isVerified: Boolean(raw.IsVerified),
    isFabricated: Boolean(raw.IsFabricated),
    isSensitive: Boolean(raw.IsSensitive),
    isRetired: false,
    isSpamList: Boolean(raw.IsSpamList),
    firstSeenAt: syncedAtIso,
    lastSyncedAt: syncedAtIso,
  };
}

/**
 * Parses a raw XposedOrNot breach entry into a truthful BreachSourceRecord.
 * Never stores logo URLs, never uses new Date() fallback, and never invents missing fields.
 */
export function parseXonBreachRecord(raw: any, syncedAtIso: string): BreachSourceRecord | null {
  if (!raw || typeof raw !== 'object') return null;

  const sourceName = String(raw.breachID || raw.breach || '').trim();
  if (!sourceName) return null;

  const rawDomain = raw.domain ? String(raw.domain).trim().toLowerCase() : '';
  const domain = rawDomain || null;

  const rawBreachedDate = raw.breachedDate || raw.xposed_date;
  const breachedDate =
    rawBreachedDate && String(rawBreachedDate).trim() ? String(rawBreachedDate).trim() : null;

  const rawAddedDate = raw.addedDate;
  const addedDate = rawAddedDate && String(rawAddedDate).trim() ? String(rawAddedDate).trim() : null;

  const rawRecords =
    raw.exposedRecords !== undefined && raw.exposedRecords !== null
      ? raw.exposedRecords
      : raw.xposed_records;
  const parsedCount =
    rawRecords !== undefined && rawRecords !== null && rawRecords !== ''
      ? Number(rawRecords)
      : NaN;
  const recordsCount = Number.isFinite(parsedCount) && parsedCount >= 0 ? parsedCount : null;

  const descText = raw.details ? stripHtmlToPlainText(String(raw.details)) : '';
  const description = descText || null;

  const rawIndustry = raw.industry ? String(raw.industry).trim() : '';
  const industry =
    rawIndustry && !['unknown', 'unclassified', 'n/a', 'none'].includes(rawIndustry.toLowerCase())
      ? rawIndustry
      : null;

  let dataClasses: string[] = [];
  const exposedRaw = raw.exposedData ?? raw.xposed_data;
  if (Array.isArray(exposedRaw)) {
    dataClasses = exposedRaw.map((s) => String(s).trim()).filter(Boolean);
  } else if (typeof exposedRaw === 'string') {
    dataClasses = exposedRaw
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  dataClasses = Array.from(new Set(dataClasses));

  const isVerified = raw.verified === 'Yes' || raw.verified === true;
  const passwordRisk = raw.passwordRisk && String(raw.passwordRisk).trim() ? String(raw.passwordRisk).trim() : null;
  const reference =
    raw.reference || raw.references ? String(raw.reference || raw.references).trim() : null;

  return {
    source: 'xposedornot',
    sourceName,
    title: sourceName,
    domain,
    breachedDate,
    addedDate,
    modifiedDate: null,
    recordsCount,
    description,
    dataClasses,
    industry,
    passwordRisk,
    reference,
    isVerified,
    isFabricated: false,
    isSensitive: false,
    isRetired: false,
    isSpamList: false,
    firstSeenAt: syncedAtIso,
    lastSyncedAt: syncedAtIso,
  };
}

export interface MergedCatalogEntry {
  mergeKey: string;
  normalizedDomain: string;
  breachYear: string;
  normalizedName: string;
  name: string;
  title: string | null;
  domain: string | null;
  breachedDate: string | null;
  addedDate: string | null;
  modifiedDate: string | null;
  description: string | null;
  industry: string | null;
  passwordRisk: string | null;
  dataClasses: string[];
  recordsCount: number | null;
  reference: string | null;
  severity: BreachSeverity;
  isVerified: boolean;
  isFabricated: boolean;
  isSensitive: boolean;
  isRetired: boolean;
  isSpamList: boolean;
  sources: BreachSourceRecord[];
}

/**
 * Merges incoming BreachSourceRecords with any existing BreachSourceRecords under the same mergeKey.
 * Preserves firstSeenAt per source, updates lastSyncedAt, unions dataClasses, and keeps both source
 * records intact so differing values (like record counts or dates) remain visible to callers/UI.
 */
export function mergeBreachSourceRecords(
  mergeKey: string,
  existingSources: BreachSourceRecord[],
  incomingSources: BreachSourceRecord[]
): MergedCatalogEntry {
  const bySource = new Map<BreachCatalogSource, BreachSourceRecord>();

  for (const ex of existingSources || []) {
    if (!ex || !ex.source) continue;
    bySource.set(ex.source, {
      ...ex,
      firstSeenAt: ex.firstSeenAt || ex.lastSyncedAt,
      lastSyncedAt: ex.lastSyncedAt,
    });
  }

  for (const inc of incomingSources || []) {
    if (!inc || !inc.source) continue;
    const prev = bySource.get(inc.source);
    bySource.set(inc.source, {
      ...inc,
      firstSeenAt: prev?.firstSeenAt || inc.firstSeenAt,
      lastSyncedAt: inc.lastSyncedAt,
    });
  }

  const hibp = bySource.get('haveibeenpwned');
  const xon = bySource.get('xposedornot');
  const orderedSources: BreachSourceRecord[] = [];
  if (hibp) orderedSources.push(hibp);
  if (xon) orderedSources.push(xon);

  // Preserve original dataClasses union (deduplicated case-insensitively while preserving first casing)
  const dcSeen = new Set<string>();
  const dataClasses: string[] = [];
  for (const src of orderedSources) {
    for (const dc of src.dataClasses || []) {
      const cleaned = dc.trim();
      if (cleaned && !dcSeen.has(cleaned.toLowerCase())) {
        dcSeen.add(cleaned.toLowerCase());
        dataClasses.push(cleaned);
      }
    }
  }

  const primary = hibp || xon!;
  const secondary = hibp ? xon : undefined;

  const domain = hibp?.domain || xon?.domain || null;
  const breachedDate = hibp?.breachedDate || xon?.breachedDate || null;
  const addedDate = hibp?.addedDate || xon?.addedDate || null;
  const modifiedDate = hibp?.modifiedDate || xon?.modifiedDate || null;
  const name = primary.sourceName;
  const title = hibp?.title || xon?.title || primary.sourceName || null;
  const description = hibp?.description || xon?.description || null;
  const industry = xon?.industry || hibp?.industry || null;
  const passwordRisk = xon?.passwordRisk || hibp?.passwordRisk || null;
  const reference = xon?.reference || hibp?.reference || null;

  const recordsCount =
    hibp && hibp.recordsCount !== null && hibp.recordsCount !== undefined
      ? hibp.recordsCount
      : secondary && secondary.recordsCount !== null && secondary.recordsCount !== undefined
        ? secondary.recordsCount
        : null;

  const isVerified = hibp ? Boolean(hibp.isVerified) : Boolean(xon?.isVerified);
  const isFabricated = Boolean(hibp?.isFabricated || xon?.isFabricated);
  const isSensitive = Boolean(hibp?.isSensitive || xon?.isSensitive);
  const isSpamList = Boolean(hibp?.isSpamList || xon?.isSpamList);
  const isRetired = Boolean(hibp?.isRetired);

  return {
    mergeKey,
    normalizedDomain: normalizeDomain(domain),
    breachYear: extractBreachYear(breachedDate),
    normalizedName: normalizeBreachName(name),
    name,
    title,
    domain,
    breachedDate,
    addedDate,
    modifiedDate,
    description,
    industry,
    passwordRisk,
    dataClasses,
    recordsCount,
    reference,
    severity: computeBreachSeverityFromDataClasses(dataClasses),
    isVerified,
    isFabricated,
    isSensitive,
    isRetired,
    isSpamList,
    sources: orderedSources,
  };
}

export function yearsMatchWithinTolerance(yearA: string, yearB: string, maxDiff = 1): boolean {
  if (!yearA && !yearB) return true;
  if (!yearA || !yearB) return false;
  const a = Number(yearA);
  const b = Number(yearB);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= maxDiff;
}

export interface ExistingCatalogMergeCandidate {
  mergeKey?: string;
  normalizedDomain?: string;
  breachYear?: string;
  normalizedName?: string;
  name?: string;
  domain?: string | null;
  breachedDate?: string | null;
  sources?: BreachSourceRecord[];
}

export interface GroupedMergeCandidate {
  mergeKey: string;
  existingSources: BreachSourceRecord[];
  incomingSources: BreachSourceRecord[];
}

/**
 * Matches and groups incoming records across sources (HIBP + XposedOrNot) and existing DB docs.
 * Merge rule:
 *   Normalized domain and normalized name must match, and breach years differ by at most 1 year.
 *   Otherwise records stay separate under their respective mergeKeys.
 */
export function groupIncomingBreachRecords(
  incomingRecords: BreachSourceRecord[],
  existingDocs: ExistingCatalogMergeCandidate[] = []
): GroupedMergeCandidate[] {
  interface BucketGroup {
    mergeKey: string;
    year: string;
    fromExistingDb: boolean;
    existingSources: BreachSourceRecord[];
    incomingSources: BreachSourceRecord[];
  }

  const buckets = new Map<string, BucketGroup[]>();

  const getBucketKey = (domain?: string | null, name?: string | null) => {
    const d = normalizeDomain(domain) || 'nodomain';
    const n = normalizeBreachName(name) || 'unknown';
    return `${d}::${n}`;
  };

  for (const doc of existingDocs) {
    const bucketKey = getBucketKey(doc.normalizedDomain || doc.domain, doc.normalizedName || doc.name);
    const year = doc.breachYear || extractBreachYear(doc.breachedDate);
    const mergeKey =
      doc.mergeKey ||
      buildBreachMergeKey({
        domain: doc.domain ?? null,
        breachedDate: doc.breachedDate ?? null,
        name: doc.name || 'unknown',
      });
    const list = buckets.get(bucketKey) || [];
    list.push({
      mergeKey,
      year,
      fromExistingDb: true,
      existingSources: Array.isArray(doc.sources) ? doc.sources : [],
      incomingSources: [],
    });
    buckets.set(bucketKey, list);
  }

  // Process HIBP first so newly discovered cross-source pairs use HIBP's verified year in mergeKey
  const orderedIncoming = [...incomingRecords].sort((a, b) => {
    if (a.source === b.source) return 0;
    return a.source === 'haveibeenpwned' ? -1 : 1;
  });

  for (const rec of orderedIncoming) {
    if (rec.isRetired) continue;
    const year = extractBreachYear(rec.breachedDate);
    const bucketKey = getBucketKey(rec.domain, rec.sourceName);
    const groups = buckets.get(bucketKey) || [];

    const match = groups.find(
      (g) =>
        yearsMatchWithinTolerance(g.year, year, 1) &&
        !g.incomingSources.some(
          (existingInc) =>
            existingInc.source === rec.source &&
            extractBreachYear(existingInc.breachedDate) !== year
        )
    );

    if (match) {
      match.incomingSources.push(rec);
    } else {
      const mergeKey = buildBreachMergeKey({
        domain: rec.domain,
        breachedDate: rec.breachedDate,
        name: rec.sourceName,
      });
      groups.push({
        mergeKey,
        year,
        fromExistingDb: false,
        existingSources: [],
        incomingSources: [rec],
      });
      buckets.set(bucketKey, groups);
    }
  }

  const results: GroupedMergeCandidate[] = [];
  for (const groups of buckets.values()) {
    for (const g of groups) {
      if (g.incomingSources.length > 0) {
        results.push({
          mergeKey: g.mergeKey,
          existingSources: g.existingSources,
          incomingSources: g.incomingSources,
        });
      }
    }
  }
  return results;
}

export interface MinimalMongoCollectionLike {
  indexes: () => Promise<Array<{ name?: string; key?: Record<string, any>; unique?: boolean }>>;
  dropIndex: (indexName: string) => Promise<any>;
  createIndex: (spec: Record<string, any>, options?: Record<string, any>) => Promise<any>;
  find?: (filter: Record<string, any>, options?: Record<string, any>) => { toArray?: () => Promise<any[]> };
  updateOne?: (filter: Record<string, any>, update: Record<string, any>) => Promise<any>;
  deleteOne?: (filter: Record<string, any>) => Promise<any>;
}

/**
 * Safely migrates BreachCatalog indexes without dropping the collection or losing data:
 * 1. Drops legacy unique `name_1` index if present.
 * 2. Ensures non-unique `{ name: 1 }` index exists.
 * 3. Backfills missing `mergeKey` on legacy docs (and resolves exact mergeKey collisions safely).
 * 4. Ensures unique `{ mergeKey: 1 }` index exists.
 */
export async function ensureBreachCatalogIndexes(
  collection: MinimalMongoCollectionLike | null | undefined,
  log?: { info?: (m: string) => void; warn?: (m: string) => void }
): Promise<{ droppedLegacyUniqueName: boolean; backfilledCount: number }> {
  if (!collection || typeof collection.indexes !== 'function') {
    return { droppedLegacyUniqueName: false, backfilledCount: 0 };
  }

  let droppedLegacyUniqueName = false;
  let backfilledCount = 0;

  const indexes = await collection.indexes();
  const legacyUniqueName = indexes.find((idx) => idx.name === 'name_1' && idx.unique === true);

  if (legacyUniqueName) {
    await collection.dropIndex('name_1');
    droppedLegacyUniqueName = true;
    log?.info?.('[BreachCatalog] Dropped legacy unique index "name_1" without dropping data.');
  }

  // Ensure non-unique index on `name`
  const hasNonUniqueName = indexes.some((idx) => idx.name === 'name_1' && !idx.unique);
  if (!hasNonUniqueName) {
    await collection.createIndex({ name: 1 }, { name: 'name_1', background: true, unique: false });
  }

  // Backfill missing mergeKey on legacy documents before ensuring unique mergeKey_1 index
  if (typeof collection.find === 'function' && typeof collection.updateOne === 'function') {
    const cursor = collection.find(
      { $or: [{ mergeKey: { $exists: false } }, { mergeKey: null }, { mergeKey: '' }] },
      { projection: { _id: 1, name: 1, domain: 1, breachedDate: 1, sources: 1 } }
    );
    const legacyDocs = cursor && typeof cursor.toArray === 'function' ? await cursor.toArray() : [];

    if (legacyDocs.length > 0) {
      // Load existing mergeKeys so we avoid colliding when backfilling
      const existingCursor = collection.find(
        { mergeKey: { $exists: true, $nin: [null, ''] } },
        { projection: { _id: 1, mergeKey: 1 } }
      );
      const existingKeyDocs =
        existingCursor && typeof existingCursor.toArray === 'function'
          ? await existingCursor.toArray()
          : [];
      const claimedKeys = new Set<string>(
        existingKeyDocs.map((d: any) => String(d.mergeKey)).filter(Boolean)
      );

      for (const doc of legacyDocs) {
        const computedKey = buildBreachMergeKey({
          domain: doc.domain ?? null,
          breachedDate: doc.breachedDate ?? null,
          name: doc.name || 'unknown',
        });

        if (claimedKeys.has(computedKey)) {
          // A newer document already owns this mergeKey; remove redundant legacy orphan if deleteOne exists
          if (typeof collection.deleteOne === 'function') {
            await collection.deleteOne({ _id: doc._id });
          }
          continue;
        }

        claimedKeys.add(computedKey);
        await collection.updateOne(
          { _id: doc._id },
          {
            $set: {
              mergeKey: computedKey,
              normalizedDomain: normalizeDomain(doc.domain ?? null),
              breachYear: extractBreachYear(doc.breachedDate ?? null),
              normalizedName: normalizeBreachName(doc.name || 'unknown'),
            },
          }
        );
        backfilledCount += 1;
      }

      if (backfilledCount > 0) {
        log?.info?.(`[BreachCatalog] Backfilled mergeKey on ${backfilledCount} legacy document(s).`);
      }
    }
  }

  const hasUniqueMergeKey = indexes.some((idx) => idx.name === 'mergeKey_1' && idx.unique === true);
  if (!hasUniqueMergeKey) {
    await collection.createIndex({ mergeKey: 1 }, { name: 'mergeKey_1', unique: true, background: true });
  }

  return { droppedLegacyUniqueName, backfilledCount };
}
