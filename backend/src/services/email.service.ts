import nodemailer, { Transporter } from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { maskWatchlistValue } from '../utils/encryption';

export interface IEmailService {
  sendVerificationEmail(to: string, token: string): Promise<boolean>;
  sendPasswordResetEmail(to: string, token: string): Promise<boolean>;
  sendAlertNotification(to: string, subject: string, content: string): Promise<boolean>;
  sendSearchOtp(to: string, otp: string): Promise<boolean>;
  sendTeamInvitationEmail(
    to: string,
    organizationName: string,
    inviterName: string,
    role: string,
    token: string
  ): Promise<boolean>;
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  from: string;
  frontendUrl: string;
  isDevelopment?: boolean;
}

export class SmtpEmailService implements IEmailService {
  private transporter?: Transporter;

  constructor(private readonly config: SmtpConfig) { }

  private isDev(): boolean {
    return this.config.isDevelopment ?? (env.NODE_ENV === 'development');
  }

  private hasSmtpConfig(): boolean {
    return Boolean(this.config.host && this.config.from);
  }

  private getTransporter(): Transporter {
    if (!this.hasSmtpConfig()) {
      throw new Error('Email delivery is not configured. Set SMTP_HOST and SMTP_FROM.');
    }
    if (Number.isNaN(this.config.port) || this.config.port < 1 || this.config.port > 65535) {
      throw new Error('SMTP_PORT must be a valid TCP port.');
    }
    if (!!this.config.user !== !!this.config.password) {
      throw new Error('SMTP_USER and SMTP_PASSWORD must either both be set or both be empty.');
    }

    if (!this.transporter) {
      this.transporter = nodemailer.createTransport({
        host: this.config.host,
        port: this.config.port,
        secure: this.config.secure,
        ...(this.config.user
          ? { auth: { user: this.config.user, pass: this.config.password } }
          : {}),
      });
    }
    return this.transporter;
  }

  private logDevFallback(to: string, subject: string, text: string, reason = 'SMTP not configured'): void {
    const maskedRecipient = to.includes('@') ? maskWatchlistValue('email', to) : '[redacted]';
    console.log('\n' + '='.repeat(70));
    console.log(`[EMAIL DEV FALLBACK] (${reason} in development)`);
    console.log(`To: ${maskedRecipient}`);
    console.log(`Subject: ${subject}`);
    console.log(`Content:\n${text}`);
    console.log('='.repeat(70) + '\n');
    logger.info(`[Email Dev Fallback] Email to ${maskedRecipient} (${subject}) logged to console.`);
  }

  private async send(to: string, subject: string, text: string): Promise<boolean> {
    if (!this.hasSmtpConfig()) {
      if (this.isDev()) {
        this.logDevFallback(to, subject, text, 'SMTP not configured');
        return true;
      }
      throw new Error('Email delivery is not configured. Set SMTP_HOST and SMTP_FROM.');
    }

    try {
      await this.getTransporter().sendMail({
        from: this.config.from,
        to,
        subject,
        text,
      });
      return true;
    } catch (err) {
      if (this.isDev()) {
        this.logDevFallback(to, subject, text, `SMTP transport failed: ${err instanceof Error ? err.message : err}`);
        return true;
      }
      throw err;
    }
  }

  async sendVerificationEmail(to: string, token: string): Promise<boolean> {
    const link = new URL('/verify-email', this.config.frontendUrl);
    link.searchParams.set('token', token);
    return this.send(
      to,
      'Verify your BreachRadar email',
      `Verify your email address by opening this link:\n\n${link.toString()}\n\nThis link expires in 24 hours.`
    );
  }

  async sendPasswordResetEmail(to: string, token: string): Promise<boolean> {
    const link = new URL('/reset-password', this.config.frontendUrl);
    link.searchParams.set('token', token);
    return this.send(
      to,
      'Reset your BreachRadar password',
      `Reset your password by opening this link:\n\n${link.toString()}\n\nThis link expires in 1 hour. If you did not request a reset, ignore this email.`
    );
  }

  async sendAlertNotification(to: string, subject: string, content: string): Promise<boolean> {
    return this.send(to, subject, content);
  }

  async sendSearchOtp(to: string, otp: string): Promise<boolean> {
    return this.send(
      to,
      'BreachRadar: Email Ownership Verification Code',
      `Your 6-digit verification code to search exposures for ${to} is:\n\n${otp}\n\nThis code expires in 10 minutes. If you did not request this verification, please ignore this email.`
    );
  }

  async sendTeamInvitationEmail(
    to: string,
    organizationName: string,
    inviterName: string,
    role: string,
    token: string
  ): Promise<boolean> {
    const link = new URL('/settings', this.config.frontendUrl);
    link.searchParams.set('tab', 'team');
    link.searchParams.set('inviteToken', token);
    return this.send(
      to,
      `You are invited to join ${organizationName} on BreachRadar`,
      `${inviterName} invited you to join "${organizationName}" as a "${role}" member.\n\nAccept the invitation by opening this link:\n\n${link.toString()}\n\nThis invitation expires in 7 days.`
    );
  }
}

export const emailService: IEmailService = new SmtpEmailService({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_SECURE,
  user: env.SMTP_USER,
  password: env.SMTP_PASSWORD,
  from: env.SMTP_FROM,
  frontendUrl: env.FRONTEND_URL,
  isDevelopment: env.NODE_ENV === 'development',
});
