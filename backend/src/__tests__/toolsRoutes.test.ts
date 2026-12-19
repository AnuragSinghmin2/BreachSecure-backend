import request from 'supertest';
import { createApp } from '../app';
import { passwordCheckerService } from '../services/passwordChecker.service';
import { generateAccessToken } from '../utils/jwt';
import { PasswordAudit } from '../models/PasswordAudit';

jest.mock('../services/passwordChecker.service', () => ({
  passwordCheckerService: {
    lookupRange: jest.fn(),
    recordAudit: jest.fn(),
    getHistory: jest.fn(),
  },
}));

describe('Tools API - Password Range & Audit History', () => {
  const app = createApp();

  const userToken = generateAccessToken({
    userId: 'user_test_999',
    email: 'analyst@test.io',
    role: 'user',
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/tools/password-range', () => {
    it('accepts a valid 5-character hex prefix and returns matching suffixes', async () => {
      (passwordCheckerService.lookupRange as jest.Mock).mockResolvedValueOnce({
        prefix: '5BAA6',
        suffixes: [
          { suffix: '1E4C9B93F3F0682250B6CF8331B7EE68FD8', count: 384912 },
        ],
      });

      const res = await request(app)
        .post('/api/v1/tools/password-range')
        .send({ prefix: '5BAA6' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.prefix).toBe('5BAA6');
      expect(res.body.data.suffixes).toHaveLength(1);
      expect(passwordCheckerService.lookupRange).toHaveBeenCalledWith('5BAA6');
    });

    it('rejects a prefix longer than 5 characters (e.g. attempting to send full hash)', async () => {
      const res = await request(app)
        .post('/api/v1/tools/password-range')
        .send({ prefix: '5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Validation failed');
      expect(passwordCheckerService.lookupRange).not.toHaveBeenCalled();
    });

    it('rejects non-hex characters in prefix', async () => {
      const res = await request(app)
        .post('/api/v1/tools/password-range')
        .send({ prefix: 'ZZZZZ' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(passwordCheckerService.lookupRange).not.toHaveBeenCalled();
    });

    it('rejects empty prefix', async () => {
      const res = await request(app)
        .post('/api/v1/tools/password-range')
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(passwordCheckerService.lookupRange).not.toHaveBeenCalled();
    });
  });

  describe('Password History Endpoints', () => {
    it('saves lightweight audit record for authenticated user', async () => {
      (passwordCheckerService.recordAudit as jest.Mock).mockResolvedValueOnce({
        id: 'audit_123',
        checkedAt: new Date().toISOString(),
        isPwned: true,
        breachCount: 500,
        strengthScore: 40,
        strengthLabel: 'Moderate',
      });

      const res = await request(app)
        .post('/api/v1/tools/password-history')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          isPwned: true,
          breachCount: 500,
          strengthScore: 40,
          strengthLabel: 'Moderate',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(passwordCheckerService.recordAudit).toHaveBeenCalledWith(
        'user_test_999',
        expect.objectContaining({
          isPwned: true,
          breachCount: 500,
          strengthScore: 40,
          strengthLabel: 'Moderate',
        })
      );
    });

    it('rejects audit log submission from unauthenticated request', async () => {
      const res = await request(app)
        .post('/api/v1/tools/password-history')
        .send({ isPwned: true, breachCount: 1 });

      expect(res.status).toBe(401);
    });

    it('retrieves recent password audit history for authenticated user', async () => {
      (passwordCheckerService.getHistory as jest.Mock).mockResolvedValueOnce([
        {
          id: 'audit_1',
          checkedAt: new Date().toISOString(),
          isPwned: false,
          breachCount: 0,
          strengthScore: 95,
          strengthLabel: 'Very Strong',
        },
      ]);

      const res = await request(app)
        .get('/api/v1/tools/password-history')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].isPwned).toBe(false);
      expect(passwordCheckerService.getHistory).toHaveBeenCalledWith('user_test_999', 10);
    });
  });
});
