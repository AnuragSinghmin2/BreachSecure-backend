import crypto from 'crypto';
import { Types } from 'mongoose';
import {
  BreachItem,
  buildBreachMergeKey,
  DomainCatalogSearchStatus,
  DomainDto,
  DomainListResponse,
  DomainSearchHistoryItem,
  DomainSearchHistoryResponse,
  DomainSearchResult,
  ExposedAccountDto,
  mergeBreachSourceRecords,
  VerifyDomainResponse,
} from '@breachradar/shared';
import { Domain, IDomainDocument } from '../models/Domain';
import { DomainSearchHistory } from '../models/DomainSearchHistory';
import { BreachCatalog } from '../models/BreachCatalog';
import { WatchlistItem } from '../models/WatchlistItem';
import { hashWatchlistValue } from '../utils/encryption';
import { validateDomainString } from '../validators/domain.validator';
import { domainDnsService } from './domainDns.service';
import { getBreachProvider } from '../providers';
import { organizationService } from './organization.service';
import { entitlementsService } from './entitlements.service';
import { DEFAULT_DOMAIN_LIMIT, PLAN_LIMITS_CONFIG } from '../config/planLimits.config';
import { isDomainVerificationBypassActive } from '../config/env';
import { AppError } from '../middleware/error.middleware';
import { logger } from '../utils/logger';

export const SYNTHETIC_TEST_DOMAINS = [
  'example.com',
  'test.com',
  'demo.com',
  'test-company.com',
  'sample.com',
  'acme-test.com',
  'breachradar-demo.com',
  'test-corp.com',
];

export function isTestDemoDomain(domain: string): boolean {
  const normalized = domain.toLowerCase().trim();
  if (SYNTHETIC_TEST_DOMAINS.includes(normalized)) return true;
  if (
    normalized.startsWith('test-') ||
    normalized.startsWith('demo-') ||
    normalized.includes('-demo.') ||
    normalized.includes('-test.') ||
    normalized.includes('.demo.') ||
    normalized.includes('sample-')
  ) {
    return true;
  }
  return false;
}

export function getSyntheticDemoAccounts(domain: string): ExposedAccountDto[] {
  return [
    {
      maskedEmail: `a***@${domain}`,
      breachName: 'Demo Corporate Leak 2024 (DEMO DATA)',
      domain,
      breachedDate: '2024-03-15T00:00:00.000Z',
      xposedData: ['Passwords', 'Email addresses', 'Usernames'],
      passwordRisk: true,
      details: 'Synthetic development demo record for UI testing.',
      isDemoData: true,
    },
    {
      maskedEmail: `s***@${domain}`,
      breachName: 'Demo Marketing Incident 2023 (DEMO DATA)',
      domain,
      breachedDate: '2023-11-08T00:00:00.000Z',
      xposedData: ['Email addresses', 'Job titles', 'Phone numbers'],
      passwordRisk: false,
      details: 'Synthetic development demo record for UI testing.',
      isDemoData: true,
    },
    {
      maskedEmail: `c***@${domain}`,
      breachName: 'Demo Customer Support Exposure 2023 (DEMO DATA)',
      domain,
      breachedDate: '2023-06-22T00:00:00.000Z',
      xposedData: ['Passwords', 'Email addresses', 'IP addresses'],
      passwordRisk: true,
      details: 'Synthetic development demo record for UI testing.',
      isDemoData: true,
    },
  ];
}

