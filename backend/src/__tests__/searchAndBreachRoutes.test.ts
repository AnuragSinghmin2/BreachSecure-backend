import request from 'supertest';
import { createApp } from '../app';
import { emailSearchService } from '../services/emailSearch.service';
import { breachCatalogService } from '../services/breachCatalog.service';
import { generateAccessToken } from '../utils/jwt';

jest.mock('../services/emailSearch.service');
jest.mock('../services/breachCatalog.service');

describe('Search and Breach Catalog API Endpoints', () => {
  const app = createApp();

  const userToken = generateAccessToken({
    userId: 'user_test_123',
    email: 'analyst@radar.test',
    role: 'user',
  });

  const adminToken = generateAccessToken({
    userId: 'admin_test_123',
    email: 'admin@radar.test',
    role: 'admin',
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/search/email', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await request(app).post('/api/v1/search/email').send({ email: 'target@test.com' });
      expect(res.status).toBe(401);
    });

    it('returns 400 for invalid email format', async () => {
      const res = await request(app)
        .post('/api/v1/search/email')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ email: 'not-an-email' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('returns 200 with breach results for valid email search', async () => {
      (emailSearchService.searchEmail as jest.Mock).mockResolvedValueOnce({
        email: 'analyst@radar.test',
        maskedEmail: 'a***t@radar.test',
        breachCount: 1,
        totalRecords: 1000000,
        severityScore: 75,
        severityLabel: 'High',
        exposedDataClasses: ['Passwords', 'Email addresses'],
        breaches: [],
        searchedAt: new Date().toISOString(),
        requiresVerification: false,
      });

      const res = await request(app)
        .post('/api/v1/search/email')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ email: 'analyst@radar.test' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.maskedEmail).toBe('a***t@radar.test');
      expect(res.body.data.severityLabel).toBe('High');
    });

    it('accepts bypassVerification flag and passes it to emailSearchService', async () => {
      (emailSearchService.searchEmail as jest.Mock).mockResolvedValueOnce({
        email: 'victim@external.com',
        maskedEmail: 'v***m@external.com',
        breachCount: 2,
        totalRecords: 500000,
        severityScore: 60,
        severityLabel: 'Medium',
        exposedDataClasses: ['Email addresses'],
        breaches: [],
        searchedAt: new Date().toISOString(),
        requiresVerification: false,
        bypassedVerification: true,
      });

      const res = await request(app)
        .post('/api/v1/search/email')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ email: 'victim@external.com', bypassVerification: true });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(emailSearchService.searchEmail).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'user_test_123', email: 'analyst@radar.test' }),
        'victim@external.com',
        undefined,
        true
      );
    });
  });

  describe('POST /api/v1/search/email/request-otp', () => {
    it('initiates ownership verification for third-party email', async () => {
      (emailSearchService.requestVerificationOtp as jest.Mock).mockResolvedValueOnce({
        success: true,
        message: 'A 6-digit verification code was sent',
      });

      const res = await request(app)
        .post('/api/v1/search/email/request-otp')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ email: 'victim@external.com' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toContain('6-digit verification code');
    });
  });

  describe('GET /api/v1/search/history', () => {
    it('returns user search history', async () => {
      (emailSearchService.getSearchHistory as jest.Mock).mockResolvedValueOnce({
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
        history: [
          {
            id: 'h1',
            maskedEmail: 'v***m@external.com',
            breachCount: 2,
            breachNames: ['Canva', 'Adobe'],
            severity: 'High',
            searchedAt: new Date().toISOString(),
          },
        ],
      });

      const res = await request(app)
        .get('/api/v1/search/history')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.history).toHaveLength(1);
    });
  });

  describe('GET /api/v1/breaches', () => {
    it('returns paginated breach catalog', async () => {
      (breachCatalogService.getBreaches as jest.Mock).mockResolvedValueOnce({
        total: 100,
        page: 1,
        limit: 12,
        totalPages: 9,
        totalRecordsSum: 500000000,
        breaches: [],
      });

      const res = await request(app)
        .get('/api/v1/breaches?page=1&limit=12')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.total).toBe(100);
    });
  });

  describe('GET /api/v1/breaches/stats', () => {
    it('returns catalog summary statistics', async () => {
      (breachCatalogService.getBreachStats as jest.Mock).mockResolvedValueOnce({
        totalBreaches: 450,
        totalRecords: 15000000000,
        topDataClasses: [{ label: 'Passwords', count: 320, percentage: '71.1%' }],
        topIndustries: [{ label: 'Technology', count: 180 }],
      });

      const res = await request(app)
        .get('/api/v1/breaches/stats')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.totalBreaches).toBe(450);
      expect(res.body.data.totalRecords).toBe(15000000000);
    });
  });

  describe('GET /api/v1/breaches/:name', () => {
    it('returns 404 if breach not found', async () => {
      (breachCatalogService.getBreachByName as jest.Mock).mockResolvedValueOnce(null);

      const res = await request(app)
        .get('/api/v1/breaches/UnknownBreach')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('returns breach details when found', async () => {
      (breachCatalogService.getBreachByName as jest.Mock).mockResolvedValueOnce({
        name: 'Dropbox',
        title: 'Dropbox Cloud Storage',
        recordsCount: 68648009,
        dataClasses: ['Email addresses', 'Passwords'],
        severity: 'High',
      });

      const res = await request(app)
        .get('/api/v1/breaches/Dropbox')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('Dropbox');
    });
  });

  describe('POST /api/v1/breaches/sync', () => {
    it('forbids standard user from syncing catalog (403 Forbidden)', async () => {
      const res = await request(app)
        .post('/api/v1/breaches/sync')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(403);
    });

    it('allows admin to trigger catalog synchronization', async () => {
      (breachCatalogService.syncCatalog as jest.Mock).mockResolvedValueOnce({
        synced: 50,
        total: 550,
      });

      const res = await request(app)
        .post('/api/v1/breaches/sync')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.synced).toBe(50);
    });
  });
});
