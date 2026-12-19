import { emailSearchService } from '../services/emailSearch.service';
import { breachCatalogService } from '../services/breachCatalog.service';
import { emailService } from '../services/email.service';
import { organizationService } from '../services/organization.service';
import { SearchHistory } from '../models/SearchHistory';
import { EmailVerificationOtp } from '../models/EmailVerificationOtp';
import { AuditLog } from '../models/AuditLog';
import { getBreachProvider } from '../providers';
import { AppError } from '../middleware/error.middleware';

jest.mock('../services/breachCatalog.service');
jest.mock('../services/email.service');
jest.mock('../services/organization.service');
jest.mock('../providers');
jest.mock('../models/SearchHistory');
jest.mock('../models/EmailVerificationOtp');
jest.mock('../models/AuditLog', () => ({
  AuditLog: {
    create: jest.fn().mockResolvedValue({}),
  },
}));

describe('EmailSearchService', () => {
  const mockProvider = {
    lookupEmail: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (getBreachProvider as jest.Mock).mockReturnValue(mockProvider);
  });

  describe('Severity Calculation Formula', () => {
    it('returns score 0 and Low for 0 breaches', () => {
      const result = emailSearchService.computeSeverity([]);
      expect(result.score).toBe(0);
      expect(result.label).toBe('Low');
    });

    it('assigns Critical severity when plaintext or password data class is compromised', () => {
      const breaches: any[] = [
        {
          name: 'CriticalLeak',
          dataClasses: ['Email addresses', 'Passwords', 'Credit cards'],
          recordsCount: 500000,
        },
      ];

      const result = emailSearchService.computeSeverity(breaches);
      expect(result.score).toBeGreaterThanOrEqual(70);
      expect(result.label).toBe('Critical');
    });

    it('assigns Medium severity when only low/medium classes are exposed', () => {
      const breaches: any[] = [
        {
          name: 'SurveyLeak',
          dataClasses: ['Email addresses', 'Usernames', 'IP addresses'],
          recordsCount: 10000,
        },
      ];

      const result = emailSearchService.computeSeverity(breaches);
      expect(result.score).toBeGreaterThanOrEqual(30);
      expect(['Low', 'Medium']).toContain(result.label);
    });
  });

  describe('Email Masking Utility', () => {
    it('masks the username portion while preserving first, last character and domain', () => {
      expect(emailSearchService.maskEmail('mrityunjay@example.com')).toBe('m***y@example.com');
      expect(emailSearchService.maskEmail('john.doe@company.org')).toBe('j***e@company.org');
    });
  });

  describe('Abuse Protection & OTP Verification', () => {
    const user = { id: 'user_123', email: 'owner@example.com' };

    it('allows searching own account email directly without OTP', async () => {
      (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue(null);
      mockProvider.lookupEmail.mockResolvedValueOnce({
        found: true,
        email: 'owner@example.com',
        breachCount: 1,
        rawBreachNames: ['Adobe'],
      });
      (breachCatalogService.enrichBreachNames as jest.Mock).mockResolvedValueOnce([
        {
          name: 'Adobe',
          recordsCount: 150000000,
          dataClasses: ['Email addresses', 'Passwords'],
          severity: 'High',
        },
      ]);
      (SearchHistory.create as jest.Mock).mockResolvedValueOnce({});

      const result = await emailSearchService.searchEmail(user, 'owner@example.com');

      expect(result.requiresVerification).toBe(false);
      expect(result.breachCount).toBe(1);
      expect(mockProvider.lookupEmail).toHaveBeenCalledWith('owner@example.com');
    });

    it('requires OTP verification when searching another user email without a code', async () => {
      (EmailVerificationOtp.findOne as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      const result = await emailSearchService.searchEmail(user, 'target@stranger.org');

      expect(result.requiresVerification).toBe(true);
      expect(result.message).toContain('Ownership verification required');
      expect(mockProvider.lookupEmail).not.toHaveBeenCalled();
    });

    it('bypasses ownership verification when bypassVerification is true', async () => {
      (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue(null);
      mockProvider.lookupEmail.mockResolvedValueOnce({
        found: true,
        email: 'stranger@external.org',
        breachCount: 1,
        rawBreachNames: ['Canva'],
      });
      (breachCatalogService.enrichBreachNames as jest.Mock).mockResolvedValueOnce([
        {
          name: 'Canva',
          recordsCount: 137000000,
          dataClasses: ['Email addresses'],
          severity: 'Low',
        },
      ]);
      (SearchHistory.create as jest.Mock).mockResolvedValueOnce({});

      const result = await emailSearchService.searchEmail(
        user,
        'stranger@external.org',
        undefined,
        true
      );

      expect(result.requiresVerification).toBe(false);
      expect(result.bypassedVerification).toBe(true);
      expect(mockProvider.lookupEmail).toHaveBeenCalledWith('stranger@external.org');
    });

    it('dispatches an OTP email when requestVerificationOtp is called', async () => {
      (EmailVerificationOtp.findOneAndUpdate as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue({}),
      });

      const result = await emailSearchService.requestVerificationOtp(user, 'target@stranger.org');

      expect(result.success).toBe(true);
      expect(emailService.sendSearchOtp).toHaveBeenCalledWith('target@stranger.org', expect.stringMatching(/^\d{6}$/));
    });

    it('rejects an invalid OTP code with 400 and increments attempts', async () => {
      const mockRecord = {
        otpHash: 'correct_hash',
        attempts: 0,
        save: jest.fn().mockResolvedValue({}),
      };
      (EmailVerificationOtp.findOne as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockRecord),
      });

      await expect(
        emailSearchService.verifyOwnershipOtp('user_123', 'target@stranger.org', '000000')
      ).rejects.toThrow(AppError);

      expect(mockRecord.attempts).toBe(1);
      expect(mockRecord.save).toHaveBeenCalled();
    });
  });

  describe('Search Quota Enforcement', () => {
    it('throws 403 when user has exceeded their monthly plan search quota', async () => {
      (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue({
        _id: 'org_123',
      });
      (organizationService.getSubscriptionForOrg as jest.Mock).mockResolvedValue({
        planId: { searchLimit: 5 },
      });
      (SearchHistory.countDocuments as jest.Mock).mockResolvedValue(5);

      await expect(
        emailSearchService.checkSearchQuota('user_123')
      ).rejects.toMatchObject({ statusCode: 403 });
    });
  });

  describe('Search History Retrieval', () => {
    it('returns paginated masked search history', async () => {
      (SearchHistory.countDocuments as jest.Mock).mockResolvedValue(1);
      const findChain = {
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([
          {
            _id: 'hist_1',
            maskedEmail: 't***t@test.io',
            breachCount: 2,
            breachNames: ['Adobe', 'Canva'],
            severity: 'High',
            searchedAt: new Date('2026-11-19T10:00:00Z'),
          },
        ]),
      };
      (SearchHistory.find as jest.Mock).mockReturnValue(findChain);

      const result = await emailSearchService.getSearchHistory('user_123', 1, 10);

      expect(result.total).toBe(1);
      expect(result.history).toHaveLength(1);
      expect(result.history[0].maskedEmail).toBe('t***t@test.io');
      expect(result.history[0].breachCount).toBe(2);
    });
  });
});
