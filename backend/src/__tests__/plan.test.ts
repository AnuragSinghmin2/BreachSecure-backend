import request from 'supertest';
import { createApp } from '../app';
import { planService } from '../services/plan.service';

jest.mock('../services/plan.service', () => ({
  planService: {
    getAllActivePlans: jest.fn(),
    getPlanBySlug: jest.fn(),
  },
}));

describe('Plans API Endpoints', () => {
  const app = createApp();

  const mockPlans = [
    {
      name: 'Free',
      slug: 'free',
      monthlyPrice: 0,
      yearlyPrice: 0,
      domainLimit: 1,
      features: ['Basic Email Exposure Search'],
      isActive: true,
      sortOrder: 1,
    },
    {
      name: 'Starter',
      slug: 'starter',
      monthlyPrice: 49,
      yearlyPrice: 470,
      domainLimit: 5,
      features: ['Continuous Dark Web Scanning'],
      isActive: true,
      sortOrder: 2,
    },
    {
      name: 'Professional',
      slug: 'professional',
      monthlyPrice: 149,
      yearlyPrice: 1430,
      domainLimit: 20,
      features: ['Real-time Exposure Alerts'],
      isActive: true,
      sortOrder: 3,
    },
    {
      name: 'Enterprise',
      slug: 'enterprise',
      monthlyPrice: 499,
      yearlyPrice: 4790,
      domainLimit: 100,
      features: ['Dedicated Account Manager'],
      isActive: true,
      sortOrder: 4,
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/v1/plans', () => {
    it('should return a list of active subscription plans', async () => {
      (planService.getAllActivePlans as jest.Mock).mockResolvedValue(mockPlans);

      const res = await request(app).get('/api/v1/plans');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data).toHaveLength(4);
      expect(res.body.data[0].name).toBe('Free');
      expect(res.body.data[3].name).toBe('Enterprise');
    });
  });

  describe('GET /api/v1/plans/:slug', () => {
    it('should return plan detail for a valid slug', async () => {
      (planService.getPlanBySlug as jest.Mock).mockResolvedValue(mockPlans[1]);

      const res = await request(app).get('/api/v1/plans/starter');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Starter');
      expect(planService.getPlanBySlug).toHaveBeenCalledWith('starter');
    });

    it('should return 404 when plan slug is not found', async () => {
      (planService.getPlanBySlug as jest.Mock).mockResolvedValue(null);

      const res = await request(app).get('/api/v1/plans/nonexistent-plan');

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('not found');
    });
  });
});
