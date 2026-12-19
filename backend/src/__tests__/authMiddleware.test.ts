import { Request, Response, NextFunction } from 'express';
import { authenticate, requireRole, requireAdmin } from '../middleware/auth.middleware';
import { generateAccessToken } from '../utils/jwt';

describe('Auth Middleware', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let nextFunction: NextFunction = jest.fn();

  beforeEach(() => {
    mockRequest = {
      cookies: {},
      headers: {},
    };
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    nextFunction = jest.fn();
  });

  it('should return 401 if no authorization token is provided', () => {
    authenticate(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(mockResponse.status).toHaveBeenCalledWith(401);
    expect(mockResponse.json).toHaveBeenCalledWith({
      success: false,
      message: 'Authentication required. No token provided.',
    });
    expect(nextFunction).not.toHaveBeenCalled();
  });

  it('should attach user payload and call next() for valid Bearer token', () => {
    const token = generateAccessToken({
      userId: 'user123',
      email: 'sec@test.com',
      role: 'user',
    });

    mockRequest.headers = {
      authorization: `Bearer ${token}`,
    };

    authenticate(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(mockRequest.user).toBeDefined();
    expect(mockRequest.user?.userId).toBe('user123');
    expect(nextFunction).toHaveBeenCalled();
  });

  it('should attach user payload and call next() for valid HttpOnly cookie token', () => {
    const token = generateAccessToken({
      userId: 'cookieUser123',
      email: 'cookie@test.com',
      role: 'user',
    });

    mockRequest.cookies = {
      accessToken: token,
    };

    authenticate(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(mockRequest.user).toBeDefined();
    expect(mockRequest.user?.userId).toBe('cookieUser123');
    expect(nextFunction).toHaveBeenCalled();
  });

  it('should return 401 for an invalid or tampered token', () => {
    mockRequest.headers = {
      authorization: 'Bearer invalid.tampered.token',
    };

    authenticate(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(mockResponse.status).toHaveBeenCalledWith(401);
    expect(mockResponse.json).toHaveBeenCalledWith({
      success: false,
      message: 'Invalid or expired authentication token.',
    });
    expect(nextFunction).not.toHaveBeenCalled();
  });

  it('should enforce role authorization correctly', () => {
    mockRequest.user = { userId: '123', email: 'a@b.com', role: 'user' };

    const middleware = requireRole('admin', 'super_admin');
    middleware(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(mockResponse.status).toHaveBeenCalledWith(403);
    expect(nextFunction).not.toHaveBeenCalled();
  });

  it('should allow access when user role matches authorized roles', () => {
    mockRequest.user = { userId: '123', email: 'admin@b.com', role: 'admin' };

    const middleware = requireRole('admin', 'super_admin');
    middleware(mockRequest as Request, mockResponse as Response, nextFunction);

    expect(nextFunction).toHaveBeenCalled();
  });

  describe('requireAdmin middleware', () => {
    it('should reject unauthenticated requests with 401', () => {
      requireAdmin(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(nextFunction).not.toHaveBeenCalled();
    });

    it('should reject normal users with 403', () => {
      mockRequest.user = { userId: 'user-1', email: 'user@test.com', role: 'user' };
      requireAdmin(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(mockResponse.status).toHaveBeenCalledWith(403);
      expect(mockResponse.json).toHaveBeenCalledWith(expect.objectContaining({
        success: false,
        message: 'Forbidden. Admin access required.',
      }));
      expect(nextFunction).not.toHaveBeenCalled();
    });

    it('should allow admin users and call next()', () => {
      mockRequest.user = { userId: 'admin-1', email: 'admin@test.com', role: 'admin' };
      requireAdmin(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(nextFunction).toHaveBeenCalled();
    });

    it('should allow super_admin users and call next()', () => {
      mockRequest.user = { userId: 'super-1', email: 'super@test.com', role: 'super_admin' };
      requireAdmin(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(nextFunction).toHaveBeenCalled();
    });
  });
});
