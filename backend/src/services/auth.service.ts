import { User } from '../models/User';
import { RefreshToken } from '../models/RefreshToken';
import { Organization } from '../models/Organization';
import { OrganizationMember } from '../models/OrganizationMember';
import { Subscription } from '../models/Subscription';
import { Workspace } from '../models/Workspace';
import { hashPassword, comparePassword } from '../utils/password';
import {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  generateRandomToken,
  verifyRefreshToken,
} from '../utils/jwt';
import { organizationService } from './organization.service';
import { workspaceService } from './workspace.service';
import { emailService } from './email.service';
import { logger } from '../utils/logger';
import { SignupPersona } from '@breachradar/shared';

export class AppError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
    this.name = 'AppError';
  }
}

const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;
export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

// Used so that "user not found" takes as long as "wrong password" (prevents timing-based email discovery).
let dummyHashPromise: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  if (!dummyHashPromise) dummyHashPromise = hashPassword('breachradar-dummy-password');
  return dummyHashPromise;
}

export class AuthService {
  private async issueTokens(
    user: { _id: any; email: string; role: string },
    ip?: string,
    userAgent?: string
  ) {
    const payload = { userId: user._id.toString(), email: user.email, role: user.role };
    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken(payload);

    await RefreshToken.create({
      userId: user._id,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      createdByIp: ip,
      ...(userAgent ? { userAgent: userAgent.slice(0, 500) } : {}),
    });

    return { accessToken, refreshToken };
  }

  async register(
    name: string,
    email: string,
    password: string,
    signupPersona?: SignupPersona,
    ip?: string,
    userAgent?: string
  ) {
    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      throw new AppError(400, 'User with this email already exists.');
    }

    const passwordHash = await hashPassword(password);
    // The raw token goes to the user's email. Only its hash is stored in the database.
    const verificationToken = generateRandomToken();

    let user: any;
    if (typeof User === 'function') {
      user = new User({
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        emailVerified: false,
        verificationToken: hashToken(verificationToken),
        verificationTokenExpires: new Date(Date.now() + VERIFICATION_TTL_MS),
        signupPersona,
        role: 'user',
        status: 'active',
      });
      await user.save();
    } else {
      user = await (User as any).create({
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        emailVerified: false,
        verificationToken: hashToken(verificationToken),
        verificationTokenExpires: new Date(Date.now() + VERIFICATION_TTL_MS),
        signupPersona,
        role: 'user',
        status: 'active',
      });
    }
    logger.info(`[Auth] user created: ${user.email}`);

