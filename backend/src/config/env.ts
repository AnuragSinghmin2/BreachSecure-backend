import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

const candidatePaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), 'backend', '.env'),
  path.resolve(__dirname, '../../.env'),
];

export let loadedEnvPath: string | null = null;

for (const envPath of candidatePaths) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
    loadedEnvPath = envPath;
    break;
  }
}

export const env = {
  NODE_ENV: (process.env.NODE_ENV || 'development').trim(),
  PORT: parseInt(process.env.PORT || '5000', 10),
  MONGODB_URI: (
    process.env.MONGODB_URI ||
    process.env.MONGO_URI ||
    process.env.DATABASE_URL ||
    'mongodb://localhost:27017/breachradar'
  ).trim(),
  MONGODB_AUTH_SOURCE: process.env.MONGODB_AUTH_SOURCE?.trim() || undefined,
  JWT_ACCESS_SECRET:
    process.env.JWT_ACCESS_SECRET?.trim() || 'dev_jwt_access_secret_key_1234567890_breachradar',
  JWT_REFRESH_SECRET:
    process.env.JWT_REFRESH_SECRET?.trim() || 'dev_jwt_refresh_secret_key_1234567890_breachradar',
  JWT_ACCESS_EXPIRES_IN: process.env.JWT_ACCESS_EXPIRES_IN?.trim() || '15m',
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN?.trim() || '7d',
  API_PREFIX: process.env.API_PREFIX?.trim() || '/api/v1',
  CLIENT_URL: (process.env.CLIENT_URL || process.env.FRONTEND_URL || 'http://localhost:5173').trim(),
  FRONTEND_URL: (process.env.FRONTEND_URL || process.env.CLIENT_URL || 'http://localhost:5173').trim(),
  CORS_ORIGIN: (
    process.env.CORS_ORIGIN ||
    process.env.CLIENT_URL ||
    process.env.FRONTEND_URL ||
    'http://localhost:5173'
  ).trim(),
  REDIS_URL: (process.env.REDIS_URL || 'redis://localhost:6379').trim(),
  SMTP_HOST: process.env.SMTP_HOST?.trim() || '',
  SMTP_PORT: parseInt(process.env.SMTP_PORT || '587', 10),
  SMTP_SECURE: process.env.SMTP_SECURE === 'true',
  SMTP_USER: process.env.SMTP_USER?.trim() || '',
  SMTP_PASSWORD: process.env.SMTP_PASSWORD || '',
  SMTP_FROM: process.env.SMTP_FROM?.trim() || '',
  USE_MOCK_BREACH_PROVIDER: process.env.USE_MOCK_BREACH_PROVIDER === 'true',
  BREACH_PROVIDER: (process.env.BREACH_PROVIDER || 'xposedornot').trim().toLowerCase() as
    | 'xposedornot'
    | 'none'
    | 'local',
  BREACH_INTEL_USER_AGENT: process.env.BREACH_INTEL_USER_AGENT?.trim() || '',
  HIBP_API_KEY: process.env.HIBP_API_KEY?.trim() || '',
  THREAT_INTEL_PROVIDER: (process.env.THREAT_INTEL_PROVIDER || 'public').trim().toLowerCase() as
    | 'public'
    | 'hibp_pastes'
    | 'none',
  HIBP_BREACHES_URL:
    process.env.HIBP_BREACHES_URL?.trim() || 'https://haveibeenpwned.com/api/v3/breaches',
  ENCRYPTION_KEY: process.env.ENCRYPTION_KEY?.trim() || '',
  HMAC_KEY: (process.env.HMAC_KEY || process.env.WATCHLIST_HMAC_KEY || '').trim(),
  // Cookie settings. Use COOKIE_SAMESITE=none (needs HTTPS) only if frontend and API are on different sites.
  COOKIE_SAMESITE: (['lax', 'strict', 'none'].includes(process.env.COOKIE_SAMESITE || '')
    ? process.env.COOKIE_SAMESITE
    : 'lax') as 'lax' | 'strict' | 'none',
  COOKIE_DOMAIN: process.env.COOKIE_DOMAIN?.trim() || undefined,
  DOMAIN_VERIFICATION_BYPASS: process.env.DOMAIN_VERIFICATION_BYPASS === 'true',
  INTEGRATION_ALLOW_PRIVATE_TARGETS: process.env.INTEGRATION_ALLOW_PRIVATE_TARGETS === 'true',
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY?.trim() || '',
  STRIPE_WEBHOOK_SECRET:
    process.env.STRIPE_WEBHOOK_SECRET?.trim() ||
    (process.env.NODE_ENV === 'production' ? '' : 'whsec_breachradar_dev_test_secret'),
  BILLING_TEST_MODE:
    process.env.NODE_ENV !== 'production' && process.env.BILLING_TEST_MODE !== 'false',
  IS_PRODUCTION: process.env.NODE_ENV === 'production',
};

/**
 * Determines whether domain ownership verification bypass mode is actively permitted.
 * Strict rules:
 * 1. Only permitted when NODE_ENV is explicitly 'development' and IS_PRODUCTION is false.
 * 2. Explicitly rejects bypass in production or any non-development environment.
 * 3. Requires DOMAIN_VERIFICATION_BYPASS=true.
 */
