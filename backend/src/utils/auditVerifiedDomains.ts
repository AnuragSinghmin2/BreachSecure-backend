import { connectDatabase, disconnectDatabase } from '../config/database';
import { Domain } from '../models/Domain';
import { WatchlistItem } from '../models/WatchlistItem';
import { domainDnsService } from '../services/domainDns.service';
import { hashWatchlistValue } from './encryption';
import { logger } from './logger';

export interface DomainAuditSummary {
  fixMode: boolean;
  checked: number;
  matched: number;
  mismatched: number;
  updatedDomains: number;
  updatedWatchlistItems: number;
}

/**
 * Audits every Domain document currently marked `status: "verified"`.
 * Re-checks its `_breachradar.<domain>` DNS TXT record via `domainDnsService.verifyOwnership`.
 *
 * - Dry-run by default (`fix: false`): prints mismatch diagnostics without writing to MongoDB.
 * - With `fix: true` (`--fix`): reverts non-matching Domain documents to `status: "unverified"`
 *   (clearing `verifiedAt`) and reverts matching WatchlistItem domain documents to `status: "unverified"`.
 * - NEVER logs or prints verification tokens or raw TXT values.
 */
export async function auditVerifiedDomains(options?: { fix?: boolean }): Promise<DomainAuditSummary> {
  const fixMode = Boolean(options?.fix);

  const queryOrDocs: any = Domain.find({ status: 'verified' });
  const verifiedDomains =
    queryOrDocs && typeof queryOrDocs.sort === 'function'
      ? await queryOrDocs.sort({ createdAt: 1 })
      : await queryOrDocs;

  let checked = 0;
  let matched = 0;
  let mismatched = 0;
  let updatedDomains = 0;
  let updatedWatchlistItems = 0;

  logger.info(
    `[DomainsAudit] Starting audit of ${verifiedDomains.length} verified domain(s) [mode=${
      fixMode ? 'FIX' : 'DRY-RUN'
    }].`
  );

  for (const domainDoc of verifiedDomains) {
    checked += 1;
    const verification = await domainDnsService.verifyOwnership(
      domainDoc.domain,
      domainDoc.verificationToken
    );

    if (verification.verified) {
      matched += 1;
      logger.info(
        `[DomainsAudit] [OK] domain="${domainDoc.domain}" id=${domainDoc._id.toString()} owner=${domainDoc.owner.toString()} verifiedAt=${
          domainDoc.verifiedAt ? new Date(domainDoc.verifiedAt).toISOString() : 'null'
        }`
      );
      continue;
    }

    mismatched += 1;
    const failureType = verification.failureType || 'dns_error';

    if (!fixMode) {
      logger.warn(
        `[DomainsAudit] [DRY-RUN][MISMATCH] domain="${domainDoc.domain}" id=${domainDoc._id.toString()} owner=${domainDoc.owner.toString()} failureType=${failureType}. Would revert Domain status -> "unverified" (clear verifiedAt) and matching WatchlistItem(s) -> "unverified".`
      );
      continue;
    }

    domainDoc.status = 'unverified';
    domainDoc.verifiedAt = null;
    domainDoc.recheckDueAt = null;
    domainDoc.lastCheckedAt = new Date();
    domainDoc.lastVerificationFailureType = failureType;
    domainDoc.lastVerificationReason =
      'Audit re-check failed: DNS TXT verification record did not match.';
    await domainDoc.save();
    updatedDomains += 1;

    const targetHash = hashWatchlistValue(domainDoc.domain);
    const wlRes = await WatchlistItem.updateMany(
      {
        owner: domainDoc.owner,
        type: 'domain',
        valueHash: targetHash,
      },
      {
        $set: {
          status: 'unverified',
          updatedAt: new Date(),
        },
      }
    );
    const wlModified = typeof wlRes?.modifiedCount === 'number' ? wlRes.modifiedCount : 0;
    updatedWatchlistItems += wlModified;

    logger.warn(
      `[DomainsAudit] [FIXED] domain="${domainDoc.domain}" id=${domainDoc._id.toString()} owner=${domainDoc.owner.toString()} failureType=${failureType}. Reverted Domain -> "unverified" and ${wlModified} WatchlistItem(s) -> "unverified".`
    );
  }

  logger.info(
    `[DomainsAudit] Complete [mode=${fixMode ? 'FIX' : 'DRY-RUN'}]: checked=${checked}, matched=${matched}, mismatched=${mismatched}, updatedDomains=${updatedDomains}, updatedWatchlistItems=${updatedWatchlistItems}`
  );

  return {
    fixMode,
    checked,
    matched,
    mismatched,
    updatedDomains,
    updatedWatchlistItems,
  };
}

async function runCli(): Promise<void> {
  const fix = process.argv.includes('--fix');
  try {
    await connectDatabase();
    await auditVerifiedDomains({ fix });
  } catch (err: any) {
    logger.error(`[DomainsAudit] Audit failed: ${err?.message || err}`);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

if (require.main === module) {
  runCli();
}
