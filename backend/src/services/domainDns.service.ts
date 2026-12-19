import dns from 'dns';
import {
  DomainDnsPosture,
  DomainVerificationFailureType,
  DnsDkimAnalysis,
  DnsDkimSelectorMatch,
  DnsDmarcAnalysis,
  DmarcTagExplanation,
  DnsMxServer,
  DnsSpfAnalysis,
  DnsSpfLookupMechanism,
} from '@breachradar/shared';
import {
  COMMON_DKIM_SELECTORS,
  MAX_SPF_DNS_LOOKUPS,
  MAX_SPF_RECURSION_DEPTH,
  computeEmailSecurityGrade,
} from '../config/emailSecurityGrade.config';
import { AppError } from '../middleware/error.middleware';
import { logger } from '../utils/logger';

const DNS_TIMEOUT_MS = 6000;
const DNS_POSTURE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_DNS_POSTURE_CHECKS_PER_MIN = 120;

const DKIM_NOT_FOUND_CLARIFICATION =
  'Checking common selectors cannot rule out DKIM; your domain may use a custom selector that was not queried. Not finding a selector does not mean DKIM is absent.';

function isDnsAbsenceError(error: any): boolean {
  const code = error?.code;
  return code === 'ENODATA' || code === 'ENOTFOUND';
}

export class DomainDnsService {
  private readonly postureCache = new Map<string, { posture: DomainDnsPosture; expiresAt: number }>();
  private rateWindow = { count: 0, resetAt: 0 };

  /**
   * Clears the cached DNS posture entries (useful for tests or manual resets).
   */
  clearCache(): void {
    this.postureCache.clear();
  }

  /**
   * Resets internal live-DNS rate counter (useful for tests).
   */
  resetRateLimiter(): void {
    this.rateWindow = { count: 0, resetAt: 0 };
  }

  private enforceDnsRateLimit(): void {
    const now = Date.now();
    if (now >= this.rateWindow.resetAt) {
      this.rateWindow = { count: 0, resetAt: now + 60 * 1000 };
    }
    this.rateWindow.count += 1;
    if (this.rateWindow.count > MAX_DNS_POSTURE_CHECKS_PER_MIN) {
      throw new AppError(429, 'DNS posture lookup rate limit reached. Please wait a minute before scanning again.');
    }
  }