export class DomainService {
  /**
   * Maps a Domain Mongoose document to a DomainDto.
   */
  mapToDto(doc: IDomainDocument): DomainDto {
    const domainName = doc.domain;
    return {
      id: doc._id.toString(),
      domain: domainName,
      owner: doc.owner.toString(),
      status: doc.status,
      method: doc.method,
      verificationToken: doc.verificationToken,
      txtRecordName: `_breachradar.${domainName}`,
      txtRecordValue: `breachradar-verification=${doc.verificationToken}`,
      verifiedAt: doc.verifiedAt ? doc.verifiedAt.toISOString() : null,
      lastCheckedAt: doc.lastCheckedAt ? doc.lastCheckedAt.toISOString() : null,
      recheckDueAt: doc.recheckDueAt ? doc.recheckDueAt.toISOString() : null,
      lastVerificationReason: doc.lastVerificationReason || null,
      lastVerificationFailureType: doc.lastVerificationFailureType || null,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  }

  /**
   * Resolves the maximum number of domains the user can add based on their active subscription plan.
   */
  async resolveDomainLimit(userId: string): Promise<number> {
    const resolved = await entitlementsService.resolveForUser(userId);
    return resolved.limits.domains;
  }

  /**
   * Adds a new domain to the user's managed domains list.
   * Enforces RFC 1035/1123 validation, IDN handling, per-user uniqueness, and plan limits.
   */
  async addDomain(userId: string, rawDomain: string): Promise<DomainDto> {
    const valResult = validateDomainString(rawDomain);
    if (!valResult.valid) {
      throw new AppError(400, valResult.error || 'Invalid domain format.');
    }

    const normalizedDomain = valResult.normalized;
    const ownerObjectId = new Types.ObjectId(userId);

    // 1. Enforce Plan Limits
    const maxLimit = await this.resolveDomainLimit(userId);
    const existingCount = await Domain.countDocuments({ owner: ownerObjectId });
    if (existingCount >= maxLimit) {
      throw new AppError(
        403,
        `Your subscription plan limit for managed domains has been reached (${existingCount}/${maxLimit}). Please upgrade your plan to monitor additional domains.`
      );
    }

    // 2. Prevent Duplicate Domain for the same user
    const existingDomain = await Domain.findOne({ owner: ownerObjectId, domain: normalizedDomain });
    if (existingDomain) {
      throw new AppError(409, `Domain "${normalizedDomain}" is already in your managed domains list.`);
    }

    // 3. Generate a secure random 48-char verification token
    const verificationToken = crypto.randomBytes(24).toString('hex');

    const newDomain = new Domain({
      owner: ownerObjectId,
      domain: normalizedDomain,
      verificationToken,
      status: 'unverified',
      method: 'dns_txt',
    });

    await newDomain.save();
    logger.info(`[DomainService] User ${userId} registered domain: ${normalizedDomain}`);

    return this.mapToDto(newDomain);
  }

  /**
   * Lists all managed domains belonging to the authenticated user.
   */
  async listDomains(
    userId: string,
    page = 1,
    limit = 100
  ): Promise<DomainListResponse> {
    const ownerObjectId = new Types.ObjectId(userId);
    const maxLimit = await this.resolveDomainLimit(userId);
    const safePage = Math.max(1, page);
    const safeLimit = Math.max(1, Math.min(100, limit));
    const skip = (safePage - 1) * safeLimit;

    let query: any = Domain.find({ owner: ownerObjectId }).sort({ createdAt: -1 });
    if (query && typeof query.skip === 'function' && typeof query.limit === 'function') {
      query = query.skip(skip).limit(safeLimit);
    }
    const rawDocs = await query;
    const docs = Array.isArray(rawDocs) ? rawDocs.slice(0, safeLimit) : [];
    const domains = docs.map((d) => this.mapToDto(d));

    const verifiedCount = domains.filter((d) => d.status === 'verified').length;
    const unverifiedCount = domains.length - verifiedCount;

    return {
      domains,
      total: domains.length,
      maxLimit,
      verifiedCount,
      unverifiedCount,
    };
  }

  /**
   * Verifies ownership of a managed domain by inspecting DNS TXT record at _breachradar.<domain>.
   * Re-checks verified status every 30 days.
   * If verified, updates matching Watchlist domain items from unverified to verified.
   */
  async verifyDomain(userId: string, domainId: string): Promise<VerifyDomainResponse> {
    if (!Types.ObjectId.isValid(domainId)) {
      throw new AppError(400, 'Invalid domain ID format.');
    }

    const ownerObjectId = new Types.ObjectId(userId);
    const domainDoc = await Domain.findOne({ _id: new Types.ObjectId(domainId), owner: ownerObjectId });

    if (!domainDoc) {
      throw new AppError(404, 'Managed domain not found or you are not authorized to access it.');
    }

    // Perform DNS TXT lookup at _breachradar.<domain>
    const result = await domainDnsService.verifyOwnership(domainDoc.domain, domainDoc.verificationToken);

    domainDoc.lastCheckedAt = new Date();

    if (!result.verified) {
      domainDoc.lastVerificationReason =
        result.reason || 'Verification record not detected in DNS. Please check your TXT record and retry.';
      domainDoc.lastVerificationFailureType = result.failureType || 'dns_error';
      domainDoc.recheckDueAt = new Date(Date.now() + 15 * 60 * 1000);
      await domainDoc.save();
      return {
        success: false,
        status: 'unverified',
        failureType: domainDoc.lastVerificationFailureType,
        message: domainDoc.lastVerificationReason,
        domain: this.mapToDto(domainDoc),
      };
    }

    // Verification succeeded
    domainDoc.status = 'verified';
    domainDoc.verifiedAt = new Date();
    domainDoc.lastVerificationReason = null;
    domainDoc.lastVerificationFailureType = null;
    // 30-day recheck requirement
    domainDoc.recheckDueAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await domainDoc.save();

    logger.info(`[DomainService] Domain ${domainDoc.domain} successfully verified for user ${userId}.`);

    // Link with Watchlist: Update matching watchlist items for this user from 'unverified' to 'verified'
    try {
      const targetHash = hashWatchlistValue(domainDoc.domain);
      const updateResult = await WatchlistItem.updateMany(
        {
          owner: ownerObjectId,
          type: 'domain',
          valueHash: targetHash,
        },
        {
          $set: {
            status: 'verified',
            updatedAt: new Date(),
          },
        }
      );
      if (updateResult.modifiedCount > 0) {
        logger.info(
          `[DomainService] Updated ${updateResult.modifiedCount} matching watchlist domain item(s) to 'verified'.`
        );
      }
    } catch (wlErr) {
      logger.warn(`[DomainService] Notice: Could not sync watchlist item verification status: ${wlErr}`);
    }

    return {
      success: true,
      status: 'verified',
      message: `Ownership of "${domainDoc.domain}" has been verified successfully.`,
      domain: this.mapToDto(domainDoc),
    };
  }

  /**
   * Deletes a managed domain from the user's account.
   */
  async deleteDomain(userId: string, domainId: string): Promise<{ success: boolean; message: string }> {
    if (!Types.ObjectId.isValid(domainId)) {
      throw new AppError(400, 'Invalid domain ID format.');
    }

    const ownerObjectId = new Types.ObjectId(userId);
    const domainDoc = await Domain.findOneAndDelete({ _id: new Types.ObjectId(domainId), owner: ownerObjectId });

    if (!domainDoc) {
      throw new AppError(404, 'Managed domain not found or you are not authorized to delete it.');
    }

    logger.info(`[DomainService] User ${userId} removed managed domain: ${domainDoc.domain}`);

    // If watchlist items exist for this domain, revert them to unverified
    try {
      const targetHash = hashWatchlistValue(domainDoc.domain);
      await WatchlistItem.updateMany(
        {
          owner: ownerObjectId,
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
    } catch {
      // Non-blocking
    }

    return {
      success: true,
      message: `Domain "${domainDoc.domain}" removed from your managed domains.`,
    };
  }

  /**
   * Maps provider DomainLookupResult into DomainExposedAccountsResult,
   * exposing only fields genuinely returned by the provider.
   */
  private buildVerifiedExposedAccountsResult(
    domainLookup: Awaited<ReturnType<ReturnType<typeof getBreachProvider>['lookupDomain']>>
  ): DomainSearchResult['exposedAccounts'] {
    const scannedAt = new Date().toISOString();

    if (domainLookup.status === 'needs_api_key') {
      return {
        status: 'needs_api_key',
        message:
          'XposedOrNot Domain API key required. Configure XPOSEDORNOT_API_KEY in the backend environment to enable employee exposure checks.',
        accounts: [],
        scannedAt,
        source: 'XposedOrNot Verified Domain API',
      };
    }

    if (domainLookup.status === 'api_unauthorized') {
      return {
        status: 'error',
        message:
          'XposedOrNot API authorization error: Invalid API key or domain is not verified under your XposedOrNot dashboard account.',
        accounts: [],
        scannedAt,
        source: 'XposedOrNot Verified Domain API',
      };
    }

    if (domainLookup.status === 'rate_limited') {
      return {
        status: 'rate_limited',
        message: domainLookup.message || 'Domain lookup rate limit reached. Please retry in a few moments.',
        accounts: [],
        scannedAt,
        source: 'XposedOrNot Verified Domain API',
      };
    }

    if (domainLookup.status === 'error') {
      return {
        status: 'error',
        message: domainLookup.message || 'Failed to query exposed accounts from provider.',
        accounts: [],
        scannedAt,
        source: 'XposedOrNot Verified Domain API',
      };
    }

    if (
      domainLookup.status === 'not_available_for_domain' ||
      !domainLookup.accounts ||
      domainLookup.accounts.length === 0
    ) {
      // COMMERCIAL & COMPLIANCE NOTE:
      // Serving third-party user domains through one shared API key may violate provider terms
      // and requires a commercial agreement before production launch.
      // NEVER present an empty response as "no exposed accounts" or "clean".
      return {
        status: 'not_available_for_domain',
        message:
          domainLookup.message ||
          'We could not check exposed accounts for this domain with the current data source. The domain is not verified under the upstream provider account.',
        accounts: [],
        scannedAt,
        source: 'XposedOrNot Verified Domain API',
      };
    }

    const accounts = domainLookup.accounts;
    const uniqueBreachNames = new Set(accounts.map((a) => a.breachName).filter(Boolean));
    const uniqueBreachCount =
      typeof domainLookup.breachCount === 'number' && domainLookup.breachCount > 0
        ? domainLookup.breachCount
        : uniqueBreachNames.size;
    const dataCategories = Array.from(
      new Set(accounts.flatMap((a) => (Array.isArray(a.xposedData) ? a.xposedData : [])).filter(Boolean))
    );
    const totalExposed =
      typeof domainLookup.employeeCountExposed === 'number' && domainLookup.employeeCountExposed > 0
        ? domainLookup.employeeCountExposed
        : undefined;

    return {
      status: 'verified_available',
      message: `Found ${accounts.length} exposed credential record(s)${
        totalExposed ? ` across ${totalExposed} employee mailbox(es)` : ''
      }.`,
      accounts,
      ...(totalExposed !== undefined ? { totalExposed } : {}),
      ...(uniqueBreachCount > 0 ? { uniqueBreachCount } : {}),
      ...(dataCategories.length > 0 ? { dataCategories } : {}),
      scannedAt,
      source: 'XposedOrNot Verified Domain API',
    };
  }

  /**
   * Core Domain Search orchestrator:
   * 1. Validates domain
   * 2. Public check (BreachCatalog matches + DNS email-security posture)
   * 3. Exposed accounts (Requires verified domain ownership. If unverified, returns unverified state. If verified, queries lookupDomain)
   * 4. Audit history logging
   */
  async searchDomain(
    userId: string,
    rawDomain: string,
    options?: { dbAndDnsOnly?: boolean; forceDnsRefresh?: boolean }
  ): Promise<DomainSearchResult> {
    const valResult = validateDomainString(rawDomain);
    if (!valResult.valid) {
      throw new AppError(400, valResult.error || 'Invalid domain format.');
    }

    const normalizedDomain = valResult.normalized;
    const ownerObjectId = new Types.ObjectId(userId);
    const dbAndDnsOnly = Boolean(options?.dbAndDnsOnly);

    // 1. Check if user has verified this domain
    const verifiedDomainDoc = await Domain.findOne({
      owner: ownerObjectId,
      domain: normalizedDomain,
      status: 'verified',
    });

    let isVerifiedDomain = !!verifiedDomainDoc;

    // Check 30-day recheck expiration if verified
    if (verifiedDomainDoc && verifiedDomainDoc.recheckDueAt && new Date() >= verifiedDomainDoc.recheckDueAt) {
      logger.info(`[DomainService] 30-day recheck due for verified domain: ${normalizedDomain}`);
      const recheck = await domainDnsService.verifyOwnership(
        verifiedDomainDoc.domain,
        verifiedDomainDoc.verificationToken
      );
      if (!recheck.verified) {
        verifiedDomainDoc.status = 'unverified';
        verifiedDomainDoc.verifiedAt = null;
        verifiedDomainDoc.lastCheckedAt = new Date();
        verifiedDomainDoc.lastVerificationReason = recheck.reason || '30-day recheck verification failed.';
        verifiedDomainDoc.lastVerificationFailureType = recheck.failureType || 'dns_error';
        verifiedDomainDoc.recheckDueAt = new Date(Date.now() + 15 * 60 * 1000);
        await verifiedDomainDoc.save();
        isVerifiedDomain = false;
        logger.warn(`[DomainService] 30-day recheck failed for ${normalizedDomain}. Reverted to unverified.`);
      } else {
        verifiedDomainDoc.lastCheckedAt = new Date();
        verifiedDomainDoc.recheckDueAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
        await verifiedDomainDoc.save();
      }
    }

    // 2. Public Check Part A: Query local MongoDB BreachCatalog
    let catalogBreaches: BreachItem[] = [];
    let catalogLookupError = false;
    let totalCatalogRecordsChecked = 0;
    let lastCatalogSyncedAt: string | null = null;

    try {
      const catalogDocs = await BreachCatalog.find({
        domain: normalizedDomain,
      })
        .sort({ breachedDate: -1 })
        .lean();

      catalogBreaches = catalogDocs.map((doc: any) => ({
        id: doc._id.toString(),
        mergeKey: doc.mergeKey,
        name: doc.name,
        title: doc.title ?? null,
        domain: doc.domain ?? normalizedDomain,
        breachedDate: doc.breachedDate ?? null,
        addedDate: doc.addedDate ?? null,
        recordsCount: typeof doc.recordsCount === 'number' ? doc.recordsCount : null,
        description: doc.description ?? null,
        dataClasses: doc.dataClasses || [],
        industry: doc.industry ?? null,
        passwordRisk: doc.passwordRisk ?? null,
        reference: doc.reference ?? null,
        severity: doc.severity,
        isVerified: doc.isVerified ?? false,
        isFabricated: doc.isFabricated ?? false,
        isSensitive: doc.isSensitive ?? false,
        isSpamList: doc.isSpamList ?? false,
        sources: doc.sources || [],
      }));
    } catch (catalogErr: any) {
      catalogLookupError = true;
      logger.warn(`[DomainService] Failed querying BreachCatalog for ${normalizedDomain}: ${catalogErr?.message}`);
    }

    // Gather catalog metadata safely (works cleanly with both MongoDB and unit test mocks)
    try {
      const rawCount = await BreachCatalog.countDocuments();
      if (typeof rawCount === 'number') {
        totalCatalogRecordsChecked = rawCount;
      }
      const latestQuery: any = BreachCatalog.findOne();
      if (latestQuery && typeof latestQuery.sort === 'function') {
        const latestDoc: any = await latestQuery.sort({ syncedAt: -1 }).select('syncedAt').lean();
        if (latestDoc?.syncedAt) {
          lastCatalogSyncedAt = new Date(latestDoc.syncedAt).toISOString();
        }
      }
    } catch {
      // Non-blocking catalog metadata fallback
    }

    // Query live breach provider for real public domain breach disclosures ONLY when not in dbAndDnsOnly mode
    if (!dbAndDnsOnly && !catalogLookupError) {
      try {
        const provider = getBreachProvider();
        if (typeof provider.lookupDomainBreaches === 'function') {
          const liveBreaches = await provider.lookupDomainBreaches(normalizedDomain);
          for (const lb of liveBreaches) {
            const alreadyExists = catalogBreaches.some(
              (cb) => cb.name.toLowerCase() === lb.name.toLowerCase()
            );
            if (!alreadyExists) {
              const nowIso = new Date().toISOString();
              const mergeKey = buildBreachMergeKey({
                domain: lb.domain || normalizedDomain,
                breachedDate: lb.breachDate,
                name: lb.name,
              });
              const sourceRec = {
                source: 'xposedornot' as const,
                sourceName: lb.name,
                title: lb.title || lb.name,
                domain: lb.domain || normalizedDomain,
                breachedDate: lb.breachDate ?? null,
                addedDate: lb.addedDate ?? null,
                modifiedDate: lb.modifiedDate ?? null,
                recordsCount: lb.pwnCount ?? null,
                description: lb.description ?? null,
                dataClasses: lb.dataClasses || [],
                industry: lb.industry ?? null,
                passwordRisk: lb.passwordRisk ?? null,
                reference: lb.reference ?? null,
                isVerified: lb.isVerified,
                isFabricated: lb.isFabricated,
                isSensitive: lb.isSensitive,
                isRetired: false,
                isSpamList: lb.isSpamList,
                firstSeenAt: nowIso,
                lastSyncedAt: nowIso,
              };
              const merged = mergeBreachSourceRecords(mergeKey, [], [sourceRec]);

              catalogBreaches.push({
                id: lb.id,
                mergeKey,
                name: lb.name,
                title: lb.title ?? null,
                domain: lb.domain || normalizedDomain,
                breachedDate: lb.breachDate ?? null,
                addedDate: lb.addedDate ?? null,
                recordsCount: lb.pwnCount ?? null,
                description: lb.description ?? null,
                dataClasses: lb.dataClasses || [],
                industry: lb.industry ?? null,
                passwordRisk: lb.passwordRisk ?? null,
                severity: lb.severity,
                isVerified: lb.isVerified,
                sources: [sourceRec],
              });

              BreachCatalog.updateOne(
                { mergeKey },
                {
                  $set: {
                    ...merged,
                    syncedAt: new Date(),
                  },
                },
                { upsert: true }
              ).catch(() => {});
            }
          }
        }
      } catch (providerErr: any) {
        logger.warn(`[DomainService] Notice: Failed to query live domain breaches from provider: ${providerErr?.message}`);
      }
    }

    if (catalogBreaches.length > 0 && totalCatalogRecordsChecked === 0) {
      totalCatalogRecordsChecked = catalogBreaches.length;
    }

    // Sort breaches chronologically by breachedDate (newest first)
    catalogBreaches.sort(
      (a, b) => new Date(b.breachedDate || 0).getTime() - new Date(a.breachedDate || 0).getTime()
    );

    let catalogSearchStatus: DomainCatalogSearchStatus = 'no_matches_in_catalog';
    if (catalogLookupError) {
      catalogSearchStatus = 'error';
    } else if (catalogBreaches.length > 0) {
      catalogSearchStatus = 'matches_found';
    } else if (totalCatalogRecordsChecked === 0) {
      catalogSearchStatus = 'catalog_empty_not_synced';
    }

    // 3. Public Check Part B: DNS Email-Security Posture (MX, SPF, DMARC, DKIM, Grade)
    const dnsPosture = await domainDnsService.getDnsPosture(normalizedDomain, {
      skipCache: Boolean(options?.forceDnsRefresh || dbAndDnsOnly),
    });

    // 4. Exposed Accounts Check (Verified Domains Only or Development Bypass for test domains)
    const bypassActive = isDomainVerificationBypassActive();
    if (bypassActive) {
      logger.info(
        `[DomainService] Development bypass active for domain search. Verification requirement skipped for testing.`
      );
    }

    let exposedAccountsResult: DomainSearchResult['exposedAccounts'];

    if (!isVerifiedDomain) {
      if (bypassActive) {
        if (isTestDemoDomain(normalizedDomain)) {
          const demoAccounts = getSyntheticDemoAccounts(normalizedDomain);
          exposedAccountsResult = {
            status: 'demo_data',
            message: 'Development synthetic exposure records generated for test domain.',
            accounts: demoAccounts,
            totalExposed: 3,
            uniqueBreachCount: demoAccounts.length,
            dataCategories: Array.from(new Set(demoAccounts.flatMap((a) => a.xposedData || []))),
            scannedAt: new Date().toISOString(),
            source: 'Development Synthetic Demo Data (DEMO ONLY)',
            isDemoData: true,
            disclosure:
              'DEMO DATA: Synthetically generated for testing development bypass mode. Not a real breach discovery.',
          };
        } else {
          exposedAccountsResult = {
            status: 'unverified',
            message:
              'Development testing mode is active. Real employee account credential disclosures require genuine domain ownership verification to protect organizational privacy. To test account exposure tables, analyze a test domain (e.g. example.com, test.com, test-company.com).',
            accounts: [],
            source: 'XposedOrNot Verified Domain API',
            disclosure:
              'Development testing mode is active. Domain ownership verification is skipped for permitted testing features. This domain is not officially verified.',
          };
        }
      } else {
        exposedAccountsResult = {
          status: 'unverified',
          message:
            'Domain ownership verification required. To view exposed employee/mailbox accounts for this domain, verify ownership using a DNS TXT record.',
          accounts: [],
          source: 'XposedOrNot Verified Domain API',
        };
      }
    } else {
      // User is verified owner -> Query breach provider lookupDomain
      const breachProvider = getBreachProvider();
      const domainLookup = await breachProvider.lookupDomain(normalizedDomain);
      exposedAccountsResult = this.buildVerifiedExposedAccountsResult(domainLookup);
    }

    // 5. Audit Logging: Save Search History
    try {
      await DomainSearchHistory.create({
        userId: ownerObjectId,
        domain: normalizedDomain,
        catalogBreachesCount: catalogBreaches.length,
        isVerifiedDomain,
        hasDmarc: dnsPosture.dmarc.present,
        hasSpf: dnsPosture.spf.present,
        searchedAt: new Date(),
      });
    } catch (auditErr) {
      logger.warn(`[DomainService] Failed to record domain search history: ${auditErr}`);
    }

    return {
      domain: normalizedDomain,
      searchedAt: new Date().toISOString(),
      isVerifiedDomain,
      bypassActive,
      catalogBreaches: {
        items: catalogBreaches,
        total: catalogBreaches.length,
        source: 'BreachRadar Breach Catalog',
        lastSyncedAt: lastCatalogSyncedAt,
        totalRecordsChecked: totalCatalogRecordsChecked,
        searchStatus: catalogSearchStatus,
        note: 'No catalog breaches found only means no matching record exists in the currently synced catalog. It does not mean the domain was never breached.',
      },
      dnsPosture,
      exposedAccounts: exposedAccountsResult,
    };
  }

  /**
   * Explicitly scans real exposed accounts for an already-verified domain owned by the authenticated user.
   * Strictly rejects unverified third-party domains (even when development bypass is active).
   */
  async scanVerifiedDomainExposures(
    userId: string,
    rawDomain: string
  ): Promise<DomainSearchResult['exposedAccounts']> {
    const valResult = validateDomainString(rawDomain);
    if (!valResult.valid) {
      throw new AppError(400, valResult.error || 'Invalid domain format.');
    }

    const normalizedDomain = valResult.normalized;
    const ownerObjectId = new Types.ObjectId(userId);

    const verifiedDomainDoc = await Domain.findOne({
      owner: ownerObjectId,
      domain: normalizedDomain,
      status: 'verified',
    });

    if (!verifiedDomainDoc) {
      throw new AppError(
        403,
        'Domain ownership verification required. Unverified domains cannot access account-level exposure scans.'
      );
    }

    const breachProvider = getBreachProvider();
    const domainLookup = await breachProvider.lookupDomain(normalizedDomain);
    return this.buildVerifiedExposedAccountsResult(domainLookup);
  }

  /**
   * Retrieves domain search history for the authenticated user.
   */
  async getSearchHistory(
    userId: string,
    page = 1,
    limit = 20
  ): Promise<DomainSearchHistoryResponse> {
    const ownerObjectId = new Types.ObjectId(userId);
    const p = Math.max(1, page);
    const l = Math.max(1, Math.min(100, limit));
    const skip = (p - 1) * l;

    const [total, docs] = await Promise.all([
      DomainSearchHistory.countDocuments({ userId: ownerObjectId }),
      DomainSearchHistory.find({ userId: ownerObjectId })
        .sort({ searchedAt: -1 })
        .skip(skip)
        .limit(l)
        .exec(),
    ]);

    const history: DomainSearchHistoryItem[] = docs.map((d) => ({
      id: d._id.toString(),
      domain: d.domain,
      searchedAt: d.searchedAt.toISOString(),
      catalogBreachesCount: d.catalogBreachesCount,
      isVerifiedDomain: d.isVerifiedDomain,
      hasDmarc: d.hasDmarc,
      hasSpf: d.hasSpf,
    }));

    return {
      history,
      total,
      page: p,
      limit: l,
      totalPages: Math.max(1, Math.ceil(total / l)),
    };
  }
}

export const domainService = new DomainService();

