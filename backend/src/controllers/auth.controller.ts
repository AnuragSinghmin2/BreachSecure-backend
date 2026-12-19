import { Request, Response, NextFunction } from 'express';
import { authService } from '../services/auth.service';
import { env } from '../config/env';

// SameSite=None requires Secure, so force it on in that case.
const cookieOptions = {
  httpOnly: true,
  secure: env.IS_PRODUCTION || env.COOKIE_SAMESITE === 'none',
  sameSite: env.COOKIE_SAMESITE,
  path: '/',
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
};

const ACCESS_COOKIE_MAX_AGE = 15 * 60 * 1000;
const REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

export class AuthController {
  async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { name, email, password, signupPersona } = req.body;
      const result = await authService.register(
        name,
        email,
        password,
        signupPersona,
        req.ip,
        req.get('user-agent')
      );

      res.cookie('accessToken', result.accessToken, {
        ...cookieOptions,
        maxAge: ACCESS_COOKIE_MAX_AGE,
      });

      res.cookie('refreshToken', result.refreshToken, {
        ...cookieOptions,
        maxAge: REFRESH_COOKIE_MAX_AGE,
      });

      res.status(201).json({
        success: true,
        message: 'Registration successful',
        data: {
          user: result.user,
          organization: result.organization,
          workspace: result.workspace,
          subscription: result.subscription,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email, password } = req.body;
      const result = await authService.login(email, password, req.ip, req.get('user-agent'));

      res.cookie('accessToken', result.accessToken, {
        ...cookieOptions,
        maxAge: ACCESS_COOKIE_MAX_AGE,
      });

      res.cookie('refreshToken', result.refreshToken, {
        ...cookieOptions,
        maxAge: REFRESH_COOKIE_MAX_AGE,
      });

      res.status(200).json({
        success: true,
        message: 'Login successful',
        data: {
          token: result.accessToken,
          accessToken: result.accessToken,
          role: result.user.role,
          user: result.user,
          organization: result.organization,
          workspace: result.workspace,
          subscription: result.subscription,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await authService.refresh(
        req.cookies?.refreshToken,
        req.ip,
        req.get('user-agent')
      );

      res.cookie('accessToken', result.accessToken, {
        ...cookieOptions,
        maxAge: ACCESS_COOKIE_MAX_AGE,
      });

      res.cookie('refreshToken', result.refreshToken, {
        ...cookieOptions,
        maxAge: REFRESH_COOKIE_MAX_AGE,
      });

      res.status(200).json({
        success: true,
        message: 'Token refreshed',
      });
    } catch (error) {
      res.clearCookie('accessToken', cookieOptions);
      res.clearCookie('refreshToken', cookieOptions);
      next(error);
    }
  }

  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const refreshToken = req.cookies?.refreshToken;
      await authService.logout(refreshToken, req.ip);

      res.clearCookie('accessToken', cookieOptions);
      res.clearCookie('refreshToken', cookieOptions);

      res.status(200).json({
        success: true,
        message: 'Logout successful',
      });
    } catch (error) {
      next(error);
    }
  }

  async me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, message: 'Unauthenticated' });
        return;
      }

      const data = await authService.me(req.user.userId);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  async forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email } = req.body;
      await authService.forgotPassword(email);
      res.status(200).json({
        success: true,
        message: 'If an account exists with that email, password reset instructions have been sent.',
      });
    } catch (error) {
      next(error);
    }
  }

  async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { token, password } = req.body;
      await authService.resetPassword(token, password);
      res.status(200).json({
        success: true,
        message: 'Password successfully reset. You can now login with your new password.',
      });
    } catch (error) {
      next(error);
    }
  }

  async verifyEmail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const token = ((req.query.token as string) || req.body?.token)?.trim();
      if (!token) {
        res.status(400).json({
          success: false,
          message: 'Verification token is required.',
        });
        return;
      }
      await authService.verifyEmail(token);
      res.status(200).json({
        success: true,
        message: 'Email address successfully verified.',
      });
    } catch (error) {
      next(error);
    }
  }

  async resendVerification(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email } = req.body;
      await authService.resendVerification(email);
      res.status(200).json({
        success: true,
        message: 'Verification email resent if account exists and is unverified.',
      });
    } catch (error) {
      next(error);
    }
  }
}

export const authController = new AuthController();