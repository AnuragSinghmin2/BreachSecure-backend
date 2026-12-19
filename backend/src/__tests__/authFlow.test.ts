jest.mock('bcryptjs', () => ({
  hash: async (p: string) => 'h:' + p,
  compare: async (p: string, h: string) => h === 'h:' + p,
}));
jest.mock('../models/User', () => ({ User: { findOne: jest.fn(), findById: jest.fn(), create: jest.fn(), deleteOne: jest.fn() } }));
jest.mock('../models/RefreshToken', () => ({ RefreshToken: { findOne: jest.fn(), create: jest.fn(), deleteMany: jest.fn(), updateMany: jest.fn(), findOneAndUpdate: jest.fn() } }));
jest.mock('../models/Organization', () => ({ Organization: { deleteOne: jest.fn() } }));
jest.mock('../models/OrganizationMember', () => ({ OrganizationMember: { deleteMany: jest.fn() } }));
jest.mock('../models/Subscription', () => ({ Subscription: { deleteMany: jest.fn() } }));
jest.mock('../models/Workspace', () => ({ Workspace: { deleteMany: jest.fn() } }));
jest.mock('../services/organization.service', () => ({ organizationService: { createOrganization: jest.fn(), getSubscriptionForOrg: jest.fn(), getOrganizationForUser: jest.fn() } }));
jest.mock('../services/workspace.service', () => ({ workspaceService: { createWorkspace: jest.fn(), getDefaultWorkspaceForOrg: jest.fn() } }));

import { authService, AppError } from '../services/auth.service';
import { User } from '../models/User';
import { RefreshToken } from '../models/RefreshToken';
import { organizationService } from '../services/organization.service';
import { generateRefreshToken, hashToken } from '../utils/jwt';

const U = User as any; const RT = RefreshToken as any; const OS = organizationService as any;

beforeEach(() => jest.clearAllMocks());

test('refresh tokens issued in the same second are unique', () => {
  const p = { userId: 'u1', email: 'a@b.com', role: 'user' };
  expect(generateRefreshToken(p)).not.toEqual(generateRefreshToken(p));
});

test('refresh: valid token rotates and revokes the old one', async () => {
  const old = generateRefreshToken({ userId: 'u1', email: 'a@b.com', role: 'user' });
  const stored: any = { revokedAt: undefined, isExpired: false, save: jest.fn() };
  RT.findOne.mockResolvedValue(stored);
  U.findById.mockResolvedValue({ _id: 'u1', email: 'a@b.com', role: 'user', status: 'active' });
  const res = await authService.refresh(old, '1.2.3.4');
  expect(RT.findOne).toHaveBeenCalledWith({ tokenHash: hashToken(old) });
  expect(res.refreshToken).not.toEqual(old);
  expect(res.accessToken).toBeTruthy();
  expect(stored.revokedAt).toBeInstanceOf(Date);
  expect(stored.save).toHaveBeenCalled();
  expect(RT.create).toHaveBeenCalledTimes(1);
});

test('refresh: revoked token is rejected with 401', async () => {
  const old = generateRefreshToken({ userId: 'u1', email: 'a@b.com', role: 'user' });
  RT.findOne.mockResolvedValue({ userId: 'u1', revokedAt: new Date(), isExpired: false });
  await expect(authService.refresh(old)).rejects.toMatchObject({ statusCode: 401 });
  expect(RT.create).not.toHaveBeenCalled();
});

test('refresh: missing or garbage token is rejected with 401', async () => {
  await expect(authService.refresh(undefined)).rejects.toBeInstanceOf(AppError);
  await expect(authService.refresh('not-a-jwt')).rejects.toMatchObject({ statusCode: 401 });
});

test('register: rolls back the user if organization creation fails', async () => {
  U.findOne.mockResolvedValue(null);
  U.create.mockResolvedValue({ _id: 'u1', name: 'Anu Rag', email: 'a@b.com', role: 'user' });
  OS.createOrganization.mockRejectedValue(new Error('db exploded'));
  await expect(authService.register('Anu Rag', 'A@B.com', 'password123')).rejects.toThrow('db exploded');
  expect(U.deleteOne).toHaveBeenCalledWith({ _id: 'u1' });
});

test('register: stores only a hash of the verification token', async () => {
  U.findOne.mockResolvedValue(null);
  U.create.mockResolvedValue({ _id: 'u1', name: 'Anu', email: 'a@b.com', role: 'user' });
  OS.createOrganization.mockResolvedValue({ _id: 'o1' });
  const { workspaceService } = require('../services/workspace.service');
  workspaceService.createWorkspace.mockResolvedValue({ _id: 'w1' });
  OS.getSubscriptionForOrg.mockResolvedValue({});
  await authService.register('Anu', 'a@b.com', 'password123');
  const saved = U.create.mock.calls[0][0];
  expect(saved.verificationToken).toMatch(/^[0-9a-f]{64}$/);
  expect(saved.email).toBe('a@b.com');
});