    let org: Awaited<ReturnType<typeof organizationService.createOrganization>> | undefined;
    try {
      const orgName = `${user.name.split(' ')[0]}'s Organization`;
      org = await organizationService.createOrganization(orgName, user._id.toString());
      const workspace = await workspaceService.createWorkspace(org._id.toString(), 'Default Workspace');

      emailService.sendVerificationEmail(user.email, verificationToken).catch((err) => {
        logger.error(`[Auth] Failed to send verification email: ${err instanceof Error ? err.message : err}`);
      });

      const { accessToken, refreshToken } = await this.issueTokens(user, ip, userAgent);
      const subscription = await organizationService.getSubscriptionForOrg(org._id.toString());

      return { accessToken, refreshToken, user, organization: org, workspace, subscription };
    } catch (error) {
      // Roll back so a half-created account never blocks the person from signing up again.
      logger.error(`[Auth] Registration failed after user creation, rolling back: ${error instanceof Error ? error.message : error}`);
      await Promise.allSettled([
        User.deleteOne({ _id: user._id }),
        RefreshToken.deleteMany({ userId: user._id }),
        OrganizationMember.deleteMany({ userId: user._id }),
        ...(org
          ? [
              Organization.deleteOne({ _id: org._id }),
              Workspace.deleteMany({ organizationId: org._id }),
              Subscription.deleteMany({ organizationId: org._id }),
            ]
          : []),
      ]);
      throw error;
    }
  }

  async login(email: string, password: string, ip?: string, userAgent?: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select(
      '+passwordHash +failedLoginAttempts +lockoutUntil'
    );

    if (!user) {
      await comparePassword(password, await getDummyHash());
      throw new AppError(401, 'Invalid email or password.');
    }

    if (user.lockoutUntil && user.lockoutUntil > new Date()) {
      const remainingMinutes = Math.max(1, Math.ceil((user.lockoutUntil.getTime() - Date.now()) / (60 * 1000)));
      throw new AppError(
        429,
        `Account is temporarily locked due to repeated failed login attempts. Please try again in ${remainingMinutes} minute${remainingMinutes === 1 ? '' : 's'} or reset your password.`
      );
    }

    if (user.status === 'suspended') {
      throw new AppError(403, 'Account has been suspended. Please contact support.');
    }

    const isValidPassword = await comparePassword(password, user.passwordHash);
    if (!isValidPassword) {
      const attempts = (user.failedLoginAttempts || 0) + 1;
      user.failedLoginAttempts = attempts;
      if (attempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
        user.lockoutUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
        await user.save();
        throw new AppError(
          429,
          'Account is temporarily locked due to repeated failed login attempts. Please try again after 15 minutes or reset your password.'
        );
      }
      await user.save();
      throw new AppError(401, 'Invalid email or password.');
    }

    // Reset failed login attempts on successful authentication
    if (user.failedLoginAttempts || user.lockoutUntil) {
      user.failedLoginAttempts = 0;
      user.lockoutUntil = undefined;
    }
    user.lastLoginAt = new Date();
    await user.save();

    const { accessToken, refreshToken } = await this.issueTokens(user, ip, userAgent);

    const org = await organizationService.getOrganizationForUser(user._id.toString());
    const workspace = org ? await workspaceService.getDefaultWorkspaceForOrg(org._id.toString()) : null;
    const subscription = org ? await organizationService.getSubscriptionForOrg(org._id.toString()) : null;

    return { accessToken, refreshToken, user, organization: org, workspace, subscription };
  }

  /**
   * Exchanges a valid refresh token for a new access token + a new refresh token.
   * The old refresh token is revoked (rotation), so it can only be used once.
   * If an already revoked token is presented, all active sessions for the user
   * are revoked immediately to defend against token reuse attacks.
   */
  async refresh(refreshToken: string | undefined, ip?: string, userAgent?: string) {
    if (!refreshToken) {
      throw new AppError(401, 'No refresh token provided.');
    }

    let payload;
    try {
      payload = verifyRefreshToken(refreshToken);
    } catch {
      throw new AppError(401, 'Invalid or expired refresh token.');
    }

    const hashed = hashToken(refreshToken);
    const stored = await RefreshToken.findOne({ tokenHash: hashed });

    // Reuse detection: If a revoked token is presented again, revoke all tokens for this user
    if (stored && stored.revokedAt) {
      logger.warn(`[Auth] Reused refresh token detected for userId: ${stored.userId}. Revoking all sessions.`);
      await RefreshToken.updateMany(
        { userId: stored.userId, revokedAt: { $exists: false } },
        { revokedAt: new Date() }
      );
      throw new AppError(401, 'Invalid or expired refresh token.');
    }

    if (!stored || stored.isExpired) {
      throw new AppError(401, 'Invalid or expired refresh token.');
    }

    const user = await User.findById(payload.userId);
    if (!user || user.status === 'suspended') {
      throw new AppError(401, 'Invalid or expired refresh token.');
    }

    const tokens = await this.issueTokens(user, ip, userAgent);

    stored.revokedAt = new Date();
    stored.revokedByIp = ip;
    stored.replacedByToken = hashToken(tokens.refreshToken);
    await stored.save();

    return tokens;
  }

  async logout(refreshToken?: string, ip?: string) {
    if (refreshToken) {
      await RefreshToken.findOneAndUpdate(
        { tokenHash: hashToken(refreshToken), revokedAt: { $exists: false } },
        { revokedAt: new Date(), revokedByIp: ip }
      );
    }
    return true;
  }

  async me(userId: string) {
    const user = await User.findById(userId);
    if (!user) {
      throw new AppError(404, 'User not found');
    }

    const org = await organizationService.getOrganizationForUser(user._id.toString());
    const workspace = org ? await workspaceService.getDefaultWorkspaceForOrg(org._id.toString()) : null;
    const subscription = org ? await organizationService.getSubscriptionForOrg(org._id.toString()) : null;

    return { user, organization: org, workspace, subscription };
  }

  async forgotPassword(email: string) {
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return true; // Same response whether or not the account exists
    }

    const resetToken = generateRandomToken();
    user.resetPasswordToken = hashToken(resetToken);
    user.resetPasswordExpires = new Date(Date.now() + RESET_TTL_MS);
    await user.save();

    await emailService.sendPasswordResetEmail(user.email, resetToken);
    return true;
  }

  async resetPassword(token: string, newPassword: string) {
    const user = await User.findOne({
      resetPasswordToken: hashToken(token),
      resetPasswordExpires: { $gt: new Date() },
    }).select('+passwordHash');

    if (!user) {
      throw new AppError(400, 'Password reset token is invalid or has expired.');
    }

    user.passwordHash = await hashPassword(newPassword);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    user.failedLoginAttempts = 0;
    user.lockoutUntil = undefined;
    await user.save();

    // Sign the user out everywhere after a password change.
    await RefreshToken.updateMany(
      { userId: user._id, revokedAt: { $exists: false } },
      { revokedAt: new Date() }
    );

    return true;
  }

  async verifyEmail(token: string) {
    if (!token) {
      throw new AppError(400, 'Verification token is invalid or has expired.');
    }

    const user = await User.findOne({
      verificationToken: hashToken(token),
      verificationTokenExpires: { $gt: new Date() },
    });

    if (!user) {
      throw new AppError(400, 'Verification token is invalid or has expired.');
    }

    user.emailVerified = true;
    user.verificationToken = undefined;
    user.verificationTokenExpires = undefined;
    await user.save();

    return true;
  }

  async resendVerification(email: string) {
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) return true;

    if (user.emailVerified) {
      throw new AppError(400, 'Email is already verified.');
    }

    const verificationToken = generateRandomToken();
    user.verificationToken = hashToken(verificationToken);
    user.verificationTokenExpires = new Date(Date.now() + VERIFICATION_TTL_MS);
    await user.save();

    await emailService.sendVerificationEmail(user.email, verificationToken);
    return true;
  }
}

export const authService = new AuthService();