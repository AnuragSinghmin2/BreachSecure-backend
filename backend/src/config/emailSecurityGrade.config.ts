import {
  DnsDkimAnalysis,
  DnsDmarcAnalysis,
  DnsSpfAnalysis,
  EmailSecurityGrade,
  EmailSecurityGradeFactor,
  EmailSecurityGradeResult,
} from '@breachradar/shared';

/**
 * Common DKIM selector names queried at `<selector>._domainkey.<domain>`.
 * Only a concise, high-signal set is queried to keep DNS traffic bounded.
 */
export const COMMON_DKIM_SELECTORS = [
  'default',
  'google',
  'selector1',
  'selector2',
  'k1',
  's1',
  'mail',
] as const;

export const MAX_SPF_DNS_LOOKUPS = 10;
export const MAX_SPF_RECURSION_DEPTH = 10;

/**
 * Transparent configuration for the Domain Email-Security Grade (A to F).
 * Every factor weight, penalty, and threshold is explicitly defined here.
 */
export const EMAIL_SECURITY_GRADE_CONFIG = {
  maxScore: 100,
  weights: {
    mxConfigured: 10,
    spf: {
      hardFail: 40, // -all
      softFail: 28, // ~all
      redirect: 25, // redirect= without explicit -all/~all
      neutral: 10, // ?all
      permissive: 0, // +all (critical misconfiguration)
      none: 5, // SPF present without explicit all mechanism
      missing: 0,
      multipleRecords: 0,
      lookupPenaltyAboveLimit: -15, // applied when DNS lookup count > 10 or loop detected
    },
    dmarc: {
      reject: 45, // p=reject
      quarantine: 35, // p=quarantine
      none: 15, // p=none (monitoring only)
      missing: 0,
      partialPctPenalty: -10, // applied when enforcing policy has pct < 100
      multipleRecordsPenalty: -10, // applied if multiple DMARC records found
    },
    dkim: {
      commonSelectorFound: 5, // bonus when an active selector is discovered
      commonSelectorNotFound: 0, // zero penalty because custom selectors cannot be enumerated
    },
  },
  thresholds: {
    A: 85,
    B: 70,
    C: 55,
    D: 40,
    F: 0,
  },
} as const;

interface GradeEvaluationInput {
  mx: {
    present: boolean;
    lookupFailed?: boolean;
  };
  spf: DnsSpfAnalysis;
  dmarc: DnsDmarcAnalysis;
  dkim?: DnsDkimAnalysis;
}

/**
 * Computes the overall email-security grade (A-F) or "Could not be determined"
 * using the transparent formula in `EMAIL_SECURITY_GRADE_CONFIG`.
 */
