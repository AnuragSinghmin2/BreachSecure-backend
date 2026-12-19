import crypto from 'crypto';
import dns from 'dns';
import net from 'net';
import { Types } from 'mongoose';
import {
  IntelFindingDto,
  IntelFindingsListResponse,
  IntelFindingStatus,
  IntelScanResultDto,
  OsintLookupResponse,
} from '@breachradar/shared';
import { IntelFinding, IIntelFindingDocument } from '../models/IntelFinding';
import { Alert } from '../models/Alert';
import { WatchlistItem, IWatchlistItemDocument } from '../models/WatchlistItem';
import { BreachCatalog } from '../models/BreachCatalog';
import { alertService } from './alert.service';
import { dashboardService } from './dashboard.service';
import { getDarkWebProvider, ThreatIntelFindingCandidate } from '../providers';
import { maskWatchlistValue } from '../utils/encryption';
import { maskSensitiveData } from '../utils/masking';
import { isBlockedIp } from '../utils/webhookSecurity';
import { AppError } from '../middleware/error.middleware';
import { logger } from '../utils/logger';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hashFinding(source: string, externalKey: string, matchedQuery: string): string {
  return crypto
    .createHash('sha256')
    .update(`${source}|${externalKey}|${matchedQuery}`.toLowerCase())
    .digest('hex');
}

function mapFindingDto(doc: IIntelFindingDocument | any): IntelFindingDto {
  return {
    id: doc._id.toString(),
    owner: doc.owner.toString(),
    watchlistItemId: doc.watchlistItem ? doc.watchlistItem.toString() : null,
    matchedWatchTargetMasked: doc.matchedWatchTargetMasked,
    matchedQuery: doc.matchedQuery,
    source: doc.source,
    sourceLabel: doc.sourceLabel,
    category: doc.category,
    type: doc.type,
    title: doc.title,
    severity: doc.severity,
    snippet: doc.snippet,
    redactedFields: doc.redactedFields || [],
    referenceUrl: doc.referenceUrl,
    status: doc.status,
    alertId: doc.alertId ? doc.alertId.toString() : null,
    detectedAt: (doc.detectedAt ? new Date(doc.detectedAt) : new Date()).toISOString(),
    createdAt: (doc.createdAt ? new Date(doc.createdAt) : new Date()).toISOString(),
    updatedAt: (doc.updatedAt ? new Date(doc.updatedAt) : new Date()).toISOString(),
  };
}

export class IntelFindingService {
  /**
   * Stores a finding with mandatory credential/PII masking and links it to the Step 6 Alert pipeline.
   */
  async recordCandidateAndAlert(
    watchlistItem: IWatchlistItemDocument,
    candidate: ThreatIntelFindingCandidate,
    opts?: { isBaseline?: boolean }
  ): Promise<{ finding: IntelFindingDto; findingCreated: boolean; alertCreated: boolean }> {
    const maskedTarget = maskWatchlistValue(watchlistItem.type, watchlistItem.value);
    const maskedQuery =
      watchlistItem.type === 'email'
        ? maskWatchlistValue('email', candidate.matchedQuery)
        : watchlistItem.type === 'ip'
        ? maskWatchlistValue('ip', candidate.matchedQuery)
        : candidate.matchedQuery;

    const maskedSnippetResult = maskSensitiveData(candidate.snippet, 420);
    const findingHash = hashFinding(candidate.source, candidate.externalKey, maskedQuery);

    let findingDoc = await IntelFinding.findOne({
      owner: watchlistItem.owner,
      findingHash,
    }).exec();

    let findingCreated = false;
    if (!findingDoc) {
      try {
        findingDoc = await IntelFinding.create({
          owner: watchlistItem.owner,
          watchlistItem: watchlistItem._id,
          matchedWatchTargetMasked: maskedTarget,
          matchedQuery: maskedQuery,
          source: candidate.source,
          sourceLabel: candidate.sourceLabel,
          category: candidate.category,
          type: candidate.type,
          title: candidate.title,
          severity: candidate.severity,
          snippet: maskedSnippetResult.maskedText,
          redactedFields: maskedSnippetResult.redactedTypes,
          referenceUrl: candidate.referenceUrl,
          status: 'new',
          findingHash,
          detectedAt: candidate.detectedAt || new Date(),
        });
        findingCreated = true;
      } catch (err: any) {
        if (err?.code === 11000) {
          findingDoc = await IntelFinding.findOne({
            owner: watchlistItem.owner,
            findingHash,
          }).exec();
        } else {
          throw err;
        }
      }
    }

    if (!findingDoc) {
      throw new AppError(500, 'Failed to persist threat-intel finding.');
    }

    let alertCreated = false;
    if (!findingDoc.alertId) {
      const alertRes = await alertService.createAlertFromIntelFinding(
        watchlistItem,
        {
          title: findingDoc.title,
          severity: findingDoc.severity,
          snippet: findingDoc.snippet,
          sourceLabel: findingDoc.sourceLabel,
          category: findingDoc.category,
          type: findingDoc.type,
          detectedAt: findingDoc.detectedAt,
        },
        { isBaseline: opts?.isBaseline }
      );
      if (alertRes.alertId) {
        findingDoc.alertId = new Types.ObjectId(alertRes.alertId);
        await findingDoc.save();
      }
      alertCreated = alertRes.created;
    }

    return {
      finding: mapFindingDto(findingDoc),
      findingCreated,
      alertCreated,
    };
  }

