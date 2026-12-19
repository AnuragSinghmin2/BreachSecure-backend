import request from 'supertest';
import { createApp } from '../app';
import { organizationService } from '../services/organization.service';
import { generateAccessToken } from '../utils/jwt';

jest.mock('../services/organization.service', () => ({
  organizationService: {
    getOrganizationForUser: jest.fn(),
    getSubscriptionForOrg: jest.fn(),
  },
}));

describe('Organization API Endpoints', () => {
  const app = createApp();

  const mockOrg = {
    _id: 'org_999',
    name: 'Cyber Corp',
    slug: 'cyber-corp',
    ownerId: 'user_123',
    status: 'active',
  };

  const mockSubscription = {
    _id: 'sub_999',
    organizationId: 'org_999',
    status: 'active',
    billingCycle: 'monthly',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/v1/organizations/current', () => {
    it('should return 401 if unauthenticated', async () => {
      const res = await request(app).get('/api/v1/organizations/current');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should return the authenticated user current organization and subscription', async () => {
      const token = generateAccessToken({
        userId: 'user_123',
        email: 'analyst@cybercorp.com',
        role: 'user',
      });

      (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue(mockOrg);
      (organizationService.getSubscriptionForOrg as jest.Mock).mockResolvedValue(mockSubscription);

      const res = await request(app)
        .get('/api/v1/organizations/current')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.organization.name).toBe('Cyber Corp');
      expect(res.body.data.subscription).toBeDefined();
      expect(organizationService.getOrganizationForUser).toHaveBeenCalledWith('user_123');
    });

    it('should return 404 if no organization exists for the user', async () => {
      const token = generateAccessToken({
        userId: 'user_no_org',
        email: 'lone@user.com',
        role: 'user',
      });

      (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue(null);

      const res = await request(app)
        .get('/api/v1/organizations/current')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('No active organization found');
    });
  });
});
