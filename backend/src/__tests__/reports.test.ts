import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../app';
import { Report } from '../models/Report';
import { WatchlistItem } from '../models/WatchlistItem';
import { Alert } from '../models/Alert';
import { User } from '../models/User';
import { reportService } from '../services/report.service';
import { reportGeneratorService, escapeCsvCell } from '../services/reportGenerator.service';
import { storageService } from '../services/storage.service';
import { organizationService } from '../services/organization.service';
import { generateAccessToken } from '../utils/jwt';
import * as reportQueueModule from '../queues/reportQueue';

jest.mock('../models/Report');
jest.mock('../models/WatchlistItem');
jest.mock('../models/Alert');
jest.mock('../models/User');
jest.mock('../services/organization.service', () => ({
  organizationService: {
    getOrganizationForUser: jest.fn().mockResolvedValue(null),
  },
}));
jest.mock('../services/storage.service', () => {
  const original = jest.requireActual('../services/storage.service');
  return {
    ...original,
    storageService: {
      saveFile: jest.fn().mockResolvedValue({ fileRef: 'uploads/reports/test.pdf', sizeBytes: 1024 }),
      getFileStream: jest.fn(),
      getFilePath: jest.fn().mockResolvedValue('uploads/reports/test.pdf'),
      deleteFile: jest.fn().mockResolvedValue(undefined),
      fileExists: jest.fn().mockResolvedValue(true),
    },
  };
});
jest.mock('../queues/reportQueue', () => ({
  QUEUE_NAMES: { REPORT_GENERATION: 'report-generation' },
  getReportQueue: jest.fn().mockReturnValue({
    add: jest.fn().mockResolvedValue({ id: 'job_123' }),
  }),
  isReportQueueAvailable: jest.fn(),
}));

