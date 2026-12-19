import { Types } from 'mongoose';
import { watchlistService } from '../services/watchlist.service';
import { WatchlistItem } from '../models/WatchlistItem';
import { EmailVerificationOtp } from '../models/EmailVerificationOtp';
import { emailSearchService } from '../services/emailSearch.service';
import { organizationService } from '../services/organization.service';
import { encryptText, decryptText, hashWatchlistValue, maskWatchlistValue } from '../utils/encryption';
import { AppError } from '../middleware/error.middleware';

jest.mock('../models/WatchlistItem');
jest.mock('../models/EmailVerificationOtp');
jest.mock('../services/emailSearch.service');
jest.mock('../services/organization.service');
jest.mock('../utils/audit', () => ({
  writeAudit: jest.fn().mockResolvedValue(undefined),
}));

describe('WatchlistService & Encryption Logic', () => {
  const mockUser = {
    id: new Types.ObjectId().toString(),
    email: 'analyst@radar.test',
    role: 'user',
  };

  const W = WatchlistItem as any;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Data-at-Rest Encryption Utilities', () => {
    it('encrypts and decrypts strings accurately via AES-256-GCM', () => {
      const plaintext = 'sensitive-target@corporate.io';
      const encrypted = encryptText(plaintext);

      expect(encrypted).not.toEqual(plaintext);
      expect(encrypted.split(':')).toHaveLength(3); // iv:authTag:ciphertext

      const decrypted = decryptText(encrypted);
      expect(decrypted).toBe(plaintext);
    });

    it('generates consistent SHA-256 hashes for normalized values', () => {
      const hash1 = hashWatchlistValue(' target@example.com ');
      const hash2 = hashWatchlistValue('TARGET@EXAMPLE.COM');
      expect(hash1).toBe(hash2);
      expect(hash1).toHaveLength(64);
    });

    it('masks watched values to protect privacy in logs', () => {
      expect(maskWatchlistValue('email', 'mrityunjay@mail.com')).toBe('m***y@mail.com');
      expect(maskWatchlistValue('domain', 'freelancer.com')).toBe('f***r.com');
      expect(maskWatchlistValue('ip', '194.26.29.11')).toBe('194.26.***.***');
      expect(maskWatchlistValue('keyword', 'crypto wallet seed')).toBe('c***d');
    });
  });

  describe('Plan Quota & Limit Enforcement', () => {
    it('resolves default limits correctly based on plan slug', async () => {
      (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue({
        _id: 'org_1',
      });
      (organizationService.getSubscriptionForOrg as jest.Mock).mockResolvedValue({
        planId: { slug: 'pro', monitoringLimit: 50 },
      });

      const limit = await watchlistService.getUserWatchlistLimit(mockUser.id);
      expect(limit).toBe(50);
    });

    it('blocks target creation with 403 when user has reached their watchlist limit', async () => {
      (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue({
        _id: 'org_1',
      });
      (organizationService.getSubscriptionForOrg as jest.Mock).mockResolvedValue({
        planId: { slug: 'free', monitoringLimit: 5 },
      });
      W.countDocuments.mockResolvedValue(5); // At limit

      await expect(
        watchlistService.createItem(mockUser, {
          type: 'keyword',
          value: 'confidential api key',
        })
      ).rejects.toMatchObject({ statusCode: 403 });
    });
  });

  describe('Ownership & Target Verification Rules', () => {
    it('allows user to add their own account email directly with active status', async () => {
      (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue(null);
      W.countDocuments.mockResolvedValue(0);
      W.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });

      const mockSavedDoc = {
        _id: new Types.ObjectId(),
        type: 'email',
        value: mockUser.email,
        status: 'active',
        riskLevel: 'No Risk',
        lastCheckedAt: null,
        lastResultCount: 0,
        notes: 'Primary',
        createdAt: new Date(),
        updatedAt: new Date(),
        save: jest.fn().mockResolvedValue({}),
      };
      (WatchlistItem as any).mockImplementation(() => mockSavedDoc);

      const res = await watchlistService.createItem(mockUser, {
        type: 'email',
        value: mockUser.email,
        notes: 'Primary',
      });

      expect(res.requiresVerification).toBeUndefined();
      expect(res.item).toBeDefined();
      expect(res.item?.status).toBe('active');
    });

    it('requires OTP verification when adding another user email without verification code', async () => {
      (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue(null);
      W.countDocuments.mockResolvedValue(0);
      W.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
      (EmailVerificationOtp.findOne as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      const res = await watchlistService.createItem(mockUser, {
        type: 'email',
        value: 'stranger@company.com',
      });

      expect(res.requiresVerification).toBe(true);
      expect(res.message).toContain('Ownership verification required');
    });

    it('stores domain targets as unverified status', async () => {
      (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue(null);
      W.countDocuments.mockResolvedValue(0);
      W.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });

      const mockSavedDoc = {
        _id: new Types.ObjectId(),
        type: 'domain',
        value: 'company.com',
        status: 'unverified',
        riskLevel: 'No Risk',
        lastCheckedAt: null,
        lastResultCount: 0,
        notes: '',
        createdAt: new Date(),
        updatedAt: new Date(),
        save: jest.fn().mockResolvedValue({}),
      };
      (WatchlistItem as any).mockImplementation(() => mockSavedDoc);

      const res = await watchlistService.createItem(mockUser, {
        type: 'domain',
        value: 'company.com',
      });

      expect(res.item?.status).toBe('unverified');
    });

    it('prevents duplicate targets from being added (409 Conflict)', async () => {
      (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue(null);
      W.countDocuments.mockResolvedValue(1);
      W.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
      });

      await expect(
        watchlistService.createItem(mockUser, {
          type: 'domain',
          value: 'duplicate.com',
        })
      ).rejects.toMatchObject({ statusCode: 409 });
    });
  });

  describe('Isolation & Permission Checks', () => {
    it('throws 404 when attempting to delete or access an item belonging to another user', async () => {
      const foreignId = new Types.ObjectId().toString();
      const attackerId = new Types.ObjectId().toString();
      W.findOneAndDelete.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null), // Item not found for this owner!
      });

      await expect(
        watchlistService.deleteItem(attackerId, foreignId)
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it('throws 404 when attempting to update an item owned by someone else', async () => {
      const foreignId = new Types.ObjectId().toString();
      const attackerId = new Types.ObjectId().toString();
      W.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await expect(
        watchlistService.updateItem(attackerId, foreignId, { notes: 'Hijacked' })
      ).rejects.toMatchObject({ statusCode: 404 });
    });
  });

  describe('Bulk Import and Bulk Delete Operations', () => {
    it('enforces maximum 50 rows on bulk import', async () => {
      const fiftyOneItems = Array.from({ length: 51 }, (_, i) => ({
        type: 'keyword' as const,
        value: `keyword-${i}`,
      }));

      await expect(watchlistService.bulkCreate(mockUser, fiftyOneItems)).rejects.toMatchObject({
        statusCode: 400,
      });
    });

    it('bulk deletes items constrained strictly to the authenticated owner', async () => {
      const id1 = new Types.ObjectId().toString();
      const id2 = new Types.ObjectId().toString();
      W.deleteMany.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ deletedCount: 2 }),
      });

      const result = await watchlistService.bulkDelete(mockUser.id, [id1, id2]);
      expect(result.deletedCount).toBe(2);
      expect(W.deleteMany).toHaveBeenCalledWith(
        expect.objectContaining({
          owner: expect.any(Types.ObjectId),
        })
      );
    });
  });
});
