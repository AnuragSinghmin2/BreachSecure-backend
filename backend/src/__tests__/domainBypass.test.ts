import { Types } from 'mongoose';
import dns from 'dns';
import { domainService, isTestDemoDomain, getSyntheticDemoAccounts } from '../services/domain.service';
import { isDomainVerificationBypassActive } from '../config/env';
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

describe('Domain Ownership Verification Bypass Mode', () => {
  const originalEnv = process.env;
  const userA = new Types.ObjectId().toString();
  const userB = new Types.ObjectId().toString();

  const D = Domain as any;
  const BC = BreachCatalog as any;
  const DSH = DomainSearchHistory as any;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    process.env.NODE_ENV = 'development';
    process.env.DOMAIN_VERIFICATION_BYPASS = 'true';

    // Default DNS posture mocks
    jest.spyOn(dns.promises, 'resolveMx').mockResolvedValue([
      { exchange: 'mail.example.com', priority: 10 },
    ]);
    jest.spyOn(dns.promises, 'resolveTxt').mockResolvedValue([
      ['v=spf1 include:_spf.example.com ~all'],
    ]);

    // Default mock implementations
    BC.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([]),
      }),
    });
    DSH.create.mockResolvedValue({});
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  // =========================================================================
  // TEST 1: Development Bypass Enabled
  // =========================================================================
  it('1. enables development bypass when NODE_ENV is development and DOMAIN_VERIFICATION_BYPASS is true', async () => {
    process.env.NODE_ENV = 'development';
    process.env.DOMAIN_VERIFICATION_BYPASS = 'true';

    expect(isDomainVerificationBypassActive()).toBe(true);

    D.findOne.mockResolvedValue(null); // Unverified domain

    const result = await domainService.searchDomain(userA, 'test-company.com');

    expect(result.bypassActive).toBe(true);
    expect(result.domain).toBe('test-company.com');
    expect(result.isVerifiedDomain).toBe(false); // Does not falsely mark ownership as verified
  });

  // =========================================================================
  // TEST 2: Development Bypass Disabled
  // =========================================================================
  it('2. disables bypass when DOMAIN_VERIFICATION_BYPASS is false', async () => {
    process.env.NODE_ENV = 'development';
    process.env.DOMAIN_VERIFICATION_BYPASS = 'false';

    expect(isDomainVerificationBypassActive()).toBe(false);

    D.findOne.mockResolvedValue(null);

    const result = await domainService.searchDomain(userA, 'test-company.com');

    expect(result.bypassActive).toBe(false);
    expect(result.isVerifiedDomain).toBe(false);
    expect(result.exposedAccounts.status).toBe('unverified');
    expect(result.exposedAccounts.accounts).toEqual([]);
    expect(result.exposedAccounts.isDemoData).toBeFalsy();
    expect(result.exposedAccounts.message).toContain('Domain ownership verification required');
  });

  // =========================================================================
  // TEST 3: Production Bypass Rejection
  // =========================================================================
  it('3. strictly rejects bypass in production even if DOMAIN_VERIFICATION_BYPASS is true', async () => {
    process.env.NODE_ENV = 'production';
    process.env.DOMAIN_VERIFICATION_BYPASS = 'true';

    expect(isDomainVerificationBypassActive()).toBe(false);

    D.findOne.mockResolvedValue(null);

    const result = await domainService.searchDomain(userA, 'test-company.com');

    expect(result.bypassActive).toBe(false);
    expect(result.exposedAccounts.status).toBe('unverified');
  });

  // =========================================================================
  // TEST 4: Unverified Domain Remains Unverified in MongoDB
  // =========================================================================
  it('4. ensures unverified domain status in MongoDB is never changed by bypass search', async () => {
    process.env.NODE_ENV = 'development';
    process.env.DOMAIN_VERIFICATION_BYPASS = 'true';

    const domainDoc = {
      _id: new Types.ObjectId(),
      domain: 'unverified-client.com',
      owner: new Types.ObjectId(userA),
      status: 'unverified',
      verifiedAt: null,
      save: jest.fn().mockResolvedValue(true),
    };

    D.findOne.mockResolvedValue(null); // No verified record found

    const result = await domainService.searchDomain(userA, 'unverified-client.com');

    expect(result.isVerifiedDomain).toBe(false);
    // Domain.save must never be called to mark it verified
    expect(domainDoc.save).not.toHaveBeenCalled();
    expect(D.create).not.toHaveBeenCalled();
    expect(D.updateOne).not.toHaveBeenCalled();
    expect(D.updateMany).not.toHaveBeenCalled();
  });

  // =========================================================================
  // TEST 5: Normal DNS Verification Still Works
  // =========================================================================
  it('5. verifies that normal DNS TXT ownership verification still functions properly', async () => {
    const testToken = 'abc123def456token';
    const domainDoc: any = {
      _id: new Types.ObjectId(),
      domain: 'genuine-company.com',
      owner: new Types.ObjectId(userA),
      verificationToken: testToken,
      status: 'unverified',
      verifiedAt: null,
      lastCheckedAt: null,
      recheckDueAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      save: jest.fn().mockResolvedValue(true),
    };

    D.findOne.mockResolvedValue(domainDoc);
    (WatchlistItem as any).updateMany.mockResolvedValue({ modifiedCount: 1 });

    // Matching TXT record at _breachradar.genuine-company.com
    jest.spyOn(dns.promises, 'resolveTxt').mockResolvedValue([
      [`breachradar-verification=${testToken}`],
    ]);

    const verifyRes = await domainService.verifyDomain(userA, domainDoc._id.toString());

    expect(verifyRes.success).toBe(true);
    expect(verifyRes.status).toBe('verified');
    expect(domainDoc.status).toBe('verified');
    expect(domainDoc.save).toHaveBeenCalled();
  });

  // =========================================================================
  // TEST 6: DNS Posture Analysis Works in Bypass Mode
  // =========================================================================
  it('6. executes live DNS posture analysis (MX, SPF, DMARC) in bypass mode', async () => {
    process.env.NODE_ENV = 'development';
    process.env.DOMAIN_VERIFICATION_BYPASS = 'true';

    D.findOne.mockResolvedValue(null);

    const result = await domainService.searchDomain(userA, 'example.com');

    expect(result.dnsPosture).toBeDefined();
    expect(result.dnsPosture.mx.present).toBe(true);
    expect(result.dnsPosture.mx.records).toEqual(['10 mail.example.com']);
    expect(result.dnsPosture.spf.present).toBe(true);
    expect(result.dnsPosture.source).toBe('Live DNS Records');
  });

  // =========================================================================
  // TEST 7: Public Breach Catalog Results Work
  // =========================================================================
  it('7. returns public breach catalog results for domain in bypass mode', async () => {
    process.env.NODE_ENV = 'development';
    process.env.DOMAIN_VERIFICATION_BYPASS = 'true';

    D.findOne.mockResolvedValue(null);

    const mockCatalogItems = [
      {
        _id: new Types.ObjectId(),
        name: 'Historic Breach Incident',
        domain: 'example.com',
        breachedDate: '2023-01-01',
        recordsCount: 50000,
        dataClasses: ['Email addresses', 'Passwords'],
        severity: 'High',
      },
    ];

    BC.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(mockCatalogItems),
      }),
    });

    const result = await domainService.searchDomain(userA, 'example.com');

    expect(result.catalogBreaches.total).toBe(1);
    expect(result.catalogBreaches.items[0].name).toBe('Historic Breach Incident');
    expect(result.catalogBreaches.source).toBe('BreachRadar Breach Catalog');
  });

  // =========================================================================
  // TEST 8: Synthetic Demo Data is Clearly Identified
  // =========================================================================
  it('8. provides synthetic demo records clearly labeled as DEMO DATA for test domains', async () => {
    process.env.NODE_ENV = 'development';
    process.env.DOMAIN_VERIFICATION_BYPASS = 'true';

    D.findOne.mockResolvedValue(null);

    expect(isTestDemoDomain('example.com')).toBe(true);
    expect(isTestDemoDomain('test.com')).toBe(true);
    expect(isTestDemoDomain('test-company.com')).toBe(true);

    const result = await domainService.searchDomain(userA, 'example.com');

    expect(result.exposedAccounts.status).toBe('demo_data');
    expect(result.exposedAccounts.isDemoData).toBe(true);
    expect(result.exposedAccounts.source).toContain('DEMO');
    expect(result.exposedAccounts.disclosure).toContain('DEMO DATA');
    expect(result.exposedAccounts.accounts.length).toBeGreaterThan(0);

    for (const acc of result.exposedAccounts.accounts) {
      expect(acc.isDemoData).toBe(true);
      expect(acc.breachName).toContain('(DEMO DATA)');
      expect(acc.maskedEmail).toMatch(/^.+@example\.com$/);
    }
  });

  // =========================================================================
  // TEST 9: Real Private Account Exposure Remains Protected
  // =========================================================================
  it('9. protects third-party private account data when searching non-test unverified domains', async () => {
    process.env.NODE_ENV = 'development';
    process.env.DOMAIN_VERIFICATION_BYPASS = 'true';

    D.findOne.mockResolvedValue(null);

    // Searching a real third-party domain that is NOT in the test domains list
    expect(isTestDemoDomain('target-corp.com')).toBe(false);

    const result = await domainService.searchDomain(userA, 'target-corp.com');

    expect(result.bypassActive).toBe(true);
    expect(result.isVerifiedDomain).toBe(false);
    expect(result.exposedAccounts.status).toBe('unverified');
    // Crucial: Must NOT expose real accounts or fake discoveries for third-party domains
    expect(result.exposedAccounts.accounts).toEqual([]);
    expect(result.exposedAccounts.message).toContain('Real employee account credential disclosures require genuine domain ownership verification');
  });

  // =========================================================================
  // TEST 10: Cross-User Data Access Remains Blocked
  // =========================================================================
  it('10. preserves per-user isolation and blocks cross-user data access', async () => {
    process.env.NODE_ENV = 'development';
    process.env.DOMAIN_VERIFICATION_BYPASS = 'true';

    // Mock search history count & find scoped to userId
    DSH.countDocuments.mockImplementation(async (query: any) => {
      if (query.userId.toString() === userA) return 1;
      return 0;
    });

    DSH.find.mockImplementation((query: any) => ({
      sort: jest.fn().mockReturnValue({
        skip: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue(
              query.userId.toString() === userA
                ? [
                    {
                      _id: new Types.ObjectId(),
                      domain: 'usera-domain.com',
                      searchedAt: new Date(),
                      catalogBreachesCount: 0,
                      isVerifiedDomain: false,
                      hasDmarc: true,
                      hasSpf: true,
                    },
                  ]
                : []
            ),
          }),
        }),
      }),
    }));

    // User A checks history
    const historyA = await domainService.getSearchHistory(userA);
    expect(historyA.total).toBe(1);
    expect(historyA.history[0].domain).toBe('usera-domain.com');

    // User B checks history -> isolated, returns 0 items
    const historyB = await domainService.getSearchHistory(userB);
    expect(historyB.total).toBe(0);
    expect(historyB.history).toEqual([]);
  });
});
