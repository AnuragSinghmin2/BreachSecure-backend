import request from 'supertest';
import { createApp } from '../app';

describe('Health Endpoint API', () => {
  const app = createApp();

  it('GET /api/v1/health should return health status JSON matching specification', async () => {
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      service: 'BreachRadar API',
      timestamp: expect.any(String),
    });
    // Ensure no secrets or environment variables are leaked
    expect(res.body).not.toHaveProperty('environment');
    expect(res.body).not.toHaveProperty('database');
  });

  it('GET /unknown-route should return 404 JSON with consistent error structure', async () => {
    const res = await request(app).get('/unknown-route');
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('success', false);
    expect(res.body).toHaveProperty('message');
  });
});