  /**
   * Helper that wraps any promise with a timeout using Promise.race.
   */
  private async withTimeout<T>(promise: Promise<T>, timeoutMs: number, operationName: string): Promise<T> {
    let timer: NodeJS.Timeout;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error(`DNS ${operationName} timed out after ${timeoutMs}ms`);
        (err as any).code = 'ETIMEDOUT';
        reject(err);
      }, timeoutMs);
    });

    try {
      return await Promise.race([promise, timeoutPromise]);
    } finally {
      clearTimeout(timer!);
    }
  }

  /**
   * Verifies domain ownership by inspecting DNS TXT records at _breachradar.<domain>.
   * Strictly uses DNS and NEVER initiates HTTP connections to user-supplied domains (prevents SSRF).
   */
  async verifyOwnership(
    domain: string,
    verificationToken: string
  ): Promise<{
    verified: boolean;
    reason?: string;
    failureType?: DomainVerificationFailureType;
    recordsFound?: string[];
  }> {
    const recordHost = `_breachradar.${domain}`;
    const expectedValue = `breachradar-verification=${verificationToken}`;

    try {
      const txtRecords = await this.withTimeout(
        dns.promises.resolveTxt(recordHost),
        DNS_TIMEOUT_MS,
        `TXT resolution for ${recordHost}`
      );

      const flatRecords = txtRecords.map((chunks) => chunks.join(''));

      const match = flatRecords.find((rec) => {
        const trimmed = rec.trim();
        return (
          trimmed.toLowerCase().startsWith('breachradar-verification=') &&
          trimmed.slice('breachradar-verification='.length) === verificationToken
        );
      });

      if (match) {
        logger.info(`[DomainDNS] Ownership successfully verified for domain: ${domain}`);
        return { verified: true };
      }

      logger.warn(`[DomainDNS] TXT record found at ${recordHost}, but did not match expected verification token.`);
      return {
        verified: false,
        failureType: 'wrong_value',
        reason: `Wrong value: TXT record at ${recordHost} did not contain the expected token "${expectedValue}".`,
        recordsFound: flatRecords,
      };
    } catch (error: any) {
      const code = error?.code;
      if (code === 'ENODATA' || code === 'ENOTFOUND') {
        return {
          verified: false,
          failureType: 'record_not_found',
          reason: `Record not found: No TXT record found at ${recordHost}. Ensure you added a TXT record with Host "${recordHost}" and Value "${expectedValue}".`,
        };
      }
      if (code === 'ETIMEDOUT') {
        return {
          verified: false,
          failureType: 'dns_timeout',
          reason: `DNS timeout: Lookup timed out while checking ${recordHost}. Verify that your nameservers are reachable.`,
        };
      }

      logger.warn(`[DomainDNS] DNS lookup error checking ${recordHost}: ${error.message}`);
      return {
        verified: false,
        failureType: 'dns_error',
        reason: `DNS resolution failed: ${error.message || 'Unknown DNS error'}.`,
      };
    }
  }

  /**
   * Evaluates the DNS email-security posture of a target domain:
   * 1. MX records (Mail Exchange servers with priorities)
   * 2. SPF records (Multiple record detection, recursive DNS-lookup count with loop/depth guard, policy explanation)
   * 3. DMARC records (p, sp, pct, rua, ruf, adkim, aspf tags explained in plain language)
   * 4. DKIM records (concise common selector checks with explicit non-exhaustive note)
   * 5. Transparent overall grade A-F (or "Could not be determined" if key lookups failed)
   *
   * Strictly DNS queries only (zero HTTP requests). Cached and rate-limited.
   */
  async getDnsPosture(domain: string, options?: { skipCache?: boolean }): Promise<DomainDnsPosture> {
    const normalizedDomain = domain.trim().toLowerCase();

    if (!options?.skipCache) {
      const cached = this.postureCache.get(normalizedDomain);
      if (cached && cached.expiresAt > Date.now()) {
        return {
          ...cached.posture,
          cached: true,
        };
      }
    }

    this.enforceDnsRateLimit();

    const [mxResult, spfResult, dmarcResult, dkimResult] = await Promise.all([
      this.checkMxRecords(normalizedDomain),
      this.checkSpfRecord(normalizedDomain),
      this.checkDmarcRecord(normalizedDomain),
      this.checkDkimSelectors(normalizedDomain),
    ]);

    const securityGrade = computeEmailSecurityGrade({
      mx: mxResult,
      spf: spfResult,
      dmarc: dmarcResult,
      dkim: dkimResult,
    });

    const posture: DomainDnsPosture = {
      mx: mxResult,
      spf: spfResult,
      dmarc: dmarcResult,
      dkim: dkimResult,
      securityGrade,
      lastCheckedAt: new Date().toISOString(),
      cached: false,
      disclaimer:
        'DNS email-security posture indicates email spoofing protections and service-level configuration, not employee account exposure.',
      source: 'Live DNS Records',
    };

    this.postureCache.set(normalizedDomain, {
      posture,
      expiresAt: Date.now() + DNS_POSTURE_CACHE_TTL_MS,
    });

    return posture;
  }

  /**
   * Checks MX records for the domain and lists mail servers with priorities.
   */
  private async checkMxRecords(domain: string): Promise<
    DomainDnsPosture['mx']
  > {
    try {
      const mxRecords = await this.withTimeout(
        dns.promises.resolveMx(domain),
        DNS_TIMEOUT_MS,
        `MX resolution for ${domain}`
      );

      if (!mxRecords || mxRecords.length === 0) {
        return {
          present: false,
          status: 'missing',
          lookupFailed: false,
          servers: [],
          records: [],
          details: 'No MX records found. This domain is not configured to receive incoming email directly.',
        };
      }

      const sorted: DnsMxServer[] = [...mxRecords]
        .sort((a, b) => a.priority - b.priority)
        .map((r) => ({ priority: r.priority, exchange: r.exchange }));

      const formatted = sorted.map((r) => `${r.priority} ${r.exchange}`);

      return {
        present: true,
        status: 'configured',
        lookupFailed: false,
        servers: sorted,
        records: formatted,
        details: `Configured with ${formatted.length} mail exchange server(s) ordered by priority.`,
      };
    } catch (error: any) {
      if (isDnsAbsenceError(error)) {
        return {
          present: false,
          status: 'missing',
          lookupFailed: false,
          servers: [],
          records: [],
          details: 'No MX records found. This domain is not configured to receive incoming email directly.',
        };
      }

      return {
        present: false,
        status: 'lookup_failed',
        lookupFailed: true,
        servers: [],
        records: [],
        details: `MX DNS lookup failed or timed out (${error?.code || error?.message || 'DNS error'}).`,
      };
    }
  }

  /**
   * Recursively counts DNS-lookup mechanisms in an SPF record (include, a, mx, ptr, exists, redirect)
   * with loop detection (ancestor set) and recursion depth cap.
   */
  private async countSpfDnsLookups(
    spfRecord: string,
    currentDomain: string,
    ancestors: Set<string>,
    depth: number,
    mechanisms: DnsSpfLookupMechanism[],
    resolutionBudget: { remaining: number }
  ): Promise<{ total: number; loopDetected: boolean; maxDepthReached: boolean }> {
    const tokens = spfRecord.trim().split(/\s+/).filter(Boolean);
    let total = 0;
    let loopDetected = false;
    let maxDepthReached = false;

    for (const rawToken of tokens) {
      const lower = rawToken.toLowerCase();
      if (lower === 'v=spf1') continue;

      // Handle redirect= modifier
      if (lower.startsWith('redirect=')) {
        const target = lower.slice('redirect='.length).trim();
        total += 1;
        mechanisms.push({ domain: currentDomain, mechanism: rawToken, lookups: 1 });

        if (target) {
          const childResult = await this.recurseSpfTarget(
            target,
            ancestors,
            depth,
            mechanisms,
            resolutionBudget
          );
          total += childResult.total;
          if (childResult.loopDetected) loopDetected = true;
          if (childResult.maxDepthReached) maxDepthReached = true;
        }
        continue;
      }

      // Strip qualifier (+, -, ~, ?)
      const body = /^[+\-~?]/.test(lower) ? lower.slice(1) : lower;

      if (body.startsWith('include:')) {
        const target = body.slice('include:'.length).trim();
        total += 1;
        mechanisms.push({ domain: currentDomain, mechanism: rawToken, lookups: 1 });

        if (target) {
          const childResult = await this.recurseSpfTarget(
            target,
            ancestors,
            depth,
            mechanisms,
            resolutionBudget
          );
          total += childResult.total;
          if (childResult.loopDetected) loopDetected = true;
          if (childResult.maxDepthReached) maxDepthReached = true;
        }
      } else if (
        body === 'a' ||
        body.startsWith('a:') ||
        body.startsWith('a/') ||
        body === 'mx' ||
        body.startsWith('mx:') ||
        body.startsWith('mx/') ||
        body === 'ptr' ||
        body.startsWith('ptr:') ||
        body.startsWith('exists:')
      ) {
        total += 1;
        mechanisms.push({ domain: currentDomain, mechanism: rawToken, lookups: 1 });
      }
    }

    return { total, loopDetected, maxDepthReached };
  }

  private async recurseSpfTarget(
    targetDomain: string,
    ancestors: Set<string>,
    depth: number,
    mechanisms: DnsSpfLookupMechanism[],
    resolutionBudget: { remaining: number }
  ): Promise<{ total: number; loopDetected: boolean; maxDepthReached: boolean }> {
    const cleanTarget = targetDomain.toLowerCase().replace(/\.$/, '');
    if (ancestors.has(cleanTarget)) {
      return { total: 0, loopDetected: true, maxDepthReached: false };
    }
    if (depth >= MAX_SPF_RECURSION_DEPTH || resolutionBudget.remaining <= 0) {
      return { total: 0, loopDetected: false, maxDepthReached: true };
    }

    resolutionBudget.remaining -= 1;

    try {
      const txtChunks = await this.withTimeout(
        dns.promises.resolveTxt(cleanTarget),
        DNS_TIMEOUT_MS,
        `SPF include lookup for ${cleanTarget}`
      );
      const flatRecords = txtChunks.map((chunks) => chunks.join(''));
      const nestedSpf = flatRecords.find((rec) => /^v=spf1(\s|$)/i.test(rec.trim()));
      if (!nestedSpf) {
        return { total: 0, loopDetected: false, maxDepthReached: false };
      }

      const nextAncestors = new Set(ancestors);
      nextAncestors.add(cleanTarget);

      return await this.countSpfDnsLookups(
        nestedSpf,
        cleanTarget,
        nextAncestors,
        depth + 1,
        mechanisms,
        resolutionBudget
      );
    } catch {
      // Nested lookup error should not hide the parent SPF record
      return { total: 0, loopDetected: false, maxDepthReached: false };
    }
  }

  /**
   * Checks SPF records at the apex domain, including multiple-SPF detection and lookup count checks.
   */
  private async checkSpfRecord(domain: string): Promise<DnsSpfAnalysis> {
    try {
      const txtChunks = await this.withTimeout(
        dns.promises.resolveTxt(domain),
        DNS_TIMEOUT_MS,
        `SPF TXT resolution for ${domain}`
      );

      const flatRecords = txtChunks.map((chunks) => chunks.join(''));
      const spfRecords = flatRecords.filter((rec) => /^v=spf1(\s|$)/i.test(rec.trim()));

      if (spfRecords.length === 0) {
        return {
          present: false,
          status: 'missing',
          lookupFailed: false,
          recordsFoundCount: 0,
          multipleRecords: false,
          strength: 'None',
          details:
            'No SPF record found. Email receivers cannot verify which mail servers are authorized to send email on behalf of this domain.',
        };
      }

      const primaryRecord = spfRecords[0].trim();
      const multipleRecords = spfRecords.length > 1;

      // Determine terminal all mechanism or redirect
      const tokens = primaryRecord.toLowerCase().split(/\s+/).filter(Boolean);
      let policyMechanism: DnsSpfAnalysis['policyMechanism'] = 'none';
      let strength = 'Incomplete';
      let policyExplanation =
        'SPF record does not specify an explicit terminal all mechanism; servers fall back to Neutral for unlisted senders.';

      const allToken = tokens.find((t) => /^[+\-~?]?all$/.test(t));
      const hasRedirect = tokens.some((t) => t.startsWith('redirect='));

      if (allToken === '-all') {
        policyMechanism = '-all';
        strength = 'Strict (-all)';
        policyExplanation =
          'HardFail (-all): Unauthorized senders explicitly fail SPF checks and are instructed to be rejected.';
      } else if (allToken === '~all') {
        policyMechanism = '~all';
        strength = 'SoftFail (~all)';
        policyExplanation =
          'SoftFail (~all): Unauthorized senders fail SPF softly and are accepted as suspicious or marked as spam.';
      } else if (allToken === '?all') {
        policyMechanism = '?all';
        strength = 'Neutral (?all)';
        policyExplanation =
          'Neutral (?all): Domain makes no assertion about unlisted senders, offering no spoofing protection.';
      } else if (allToken === '+all' || allToken === 'all') {
        policyMechanism = '+all';
        strength = 'Permissive (+all)';
        policyExplanation =
          'Permissive (+all): Insecure policy that authorizes every host on the internet to send email as this domain.';
      } else if (hasRedirect) {
        policyMechanism = 'redirect';
        strength = 'Redirect';
        policyExplanation =
          'Redirect modifier: Delegates SPF policy evaluation completely to the target domain.';
      }

      // Count recursive DNS lookups (include, a, mx, ptr, exists, redirect)
      const mechanisms: DnsSpfLookupMechanism[] = [];
      const lookupEvaluation = await this.countSpfDnsLookups(
        primaryRecord,
        domain,
        new Set([domain.toLowerCase()]),
        0,
        mechanisms,
        { remaining: 30 }
      );

      const lookupCount = lookupEvaluation.total;
      const exceedsLookupLimit = lookupCount > MAX_SPF_DNS_LOOKUPS;

      let status: DnsSpfAnalysis['status'] = 'valid';
      const detailParts: string[] = [policyExplanation];

      if (multipleRecords) {
        status = 'error';
        strength = 'Error (Multiple SPF Records)';
        detailParts.unshift(
          `ERROR: ${spfRecords.length} SPF records detected. RFC 7208 prohibits more than one v=spf1 record on a domain; receivers treat this as a PermError.`
        );
      } else if (policyMechanism === '+all') {
        status = 'error';
      } else if (lookupEvaluation.loopDetected) {
        status = 'warning';
        detailParts.push(
          'WARNING: A recursive SPF include/redirect loop was detected, which triggers an SPF PermError.'
        );
      } else if (exceedsLookupLimit) {
        status = 'warning';
        detailParts.push(
          `WARNING: SPF triggers ${lookupCount} DNS lookups, exceeding the RFC 7208 limit of ${MAX_SPF_DNS_LOOKUPS} lookups.`
        );
      } else if (policyMechanism === '~all' || policyMechanism === '?all' || policyMechanism === 'none') {
        status = 'warning';
      }

      return {
        present: true,
        status,
        lookupFailed: false,
        record: primaryRecord,
        records: spfRecords.map((r) => r.trim()),
        recordsFoundCount: spfRecords.length,
        multipleRecords,
        policyMechanism,
        policyExplanation,
        lookupCount,
        exceedsLookupLimit,
        loopDetected: lookupEvaluation.loopDetected,
        maxDepthReached: lookupEvaluation.maxDepthReached,
        lookupMechanisms: mechanisms,
        strength,
        details: detailParts.join(' '),
      };
    } catch (error: any) {
      if (isDnsAbsenceError(error)) {
        return {
          present: false,
          status: 'missing',
          lookupFailed: false,
          recordsFoundCount: 0,
          multipleRecords: false,
          strength: 'None',
          details:
            'No SPF record found. Email receivers cannot verify which mail servers are authorized to send email on behalf of this domain.',
        };
      }

      return {
        present: false,
        status: 'lookup_failed',
        lookupFailed: true,
        strength: 'Lookup Failed',
        details: `SPF DNS lookup failed or timed out (${error?.code || error?.message || 'DNS error'}).`,
      };
    }
  }

  /**
   * Checks DMARC record at _dmarc.<domain> and parses p, sp, pct, rua, ruf, adkim, aspf tags.
   */
  private async checkDmarcRecord(domain: string): Promise<DnsDmarcAnalysis> {
    const dmarcHost = `_dmarc.${domain}`;
    try {
      const txtChunks = await this.withTimeout(
        dns.promises.resolveTxt(dmarcHost),
        DNS_TIMEOUT_MS,
        `DMARC TXT resolution for ${dmarcHost}`
      );

      const flatRecords = txtChunks.map((chunks) => chunks.join(''));
      const dmarcRecords = flatRecords.filter((rec) => /^v=DMARC1(\s*;|$)/i.test(rec.trim()));

      if (dmarcRecords.length === 0) {
        return {
          present: false,
          status: 'missing',
          lookupFailed: false,
          policy: 'absent',
          strength: 'None',
          details:
            'No DMARC record found at _dmarc. Recipient mail servers have no policy instructions for emails failing SPF or DKIM.',
        };
      }

      const multipleRecords = dmarcRecords.length > 1;
      const trimmed = dmarcRecords[0].trim();

      // Parse semicolon-separated DMARC key=value tags
      const tagMap = new Map<string, string>();
      for (const segment of trimmed.split(';')) {
        const eqIdx = segment.indexOf('=');
        if (eqIdx === -1) continue;
        const key = segment.slice(0, eqIdx).trim().toLowerCase();
        const val = segment.slice(eqIdx + 1).trim();
        if (key && !tagMap.has(key)) {
          tagMap.set(key, val);
        }
      }

      const rawP = (tagMap.get('p') || '').toLowerCase();
      const policy = rawP === 'reject' || rawP === 'quarantine' || rawP === 'none' ? rawP : 'none';

      const rawSp = (tagMap.get('sp') || '').toLowerCase();
      const subdomainPolicy =
        rawSp === 'reject' || rawSp === 'quarantine' || rawSp === 'none' ? rawSp : undefined;

      let pct = 100;
      const rawPct = tagMap.get('pct');
      if (rawPct !== undefined && /^\d+$/.test(rawPct)) {
        const parsedPct = parseInt(rawPct, 10);
        if (parsedPct >= 0 && parsedPct <= 100) {
          pct = parsedPct;
        }
      }

      const parseUriList = (raw?: string): string[] =>
        raw
          ? raw
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [];

      const rua = parseUriList(tagMap.get('rua'));
      const ruf = parseUriList(tagMap.get('ruf'));

      const rawAdkim = (tagMap.get('adkim') || '').toLowerCase();
      const adkim = rawAdkim === 's' ? 's' : rawAdkim === 'r' ? 'r' : undefined;

      const rawAspf = (tagMap.get('aspf') || '').toLowerCase();
      const aspf = rawAspf === 's' ? 's' : rawAspf === 'r' ? 'r' : undefined;

      const parsedTags: DmarcTagExplanation[] = [
        {
          tag: 'p',
          value: rawP || 'missing (defaults to none)',
          label: 'Domain Policy (p)',
          status: policy === 'reject' || policy === 'quarantine' ? 'good' : 'warning',
          explanation:
            policy === 'reject'
              ? 'Instructs receiving servers to reject emails failing DMARC checks.'
              : policy === 'quarantine'
              ? 'Instructs receiving servers to place failing emails into spam/quarantine.'
              : rawP
              ? 'Monitoring only: failing emails are delivered normally while reports are collected.'
              : 'Missing required p= tag; mail servers fall back to monitoring only.',
        },
        {
          tag: 'sp',
          value: subdomainPolicy || `inherited (${policy})`,
          label: 'Subdomain Policy (sp)',
          status: subdomainPolicy
            ? subdomainPolicy === 'reject' || subdomainPolicy === 'quarantine'
              ? 'good'
              : 'warning'
            : 'neutral',
          explanation: subdomainPolicy
            ? subdomainPolicy === 'reject'
              ? 'Explicitly rejects failing emails sent from subdomains.'
              : subdomainPolicy === 'quarantine'
              ? 'Explicitly quarantines failing emails sent from subdomains.'
              : 'Monitors subdomain traffic without enforcement.'
            : `Not explicitly specified; subdomains inherit the main policy (p=${policy}).`,
        },
        {
          tag: 'pct',
          value: `${pct}%`,
          label: 'Enforcement Percentage (pct)',
          status: pct === 100 ? 'good' : 'warning',
          explanation:
            rawPct !== undefined && !/^\d+$/.test(rawPct)
              ? `Invalid pct value "${rawPct}"; defaults to 100%.`
              : pct === 100
              ? 'Policy applies to 100% of failing messages.'
              : `Policy applies to only ${pct}% of failing messages (gradual rollout).`,
        },
        {
          tag: 'rua',
          value: rua.length > 0 ? rua.join(', ') : 'Not configured',
          label: 'Aggregate Reports (rua)',
          status: rua.length > 0 ? 'good' : 'missing',
          explanation:
            rua.length > 0
              ? `Daily XML summary reports are sent to: ${rua.join(', ')}.`
              : 'No aggregate reporting URI configured; owners will not receive daily DMARC summaries.',
        },
        {
          tag: 'ruf',
          value: ruf.length > 0 ? ruf.join(', ') : 'Not configured',
          label: 'Forensic Reports (ruf)',
          status: ruf.length > 0 ? 'good' : 'neutral',
          explanation:
            ruf.length > 0
              ? `Failure forensic reports are sent to: ${ruf.join(', ')}.`
              : 'Not configured (many providers omit ruf due to privacy overhead).',
        },
        {
          tag: 'adkim',
          value: adkim === 's' ? 's (Strict)' : 'r (Relaxed)',
          label: 'DKIM Alignment (adkim)',
          status: adkim === 's' ? 'good' : 'neutral',
          explanation:
            adkim === 's'
              ? 'Strict alignment: DKIM signing domain must exactly match the From header domain.'
              : adkim === 'r'
              ? 'Relaxed alignment: DKIM signing domain may match an organizational subdomain.'
              : 'Not specified (defaults to Relaxed alignment).',
        },
        {
          tag: 'aspf',
          value: aspf === 's' ? 's (Strict)' : 'r (Relaxed)',
          label: 'SPF Alignment (aspf)',
          status: aspf === 's' ? 'good' : 'neutral',
          explanation:
            aspf === 's'
              ? 'Strict alignment: Envelope MAIL FROM domain must exactly match the From header domain.'
              : aspf === 'r'
              ? 'Relaxed alignment: Envelope MAIL FROM domain may match an organizational subdomain.'
              : 'Not specified (defaults to Relaxed alignment).',
        },
      ];

      let strength = 'Monitoring Only';
      let status: DnsDmarcAnalysis['status'] = 'monitoring';
      let details =
        'DMARC is set to monitoring mode (p=none). No enforcement is applied to unauthorized messages; telemetry is collected only.';

      if (policy === 'reject') {
        strength = 'Enforcing (Reject)';
        status = 'enforcing';
        details =
          'Strongest DMARC protection (p=reject). Unauthorized messages failing SPF/DKIM are rejected by recipient servers.';
      } else if (policy === 'quarantine') {
        strength = 'Enforcing (Quarantine)';
        status = 'enforcing';
        details =
          'Moderate DMARC protection (p=quarantine). Unauthorized messages failing SPF/DKIM are routed to spam/junk folders.';
      }

      if (multipleRecords) {
        status = 'error';
        details = `ERROR: Multiple DMARC records (${dmarcRecords.length}) found at _dmarc. RFC 7489 requires a single record. ${details}`;
      }

      return {
        present: true,
        status,
        lookupFailed: false,
        multipleRecords,
        record: trimmed,
        policy,
        subdomainPolicy,
        pct,
        rua,
        ruf,
        adkim: adkim || 'r',
        aspf: aspf || 'r',
        parsedTags,
        strength,
        details,
      };
    } catch (error: any) {
      if (isDnsAbsenceError(error)) {
        return {
          present: false,
          status: 'missing',
          lookupFailed: false,
          policy: 'absent',
          strength: 'None',
          details:
            'No DMARC record found at _dmarc. Recipient mail servers have no policy instructions for emails failing SPF or DKIM.',
        };
      }

      return {
        present: false,
        status: 'lookup_failed',
        lookupFailed: true,
        policy: 'unknown',
        strength: 'Lookup Failed',
        details: `DMARC DNS lookup failed or timed out (${error?.code || error?.message || 'DNS error'}).`,
      };
    }
  }

  /**
   * Probes a concise list of common DKIM selectors at `<selector>._domainkey.<domain>`.
   * Explicitly clarifies that failing to locate a common selector does NOT prove DKIM is absent.
   */
  private async checkDkimSelectors(domain: string): Promise<DnsDkimAnalysis> {
    const checkedSelectors = [...COMMON_DKIM_SELECTORS];
    const foundSelectors: DnsDkimSelectorMatch[] = [];
    let absenceOrEmptyCount = 0;
    let errorCount = 0;

    await Promise.all(
      checkedSelectors.map(async (selector) => {
        const dkimHost = `${selector}._domainkey.${domain}`;
        try {
          const txtChunks = await this.withTimeout(
            dns.promises.resolveTxt(dkimHost),
            DNS_TIMEOUT_MS,
            `DKIM lookup for ${dkimHost}`
          );
          const flatRecords = txtChunks.map((chunks) => chunks.join('').trim());
          const dkimRecord = flatRecords.find(
            (rec) => !/^v=spf1\b/i.test(rec) && (/\bv=DKIM1\b/i.test(rec) || /\bp=/i.test(rec))
          );

          if (dkimRecord) {
            const isRevoked = /(?:^|[;\s])p=\s*(?:;|$)/i.test(dkimRecord);
            foundSelectors.push({
              selector,
              record: dkimRecord,
              revoked: isRevoked,
            });
          } else {
            absenceOrEmptyCount += 1;
          }
        } catch (error: any) {
          if (isDnsAbsenceError(error)) {
            absenceOrEmptyCount += 1;
          } else {
            errorCount += 1;
          }
        }
      })
    );

    if (foundSelectors.length > 0) {
      foundSelectors.sort((a, b) => a.selector.localeCompare(b.selector));
      return {
        status: 'found',
        checkedSelectors,
        foundSelectors,
        note: DKIM_NOT_FOUND_CLARIFICATION,
        details: `Found ${foundSelectors.length} DKIM key(s) among common selectors (${foundSelectors.map((s) => s.selector).join(', ')}).`,
      };
    }

    if (errorCount === checkedSelectors.length && absenceOrEmptyCount === 0) {
      return {
        status: 'lookup_failed',
        checkedSelectors,
        foundSelectors: [],
        note: DKIM_NOT_FOUND_CLARIFICATION,
        details: 'DKIM selector DNS queries failed or timed out.',
      };
    }

    return {
      status: 'none_found',
      checkedSelectors,
      foundSelectors: [],
      note: DKIM_NOT_FOUND_CLARIFICATION,
      details: `No DKIM public keys were found at the ${checkedSelectors.length} common selectors checked (${checkedSelectors.join(', ')}). ${DKIM_NOT_FOUND_CLARIFICATION}`,
    };
  }
}

export const domainDnsService = new DomainDnsService();
