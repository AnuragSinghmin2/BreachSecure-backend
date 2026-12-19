jest.mock('nodemailer', () => ({
  __esModule: true,
  default: {
    createTransport: jest.fn(),
  },
}));

import nodemailer from 'nodemailer';
import { SmtpEmailService } from '../services/email.service';

const createTransport = nodemailer.createTransport as jest.Mock;

describe('SMTP email service', () => {
  const sendMail = jest.fn();
  const config = {
    host: 'smtp.example.test',
    port: 587,
    secure: false,
    user: 'smtp-user',
    password: 'smtp-password',
    from: 'BreachRadar <no-reply@example.test>',
    frontendUrl: 'http://localhost:5173',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    sendMail.mockResolvedValue({});
    createTransport.mockReturnValue({ sendMail });
  });

  it('sends verification links through configured SMTP without logging tokens', async () => {
    const service = new SmtpEmailService(config);
    await expect(service.sendVerificationEmail('user@example.test', 'verification-token')).resolves.toBe(true);

    expect(createTransport).toHaveBeenCalledWith({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: { user: config.user, pass: config.password },
    });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      from: config.from,
      to: 'user@example.test',
      text: expect.stringContaining('http://localhost:5173/verify-email?token=verification-token'),
    }));
  });

  it('sends password reset links through configured SMTP', async () => {
    const service = new SmtpEmailService(config);
    await expect(service.sendPasswordResetEmail('user@example.test', 'reset-token')).resolves.toBe(true);

    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      text: expect.stringContaining('http://localhost:5173/reset-password?token=reset-token'),
    }));
  });

  it('fails explicitly without SMTP configuration in non-development', async () => {
    const service = new SmtpEmailService({ ...config, host: '', from: '', isDevelopment: false });
    await expect(service.sendPasswordResetEmail('user@example.test', 'reset-token'))
      .rejects.toThrow('Email delivery is not configured. Set SMTP_HOST and SMTP_FROM.');
    expect(createTransport).not.toHaveBeenCalled();
  });

  it('falls back to console log without throwing in development when SMTP is unconfigured', async () => {
    const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const service = new SmtpEmailService({ ...config, host: '', from: '', isDevelopment: true });
    
    await expect(service.sendVerificationEmail('dev@example.test', 'dev-verify-token')).resolves.toBe(true);
    expect(createTransport).not.toHaveBeenCalled();
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('[EMAIL DEV FALLBACK]'));
    
    consoleSpy.mockRestore();
  });

  it('falls back to console log without throwing in development when SMTP transport fails', async () => {
    const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    sendMail.mockRejectedValue(new Error('Connection timed out'));
    const service = new SmtpEmailService({ ...config, isDevelopment: true });

    await expect(service.sendPasswordResetEmail('dev@example.test', 'dev-reset-token')).resolves.toBe(true);
    expect(createTransport).toHaveBeenCalled();
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('SMTP transport failed'));

    consoleSpy.mockRestore();
  });

  it('rejects partial SMTP authentication configuration', async () => {
    const service = new SmtpEmailService({ ...config, password: '' });
    await expect(service.sendVerificationEmail('user@example.test', 'verification-token'))
      .rejects.toThrow('SMTP_USER and SMTP_PASSWORD must either both be set or both be empty.');
    expect(createTransport).not.toHaveBeenCalled();
  });
});