export function isDomainVerificationBypassActive(): boolean {
  const isProd = process.env.NODE_ENV === 'production' || env.IS_PRODUCTION;
  if (isProd) {
    return false;
  }
  const isDev = (process.env.NODE_ENV || env.NODE_ENV) === 'development';
  if (!isDev) {
    return false;
  }
  const bypassVal = process.env.DOMAIN_VERIFICATION_BYPASS ?? (env.DOMAIN_VERIFICATION_BYPASS ? 'true' : 'false');
  return bypassVal === 'true';
}

/**
 * Determines whether private/loopback webhook integration targets are permitted in development.
 * Unconditionally returns false in production or any non-development environment.
 */
export function isAllowPrivateIntegrationTargetsActive(): boolean {
  const isProd = process.env.NODE_ENV === 'production' || env.IS_PRODUCTION;
  if (isProd) {
    return false;
  }
  const isDev = (process.env.NODE_ENV || env.NODE_ENV) === 'development';
  if (!isDev) {
    return false;
  }
  const flagVal =
    process.env.INTEGRATION_ALLOW_PRIVATE_TARGETS ??
    (env.INTEGRATION_ALLOW_PRIVATE_TARGETS ? 'true' : 'false');
  return flagVal === 'true';
}

export function isBillingTestModeActive(): boolean {
  const isProd = process.env.NODE_ENV === 'production' || env.IS_PRODUCTION;
  if (isProd) {
    return false;
  }
  return process.env.BILLING_TEST_MODE !== 'false';
}

/**
 * Validates environment configuration at startup.
 * Throws explicit descriptive errors on misconfigurations to fail-fast safely.
 */
export function validateEnv(): void {
  const errors: string[] = [];

  // Port validation
  if (isNaN(env.PORT) || env.PORT <= 0 || env.PORT > 65535) {
    errors.push(`Invalid PORT "${process.env.PORT}". Must be an integer between 1 and 65535.`);
  }

  // MongoDB URI syntax check
  if (!env.MONGODB_URI.startsWith('mongodb://') && !env.MONGODB_URI.startsWith('mongodb+srv://')) {
    errors.push('MONGODB_URI must start with "mongodb://" or "mongodb+srv://".');
  }

  // Redis URL syntax check
  if (!env.REDIS_URL.startsWith('redis://') && !env.REDIS_URL.startsWith('rediss://')) {
    errors.push('REDIS_URL must start with "redis://" or "rediss://".');
  }

  // Breach Provider selection check
  if (!['xposedornot', 'none', 'local'].includes(env.BREACH_PROVIDER)) {
    errors.push('BREACH_PROVIDER must be one of "xposedornot", "none", or "local".');
  }

  // LocalDev breach provider must never be used in production
  if (env.IS_PRODUCTION && env.BREACH_PROVIDER === 'local') {
    errors.push('BREACH_PROVIDER="local" is not permitted in production. Use "xposedornot" or "none".');
  }

  // Production-only strict security assertions
  if (env.IS_PRODUCTION) {
    if (!process.env.MONGODB_URI && !process.env.DATABASE_URL) {
      errors.push('MONGODB_URI is required in production environment.');
    }

    if (!process.env.JWT_ACCESS_SECRET) {
      errors.push('JWT_ACCESS_SECRET is required in production environment.');
    } else if (env.JWT_ACCESS_SECRET.startsWith('dev_') || env.JWT_ACCESS_SECRET.length < 32) {
      errors.push(
        'JWT_ACCESS_SECRET must be at least 32 characters long and must not use dev_ defaults in production.'
      );
    }

    if (!process.env.JWT_REFRESH_SECRET) {
      errors.push('JWT_REFRESH_SECRET is required in production environment.');
    } else if (env.JWT_REFRESH_SECRET.startsWith('dev_') || env.JWT_REFRESH_SECRET.length < 32) {
      errors.push(
        'JWT_REFRESH_SECRET must be at least 32 characters long and must not use dev_ defaults in production.'
      );
    }

    if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      errors.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different keys.');
    }

    if (!env.ENCRYPTION_KEY || env.ENCRYPTION_KEY.startsWith('0123456789')) {
      errors.push(
        'ENCRYPTION_KEY is required in production and must not use the example placeholder key.'
      );
    }

    if (!env.HMAC_KEY || env.HMAC_KEY.startsWith('0123456789')) {
      errors.push(
        'HMAC_KEY is required in production and must not use the example placeholder key.'
      );
    }

    if (env.DOMAIN_VERIFICATION_BYPASS) {
      errors.push('DOMAIN_VERIFICATION_BYPASS=true is strictly prohibited in production environment.');
    }

    if (env.INTEGRATION_ALLOW_PRIVATE_TARGETS || process.env.INTEGRATION_ALLOW_PRIVATE_TARGETS === 'true') {
      errors.push('INTEGRATION_ALLOW_PRIVATE_TARGETS=true is strictly prohibited in production environment.');
    }
  }

  if (errors.length > 0) {
    throw new Error(`[Configuration Error] Environment validation failed:\n  - ${errors.join('\n  - ')}`);
  }
}