test('login: unknown email gives the same 401 as wrong password', async () => {
  U.findOne.mockReturnValue({ select: () => Promise.resolve(null) });
  await expect(authService.login('x@y.com', 'whatever')).rejects.toMatchObject({ statusCode: 401, message: 'Invalid email or password.' });
});

test('login: wrong password increments failedLoginAttempts and throws 401', async () => {
  const mockUser: any = {
    _id: 'u1',
    email: 'a@b.com',
    passwordHash: 'h:correct-password',
    failedLoginAttempts: 0,
    save: jest.fn().mockResolvedValue(true),
  };
  U.findOne.mockReturnValue({ select: () => Promise.resolve(mockUser) });

  await expect(authService.login('a@b.com', 'wrong-password')).rejects.toMatchObject({
    statusCode: 401,
    message: 'Invalid email or password.',
  });
  expect(mockUser.failedLoginAttempts).toBe(1);
  expect(mockUser.save).toHaveBeenCalled();
});

test('login: 5 failed attempts locks out account with 429', async () => {
  const mockUser: any = {
    _id: 'u1',
    email: 'a@b.com',
    passwordHash: 'h:correct-password',
    failedLoginAttempts: 4, // 5th attempt
    save: jest.fn().mockResolvedValue(true),
  };
  U.findOne.mockReturnValue({ select: () => Promise.resolve(mockUser) });

  await expect(authService.login('a@b.com', 'wrong-password')).rejects.toMatchObject({
    statusCode: 429,
    message: expect.stringContaining('temporarily locked'),
  });
  expect(mockUser.failedLoginAttempts).toBe(5);
  expect(mockUser.lockoutUntil).toBeInstanceOf(Date);
  expect(mockUser.save).toHaveBeenCalled();
});

test('login: locked account rejects immediately with 429', async () => {
  const futureLockout = new Date(Date.now() + 10 * 60 * 1000);
  const mockUser: any = {
    _id: 'u1',
    email: 'a@b.com',
    passwordHash: 'h:correct-password',
    lockoutUntil: futureLockout,
    save: jest.fn(),
  };
  U.findOne.mockReturnValue({ select: () => Promise.resolve(mockUser) });

  await expect(authService.login('a@b.com', 'correct-password')).rejects.toMatchObject({
    statusCode: 429,
    message: expect.stringContaining('temporarily locked'),
  });
  expect(mockUser.save).not.toHaveBeenCalled();
});

test('login: successful authentication resets failedLoginAttempts and lockout', async () => {
  const mockUser: any = {
    _id: 'u1',
    email: 'a@b.com',
    role: 'user',
    status: 'active',
    passwordHash: 'h:valid-password',
    failedLoginAttempts: 3,
    save: jest.fn().mockResolvedValue(true),
  };
  U.findOne.mockReturnValue({ select: () => Promise.resolve(mockUser) });
  OS.getOrganizationForUser.mockResolvedValue({ _id: 'o1' });
  const { workspaceService } = require('../services/workspace.service');
  workspaceService.getDefaultWorkspaceForOrg.mockResolvedValue({ _id: 'w1' });
  OS.getSubscriptionForOrg.mockResolvedValue({});

  const result = await authService.login('a@b.com', 'valid-password');
  expect(result.accessToken).toBeTruthy();
  expect(mockUser.failedLoginAttempts).toBe(0);
  expect(mockUser.lockoutUntil).toBeUndefined();
  expect(mockUser.save).toHaveBeenCalled();
});

test('refresh: reused revoked token revokes all active tokens for that user', async () => {
  const old = generateRefreshToken({ userId: 'u1', email: 'a@b.com', role: 'user' });
  RT.findOne.mockResolvedValue({ userId: 'u1', revokedAt: new Date(Date.now() - 5000), isExpired: false });

  await expect(authService.refresh(old)).rejects.toMatchObject({ statusCode: 401 });
  expect(RT.updateMany).toHaveBeenCalledWith(
    { userId: 'u1', revokedAt: { $exists: false } },
    { revokedAt: expect.any(Date) }
  );
  expect(RT.create).not.toHaveBeenCalled();
});

test('verifyEmail: valid token sets emailVerified to true and removes token', async () => {
  const mockUser: any = {
    _id: 'u1',
    email: 'a@b.com',
    emailVerified: false,
    save: jest.fn().mockResolvedValue(true),
  };
  U.findOne.mockResolvedValue(mockUser);

  await authService.verifyEmail('valid-verification-token');
  expect(mockUser.emailVerified).toBe(true);
  expect(mockUser.verificationToken).toBeUndefined();
  expect(mockUser.save).toHaveBeenCalled();
});

test('verifyEmail: invalid or expired token throws 400', async () => {
  U.findOne.mockResolvedValue(null);
  await expect(authService.verifyEmail('bad-token')).rejects.toMatchObject({
    statusCode: 400,
    message: 'Verification token is invalid or has expired.',
  });
});