  /**
   * Runs Threat-Intel / OSINT matching for one WatchlistItem and persists masked findings + linked alerts.
   */
  async scanSingleWatchlistItem(
    item: IWatchlistItemDocument,
    opts?: { isBaseline?: boolean; updateWatchlistState?: boolean }
  ): Promise<{
    supported: boolean;
    findings: IntelFindingDto[];
    findingsCreated: number;
    alertsCreated: number;
  }> {
    const provider = getDarkWebProvider();
    if (!provider || !provider.isConfigured || !provider.searchForWatchlistTarget) {
      return {
        supported: false,
        findings: [],
        findingsCreated: 0,
        alertsCreated: 0,
      };
    }

    const candidates = await provider.searchForWatchlistTarget(item.type, item.value, { limit: 10 });
    const findings: IntelFindingDto[] = [];
    let findingsCreated = 0;
    let alertsCreated = 0;

    for (const candidate of candidates) {
      const res = await this.recordCandidateAndAlert(item, candidate, {
        isBaseline: opts?.isBaseline,
      });
      findings.push(res.finding);
      if (res.findingCreated) findingsCreated += 1;
      if (res.alertCreated) alertsCreated += 1;
    }

    if (opts?.updateWatchlistState) {
      const highOrCrit = findings.some((f) => f.severity === 'Critical' || f.severity === 'High');
      const med = findings.some((f) => f.severity === 'Medium');
      item.lastCheckedAt = new Date();
      item.lastResultCount = findings.length;
      item.scanState = findings.length > 0 ? 'exposed' : 'clean';
      item.riskLevel = findings.length === 0 ? 'No Risk' : highOrCrit ? 'High' : med ? 'Medium' : 'Low';
      item.scanError = undefined;
      await item.save();
    }

    return {
      supported: true,
      findings,
      findingsCreated,
      alertsCreated,
    };
  }

  /**
   * Scans all active keyword, domain, and email Watchlist items across the active Threat-Intel provider.
   */
  async scanWatchlistIntel(userId: string): Promise<IntelScanResultDto> {
    const provider = getDarkWebProvider();
    if (!provider || !provider.isConfigured || !provider.searchForWatchlistTarget) {
      throw new AppError(
        503,
        'No threat-intelligence or public OSINT provider is currently active.'
      );
    }

    const ownerObjectId = new Types.ObjectId(userId);
    const items = await WatchlistItem.find({
      owner: ownerObjectId,
      status: { $in: ['active', 'verified'] },
    }).exec();

    let findingsCreated = 0;
    let alertsCreated = 0;
    const allFindings: IntelFindingDto[] = [];

    for (const item of items) {
      const isBaseline = !item.lastCheckedAt || item.scanState === 'never_scanned';
      const res = await this.scanSingleWatchlistItem(item, {
        isBaseline,
        updateWatchlistState: item.type === 'keyword',
      });
      findingsCreated += res.findingsCreated;
      alertsCreated += res.alertsCreated;
      allFindings.push(...res.findings);
    }

    await dashboardService.clearCache(userId).catch(() => {});

    return {
      scannedTargets: items.length,
      findingsCreated,
      alertsCreated,
      providerName: provider.name,
      findings: allFindings,
    };
  }

