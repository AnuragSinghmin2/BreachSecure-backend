import {
  AlertSeverityLevel,
  DarkWebCoverageResult,
  DarkWebMention,
  DarkWebMentionsResult,
  WatchlistType,
} from '@breachradar/shared';
import { env } from '../config/env';
import { BreachCatalog } from '../models/BreachCatalog';
import { maskWatchlistValue } from '../utils/encryption';
import { maskSensitiveData } from '../utils/masking';
import { logger } from '../utils/logger';
import {
  DarkWebProvider,
  DarkWebSearchOptions,
  ThreatIntelFindingCandidate,
} from './DarkWebProvider';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getUserAgent(): string {
  return (
    env.BREACH_INTEL_USER_AGENT ||
    'BreachRadar-ThreatIntel/1.0 (+https://breachradar.io; contact=security@breachradar.io)'
  );
}

/**
 * Legitimate public-source OSINT, paste-monitoring (HIBP Pastes when key provided / public psbdmp),
 * Certificate Transparency (crt.sh), and BreachCatalog brand/keyword monitoring provider.
 * Never scrapes illegal marketplaces or fabricates synthetic results; always masks credentials/PII.
 */
export class PublicOsintThreatProvider implements DarkWebProvider {
  readonly name = 'PublicOsintAndPasteMonitor';
  readonly isConfigured = true;

  private readonly REQUEST_TIMEOUT_MS = 5000;

  async getCoverage(): Promise<DarkWebCoverageResult> {
    const sourcesMonitored = [
      'BreachCatalog Keyword & Brand Index',
      'Certificate Transparency Logs (crt.sh)',
      'Public Paste Search Index (psbdmp)',
    ];
    if (env.HIBP_API_KEY) {
      sourcesMonitored.push('Have I Been Pwned Pastes API v3');
    }

    return {
      status: 'active',
      supported: true,
      providerName: this.name,
      sourcesMonitored,
      message: env.HIBP_API_KEY
        ? 'Monitoring active via HIBP Pastes API v3, public paste search, Certificate Transparency (crt.sh), and BreachCatalog brand correlation. Underground darknet forums require a commercial partner.'
        : 'Monitoring active via legitimate public OSINT sources (Certificate Transparency crt.sh, public paste search, and BreachCatalog keyword/brand matching). Underground darknet forums require a commercial partner.',
    };
  }

  async searchMentions(
    query: string,
    options?: DarkWebSearchOptions
  ): Promise<DarkWebMentionsResult> {
    const clean = (query || '').trim();
    if (!clean) {
      return {
        status: 'available',
        supported: true,
        mentions: [],
        total: 0,
        message: 'Provide a domain, brand keyword, or email to search public OSINT and paste feeds.',
        providerName: this.name,
      };
    }

    const type: WatchlistType = clean.includes('@')
      ? 'email'
      : clean.includes('.') && !/\s/.test(clean)
      ? 'domain'
      : 'keyword';

    const candidates = await this.searchForWatchlistTarget(type, clean, options);
    const mentions: DarkWebMention[] = candidates.map((c, idx) => ({
      id: `${c.source}-${idx}-${c.externalKey}`,
      source: c.sourceLabel,
      title: c.title,
      date: c.detectedAt.toISOString(),
      summary: c.snippet,
      severity: c.severity,
      matchedQuery: type === 'email' ? maskWatchlistValue('email', clean) : clean,
    }));

    return {
      status: 'available',
      supported: true,
      mentions,
      total: mentions.length,
      message:
        mentions.length > 0
          ? `Found ${mentions.length} masked public intelligence finding(s) for "${type === 'email' ? maskWatchlistValue('email', clean) : clean}".`
          : 'No public paste or brand exposure mentions matched in configured sources.',
      providerName: this.name,
    };
  }

  async searchForWatchlistTarget(
    targetType: WatchlistType,
    targetValue: string,
    options?: DarkWebSearchOptions
  ): Promise<ThreatIntelFindingCandidate[]> {
    const clean = (targetValue || '').trim();
    if (!clean) return [];

    const limit = Math.max(1, Math.min(25, options?.limit || 10));
    const maskedQuery =
      targetType === 'email'
        ? maskWatchlistValue('email', clean)
        : targetType === 'ip'
        ? maskWatchlistValue('ip', clean)
        : clean;

    const tasks: Array<Promise<ThreatIntelFindingCandidate[]>> = [
      this.searchBreachCatalog(targetType, clean, maskedQuery, limit),
      this.searchPublicPastes(clean, maskedQuery, Math.min(limit, 5)),
    ];

    if (targetType === 'domain' || targetType === 'keyword') {
      tasks.push(this.searchCertificateTransparency(targetType, clean, maskedQuery, Math.min(limit, 8)));
    }

    if (targetType === 'email' && env.HIBP_API_KEY) {
      tasks.push(this.searchHibpPastes(clean, maskedQuery, Math.min(limit, 8)));
    }

    const settled = await Promise.allSettled(tasks);
    const results: ThreatIntelFindingCandidate[] = [];
    for (const entry of settled) {
      if (entry.status === 'fulfilled') {
        results.push(...entry.value);
      }
    }

    return results.slice(0, limit);
  }

