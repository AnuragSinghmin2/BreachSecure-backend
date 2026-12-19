import winston from 'winston';
import { env } from '../config/env';

const SENSITIVE_KEY_PATTERN =
  /^(password|passwordhash|pass|secret|signingsecret|token|accesstoken|refreshtoken|rawsecrettoken|apikey|hashedkey|authorization|cookie|set-cookie|webhookurlencrypted|encryptedconfig|otp|verificationtoken|resetpasswordtoken|encryptionkey|hmackey)$/i;

export function redactStringSecrets(input: string): string {
  return input
    .replace(/(mongodb(?:\+srv)?:\/\/)[^@\s]+@/gi, '$1***:***@')
    .replace(/(rediss?:\/\/)[^@\s]+@/gi, '$1***:***@')
    .replace(/\b(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]')
    .replace(/\b(br_live_|br_test_|sk_live_|sk_test_|whsec_)[A-Za-z0-9_]+/g, '$1[REDACTED]')
    .replace(/([?&](?:token|code|secret|key|password)=)[^&\s]+/gi, '$1[REDACTED]');
}

export function sanitizeUrlForLog(url: string): string {
  return redactStringSecrets(url || '/');
}

export function redactSensitive(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return redactStringSecrets(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitive(item, depth + 1));
  }

  if (typeof value === 'object') {
    if (value instanceof Error) {
      return {
        name: value.name,
        message: redactStringSecrets(value.message),
      };
    }

    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k.replace(/[^a-zA-Z0-9_-]/g, ''))) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitive(v, depth + 1);
      }
    }
    return out;
  }

  return value;
}

const redactFormat = winston.format((info) => {
  for (const key of Object.keys(info)) {
    if (key === 'level') continue;
    const cleanedKey = key.replace(/[^a-zA-Z0-9_-]/g, '');
    if (SENSITIVE_KEY_PATTERN.test(cleanedKey)) {
      info[key] = '[REDACTED]';
    } else {
      info[key] = redactSensitive(info[key]);
    }
  }
  const symMsg = Symbol.for('message');
  if (typeof info.message === 'string') {
    info.message = redactStringSecrets(info.message);
  }
  if (typeof (info as any)[symMsg] === 'string') {
    (info as any)[symMsg] = redactStringSecrets((info as any)[symMsg]);
  }
  return info;
});

const logFormat = winston.format.combine(
  redactFormat(),
  winston.format.timestamp(),
  winston.format.json()
);

export const logger = winston.createLogger({
  level: env.IS_PRODUCTION ? 'info' : 'debug',
  format: logFormat,
  transports: [
    new winston.transports.Console({
      format: env.IS_PRODUCTION
        ? logFormat
        : winston.format.combine(redactFormat(), winston.format.colorize(), winston.format.simple()),
    }),
  ],
});
