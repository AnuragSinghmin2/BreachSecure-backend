import { Types } from 'mongoose';
import dns from 'dns';
import http from 'http';
import https from 'https';
import { validateDomainString } from '../validators/domain.validator';
import { domainDnsService } from '../services/domainDns.service';
import { domainService } from '../services/domain.service';
import { Domain } from '../models/Domain';
import { BreachCatalog } from '../models/BreachCatalog';
import { WatchlistItem } from '../models/WatchlistItem';
import { DomainSearchHistory } from '../models/DomainSearchHistory';
import { organizationService } from '../services/organization.service';

jest.mock('../models/Domain');
jest.mock('../models/BreachCatalog');
jest.mock('../models/WatchlistItem');
jest.mock('../models/DomainSearchHistory');
jest.mock('../services/organization.service');
jest.mock('../utils/audit', () => ({
  writeAudit: jest.fn().mockResolvedValue(undefined),
}));

describe('Step 4: Domain Search, DNS Posture & Ownership Verification', () => {
  const userA = new Types.ObjectId().toString();
  const userB = new Types.ObjectId().toString();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  // =========================================================================
  // 1. DOMAIN VALIDATION EDGE CASES
  // =========================================================================
  describe('Domain Validator (RFC 1035 / RFC 1123, IDN, SSRF Rejection)', () => {
    it('accepts valid standard domain names and normalizes to lowercase', () => {
      const result = validateDomainString('Acme-Corp.Com');
      expect(result.valid).toBe(true);
      expect(result.normalized).toBe('acme-corp.com');
    });

    it('handles internationalized domain names (IDN / Punycode) safely', () => {
      const result = validateDomainString('münchen.de');
      expect(result.valid).toBe(true);
      expect(result.normalized).toBe('xn--mnchen-3ya.de');
    });

    it('rejects IPv4 addresses', () => {
      expect(validateDomainString('192.168.1.1').valid).toBe(false);
      expect(validateDomainString('127.0.0.1').valid).toBe(false);
      expect(validateDomainString('8.8.8.8').valid).toBe(false);
      expect(validateDomainString('10.0.0.1').error).toContain('IP addresses are not permitted');
    });

    it('rejects IPv6 addresses', () => {
      expect(validateDomainString('::1').valid).toBe(false);
      expect(validateDomainString('2001:db8::1').valid).toBe(false);
    });

    it('rejects localhost and subdomains of localhost', () => {
      expect(validateDomainString('localhost').valid).toBe(false);
      expect(validateDomainString('api.localhost').valid).toBe(false);
    });

    it('rejects internal non-routable suffixes (.local, .internal, .lan, .corp, etc.)', () => {
      const internalDomains = [
        'server.local',
        'auth.internal',
        'dev.lan',
        'intranet.home',
        'corp.corp',
        'database.test',
        'service.example',
        'gateway.invalid',
      ];
      for (const d of internalDomains) {
        const res = validateDomainString(d);
        expect(res.valid).toBe(false);
        expect(res.error).toContain('Internal and non-routable domains');
      }
    });

    it('rejects URLs, paths, protocols, and port numbers', () => {
      expect(validateDomainString('https://google.com').valid).toBe(false);
      expect(validateDomainString('http://example.com').valid).toBe(false);
      expect(validateDomainString('example.com/path').valid).toBe(false);
      expect(validateDomainString('example.com:8080').valid).toBe(false);
      expect(validateDomainString('user@example.com').valid).toBe(false);
    });

    it('rejects wildcards', () => {
      expect(validateDomainString('*.example.com').valid).toBe(false);
    });

    it('rejects single-label domains without public TLD', () => {
      expect(validateDomainString('mycompany').valid).toBe(false);
      expect(validateDomainString('corp').valid).toBe(false);
    });

    it('rejects labels exceeding 63 characters and total length exceeding 253 characters', () => {
      const tooLongLabel = 'a'.repeat(64) + '.com';
      expect(validateDomainString(tooLongLabel).valid).toBe(false);

      const tooLongTotal =
        'a'.repeat(60) +
        '.' +
        'b'.repeat(60) +
        '.' +
        'c'.repeat(60) +
        '.' +
        'd'.repeat(60) +
        '.' +
        'e'.repeat(20) +
        '.com';
      expect(validateDomainString(tooLongTotal).valid).toBe(false);
      expect(validateDomainString(tooLongTotal).error).toContain('Domain name cannot exceed 253 characters');
    });

    it('rejects leading and trailing hyphens on labels', () => {
      expect(validateDomainString('-example.com').valid).toBe(false);
      expect(validateDomainString('example-.com').valid).toBe(false);
    });
  });

  // =========================================================================
  // 2. DNS OWNERSHIP VERIFICATION & POSTURE
  // =========================================================================
  describe('DomainDnsService (DNS TXT Verification & Posture)', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('successfully verifies ownership when DNS TXT record matches', async () => {
      const testToken = '7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c';
      jest.spyOn(dns.promises, 'resolveTxt').mockResolvedValue([
        [`breachradar-verification=${testToken}`],
      ]);

      const res = await domainDnsService.verifyOwnership('test-company.com', testToken);
      expect(res.verified).toBe(true);
      expect(dns.promises.resolveTxt).toHaveBeenCalledWith('_breachradar.test-company.com');
    });

    it('fails verification when TXT record is missing (ENODATA or ENOTFOUND)', async () => {
      const err: any = new Error('queryTxt ENODATA _breachradar.test-company.com');
      err.code = 'ENODATA';
      jest.spyOn(dns.promises, 'resolveTxt').mockRejectedValue(err);

      const res = await domainDnsService.verifyOwnership('test-company.com', 'some-token');
      expect(res.verified).toBe(false);
      expect(res.reason).toContain('No TXT record found');
    });

    it('fails verification when TXT record contains wrong token', async () => {
      jest.spyOn(dns.promises, 'resolveTxt').mockResolvedValue([
        ['breachradar-verification=wrong-token-value'],
      ]);

      const res = await domainDnsService.verifyOwnership('test-company.com', 'expected-token');
      expect(res.verified).toBe(false);
      expect(res.reason).toContain('did not contain the expected token');
    });

    it('fails gracefully when DNS resolution times out', async () => {
      const err: any = new Error('DNS timeout');
      err.code = 'ETIMEDOUT';
      jest.spyOn(dns.promises, 'resolveTxt').mockRejectedValue(err);

      const res = await domainDnsService.verifyOwnership('test-company.com', 'my-token');
      expect(res.verified).toBe(false);
      expect(res.reason).toContain('timed out');
    });

    it('evaluates DNS email-security posture (MX, SPF, DMARC)', async () => {
      jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([
        { exchange: 'mail.test-company.com', priority: 10 },
      ]);

      jest.spyOn(dns.promises, 'resolveTxt').mockImplementation(async (host: string) => {
        if (host === 'test-company.com') {
          return [['v=spf1 include:_spf.google.com ~all']];
        }
        if (host === '_dmarc.test-company.com') {
          return [['v=DMARC1; p=reject; rua=mailto:dmarc@test-company.com']];
        }
        return [];
      });

      const posture = await domainDnsService.getDnsPosture('test-company.com');

      expect(posture.mx.present).toBe(true);
      expect(posture.mx.records[0]).toContain('mail.test-company.com');

      expect(posture.spf.present).toBe(true);
      expect(posture.spf.strength).toBe('SoftFail (~all)');

      expect(posture.dmarc.present).toBe(true);
      expect(posture.dmarc.policy).toBe('reject');

      expect(posture.disclaimer).toContain('not employee account exposure');
    });
  });

  // =========================================================================
  // 3. USER ISOLATION & PLAN LIMIT ENFORCEMENT
  // =========================================================================
  describe('DomainService (Isolation & Quota)', () => {
    const D = Domain as any;
    const W = WatchlistItem as any;

    it('blocks domain creation when free user exceeds plan limit (1 domain)', async () => {
      (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue(null);
      D.countDocuments.mockResolvedValue(1); // Free plan limit is 1

      await expect(
        domainService.addDomain(userA, 'another-corp.com')
      ).rejects.toMatchObject({
        statusCode: 403,
        message: expect.stringContaining('plan limit'),
      });
    });

    it('creates domain with unverified status and unique token when within limit', async () => {
      (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue(null);
      D.countDocuments.mockResolvedValue(0);
      D.findOne.mockResolvedValue(null);

      const mockSavedId = new Types.ObjectId();
      const mockCreated = {
        _id: mockSavedId,
        domain: 'acme.com',
        owner: new Types.ObjectId(userA),
        status: 'unverified',
        method: 'dns_txt',
        verificationToken: '7f8a9b0c1d2e3f4a5b6c7d8e',
        verifiedAt: null,
        lastCheckedAt: null,
        recheckDueAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        save: jest.fn().mockResolvedValue(true),
      };

      // Mock Domain constructor
      D.mockImplementation(function (data: any) {
        return {
          ...data,
          _id: mockSavedId,
          createdAt: new Date(),
          updatedAt: new Date(),
          save: jest.fn().mockResolvedValue(true),
        };
      });

      const created = await domainService.addDomain(userA, 'acme.com');
      expect(created.domain).toBe('acme.com');
      expect(created.status).toBe('unverified');
      expect(created.txtRecordName).toBe('_breachradar.acme.com');
      expect(created.txtRecordValue).toContain('breachradar-verification=');
    });

    it('enforces user isolation: User B cannot verify User A domain', async () => {
      const domainId = new Types.ObjectId().toString();
      D.findOne.mockResolvedValue(null);

      await expect(
        domainService.verifyDomain(userB, domainId)
      ).rejects.toMatchObject({
        statusCode: 404,
        message: expect.stringContaining('not found'),
      });
    });

    it('enforces user isolation: User B cannot delete User A domain', async () => {
      const domainId = new Types.ObjectId().toString();
      D.findOneAndDelete.mockResolvedValue(null);

      await expect(
        domainService.deleteDomain(userB, domainId)
      ).rejects.toMatchObject({
        statusCode: 404,
        message: expect.stringContaining('not found'),
      });
    });

    it('syncs watchlist status to verified when domain verification succeeds', async () => {
      const domainDoc = {
        _id: new Types.ObjectId(),
        domain: 'verified-corp.com',
        owner: new Types.ObjectId(userA),
        status: 'unverified',
        method: 'dns_txt',
        verificationToken: 'token-abc',
        verifiedAt: null,
        lastCheckedAt: null,
        save: jest.fn().mockResolvedValue(true),
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      D.findOne.mockResolvedValue(domainDoc);

      jest.spyOn(domainDnsService, 'verifyOwnership').mockResolvedValue({ verified: true });
      W.updateMany.mockResolvedValue({ modifiedCount: 1 });

      const res = await domainService.verifyDomain(userA, domainDoc._id.toString());
      expect(res.success).toBe(true);
      expect(res.status).toBe('verified');
      expect(domainDoc.status).toBe('verified');
      expect(W.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          owner: new Types.ObjectId(userA),
          type: 'domain',
        }),
        { $set: { status: 'verified', updatedAt: expect.any(Date) } }
      );
    });
  });

  // =========================================================================
  // 4. PUBLIC CHECK & EXPOSED ACCOUNTS PRIVACY
  // =========================================================================
  describe('Domain Search: Public Check vs Verified Exposed Accounts', () => {
    const B = BreachCatalog as any;
    const D = Domain as any;
    const H = DomainSearchHistory as any;

    beforeEach(() => {
      B.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            {
              _id: new Types.ObjectId(),
              name: 'Acme Breach 2024',
              domain: 'target.com',
              breachedDate: '2024-01-15',
              pwnCount: 50000,
              dataClasses: ['Email addresses', 'Passwords'],
              severity: 'High',
              isVerified: true,
            },
          ]),
        }),
      });

      H.create.mockResolvedValue({});

      jest.spyOn(domainDnsService, 'getDnsPosture').mockResolvedValue({
        mx: { present: true, records: ['10 mail.target.com'], details: 'MX ok' },
        spf: { present: true, strength: 'SoftFail (~all)', details: 'SPF ok' },
        dmarc: { present: true, policy: 'reject', details: 'DMARC ok' },
        disclaimer: 'DNS posture indicates configuration, not employee account exposure.',
        source: 'Live DNS',
      });
    });

    it('returns catalog breaches and DNS posture for unverified domains, but NEVER employee accounts', async () => {
      D.findOne.mockResolvedValue(null);

      const result = await domainService.searchDomain(userA, 'target.com');

      expect(result.domain).toBe('target.com');
      expect(result.isVerifiedDomain).toBe(false);

      // Catalog breaches present
      expect(result.catalogBreaches.total).toBe(1);
      expect(result.catalogBreaches.items[0].name).toBe('Acme Breach 2024');

      // DNS posture present
      expect(result.dnsPosture.dmarc.policy).toBe('reject');

      // Exposed accounts strictly protected
      expect(result.exposedAccounts.status).toBe('unverified');
      expect(result.exposedAccounts.accounts).toEqual([]);
      expect(result.exposedAccounts.message).toContain('verify ownership using a DNS TXT record');
    });

    it('returns needs_api_key state for verified domains when XPOSEDORNOT_API_KEY is not set', async () => {
      D.findOne.mockResolvedValue({
        _id: new Types.ObjectId(),
        domain: 'target.com',
        owner: new Types.ObjectId(userA),
        status: 'verified',
      });

      const originalKey = process.env.XPOSEDORNOT_API_KEY;
      delete process.env.XPOSEDORNOT_API_KEY;

      try {
        const result = await domainService.searchDomain(userA, 'target.com');

        expect(result.isVerifiedDomain).toBe(true);
        expect(result.exposedAccounts.status).toBe('needs_api_key');
        expect(result.exposedAccounts.accounts).toEqual([]);
        expect(result.exposedAccounts.message).toContain('XPOSEDORNOT_API_KEY');
      } finally {
        if (originalKey) process.env.XPOSEDORNOT_API_KEY = originalKey;
      }
    });

    it('returns not_available_for_domain for verified domain when provider has no data (never shows clean)', async () => {
      D.findOne.mockResolvedValue({
        _id: new Types.ObjectId(),
        domain: 'target.com',
        owner: new Types.ObjectId(userA),
        status: 'verified',
      });

      const { getBreachProvider } = require('../providers');
      const provider = getBreachProvider();
      const lookupSpy = jest.spyOn(provider, 'lookupDomain').mockResolvedValue({
        found: false,
        domain: 'target.com',
        breachCount: 0,
        breaches: [],
        supported: false,
        status: 'not_available_for_domain',
        message: 'We could not check exposed accounts for this domain with the current data source.',
        accounts: [],
        employeeCountExposed: 0,
      });

      try {
        const result = await domainService.searchDomain(userA, 'target.com');

        expect(result.isVerifiedDomain).toBe(true);
        expect(result.exposedAccounts.status).toBe('not_available_for_domain');
        expect(result.exposedAccounts.accounts).toEqual([]);
        expect(result.exposedAccounts.message).toContain('We could not check exposed accounts for this domain with the current data source');
      } finally {
        lookupSpy.mockRestore();
      }
    });

    it('converts empty provider accounts response to not_available_for_domain (never clean)', async () => {
      D.findOne.mockResolvedValue({
        _id: new Types.ObjectId(),
        domain: 'target.com',
        owner: new Types.ObjectId(userA),
        status: 'verified',
      });

      const { getBreachProvider } = require('../providers');
      const provider = getBreachProvider();
      const lookupSpy = jest.spyOn(provider, 'lookupDomain').mockResolvedValue({
        found: false,
        domain: 'target.com',
        breachCount: 0,
        breaches: [],
        supported: true,
        status: 'verified_available',
        accounts: [], // Empty response
        employeeCountExposed: 0,
      });

      try {
        const result = await domainService.searchDomain(userA, 'target.com');

        // Must guard against presenting empty response as "clean"
        expect(result.exposedAccounts.status).toBe('not_available_for_domain');
        expect(result.exposedAccounts.accounts).toEqual([]);
        expect(result.exposedAccounts.message).toContain('We could not check exposed accounts for this domain with the current data source');
      } finally {
        lookupSpy.mockRestore();
      }
    });
  });

  // =========================================================================
  // 5. SSRF PREVENTION VERIFICATION
  // =========================================================================
  describe('SSRF Prevention (Zero HTTP to User Domains)', () => {
    it('never makes HTTP or HTTPS calls to user-supplied hostnames during verification or posture check', async () => {
      const httpSpy = jest.spyOn(http, 'request');
      const httpsSpy = jest.spyOn(https, 'request');

      jest.spyOn(dns.promises, 'resolveTxt').mockResolvedValue([]);
      jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([]);

      await domainDnsService.verifyOwnership('malicious-internal-host.com', 'test-token');
      await domainDnsService.getDnsPosture('malicious-internal-host.com');

      expect(httpSpy).not.toHaveBeenCalled();
      expect(httpsSpy).not.toHaveBeenCalled();

      httpSpy.mockRestore();
      httpsSpy.mockRestore();
    });
  });
});