  async searchBreachCatalog(
    targetType: WatchlistType,
    rawQuery: string,
    maskedQuery: string,
    limit: number
  ): Promise<ThreatIntelFindingCandidate[]> {
    try {
      const normalized = rawQuery.toLowerCase();
      const term =
        targetType === 'email' && normalized.includes('@')
          ? normalized.split('@')[1] || normalized
          : normalized;
      if (term.length < 3) return [];

      const safeRegex = new RegExp(escapeRegex(term), 'i');
      const docs = await BreachCatalog.find({
        isRetired: { $ne: true },
        isFabricated: { $ne: true },
        isSpamList: { $ne: true },
        $or: [{ name: safeRegex }, { title: safeRegex }, { domain: safeRegex }, { description: safeRegex }],
      })
        .sort({ breachedDate: -1 })
        .limit(limit)
        .lean();

      return (docs as any[]).map((doc) => {
        const classes = Array.isArray(doc.dataClasses) ? doc.dataClasses.join(', ') : '';
        const rawSnippet = `${doc.title || doc.name} (${doc.domain || 'domain unreported'}) — ${
          doc.description || 'Indexed breach catalog record matching monitored target.'
        }${classes ? ` Data classes: ${classes}.` : ''}`;
        const masked = maskSensitiveData(rawSnippet, 360);
        const severity: AlertSeverityLevel =
          doc.severity === 'Critical' || doc.severity === 'High' || doc.severity === 'Medium'
            ? doc.severity
            : 'Medium';

        return {
          externalKey: `catalog:${doc._id?.toString() || doc.name}`,
          source: 'breach_catalog',
          sourceLabel: 'BreachRadar Catalog',
          category: targetType === 'keyword' ? 'brand_keyword' : 'osint',
          type: targetType === 'keyword' ? 'keyword_match' : 'breach_catalog_match',
          title: `Catalog Match: ${doc.title || doc.name}`,
          matchedQuery: maskedQuery,
          severity,
          snippet: masked.maskedText,
          referenceUrl: doc.reference && /^https:\/\//i.test(doc.reference) ? doc.reference : undefined,
          detectedAt: doc.breachedDate ? new Date(doc.breachedDate) : new Date(),
        };
      });
    } catch (err: any) {
      logger.warn(`[PublicOsintProvider] Catalog correlation failed: ${err?.message || err}`);
      return [];
    }
  }

