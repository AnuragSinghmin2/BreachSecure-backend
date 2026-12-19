import request from 'supertest';
import dns from 'dns';
import { Types } from 'mongoose';
import { createApp } from '../app';
import { domainDnsService } from '../services/domainDns.service';
import { domainService } from '../services/domain.service';
import { Domain } from '../models/Domain';
import { BreachCatalog } from '../models/BreachCatalog';
import { DomainSearchHistory } from '../models/DomainSearchHistory';
import { WatchlistItem } from '../models/WatchlistItem';
import { auditVerifiedDomains } from '../utils/auditVerifiedDomains';
import { hashWatchlistValue } from '../utils/encryption';
import { logger } from '../utils/logger';
import { generateAccessToken } from '../utils/jwt';

jest.mock('../models/Domain');
jest.mock('../models/BreachCatalog');
jest.mock('../models/DomainSearchHistory');
jest.mock('../models/WatchlistItem');
jest.mock('../services/organization.service', () => ({
  organizationService: {
    getOrganizationForUser: jest.fn().mockResolvedValue(null),
    getSubscriptionForOrg: jest.fn().mockResolvedValue(null),
  },
}));
jest.mock('../utils/audit', () => ({
  writeAudit: jest.fn().mockResolvedValue(undefined),
}));

describe('Step 4b: Domain Search Improvements', () => {
  const originalEnv = process.env;
  const userA = new Types.ObjectId().toString();
  const userB = new Types.ObjectId().toString();

  const userAToken = generateAccessToken({
    userId: userA,
    email: 'usera@example.test',
    role: 'user',
  });

  const D = Domain as any;
  const BC = BreachCatalog as any;
  const DSH = DomainSearchHistory as any;

  beforeEach(() => {
    jest.clearAllMocks();
    domainDnsService.clearCache();
    domainDnsService.resetRateLimiter();
    process.env = { ...originalEnv };
    process.env.NODE_ENV = 'development';

    DSH.create.mockResolvedValue({});
    BC.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([]),
      }),
    });
    BC.countDocuments.mockResolvedValue(500);
    BC.findOne.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({ syncedAt: new Date('2026-12-01T00:00:00.000Z') }),
        }),
      }),
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  // =========================================================================
  // 1. SPF MULTIPLE-RECORD, RECURSIVE LOOKUP COUNT & LOOP GUARD
  // =========================================================================
  describe('SPF Analysis & Recursive Lookup Counter', () => {
    it('detects multiple SPF records as an RFC 7208 error', async () => {
      jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([{ exchange: 'mail.multi.com', priority: 10 }]);
      jest.spyOn(dns.promises, 'resolveTxt').mockImplementation(async (host: string) => {
        if (host === 'multi.com') {
          return [
            ['v=spf1 include:_spf.google.com -all'],
            ['v=spf1 mx -all'],
          ];
        }
        const err: any = new Error('ENODATA');
        err.code = 'ENODATA';
        throw err;
      });

      const posture = await domainDnsService.getDnsPosture('multi.com');

      expect(posture.spf.present).toBe(true);
      expect(posture.spf.multipleRecords).toBe(true);
      expect(posture.spf.recordsFoundCount).toBe(2);
      expect(posture.spf.status).toBe('error');
      expect(posture.spf.details).toContain('2 SPF records detected');
      expect(posture.securityGrade?.grade).not.toBe('A');
    });

    it('recursively counts DNS-lookup mechanisms (include, a, mx, ptr, exists, redirect) and warns above 10', async () => {
      jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([{ exchange: 'mail.heavy.com', priority: 10 }]);
      jest.spyOn(dns.promises, 'resolveTxt').mockImplementation(async (host: string) => {
        if (host === 'heavy.com') {
          // 1 (include:sub1) + 1 (a) + 1 (mx) + 1 (ptr) + 1 (exists) + 1 (redirect=sub2) + sub1(4) + sub2(3) = 13 lookups
          // ip4 and ip6 MUST NOT be counted!
          return [['v=spf1 ip4:192.0.2.0/24 ip6:2001:db8::/32 include:sub1.heavy.com a mx ptr exists:%{i}.spf.heavy.com redirect=sub2.heavy.com']];
        }
        if (host === 'sub1.heavy.com') {
          return [['v=spf1 a:mail1.heavy.com a:mail2.heavy.com mx:backup.heavy.com include:sub3.heavy.com -all']];
        }
        if (host === 'sub3.heavy.com') {
          return [['v=spf1 ip4:10.0.0.1 -all']]; // 0 lookups
        }
        if (host === 'sub2.heavy.com') {
          return [['v=spf1 a mx include:sub4.heavy.com -all']];
        }
        if (host === 'sub4.heavy.com') {
          return [['v=spf1 -all']]; // 0 lookups
        }
        const err: any = new Error('ENODATA');
        err.code = 'ENODATA';
        throw err;
      });

      const posture = await domainDnsService.getDnsPosture('heavy.com');

      expect(posture.spf.present).toBe(true);
      expect(posture.spf.lookupCount).toBe(13);
      expect(posture.spf.exceedsLookupLimit).toBe(true);
      expect(posture.spf.status).toBe('warning');
      expect(posture.spf.details).toContain('exceeding the RFC 7208 limit of 10');
    });

    it('safely catches recursive SPF include loops without infinite recursion', async () => {
      jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([{ exchange: 'mail.loop.com', priority: 10 }]);
      jest.spyOn(dns.promises, 'resolveTxt').mockImplementation(async (host: string) => {
        if (host === 'loop.com') {
          return [['v=spf1 include:b.loop.com ~all']];
        }
        if (host === 'b.loop.com') {
          return [['v=spf1 include:loop.com ~all']]; // Circular back to loop.com
        }
        const err: any = new Error('ENODATA');
        err.code = 'ENODATA';
        throw err;
      });

      const posture = await domainDnsService.getDnsPosture('loop.com');

      expect(posture.spf.present).toBe(true);
      expect(posture.spf.loopDetected).toBe(true);
      expect(posture.spf.lookupCount).toBe(2);
      expect(posture.spf.details).toContain('loop was detected');
    });

    it('explains -all, ~all, ?all, and +all policies accurately', async () => {
      jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([]);

      jest.spyOn(dns.promises, 'resolveTxt').mockResolvedValue([['v=spf1 +all']]);
      const permissive = await domainDnsService.getDnsPosture('plusall.test', { skipCache: true });
      expect(permissive.spf.policyMechanism).toBe('+all');
      expect(permissive.spf.status).toBe('error');
      expect(permissive.spf.policyExplanation).toContain('Permissive (+all)');

      jest.spyOn(dns.promises, 'resolveTxt').mockResolvedValue([['v=spf1 ?all']]);
      const neutral = await domainDnsService.getDnsPosture('qall.test', { skipCache: true });
      expect(neutral.spf.policyMechanism).toBe('?all');
      expect(neutral.spf.policyExplanation).toContain('Neutral (?all)');

      jest.spyOn(dns.promises, 'resolveTxt').mockResolvedValue([['v=spf1 -all']]);
      const strict = await domainDnsService.getDnsPosture('minusall.test', { skipCache: true });
      expect(strict.spf.policyMechanism).toBe('-all');
      expect(strict.spf.policyExplanation).toContain('HardFail (-all)');
    });
  });

  // =========================================================================
  // 2. DMARC PARSING EDGE CASES
  // =========================================================================
  describe('DMARC Tag Parsing Edge Cases', () => {
    it('parses p, sp, pct, rua, ruf, adkim, and aspf with plain-language explanations', async () => {
      jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([]);
      jest.spyOn(dns.promises, 'resolveTxt').mockImplementation(async (host: string) => {
        if (host === '_dmarc.tags.com') {
          return [[
            'v=DMARC1; p=reject; sp=quarantine; pct=50; rua=mailto:dmarc@tags.com,mailto:sec@tags.com; ruf=mailto:forensic@tags.com; adkim=s; aspf=r',
          ]];
        }
        const err: any = new Error('ENODATA');
        err.code = 'ENODATA';
        throw err;
      });

      const posture = await domainDnsService.getDnsPosture('tags.com');
      const dmarc = posture.dmarc;

      expect(dmarc.present).toBe(true);
      expect(dmarc.policy).toBe('reject');
      expect(dmarc.subdomainPolicy).toBe('quarantine');
      expect(dmarc.pct).toBe(50);
      expect(dmarc.rua).toEqual(['mailto:dmarc@tags.com', 'mailto:sec@tags.com']);
      expect(dmarc.ruf).toEqual(['mailto:forensic@tags.com']);
      expect(dmarc.adkim).toBe('s');
      expect(dmarc.aspf).toBe('r');
      expect(dmarc.parsedTags?.length).toBe(7);

      const adkimTag = dmarc.parsedTags?.find((t) => t.tag === 'adkim');
      expect(adkimTag?.explanation).toContain('Strict alignment');
    });

    it('handles missing optional tags, invalid pct, and multiple DMARC records safely', async () => {
      jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([]);
      jest.spyOn(dns.promises, 'resolveTxt').mockImplementation(async (host: string) => {
        if (host === '_dmarc.edge.com') {
          return [
            ['v=DMARC1; p=none; pct=invalid'],
            ['v=DMARC1; p=reject'],
          ];
        }
        const err: any = new Error('ENODATA');
        err.code = 'ENODATA';
        throw err;
      });

      const posture = await domainDnsService.getDnsPosture('edge.com');
      expect(posture.dmarc.multipleRecords).toBe(true);
      expect(posture.dmarc.status).toBe('error');
      expect(posture.dmarc.pct).toBe(100); // invalid pct falls back cleanly
      const spTag = posture.dmarc.parsedTags?.find((t) => t.tag === 'sp');
      expect(spTag?.explanation).toContain('inherit');
    });
  });

  // =========================================================================
  // 3. DKIM SELECTOR CHECKS & NOT-FOUND WORDING
  // =========================================================================
  describe('DKIM Common Selectors & Honest Wording', () => {
    it('explains that not finding a common selector does not mean DKIM is absent', async () => {
      jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([]);
      jest.spyOn(dns.promises, 'resolveTxt').mockImplementation(async () => {
        const err: any = new Error('ENODATA');
        err.code = 'ENODATA';
        throw err;
      });

      const posture = await domainDnsService.getDnsPosture('nodkim.com');

      expect(posture.dkim?.status).toBe('none_found');
      expect(posture.dkim?.foundSelectors).toEqual([]);
      expect(posture.dkim?.note).toContain('Not finding a selector does not mean DKIM is absent');
      expect(posture.dkim?.details).toContain('Not finding a selector does not mean DKIM is absent');
    });

    it('detects active and revoked common DKIM selectors', async () => {
      jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([]);
      jest.spyOn(dns.promises, 'resolveTxt').mockImplementation(async (host: string) => {
        if (host === 'google._domainkey.dkimok.com') {
          return [['v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA']];
        }
        if (host === 'k1._domainkey.dkimok.com') {
          return [['v=DKIM1; k=rsa; p=']]; // Revoked key
        }
        const err: any = new Error('ENODATA');
        err.code = 'ENODATA';
        throw err;
      });

      const posture = await domainDnsService.getDnsPosture('dkimok.com');
      expect(posture.dkim?.status).toBe('found');
      expect(posture.dkim?.foundSelectors).toHaveLength(2);
      const google = posture.dkim?.foundSelectors.find((s) => s.selector === 'google');
      const k1 = posture.dkim?.foundSelectors.find((s) => s.selector === 'k1');
      expect(google?.revoked).toBe(false);
      expect(k1?.revoked).toBe(true);
    });
  });

  // =========================================================================
  // 4. EMAIL-SECURITY GRADE FORMULA & "COULD NOT BE DETERMINED"
  // =========================================================================
  describe('Email-Security Grade Formula & Failure State', () => {
    it('computes Grade A with transparent factor list when strong posture is published', async () => {
      jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([{ exchange: 'mx1.gradea.com', priority: 10 }]);
      jest.spyOn(dns.promises, 'resolveTxt').mockImplementation(async (host: string) => {
        if (host === 'gradea.com') return [['v=spf1 ip4:203.0.113.10 -all']];
        if (host === '_dmarc.gradea.com') return [['v=DMARC1; p=reject; pct=100; rua=mailto:d@gradea.com']];
        if (host === 'selector1._domainkey.gradea.com') return [['v=DKIM1; k=rsa; p=MIGfMA0GCSqGSIb3DQEB']];
        const err: any = new Error('ENODATA');
        err.code = 'ENODATA';
        throw err;
      });

      const posture = await domainDnsService.getDnsPosture('gradea.com');
      expect(posture.securityGrade?.grade).toBe('A');
      expect(posture.securityGrade?.score).toBe(100);
      expect(posture.securityGrade?.factors.length).toBeGreaterThanOrEqual(4);
    });

    it('returns "Could not be determined" when key DNS lookups time out or fail (never assigns safe/good grade)', async () => {
      jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([{ exchange: 'mx1.timeout.com', priority: 10 }]);
      jest.spyOn(dns.promises, 'resolveTxt').mockImplementation(async (host: string) => {
        if (host === 'timeout.com') {
          const timeoutErr: any = new Error('queryTxt ETIMEDOUT');
          timeoutErr.code = 'ETIMEDOUT';
          throw timeoutErr;
        }
        const err: any = new Error('ENODATA');
        err.code = 'ENODATA';
        throw err;
      });

      const posture = await domainDnsService.getDnsPosture('timeout.com');

      expect(posture.spf.lookupFailed).toBe(true);
      expect(posture.securityGrade?.grade).toBe('Could not be determined');
      expect(posture.securityGrade?.score).toBeNull();
      expect(posture.securityGrade?.summary).toContain('Could not determine grade');
    });
  });

  // =========================================================================
  // 5. VERIFICATION FAILURE REASONS & UNVERIFIED BYPASS SAFETY
  // =========================================================================
  describe('Verification Failure Tracking & Unverified Data Guard', () => {
    it('records failureType (record_not_found, wrong_value, dns_timeout), lastCheckedAt, and recheckDueAt on failed verify', async () => {
      const domainDoc: any = {
        _id: new Types.ObjectId(),
        owner: new Types.ObjectId(userA),
        domain: 'unverified-fail.com',
        verificationToken: 'token123456',
        status: 'unverified',
        method: 'dns_txt',
        verifiedAt: null,
        lastCheckedAt: null,
        recheckDueAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        save: jest.fn().mockResolvedValue(true),
      };
      D.findOne.mockResolvedValue(domainDoc);

      // Simulate wrong value
      jest.spyOn(dns.promises, 'resolveTxt').mockResolvedValue([['breachradar-verification=wrong']]);
      const wrongRes = await domainService.verifyDomain(userA, domainDoc._id.toString());
      expect(wrongRes.success).toBe(false);
      expect(wrongRes.failureType).toBe('wrong_value');
      expect(domainDoc.lastVerificationFailureType).toBe('wrong_value');
      expect(domainDoc.lastVerificationReason).toContain('Wrong value');
      expect(domainDoc.lastCheckedAt).toBeInstanceOf(Date);
      expect(domainDoc.recheckDueAt).toBeInstanceOf(Date);

      // Simulate DNS timeout
      const timeoutErr: any = new Error('timeout');
      timeoutErr.code = 'ETIMEDOUT';
      jest.spyOn(dns.promises, 'resolveTxt').mockRejectedValue(timeoutErr);
      const timeoutRes = await domainService.verifyDomain(userA, domainDoc._id.toString());
      expect(timeoutRes.failureType).toBe('dns_timeout');
      expect(domainDoc.lastVerificationFailureType).toBe('dns_timeout');
    });

    it('never marks domain verified in bypass mode without DNS TXT and never returns third-party exposures', async () => {
      process.env.DOMAIN_VERIFICATION_BYPASS = 'true';

      const domainDoc: any = {
        _id: new Types.ObjectId(),
        owner: new Types.ObjectId(userA),
        domain: 'thirdparty-corp.com',
        verificationToken: 'real-token',
        status: 'unverified',
        method: 'dns_txt',
        verifiedAt: null,
        lastCheckedAt: null,
        recheckDueAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        save: jest.fn().mockResolvedValue(true),
      };
      D.findOne.mockResolvedValueOnce(domainDoc);

      // Missing TXT record even though bypass is true -> MUST FAIL verification
      const noTxt: any = new Error('ENODATA');
      noTxt.code = 'ENODATA';
      jest.spyOn(dns.promises, 'resolveTxt').mockRejectedValue(noTxt);

      const verifyAttempt = await domainService.verifyDomain(userA, domainDoc._id.toString());
      expect(verifyAttempt.success).toBe(false);
      expect(verifyAttempt.status).toBe('unverified');
      expect(domainDoc.status).toBe('unverified');

      // Also scanVerifiedDomainExposures MUST reject with 403 for unverified third-party domain
      D.findOne.mockResolvedValueOnce(null); // no verified Domain doc
      await expect(
        domainService.scanVerifiedDomainExposures(userA, 'thirdparty-corp.com')
      ).rejects.toMatchObject({
        statusCode: 403,
      });
    });
  });

  // =========================================================================
  // 6. CATALOG REFRESH ADMIN-ONLY, RE-RUN CHECK & USER ISOLATION
  // =========================================================================
  describe('Catalog Access Controls, Re-run Check & Isolation', () => {
    const app = createApp();

    it('rejects normal users calling catalog refresh POST /api/v1/breaches/sync with 403', async () => {
      const res = await request(app)
        .post('/api/v1/breaches/sync')
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('re-run check (dbAndDnsOnly) queries local BreachCatalog + live DNS without calling external provider', async () => {
      D.findOne.mockResolvedValue(null);
      jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([]);
      jest.spyOn(dns.promises, 'resolveTxt').mockImplementation(async () => {
        const err: any = new Error('ENODATA');
        err.code = 'ENODATA';
        throw err;
      });

      const { getBreachProvider } = require('../providers');
      const provider = getBreachProvider();
      const liveDomainBreachesSpy = jest.spyOn(provider, 'lookupDomainBreaches');

      const result = await domainService.searchDomain(userA, 'recheck-target.com', {
        dbAndDnsOnly: true,
        forceDnsRefresh: true,
      });

      expect(liveDomainBreachesSpy).not.toHaveBeenCalled();
      expect(result.catalogBreaches.totalRecordsChecked).toBe(500);
      expect(result.catalogBreaches.lastSyncedAt).toBe('2026-12-01T00:00:00.000Z');
      expect(result.catalogBreaches.searchStatus).toBe('no_matches_in_catalog');
      expect(result.catalogBreaches.note).toBe(
        'No catalog breaches found only means no matching record exists in the currently synced catalog. It does not mean the domain was never breached.'
      );
    });

    it('POST /api/v1/search/domain/recheck succeeds with DB+DNS only and POST /scan-exposures rejects unverified domain', async () => {
      D.findOne.mockResolvedValue(null);
      jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([]);
      jest.spyOn(dns.promises, 'resolveTxt').mockImplementation(async () => {
        const err: any = new Error('ENODATA');
        err.code = 'ENODATA';
        throw err;
      });

      const recheckRes = await request(app)
        .post('/api/v1/search/domain/recheck')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ domain: 'recheck-http.com' });

      expect(recheckRes.status).toBe(200);
      expect(recheckRes.body.success).toBe(true);
      expect(recheckRes.body.data.catalogBreaches.totalRecordsChecked).toBe(500);

      const scanRes = await request(app)
        .post('/api/v1/search/domain/scan-exposures')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ domain: 'recheck-http.com' });

      expect(scanRes.status).toBe(403);
      expect(scanRes.body.success).toBe(false);
    });

    it('enforces per-user isolation on scanVerifiedDomainExposures', async () => {
      // User B tries to scan exposures for domain verified only by User A -> DB query scoped by owner returns null
      D.findOne.mockImplementation(async (query: any) => {
        if (query.owner.toString() === userA && query.domain === 'owned-by-a.com') {
          return { _id: new Types.ObjectId(), domain: 'owned-by-a.com', status: 'verified' };
        }
        return null;
      });

      await expect(
        domainService.scanVerifiedDomainExposures(userB, 'owned-by-a.com')
      ).rejects.toMatchObject({
        statusCode: 403,
      });
    });
  });

  // =========================================================================
  // 7. SECURITY REGRESSION: BYPASS NEVER VERIFIES OR EXPOSES ACCOUNTS
  // =========================================================================
  describe('Security Regression: Bypass Mode Never Grants Verification', () => {
    const app = createApp();
    const W = WatchlistItem as any;

    it('rejects verifyDomain when DNS TXT does not match even with NODE_ENV=development & DOMAIN_VERIFICATION_BYPASS=true, returns 403 on scan-exposures, and searchDomain never writes status "verified"', async () => {
      process.env.NODE_ENV = 'development';
      process.env.DOMAIN_VERIFICATION_BYPASS = 'true';

      const domainId = new Types.ObjectId();
      const domainDoc: any = {
        _id: domainId,
        owner: new Types.ObjectId(userA),
        domain: 'unowned-victim.com',
        verificationToken: 'secret-token-never-matched',
        status: 'unverified',
        method: 'dns_txt',
        verifiedAt: null,
        lastCheckedAt: null,
        recheckDueAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        save: jest.fn().mockResolvedValue(true),
      };

      D.findOne.mockResolvedValueOnce(domainDoc);

      // Mismatched TXT record returned by DNS
      jest.spyOn(dns.promises, 'resolveTxt').mockResolvedValue([
        ['breachradar-verification=wrong-unrelated-token'],
      ]);

      const verifyRes = await domainService.verifyDomain(userA, domainId.toString());
      expect(verifyRes.success).toBe(false);
      expect(verifyRes.status).toBe('unverified');
      expect(domainDoc.status).toBe('unverified');
      expect(domainDoc.verifiedAt).toBeNull();
      expect(domainDoc.save).toHaveBeenCalledTimes(1);

      // Ensure scan-exposures HTTP endpoint returns 403 for this unverified domain
      D.findOne.mockResolvedValueOnce(null); // No verified Domain doc exists
      const scanRes = await request(app)
        .post('/api/v1/search/domain/scan-exposures')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ domain: 'unowned-victim.com' });

      expect(scanRes.status).toBe(403);
      expect(scanRes.body.success).toBe(false);

      // Ensure searchDomain NEVER writes status: "verified" to Domain model
      D.findOne.mockResolvedValueOnce(null);
      jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([]);
      const searchResult = await domainService.searchDomain(userA, 'unowned-victim.com', {
        dbAndDnsOnly: true,
        forceDnsRefresh: true,
      });

      expect(searchResult.isVerifiedDomain).toBe(false);
      expect(domainDoc.status).toBe('unverified');
      expect(D.create).not.toHaveBeenCalled();
      expect(D.updateOne).not.toHaveBeenCalled();
      expect(D.updateMany).not.toHaveBeenCalled();
      expect(D.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('domains:audit supports dry-run (no DB writes) and --fix (reverts mismatched domains & watchlist items, never logs tokens)', async () => {
      const secretTokenA = 'super_secret_token_alpha_987654';
      const secretTokenB = 'super_secret_token_beta_123456';
      const ownerObjA = new Types.ObjectId(userA);
      const ownerObjB = new Types.ObjectId(userB);

      const verifiedDocMatched: any = {
        _id: new Types.ObjectId(),
        owner: ownerObjA,
        domain: 'valid-owned.com',
        verificationToken: secretTokenA,
        status: 'verified',
        verifiedAt: new Date('2026-11-20T00:00:00.000Z'),
        save: jest.fn().mockResolvedValue(true),
      };

      const verifiedDocMismatched: any = {
        _id: new Types.ObjectId(),
        owner: ownerObjB,
        domain: 'bypassed-invalid.com',
        verificationToken: secretTokenB,
        status: 'verified',
        verifiedAt: new Date('2026-11-30T00:00:00.000Z'),
        save: jest.fn().mockResolvedValue(true),
      };

      D.find.mockReturnValue({
        sort: jest.fn().mockResolvedValue([verifiedDocMatched, verifiedDocMismatched]),
      });

      jest.spyOn(domainDnsService, 'verifyOwnership').mockImplementation(async (domain) => {
        if (domain === 'valid-owned.com') return { verified: true };
        return {
          verified: false,
          failureType: 'record_not_found',
          reason: `Record not found: Value "breachradar-verification=${secretTokenB}" missing`,
        };
      });

      const infoSpy = jest.spyOn(logger, 'info').mockImplementation(() => logger);
      const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => logger);

      // 1. Dry-run mode (default): MUST NOT mutate Domain or WatchlistItem
      const drySummary = await auditVerifiedDomains({ fix: false });
      expect(drySummary).toEqual({
        fixMode: false,
        checked: 2,
        matched: 1,
        mismatched: 1,
        updatedDomains: 0,
        updatedWatchlistItems: 0,
      });
      expect(verifiedDocMismatched.status).toBe('verified');
      expect(verifiedDocMismatched.verifiedAt).not.toBeNull();
      expect(verifiedDocMismatched.save).not.toHaveBeenCalled();
      expect(W.updateMany).not.toHaveBeenCalled();

      // 2. --fix mode: MUST revert mismatched Domain & matching WatchlistItem(s)
      W.updateMany.mockResolvedValue({ modifiedCount: 2 });
      const fixSummary = await auditVerifiedDomains({ fix: true });

      expect(fixSummary).toEqual({
        fixMode: true,
        checked: 2,
        matched: 1,
        mismatched: 1,
        updatedDomains: 1,
        updatedWatchlistItems: 2,
      });
      expect(verifiedDocMatched.status).toBe('verified');
      expect(verifiedDocMatched.save).not.toHaveBeenCalled();

      expect(verifiedDocMismatched.status).toBe('unverified');
      expect(verifiedDocMismatched.verifiedAt).toBeNull();
      expect(verifiedDocMismatched.save).toHaveBeenCalledTimes(1);

      expect(W.updateMany).toHaveBeenCalledWith(
        {
          owner: ownerObjB,
          type: 'domain',
          valueHash: hashWatchlistValue('bypassed-invalid.com'),
        },
        {
          $set: {
            status: 'unverified',
            updatedAt: expect.any(Date),
          },
        }
      );

      // Verify neither token was ever logged
      const allLoggedLines = [
        ...infoSpy.mock.calls.map((c) => JSON.stringify(c)),
        ...warnSpy.mock.calls.map((c) => JSON.stringify(c)),
      ].join('\n');

      expect(allLoggedLines).not.toContain(secretTokenA);
      expect(allLoggedLines).not.toContain(secretTokenB);
    });
  });
});