  async listFindings(
    userId: string,
    filter: {
      category?: string;
      severity?: string;
      status?: string;
      source?: string;
      q?: string;
      page?: number;
      limit?: number;
    } = {}
  ): Promise<IntelFindingsListResponse> {
    const ownerObjectId = new Types.ObjectId(userId);
    const query: any = { owner: ownerObjectId };

    if (filter.category && filter.category !== 'all') {
      query.category = filter.category;
    }
    if (filter.severity && filter.severity !== 'all') {
      query.severity = filter.severity;
    }
    if (filter.status && filter.status !== 'all') {
      query.status = filter.status;
    }
    if (filter.source && filter.source !== 'all') {
      query.source = filter.source;
    }
    if (filter.q && filter.q.trim()) {
      const safeRegex = new RegExp(escapeRegex(filter.q.trim()), 'i');
      query.$or = [
        { title: safeRegex },
        { snippet: safeRegex },
        { matchedWatchTargetMasked: safeRegex },
        { sourceLabel: safeRegex },
      ];
    }

    const page = Math.max(1, Number(filter.page) || 1);
    const limit = Math.max(1, Math.min(50, Number(filter.limit) || 20));
    const skip = (page - 1) * limit;

    const [total, docs, countsAgg, providerCoverage] = await Promise.all([
      IntelFinding.countDocuments(query),
      IntelFinding.find(query).sort({ detectedAt: -1, createdAt: -1 }).skip(skip).limit(limit).exec(),
      IntelFinding.aggregate<{ _id: IntelFindingStatus; count: number }>([
        { $match: { owner: ownerObjectId } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      getDarkWebProvider().getCoverage(),
    ]);

    const counts = { new: 0, reviewing: 0, resolved: 0, falsePositive: 0 };
    for (const row of countsAgg) {
      if (row._id === 'new') counts.new = row.count;
      else if (row._id === 'reviewing') counts.reviewing = row.count;
      else if (row._id === 'resolved') counts.resolved = row.count;
      else if (row._id === 'false_positive') counts.falsePositive = row.count;
    }

    return {
      findings: docs.map(mapFindingDto),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      counts,
      provider: providerCoverage,
    };
  }

  async getFindingById(userId: string, findingId: string): Promise<IntelFindingDto> {
    if (!Types.ObjectId.isValid(findingId)) {
      throw new AppError(400, 'Invalid finding ID.');
    }
    const doc = await IntelFinding.findOne({
      _id: new Types.ObjectId(findingId),
      owner: new Types.ObjectId(userId),
    }).exec();
    if (!doc) {
      throw new AppError(404, 'Intelligence finding not found.');
    }
    return mapFindingDto(doc);
  }

  async updateFindingStatus(
    userId: string,
    findingId: string,
    status: IntelFindingStatus
  ): Promise<IntelFindingDto> {
    if (!Types.ObjectId.isValid(findingId)) {
      throw new AppError(400, 'Invalid finding ID.');
    }
    const ownerObjectId = new Types.ObjectId(userId);
    const doc = await IntelFinding.findOneAndUpdate(
      { _id: new Types.ObjectId(findingId), owner: ownerObjectId },
      { $set: { status } },
      { new: true }
    ).exec();

    if (!doc) {
      throw new AppError(404, 'Intelligence finding not found.');
    }

    if (doc.alertId) {
      const mappedAlertStatus =
        status === 'resolved' || status === 'false_positive'
          ? 'resolved'
          : status === 'reviewing'
          ? 'acknowledged'
          : 'new';
      await Alert.updateOne(
        { _id: doc.alertId, owner: ownerObjectId },
        { $set: { status: mappedAlertStatus } }
      ).catch(() => {});
    }

    await dashboardService.clearCache(userId).catch(() => {});
    return mapFindingDto(doc);
  }

  /**
   * Legitimate public OSINT investigation across DNS, RDAP, Certificate Transparency (crt.sh),
   * BreachCatalog correlation, and active Threat-Intel mentions.
   */
  async lookupOsintTarget(
    rawTarget: string,
    targetType: 'domain' | 'ip' | 'keyword' | 'email'
  ): Promise<OsintLookupResponse> {
    const clean = rawTarget.trim().toLowerCase();
    if (!clean || clean.length < 2) {
      throw new AppError(400, 'Target query must be at least 2 characters.');
    }

    const warnings: string[] = [];
    const maskedTarget =
      targetType === 'email'
        ? maskWatchlistValue('email', clean)
        : targetType === 'ip'
        ? maskWatchlistValue('ip', clean)
        : clean;

    let dnsResult: OsintLookupResponse['dns'] = null;
    let rdapResult: OsintLookupResponse['rdap'] = null;
    const certificates: OsintLookupResponse['certificates'] = [];

    if (targetType === 'ip') {
      if (!net.isIP(clean)) {
        throw new AppError(400, 'Invalid IPv4 or IPv6 address.');
      }
      if (isBlockedIp(clean)) {
        throw new AppError(400, 'Private, loopback, or reserved IP addresses cannot be queried.');
      }
      rdapResult = await this.fetchRdap(`https://rdap.org/ip/${encodeURIComponent(clean)}`, warnings);
    } else if (targetType === 'domain') {
      const cleanedDomain = clean.replace(/^https?:\/\//, '').split('/')[0] || '';
      if (!/^[a-z0-9][a-z0-9.-]{1,251}\.[a-z]{2,}$/i.test(cleanedDomain)) {
        throw new AppError(400, 'Please enter a valid domain name (e.g. example.com).');
      }
      const [dnsData, rdapData, certRows] = await Promise.all([
        this.fetchDnsPosture(cleanedDomain),
        this.fetchRdap(`https://rdap.org/domain/${encodeURIComponent(cleanedDomain)}`, warnings),
        this.fetchCrtShCerts(`%.${cleanedDomain}`, warnings),
      ]);
      dnsResult = dnsData;
      rdapResult = rdapData;
      certificates.push(...certRows);
    } else if (targetType === 'keyword') {
      if (clean.length >= 3 && !/\s/.test(clean)) {
        const certRows = await this.fetchCrtShCerts(clean, warnings);
        certificates.push(...certRows);
      }
    }

    // Search catalog records matching domain, keyword, or email domain
    const catalogTerm =
      targetType === 'email' && clean.includes('@') ? clean.split('@')[1] || clean : clean;
    const catalogDocs =
      catalogTerm.length >= 3
        ? await BreachCatalog.find({
            isRetired: { $ne: true },
            isFabricated: { $ne: true },
            isSpamList: { $ne: true },
            $or: [
              { name: new RegExp(escapeRegex(catalogTerm), 'i') },
              { title: new RegExp(escapeRegex(catalogTerm), 'i') },
              { domain: new RegExp(escapeRegex(catalogTerm), 'i') },
            ],
          })
            .sort({ breachedDate: -1 })
            .limit(12)
            .lean()
        : [];

    const catalogMatches = (catalogDocs as any[]).map((doc) => ({
      id: doc._id.toString(),
      name: doc.title || doc.name,
      domain: doc.domain || null,
      breachedDate: doc.breachedDate ? new Date(doc.breachedDate).toISOString() : null,
      recordsCount: typeof doc.recordsCount === 'number' ? doc.recordsCount : null,
      severity: doc.severity || 'Medium',
      dataClasses: Array.isArray(doc.dataClasses) ? doc.dataClasses : [],
    }));

    const provider = getDarkWebProvider();
    const [providerStatus, mentionsRes] = await Promise.all([
      provider.getCoverage(),
      provider.searchMentions(clean, { limit: 10 }),
    ]);

    return {
      target: maskedTarget,
      maskedTarget,
      targetType,
      queriedAt: new Date().toISOString(),
      providerStatus,
      dns: dnsResult,
      rdap: rdapResult,
      certificates,
      catalogMatches,
      mentions: mentionsRes.mentions,
      warnings,
    };
  }

  private async fetchDnsPosture(domain: string): Promise<OsintLookupResponse['dns']> {
    try {
      const dnsLookup = Promise.allSettled([
        dns.promises.resolve4(domain),
        dns.promises.resolve6(domain),
        dns.promises.resolveMx(domain),
        dns.promises.resolveNs(domain),
        dns.promises.resolveTxt(domain),
        dns.promises.resolveTxt(`_dmarc.${domain}`),
      ]);
      let timer: NodeJS.Timeout | undefined;
      const timeoutPromise = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 2000);
        if (typeof timer.unref === 'function') timer.unref();
      });
      const settled = await Promise.race([dnsLookup, timeoutPromise]);
      if (timer) clearTimeout(timer);
      if (!settled) return null;
      const [a, aaaa, mx, ns, spfTxt, dmarcTxt] = settled;

      const txtStrings =
        spfTxt.status === 'fulfilled' ? spfTxt.value.map((chunks) => chunks.join('')) : [];
      const dmarcStrings =
        dmarcTxt.status === 'fulfilled' ? dmarcTxt.value.map((chunks) => chunks.join('')) : [];

      return {
        aRecords: a.status === 'fulfilled' ? a.value.slice(0, 8) : [],
        aaaaRecords: aaaa.status === 'fulfilled' ? aaaa.value.slice(0, 8) : [],
        mxRecords:
          mx.status === 'fulfilled'
            ? mx.value.slice(0, 8).map((r) => ({ exchange: r.exchange, priority: r.priority }))
            : [],
        nsRecords: ns.status === 'fulfilled' ? ns.value.slice(0, 8) : [],
        hasSpf: txtStrings.some((t) => /v=spf1/i.test(t)),
        hasDmarc: dmarcStrings.some((t) => /v=DMARC1/i.test(t)),
      };
    } catch {
      return null;
    }
  }

  private async fetchRdap(
    url: string,
    warnings: string[]
  ): Promise<OsintLookupResponse['rdap']> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const resp = await fetch(url, {
          headers: { Accept: 'application/rdap+json, application/json', 'User-Agent': 'BreachRadar-OSINT/1.0' },
          signal: controller.signal,
        });
        if (!resp.ok) return null;
        const data = (await resp.json()) as any;
        const entities = Array.isArray(data?.entities) ? data.entities : [];
        let registrar: string | undefined;
        let organization: string | undefined;
        for (const ent of entities) {
          const roles: string[] = ent?.roles || [];
          const fn = ent?.vcardArray?.[1]?.find((x: any) => x?.[0] === 'fn')?.[3];
          if (roles.includes('registrar') && fn) registrar = String(fn);
          if ((roles.includes('registrant') || roles.includes('administrative')) && fn) {
            organization = maskSensitiveData(String(fn), 100).maskedText;
          }
        }
        return {
          registrar,
          organization,
          country: data?.country,
          cidr: data?.startAddress && data?.endAddress ? `${data.startAddress} - ${data.endAddress}` : undefined,
          name: data?.name || data?.ldhName,
          events: Array.isArray(data?.events)
            ? data.events.slice(0, 4).map((ev: any) => ({
                action: String(ev.eventAction || ''),
                date: String(ev.eventDate || ''),
              }))
            : [],
        };
      } finally {
        clearTimeout(timer);
      }
    } catch (err: any) {
      warnings.push(`RDAP lookup unavailable (${err?.message || 'timeout'})`);
      return null;
    }
  }

  private async fetchCrtShCerts(
    query: string,
    warnings: string[]
  ): Promise<OsintLookupResponse['certificates']> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const resp = await fetch(
          `https://crt.sh/?q=${encodeURIComponent(query)}&output=json`,
          {
            headers: { Accept: 'application/json', 'User-Agent': 'BreachRadar-OSINT/1.0' },
            signal: controller.signal,
          }
        );
        if (!resp.ok) return [];
        const rows = (await resp.json()) as any[];
        if (!Array.isArray(rows)) return [];
        const seen = new Set<string>();
        const certs: OsintLookupResponse['certificates'] = [];
        for (const r of rows) {
          const cn = String(r.common_name || r.name_value || '').split('\n')[0]?.trim();
          if (!cn || seen.has(cn)) continue;
          seen.add(cn);
          certs.push({
            commonName: cn,
            issuerName: String(r.issuer_name || 'Unknown CA').slice(0, 100),
            notBefore: String(r.not_before || ''),
            notAfter: String(r.not_after || ''),
          });
          if (certs.length >= 12) break;
        }
        return certs;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      warnings.push('Certificate Transparency (crt.sh) timed out or unreachable.');
      return [];
    }
  }
}

export const intelFindingService = new IntelFindingService();