  async searchPublicPastes(
    rawQuery: string,
    maskedQuery: string,
    limit: number
  ): Promise<ThreatIntelFindingCandidate[]> {
    // Only query psbdmp public paste index for terms >= 4 chars
    const term = rawQuery.trim().toLowerCase();
    if (term.length < 4) return [];

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.REQUEST_TIMEOUT_MS);
      try {
        const resp = await fetch(`https://psbdmp.ws/api/v3/search/${encodeURIComponent(term)}`, {
          headers: {
            'User-Agent': getUserAgent(),
            Accept: 'application/json',
          },
          signal: controller.signal,
        });
        if (!resp.ok) {
          logger.debug(`[PublicOsintProvider] psbdmp returned HTTP ${resp.status}`);
          return [];
        }
        const json = (await resp.json()) as any;
        const rows = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
        const out: ThreatIntelFindingCandidate[] = [];

        for (const item of rows.slice(0, limit)) {
          const id = String(item.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
          if (!id) continue;
          const rawText = String(item.text || item.title || item.tags || `Public paste ID ${id} matched query.`);
          const masked = maskSensitiveData(rawText, 320);
          const hasSecrets = masked.redactedTypes.includes('credential_password') ||
            masked.redactedTypes.includes('secret_field') ||
            masked.redactedTypes.includes('api_token') ||
            masked.redactedTypes.includes('jwt_token');

          out.push({
            externalKey: `psbdmp:${id}`,
            source: 'public_paste',
            sourceLabel: 'Public Paste Index (psbdmp)',
            category: 'paste',
            type: 'paste_mention',
            title: `Public Paste Match (${id})`,
            matchedQuery: maskedQuery,
            severity: hasSecrets ? 'High' : 'Medium',
            snippet: masked.maskedText || `Paste ${id} matched monitored target (content redacted).`,
            referenceUrl: `https://pastebin.com/${id}`,
            detectedAt: item.time ? new Date(item.time) : new Date(),
          });
        }
        return out;
      } finally {
        clearTimeout(timer);
      }
    } catch (err: any) {
      logger.debug(`[PublicOsintProvider] Public paste search skipped/offline: ${err?.message || err}`);
      return [];
    }
  }

  async searchHibpPastes(
    rawEmail: string,
    maskedEmail: string,
    limit: number
  ): Promise<ThreatIntelFindingCandidate[]> {
    if (!env.HIBP_API_KEY) return [];

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.REQUEST_TIMEOUT_MS);
      try {
        const resp = await fetch(
          `https://haveibeenpwned.com/api/v3/pasteaccount/${encodeURIComponent(rawEmail.trim().toLowerCase())}`,
          {
            headers: {
              'hibp-api-key': env.HIBP_API_KEY,
              'User-Agent': getUserAgent(),
              Accept: 'application/json',
            },
            signal: controller.signal,
          }
        );
        if (resp.status === 404) return [];
        if (!resp.ok) {
          logger.warn(`[PublicOsintProvider] HIBP Pastes returned HTTP ${resp.status}`);
          return [];
        }
        const rows = (await resp.json()) as any[];
        if (!Array.isArray(rows)) return [];

        return rows.slice(0, limit).map((paste) => {
          const pasteId = String(paste.Id || paste.id || 'unknown');
          const pasteSource = String(paste.Source || paste.source || 'Paste');
          const title = String(paste.Title || paste.title || `${pasteSource} paste (${pasteId})`);
          const emailCount = Number(paste.EmailCount || 0);
          const rawSnippet = `${pasteSource} entry "${title}" affecting ${emailCount || 'multiple'} email account(s) for ${rawEmail}.`;
          const masked = maskSensitiveData(rawSnippet, 320);

          return {
            externalKey: `hibp_paste:${pasteSource}:${pasteId}`,
            source: 'hibp_pastes',
            sourceLabel: 'Have I Been Pwned Pastes',
            category: 'paste',
            type: 'paste_mention',
            title: `HIBP Paste: ${title}`,
            matchedQuery: maskedEmail,
            severity: emailCount > 100 ? 'High' : 'Medium',
            snippet: masked.maskedText,
            referenceUrl:
              pasteSource.toLowerCase() === 'pastebin' && /^[a-zA-Z0-9]+$/.test(pasteId)
                ? `https://pastebin.com/${pasteId}`
                : undefined,
            detectedAt: paste.Date ? new Date(paste.Date) : new Date(),
          };
        });
      } finally {
        clearTimeout(timer);
      }
    } catch (err: any) {
      logger.warn(`[PublicOsintProvider] HIBP Pastes lookup error: ${err?.message || err}`);
      return [];
    }
  }

  async searchCertificateTransparency(
    targetType: WatchlistType,
    rawQuery: string,
    maskedQuery: string,
    limit: number
  ): Promise<ThreatIntelFindingCandidate[]> {
    const clean = rawQuery.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0] || '';
    if (clean.length < 3 || /\s/.test(clean)) return [];

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.REQUEST_TIMEOUT_MS);
      const qParam = targetType === 'domain' ? `%.${clean}` : clean;

      try {
        const resp = await fetch(
          `https://crt.sh/?q=${encodeURIComponent(qParam)}&output=json`,
          {
            headers: {
              'User-Agent': getUserAgent(),
              Accept: 'application/json',
            },
            signal: controller.signal,
          }
        );
        if (!resp.ok) {
          logger.debug(`[PublicOsintProvider] crt.sh returned HTTP ${resp.status}`);
          return [];
        }
        const rows = (await resp.json()) as any[];
        if (!Array.isArray(rows)) return [];

        const seenNames = new Set<string>();
        const findings: ThreatIntelFindingCandidate[] = [];

        for (const row of rows) {
          const cn = String(row.common_name || row.name_value || '').split('\n')[0]?.trim().toLowerCase();
          if (!cn || seenNames.has(cn)) continue;
          seenNames.add(cn);

          // Flag lookalike/suspicious certs on keyword watch or new subdomains on domain watch
          const isExactOrSubdomain = cn === clean || cn.endsWith(`.${clean}`);
          const isLookalike = targetType === 'keyword' && !isExactOrSubdomain;
          const rawSnippet = `TLS Certificate observed in Certificate Transparency logs for "${cn}" (Issuer: ${
            row.issuer_name ? String(row.issuer_name).slice(0, 80) : 'CA'
          }).`;
          const masked = maskSensitiveData(rawSnippet, 320);

          findings.push({
            externalKey: `crtsh:${cn}:${row.id || row.serial_number || ''}`,
            source: 'crt_sh',
            sourceLabel: 'Certificate Transparency (crt.sh)',
            category: targetType === 'keyword' ? 'brand_keyword' : 'osint',
            type: isLookalike ? 'lookalike_cert' : 'infra_exposure',
            title: isLookalike ? `Lookalike Certificate: ${cn}` : `CT Log Subdomain: ${cn}`,
            matchedQuery: maskedQuery,
            severity: isLookalike ? 'Medium' : 'Low',
            snippet: masked.maskedText,
            referenceUrl: row.id ? `https://crt.sh/?id=${encodeURIComponent(String(row.id))}` : undefined,
            detectedAt: row.not_before ? new Date(row.not_before) : new Date(),
          });

          if (findings.length >= limit) break;
        }
        return findings;
      } finally {
        clearTimeout(timer);
      }
    } catch (err: any) {
      logger.debug(`[PublicOsintProvider] crt.sh lookup skipped/offline: ${err?.message || err}`);
      return [];
    }
  }
}