describe('Step 8: Reports Subsystem (/api/v1/reports)', () => {
  const app = createApp();

  const userAId = new Types.ObjectId().toString();
  const userBId = new Types.ObjectId().toString();

  const userAToken = generateAccessToken({
    userId: userAId,
    email: 'user_a@example.com',
    role: 'user',
  });

  const userBToken = generateAccessToken({
    userId: userBId,
    email: 'user_b@example.com',
    role: 'user',
  });

  beforeEach(() => {
    jest.clearAllMocks();
    (reportQueueModule.isReportQueueAvailable as jest.Mock).mockResolvedValue(true);
    (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue(null);

    // Default User mock
    (User.findById as jest.Mock).mockReturnValue({
      lean: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(userAId),
        email: 'user_a@example.com',
      }),
    });

    // Default Alert mock
    (Alert.find as jest.Mock).mockReturnValue({
      populate: jest.fn().mockReturnValue({
        sort: jest.fn().mockResolvedValue([]),
      }),
    });
  });

  // =========================================================================
  // 1. Model Schema & 7-Day TTL Index
  // =========================================================================
  describe('1. Model Schema & TTL Retention', () => {
    it('defines a 7-day TTL expiration index on expiresAt', () => {
      const realReport = jest.requireActual('../models/Report').Report;
      const indexes = realReport.schema.indexes();
      const ttlIndex = indexes.find(
        ([fields, options]: any[]) => fields.expiresAt === 1 && options?.expireAfterSeconds === 0
      );
      expect(ttlIndex).toBeDefined();
    });

    it('defines a compound index on owner + createdAt for efficient sorting', () => {
      const realReport = jest.requireActual('../models/Report').Report;
      const indexes = realReport.schema.indexes();
      const compoundIndex = indexes.find(
        ([fields]: any[]) => fields.owner === 1 && fields.createdAt === -1
      );
      expect(compoundIndex).toBeDefined();
    });
  });

  // =========================================================================
  // 2. Authentication & Input Validation
  // =========================================================================
  describe('2. Authentication & Validation', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/v1/reports');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('rejects POST /api/v1/reports with invalid type', async () => {
      const res = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          type: 'invalid_type',
          format: 'pdf',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('rejects POST /api/v1/reports with invalid format', async () => {
      const res = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          type: 'exposure_summary',
          format: 'docx',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  // =========================================================================
  // 3. Plan Limits (Monthly Quota)
  // =========================================================================
  describe('3. Plan Limits (Monthly Quota)', () => {
    it('returns 403 when user has reached their monthly report limit', async () => {
      // Mock user has generated 3 reports this month (free limit = 3)
      (Report.countDocuments as jest.Mock).mockResolvedValueOnce(3);

      const res = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          type: 'exposure_summary',
          format: 'pdf',
        });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/limit reached/i);
    });
  });

  // =========================================================================
  // 4. Queue Availability (Redis Offline Handling)
  // =========================================================================
  describe('4. Redis / Queue Availability', () => {
    it('returns 503 Service Unavailable when the report queue is unreachable', async () => {
      (Report.countDocuments as jest.Mock).mockResolvedValueOnce(0); // under limit
      (reportQueueModule.isReportQueueAvailable as jest.Mock).mockResolvedValueOnce(false); // Redis down

      const res = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          type: 'exposure_summary',
          format: 'pdf',
        });

      expect(res.status).toBe(503);
      expect(res.body.message).toMatch(/queue is currently unavailable/i);
    });
  });

  // =========================================================================
  // 5. Per-User Isolation & Ownership Verification
  // =========================================================================
  describe('5. Per-User Isolation & Ownership', () => {
    it('prevents User B from downloading User A report (returns 404/403)', async () => {
      const reportId = new Types.ObjectId().toString();

      // Mock User A owns the report (User B query returns null)
      (Report.findOne as jest.Mock).mockResolvedValueOnce(null);

      const res = await request(app)
        .get(`/api/v1/reports/${reportId}/download`)
        .set('Authorization', `Bearer ${userBToken}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });

    it('prevents User B from deleting User A report', async () => {
      const reportId = new Types.ObjectId().toString();
      (Report.findOneAndDelete as jest.Mock).mockResolvedValueOnce(null);

      const res = await request(app)
        .delete(`/api/v1/reports/${reportId}`)
        .set('Authorization', `Bearer ${userBToken}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });
  });

  // =========================================================================
  // 6. CSV Formula Injection Prevention
  // =========================================================================
  describe('6. CSV Formula Injection Prevention', () => {
    it('neutralizes dangerous formula characters (=, +, -, @, \\t, \\r)', () => {
      expect(escapeCsvCell('=cmd|/C calc')).toBe("\"'=cmd|/C calc\"");
      expect(escapeCsvCell('+12345')).toBe("\"'+12345\"");
      expect(escapeCsvCell('-sum(A1:A10)')).toBe("\"'-sum(A1:A10)\"");
      expect(escapeCsvCell('@SUM(B1:B2)')).toBe("\"'@SUM(B1:B2)\"");
      expect(escapeCsvCell('Normal Text')).toBe('"Normal Text"');
      expect(escapeCsvCell('Quotes "Inside" Text')).toBe('"Quotes ""Inside"" Text"');
    });
  });

  // =========================================================================
  // 7. Email Masking in Generated Output
  // =========================================================================
  describe('7. Email Masking & Privacy', () => {
    it('strictly masks email addresses and never outputs plaintext emails', async () => {
      // Mock watchlist item
      (WatchlistItem.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockResolvedValue([
          {
            _id: new Types.ObjectId(),
            owner: new Types.ObjectId(userAId),
            type: 'email',
            value: 'mrityunjay@example.com',
            status: 'active',
            scanState: 'exposed',
            breachCount: 3,
            riskLevel: 'High',
            lastCheckedAt: new Date(),
            createdAt: new Date(),
          },
        ]),
      });

      // Generate CSV watchlist report
      const result = await reportGeneratorService.generateReport({
        reportId: new Types.ObjectId().toString(),
        userId: userAId,
        type: 'watchlist_status',
        format: 'csv',
      });

      const csvContent = result.buffer.toString('utf-8');
      expect(csvContent).toContain('m***y@example.com');
      expect(csvContent).not.toContain('mrityunjay@example.com');
    });
  });

  // =========================================================================
  // 8. Demo Data Exclusion (Synthetic Domain Verification Bypass)
  // =========================================================================
  describe('8. Demo Data Exclusion', () => {
    it('completely excludes synthetic demo items from reports', async () => {
      (WatchlistItem.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockResolvedValue([
          {
            _id: new Types.ObjectId(),
            owner: new Types.ObjectId(userAId),
            type: 'domain',
            value: 'demo-test.local',
            status: 'active',
            scanState: 'clean',
            riskLevel: 'Low',
            createdAt: new Date(),
          },
          {
            _id: new Types.ObjectId(),
            owner: new Types.ObjectId(userAId),
            type: 'domain',
            value: 'real-corp.com',
            status: 'active',
            scanState: 'exposed',
            riskLevel: 'Medium',
            createdAt: new Date(),
          },
        ]),
      });

      const result = await reportGeneratorService.generateReport({
        reportId: new Types.ObjectId().toString(),
        userId: userAId,
        type: 'watchlist_status',
        format: 'csv',
      });

      const csvContent = result.buffer.toString('utf-8');
      expect(csvContent).toContain('real-corp.com');
      expect(csvContent).not.toContain('demo-test.local');
    });
  });

  // =========================================================================
  // 9. Empty Data Handling (Honest Wording)
  // =========================================================================
  describe('9. Empty Data Handling', () => {
    it('unscanned items print "Not scanned yet" / "Not enough data", never "clean"', async () => {
      (WatchlistItem.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockResolvedValue([
          {
            _id: new Types.ObjectId(),
            owner: new Types.ObjectId(userAId),
            type: 'email',
            value: 'alice@domain.test',
            status: 'active',
            scanState: 'never_scanned',
            breachCount: 0,
            riskLevel: 'Low',
            lastCheckedAt: null,
            createdAt: new Date(),
          },
        ]),
      });

      const result = await reportGeneratorService.generateReport({
        reportId: new Types.ObjectId().toString(),
        userId: userAId,
        type: 'watchlist_status',
        format: 'csv',
      });

      const csvContent = result.buffer.toString('utf-8');
      expect(csvContent).toContain('Not scanned yet');
      expect(csvContent).toContain('Not enough data');
    });
  });

  // =========================================================================
  // 10. Failed Job Handling
  // =========================================================================
  describe('10. Failed Job Handling', () => {
    it('marks report status as failed and records the error without saving file', async () => {
      const mockReportDoc: any = {
        _id: new Types.ObjectId(),
        owner: new Types.ObjectId(userAId),
        type: 'exposure_summary',
        format: 'pdf',
        status: 'queued',
        save: jest.fn().mockResolvedValue(true),
      };

      (Report.findOne as jest.Mock).mockResolvedValue(mockReportDoc);
      // Simulate generator crash
      jest
        .spyOn(reportGeneratorService, 'generateReport')
        .mockRejectedValueOnce(new Error('Out of memory during PDF generation'));

      await expect(
        reportService.processReportJob(mockReportDoc._id.toString(), userAId)
      ).rejects.toThrow('Out of memory');

      expect(mockReportDoc.status).toBe('failed');
      expect(mockReportDoc.error).toContain('Out of memory');
      expect(storageService.saveFile).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 11. Invalid Date Ranges & Validation
  // =========================================================================
  describe('11. Invalid Date Ranges & Validation', () => {
    it('rejects POST /api/v1/reports with invalid date format', async () => {
      const res = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          type: 'exposure_summary',
          format: 'pdf',
          from: 'not-a-valid-date',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('rejects POST /api/v1/reports when from date is after to date', async () => {
      const res = await request(app)
        .post('/api/v1/reports')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          type: 'exposure_summary',
          format: 'pdf',
          from: '2026-12-31T00:00:00.000Z',
          to: '2026-01-01T00:00:00.000Z',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/earlier than or equal to/i);
    });
  });

  // =========================================================================
  // 12. TTL Storage Cleanup Sweep
  // =========================================================================
  describe('12. TTL Storage Cleanup Sweep', () => {
    it('purges expired report documents and unlinks their physical storage files', async () => {
      const expiredDoc = {
        _id: new Types.ObjectId(),
        fileRef: 'breachradar_exposure_summary_expired.pdf',
        expiresAt: new Date(Date.now() - 1000),
      };

      (Report.find as jest.Mock).mockResolvedValueOnce([expiredDoc]);
      (Report.deleteMany as jest.Mock).mockResolvedValueOnce({ deletedCount: 1 });

      const result = await reportService.cleanupExpiredReports();

      expect(result.cleanedDocuments).toBe(1);
      expect(result.cleanedFiles).toBe(1);
      expect(storageService.deleteFile).toHaveBeenCalledWith('breachradar_exposure_summary_expired.pdf');
    });
  });
});
