import request from 'supertest';
import { createApp } from '../app';
import { generateAccessToken } from '../utils/jwt';
import { parseListQuery, parseSort } from '../utils/listQuery';
import { sanitizeAuditMeta } from '../utils/audit';
import { User } from '../models/User';
import { Team } from '../models/Team';
import * as teamsController from '../controllers/admin/teams.controller';

jest.mock('../models/User', () => ({
  User: {
    countDocuments: jest.fn(),
  },
}));

jest.mock('../models/Team', () => ({
  Team: {
    countDocuments: jest.fn(),
  },
}));

describe('Admin foundation', () => {
  const app = createApp();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(teamsController, 'syncTeamsFromOrgs').mockResolvedValue(undefined);
    (User.countDocuments as jest.Mock).mockResolvedValue(0);
    (Team.countDocuments as jest.Mock).mockResolvedValue(0);
  });

  it('GET /api/admin/_counts without a token returns 401 in admin error shape', async () => {
    const res = await request(app).get('/api/admin/_counts');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      error: {
        code: 'UNAUTHORIZED',
        message: expect.any(String),
      },
    });
    expect(res.body).not.toHaveProperty('stack');
  });

  it('GET /api/admin/_counts with a normal user token returns 403', async () => {
    const token = generateAccessToken({
      userId: 'user-1',
      email: 'user@example.com',
      role: 'user',
    });
    const res = await request(app).get('/api/admin/_counts').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('GET /api/admin/_counts with super_admin returns zeroed sidebar counts', async () => {
    const token = generateAccessToken({
      userId: 'admin-1',
      email: 'admin@example.com',
      role: 'super_admin',
    });
    const res = await request(app).get('/api/admin/_counts').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(
      expect.objectContaining({
        pendingVerifications: 0,
        openLewUsers: 0,
        openAlerts: 0,
      })
    );
  });

  it('parses list query with a max limit of 100', () => {
    const parsed = parseListQuery({ page: '2', limit: '250', q: 'acme', status: 'trial', sort: '-createdAt' });
    expect(parsed.page).toBe(2);
    expect(parsed.limit).toBe(100);
    expect(parsed.q).toBe('acme');
    expect(parseSort(parsed.sort)).toEqual({ createdAt: -1 });
  });

  it('redacts secrets from audit meta', () => {
    const sanitized = sanitizeAuditMeta({
      password: 'hunter2',
      apiKey: 'sk_live_example',
      note: 'ok',
    });
    expect(sanitized).toEqual({
      password: '[redacted]',
      apiKey: '[redacted]',
      note: 'ok',
    });
  });
});