export function computeEmailSecurityGrade(input: GradeEvaluationInput): EmailSecurityGradeResult {
  const { mx, spf, dmarc, dkim } = input;
  const factors: EmailSecurityGradeFactor[] = [];

  // Key DNS lookups: MX, SPF, and DMARC. If any key lookup failed (e.g. DNS timeout/error),
  // never assign a good or passing grade — explicitly report "Could not be determined".
  const failedChecks: string[] = [];
  if (mx.lookupFailed) failedChecks.push('MX');
  if (spf.lookupFailed) failedChecks.push('SPF');
  if (dmarc.lookupFailed) failedChecks.push('DMARC');

  if (failedChecks.length > 0) {
    if (mx.lookupFailed) {
      factors.push({
        category: 'MX',
        label: 'MX Lookup Failed',
        impact: 0,
        status: 'warning',
        detail: 'DNS query for MX records failed or timed out.',
      });
    }
    if (spf.lookupFailed) {
      factors.push({
        category: 'SPF',
        label: 'SPF Lookup Failed',
        impact: 0,
        status: 'warning',
        detail: 'DNS query for SPF TXT records failed or timed out.',
      });
    }
    if (dmarc.lookupFailed) {
      factors.push({
        category: 'DMARC',
        label: 'DMARC Lookup Failed',
        impact: 0,
        status: 'warning',
        detail: 'DNS query for _dmarc TXT record failed or timed out.',
      });
    }

    return {
      grade: 'Could not be determined',
      score: null,
      maxScore: EMAIL_SECURITY_GRADE_CONFIG.maxScore,
      summary: `Could not determine grade because key DNS lookups failed (${failedChecks.join(', ')}).`,
      undeterminedReason: `Key DNS check(s) failed or timed out: ${failedChecks.join(', ')}.`,
      factors,
    };
  }

  let score = 0;
  const { weights, thresholds, maxScore } = EMAIL_SECURITY_GRADE_CONFIG;

  // 1. MX evaluation
  if (mx.present) {
    score += weights.mxConfigured;
    factors.push({
      category: 'MX',
      label: 'MX Records Configured',
      impact: weights.mxConfigured,
      status: 'positive',
      detail: 'Mail exchange servers are published for receiving mail.',
    });
  } else {
    factors.push({
      category: 'MX',
      label: 'No MX Records Published',
      impact: 0,
      status: 'neutral',
      detail: 'No MX servers configured (or domain does not receive email).',
    });
  }

  // 2. SPF evaluation
  let hasCriticalPermissiveSpf = false;
  if (!spf.present) {
    factors.push({
      category: 'SPF',
      label: 'Missing SPF Record',
      impact: 0,
      status: 'negative',
      detail: 'No v=spf1 record found; authorized sending servers are not declared.',
    });
  } else if (spf.multipleRecords) {
    factors.push({
      category: 'SPF',
      label: 'Multiple SPF Records Error',
      impact: 0,
      status: 'negative',
      detail: 'Multiple v=spf1 records cause RFC 7208 PermError failures.',
    });
  } else {
    const policy = spf.policyMechanism || 'none';
    if (policy === '-all') {
      score += weights.spf.hardFail;
      factors.push({
        category: 'SPF',
        label: 'SPF HardFail (-all)',
        impact: weights.spf.hardFail,
        status: 'positive',
        detail: 'Strict -all policy rejects unauthorized sending hosts.',
      });
    } else if (policy === '~all') {
      score += weights.spf.softFail;
      factors.push({
        category: 'SPF',
        label: 'SPF SoftFail (~all)',
        impact: weights.spf.softFail,
        status: 'warning',
        detail: 'SoftFail ~all marks unauthorized mail as suspicious instead of rejecting.',
      });
    } else if (policy === 'redirect') {
      score += weights.spf.redirect;
      factors.push({
        category: 'SPF',
        label: 'SPF Redirect Policy',
        impact: weights.spf.redirect,
        status: 'neutral',
        detail: 'SPF policy delegates evaluation via redirect= modifier.',
      });
    } else if (policy === '?all') {
      score += weights.spf.neutral;
      factors.push({
        category: 'SPF',
        label: 'SPF Neutral (?all)',
        impact: weights.spf.neutral,
        status: 'warning',
        detail: 'Neutral ?all provides no spoofing enforcement.',
      });
    } else if (policy === '+all') {
      hasCriticalPermissiveSpf = true;
      factors.push({
        category: 'SPF',
        label: 'Permissive SPF (+all)',
        impact: 0,
        status: 'negative',
        detail: 'Permissive +all allows any server on the internet to spoof this domain.',
      });
    } else {
      score += weights.spf.none;
      factors.push({
        category: 'SPF',
        label: 'SPF Incomplete Policy',
        impact: weights.spf.none,
        status: 'warning',
        detail: 'SPF record lacks a terminal all mechanism.',
      });
    }

    if (spf.exceedsLookupLimit || spf.loopDetected) {
      score += weights.spf.lookupPenaltyAboveLimit;
      factors.push({
        category: 'SPF',
        label: spf.loopDetected ? 'SPF Lookup Loop Detected' : `SPF Exceeds ${MAX_SPF_DNS_LOOKUPS} DNS Lookups`,
        impact: weights.spf.lookupPenaltyAboveLimit,
        status: 'negative',
        detail: spf.loopDetected
          ? 'Recursive SPF include/redirect loop triggers RFC 7208 PermError.'
          : `SPF requires ${spf.lookupCount} DNS lookups (max allowed is ${MAX_SPF_DNS_LOOKUPS}).`,
      });
    }
  }

  // 3. DMARC evaluation
  if (!dmarc.present) {
    factors.push({
      category: 'DMARC',
      label: 'Missing DMARC Record',
      impact: 0,
      status: 'negative',
      detail: 'No _dmarc policy record published to instruct receiving servers on auth failures.',
    });
  } else {
    const policy = (dmarc.policy || 'none').toLowerCase();
    if (policy === 'reject') {
      score += weights.dmarc.reject;
      factors.push({
        category: 'DMARC',
        label: 'DMARC Reject Policy (p=reject)',
        impact: weights.dmarc.reject,
        status: 'positive',
        detail: 'Strongest DMARC enforcement rejecting messages that fail SPF/DKIM.',
      });
    } else if (policy === 'quarantine') {
      score += weights.dmarc.quarantine;
      factors.push({
        category: 'DMARC',
        label: 'DMARC Quarantine Policy (p=quarantine)',
        impact: weights.dmarc.quarantine,
        status: 'positive',
        detail: 'Enforcing DMARC policy quarantining messages that fail authentication.',
      });
    } else {
      score += weights.dmarc.none;
      factors.push({
        category: 'DMARC',
        label: 'DMARC Monitoring Only (p=none)',
        impact: weights.dmarc.none,
        status: 'warning',
        detail: 'Monitoring mode collects reports without blocking spoofed email.',
      });
    }

    if ((policy === 'reject' || policy === 'quarantine') && typeof dmarc.pct === 'number' && dmarc.pct < 100) {
      score += weights.dmarc.partialPctPenalty;
      factors.push({
        category: 'DMARC',
        label: `Partial DMARC Percentage (pct=${dmarc.pct}%)`,
        impact: weights.dmarc.partialPctPenalty,
        status: 'warning',
        detail: `Policy applies to only ${dmarc.pct}% of failing messages instead of 100%.`,
      });
    }

    if (dmarc.multipleRecords) {
      score += weights.dmarc.multipleRecordsPenalty;
      factors.push({
        category: 'DMARC',
        label: 'Multiple DMARC Records',
        impact: weights.dmarc.multipleRecordsPenalty,
        status: 'negative',
        detail: 'Multiple v=DMARC1 records at _dmarc conflict with RFC 7489.',
      });
    }
  }

  // 4. DKIM evaluation (informational bonus only when common selector found; 0 penalty otherwise)
  if (dkim) {
    const activeSelectors = dkim.foundSelectors.filter((s) => !s.revoked);
    if (activeSelectors.length > 0) {
      score += weights.dkim.commonSelectorFound;
      factors.push({
        category: 'DKIM',
        label: `DKIM Selector Found (${activeSelectors.map((s) => s.selector).join(', ')})`,
        impact: weights.dkim.commonSelectorFound,
        status: 'positive',
        detail: 'Public DKIM key verified on common selector(s).',
      });
    } else {
      factors.push({
        category: 'DKIM',
        label: 'No Common DKIM Selector Found',
        impact: weights.dkim.commonSelectorNotFound,
        status: 'neutral',
        detail: 'Not finding a common selector does not mean DKIM is absent; custom selectors may be used.',
      });
    }
  }

  // Clamp score 0..100
  const clampedScore = Math.max(0, Math.min(maxScore, score));

  let grade: EmailSecurityGrade = 'F';
  if (clampedScore >= thresholds.A) grade = 'A';
  else if (clampedScore >= thresholds.B) grade = 'B';
  else if (clampedScore >= thresholds.C) grade = 'C';
  else if (clampedScore >= thresholds.D) grade = 'D';
  else grade = 'F';

  // Cap at D if SPF uses +all (allows arbitrary spoofing)
  if (hasCriticalPermissiveSpf && (grade === 'A' || grade === 'B' || grade === 'C')) {
    grade = 'D';
  }

  const summaries: Record<Exclude<EmailSecurityGrade, 'Could not be determined'>, string> = {
    A: 'Strong DNS spoofing protections with enforcing DMARC and well-scoped SPF.',
    B: 'Good baseline protections with minor hardening opportunities.',
    C: 'Partial protections; enforcing DMARC or strict SPF (-all) is missing or incomplete.',
    D: 'Weak email authentication posture; exposed to spoofing or configuration errors.',
    F: 'Minimal or missing email authentication controls; high spoofing risk.',
  };

  return {
    grade,
    score: clampedScore,
    maxScore,
    summary: summaries[grade],
    factors,
  };
}
