import request from 'supertest';
import { createApp } from '../app';
import { authService, AppError } from '../services/auth.service';
import { generateAccessToken } from '../utils/jwt';

// Mock authService to isolate route/controller/cookie/middleware behavior
jest.mock('../services/auth.service', () => {
  const actual = jest.requireActual('../services/auth.service');
  return {
    ...actual,
    authService: {
      register: jest.fn(),
      login: jest.fn(),
      logout: jest.fn(),
      me: jest.fn(),
      refresh: jest.fn(),
      forgotPassword: jest.fn(),
      resetPassword: jest.fn(),
      verifyEmail: jest.fn(),
      resendVerification: jest.fn(),
    },
  };
});

describe('Auth API Endpoints', () => {
  const app = createApp();

  const mockUser = {
    id: 'user_12345',
    name: 'Alice Security',
    email: 'alice@security.com',
    role: 'user',
    status: 'active',
    emailVerified: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const mockOrg = {
    id: 'org_12345',
    name: "Alice's Organization",
    slug: 'alices-organization',
    ownerId: 'user_12345',
    status: 'active',
  };

  const mockWorkspace = {
    id: 'ws_12345',
    organizationId: 'org_12345',
    name: 'Default Workspace',
    slug: 'default-workspace',
    status: 'active',
  };

  const mockSubscription = {
    id: 'sub_12345',
    organizationId: 'org_12345',
    status: 'active',
    billingCycle: 'monthly',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/auth/register', () => {
    it('should register a new user successfully, set HttpOnly cookies, and return 201', async () => {
      (authService.register as jest.Mock).mockResolvedValue({
        accessToken: 'mock_access_token',
        refreshToken: 'mock_refresh_token',
        user: mockUser,
        organization: mockOrg,
        workspace: mockWorkspace,
        subscription: mockSubscription,
      });

      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          name: 'Alice Security',
          email: 'alice@security.com',
          password: 'Password123!',
          signupPersona: 'security_professional',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('Registration successful');
      expect(res.body.data.user).toBeDefined();
      expect(res.body.data.user.email).toBe('alice@security.com');
      // Never expose raw tokens or password in response body
      expect(res.body.data).not.toHaveProperty('accessToken');
      expect(res.body.data).not.toHaveProperty('refreshToken');
      expect(res.body.data.user).not.toHaveProperty('passwordHash');

      // Verify HttpOnly cookies
      const rawCookies = res.headers['set-cookie'];
      const cookies = Array.isArray(rawCookies) ? rawCookies : rawCookies ? [rawCookies] : [];
      expect(cookies.length).toBeGreaterThan(0);
      expect(cookies.some((c: string) => c.includes('accessToken=mock_access_token'))).toBe(true);
      expect(cookies.some((c: string) => c.includes('refreshToken=mock_refresh_token'))).toBe(true);
      expect(cookies.some((c: string) => c.includes('HttpOnly'))).toBe(true);
    });

    it('should reject registration when email already exists with 400 error', async () => {
      (authService.register as jest.Mock).mockRejectedValue(
        new AppError(400, 'User with this email already exists.')
      );

      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          name: 'Alice Security',
          email: 'alice@security.com',
          password: 'Password123!',
        });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        success: false,
        message: 'User with this email already exists.',
      });
    });

    it('should fail validation when password is too short', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          name: 'Alice Security',
          email: 'alice@security.com',
          password: '123',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Validation failed');
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('should login with valid credentials and return 200 with cookies', async () => {
      (authService.login as jest.Mock).mockResolvedValue({
        accessToken: 'mock_access_token',
        refreshToken: 'mock_refresh_token',
        user: mockUser,
        organization: mockOrg,
        workspace: mockWorkspace,
        subscription: mockSubscription,
      });

      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'alice@security.com',
          password: 'Password123!',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('Login successful');
      expect(res.body.data.user.email).toBe('alice@security.com');

      const rawCookies = res.headers['set-cookie'];
      const cookies = Array.isArray(rawCookies) ? rawCookies : rawCookies ? [rawCookies] : [];
      expect(cookies.length).toBeGreaterThan(0);
      expect(cookies.some((c: string) => c.includes('accessToken=mock_access_token'))).toBe(true);
    });

    it('should reject invalid credentials with 401', async () => {
      (authService.login as jest.Mock).mockRejectedValue(
        new AppError(401, 'Invalid email or password.')
      );

      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'alice@security.com',
          password: 'WrongPassword!',
        });

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        success: false,
        message: 'Invalid email or password.',
      });
    });
  });

  describe('GET /api/v1/auth/me', () => {
    it('should return 401 if unauthenticated', async () => {
      const res = await request(app).get('/api/v1/auth/me');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Authentication required. No token provided.');
    });

    it('should return user profile when authenticated via Bearer token', async () => {
      const token = generateAccessToken({
        userId: 'user_12345',
        email: 'alice@security.com',
        role: 'user',
      });

      (authService.me as jest.Mock).mockResolvedValue({
        user: mockUser,
        organization: mockOrg,
        workspace: mockWorkspace,
        subscription: mockSubscription,
      });

      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe('alice@security.com');
      expect(authService.me).toHaveBeenCalledWith('user_12345');
    });

    it('should return user profile when authenticated via HttpOnly cookie', async () => {
      const token = generateAccessToken({
        userId: 'user_12345',
        email: 'alice@security.com',
        role: 'user',
      });

      (authService.me as jest.Mock).mockResolvedValue({
        user: mockUser,
        organization: mockOrg,
        workspace: mockWorkspace,
        subscription: mockSubscription,
      });

      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', [`accessToken=${token}`]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe('alice@security.com');
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('should clear cookies and return 200', async () => {
      (authService.logout as jest.Mock).mockResolvedValue(true);

      const res = await request(app)
        .post('/api/v1/auth/logout')
        .set('Cookie', ['refreshToken=some_refresh_token']);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('Logout successful');
    });
  });

  describe('POST /api/v1/auth/refresh', () => {
    it('should issue new cookies on successful token refresh', async () => {
      (authService.refresh as jest.Mock).mockResolvedValue({
        accessToken: 'new_access_token',
        refreshToken: 'new_refresh_token',
      });

      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', ['refreshToken=valid_refresh_token']);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('Token refreshed');

      const rawCookies = res.headers['set-cookie'];
      const cookies = Array.isArray(rawCookies) ? rawCookies : rawCookies ? [rawCookies] : [];
      expect(cookies.some((c: string) => c.includes('accessToken=new_access_token'))).toBe(true);
      expect(cookies.some((c: string) => c.includes('refreshToken=new_refresh_token'))).toBe(true);
    });

    it('should clear cookies and return 401 on refresh error', async () => {
      (authService.refresh as jest.Mock).mockRejectedValue(
        new AppError(401, 'Invalid or expired refresh token.')
      );

      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', ['refreshToken=expired_or_reused']);

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /api/v1/auth/forgot-password', () => {
    it('should return 200 with standard response regardless of email existence', async () => {
      (authService.forgotPassword as jest.Mock).mockResolvedValue(true);

      const res = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'user@example.com' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toContain('password reset instructions have been sent');
    });

    it('should reject invalid email format with 400', async () => {
      const res = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'not-an-email' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /api/v1/auth/reset-password', () => {
    it('should reset password with valid token and strong password', async () => {
      (authService.resetPassword as jest.Mock).mockResolvedValue(true);

      const res = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ token: 'valid-reset-token', password: 'NewSecurePassword123!' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toContain('Password successfully reset');
    });

    it('should reject reset with short password', async () => {
      const res = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ token: 'valid-reset-token', password: 'short' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('GET /api/v1/auth/verify-email', () => {
    it('should verify email with valid token query parameter', async () => {
      (authService.verifyEmail as jest.Mock).mockResolvedValue(true);

      const res = await request(app)
        .get('/api/v1/auth/verify-email?token=valid-verification-token');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('Email address successfully verified.');
    });

    it('should reject verification request when token is missing', async () => {
      const res = await request(app).get('/api/v1/auth/verify-email');

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Verification token is required');
    });
  });

  describe('POST /api/v1/auth/resend-verification', () => {
    it('should accept resend request for valid email', async () => {
      (authService.resendVerification as jest.Mock).mockResolvedValue(true);

      const res = await request(app)
        .post('/api/v1/auth/resend-verification')
        .send({ email: 'user@example.com' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toContain('Verification email resent');
    });
  });
});
