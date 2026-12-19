import request from 'supertest';
import { createApp } from '../app';
import { organizationService } from '../services/organization.service';
import { workspaceService } from '../services/workspace.service';
import { generateAccessToken } from '../utils/jwt';

jest.mock('../services/organization.service', () => ({
  organizationService: {
    getOrganizationForUser: jest.fn(),
  },
}));

jest.mock('../services/workspace.service', () => ({
  workspaceService: {
    getDefaultWorkspaceForOrg: jest.fn(),
  },
}));

describe('Workspace API Endpoints', () => {
  const app = createApp();

  const mockOrg = {
    _id: 'org_888',
    name: 'Security Ops Org',
  };

  const mockWorkspace = {
    _id: 'ws_888',
    organizationId: 'org_888',
    name: 'Main Workspace',
    slug: 'main-workspace',
    status: 'active',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/v1/workspaces/current', () => {
    it('should return 401 if unauthenticated', async () => {
      const res = await request(app).get('/api/v1/workspaces/current');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should return current workspace for authenticated user', async () => {
      const token = generateAccessToken({
        userId: 'user_888',
        email: 'user@ops.com',
        role: 'user',
      });

      (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue(mockOrg);
      (workspaceService.getDefaultWorkspaceForOrg as jest.Mock).mockResolvedValue(mockWorkspace);

      const res = await request(app)
        .get('/api/v1/workspaces/current')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Main Workspace');
      expect(workspaceService.getDefaultWorkspaceForOrg).toHaveBeenCalledWith('org_888');
    });

    it('should return 404 if no workspace exists for organization', async () => {
      const token = generateAccessToken({
        userId: 'user_888',
        email: 'user@ops.com',
        role: 'user',
      });

      (organizationService.getOrganizationForUser as jest.Mock).mockResolvedValue(mockOrg);
      (workspaceService.getDefaultWorkspaceForOrg as jest.Mock).mockResolvedValue(null);

      const res = await request(app)
        .get('/api/v1/workspaces/current')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('No active workspace found');
    });
  });
});
