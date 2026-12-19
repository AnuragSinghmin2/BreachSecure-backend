import request from 'supertest';
import { createApp } from '../app';
import { watchlistService } from '../services/watchlist.service';
import { emailSearchService } from '../services/emailSearch.service';
import { generateAccessToken } from '../utils/jwt';

jest.mock('../services/watchlist.service');
jest.mock('../services/emailSearch.service');

describe('Watchlist API Endpoints (/api/v1/watchlist)', () => {
  const app = createApp();

  const userToken = generateAccessToken({
    userId: 'user_analyst_001',
    email: 'analyst@radar.test',
    role: 'user',
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Authentication Requirement', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/v1/watchlist');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });
  });

  describe('GET /api/v1/watchlist', () => {
    it('returns 200 with paginated targets and summary stats', async () => {
      (watchlistService.listItems as jest.Mock).mockResolvedValueOnce({
        items: [
          {
            id: 'item_1',
            type: 'email',
            value: 'analyst@radar.test',
            status: 'active',
            riskLevel: 'Low',
            lastCheckedAt: null,
            lastResultCount: 0,
            notes: 'Primary Mail',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
        stats: {
          total: 1,
          active: 1,
          paused: 0,
          unverified: 0,
          compromised: 0,
          maxLimit: 15,
          usagePercentage: 7,
          typeCounts: { email: 1, domain: 0, keyword: 0, ip: 0 },
          riskCounts: { High: 0, Medium: 0, Low: 1, 'No Risk': 0 },
        },
      });

      const res = await request(app)
        .get('/api/v1/watchlist?page=1&limit=10')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.stats.total).toBe(1);
    });
  });

  describe('POST /api/v1/watchlist', () => {
    it('creates an item and returns 201', async () => {
      (watchlistService.createItem as jest.Mock).mockResolvedValueOnce({
        item: {
          id: 'item_new',
          type: 'keyword',
          value: 'internal api key',
          status: 'active',
          riskLevel: 'No Risk',
          lastCheckedAt: null,
          lastResultCount: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      });

      const res = await request(app)
        .post('/api/v1/watchlist')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          type: 'keyword',
          value: 'internal api key',
          notes: 'Asset Key',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.value).toBe('internal api key');
    });

    it('rejects invalid email formats with 400', async () => {
      const res = await request(app)
        .post('/api/v1/watchlist')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          type: 'email',
          value: 'invalid-email-string',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('PATCH /api/v1/watchlist/:id/pause and /resume', () => {
    it('pauses a target', async () => {
      (watchlistService.pauseItem as jest.Mock).mockResolvedValueOnce({
        id: 'item_1',
        status: 'paused',
      });

      const res = await request(app)
        .patch('/api/v1/watchlist/item_1/pause')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('paused');
    });

    it('resumes a target', async () => {
      (watchlistService.resumeItem as jest.Mock).mockResolvedValueOnce({
        id: 'item_1',
        status: 'active',
      });

      const res = await request(app)
        .patch('/api/v1/watchlist/item_1/resume')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('active');
    });
  });

  describe('POST /api/v1/watchlist/bulk', () => {
    it('accepts bulk items import and returns 201', async () => {
      (watchlistService.bulkCreate as jest.Mock).mockResolvedValueOnce({
        createdCount: 2,
        skippedCount: 0,
        errors: [],
        items: [],
      });

      const res = await request(app)
        .post('/api/v1/watchlist/bulk')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          items: [
            { type: 'domain', value: 'mycompany.io' },
            { type: 'keyword', value: 'brand search' },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.data.createdCount).toBe(2);
    });
  });

  describe('POST /api/v1/watchlist/bulk-delete', () => {
    it('deletes multiple targets', async () => {
      (watchlistService.bulkDelete as jest.Mock).mockResolvedValueOnce({
        deletedCount: 3,
      });

      const res = await request(app)
        .post('/api/v1/watchlist/bulk-delete')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ ids: ['id1', 'id2', 'id3'] });

      expect(res.status).toBe(200);
      expect(res.body.data.deletedCount).toBe(3);
    });
  });
});
