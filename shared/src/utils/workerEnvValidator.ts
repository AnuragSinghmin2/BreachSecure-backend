export interface WorkerEnv {
  NODE_ENV: string;
  MONGODB_URI: string;
  REDIS_URL: string;
  ENCRYPTION_KEY: string;
  HMAC_KEY: string;
  BREACH_PROVIDER: string;
}

export const REQUIRED_WORKER_ENV_VARS = [
  'MONGODB_URI',
  'REDIS_URL',
  'ENCRYPTION_KEY',
  'HMAC_KEY',
  'BREACH_PROVIDER',
] as const;

export function getWorkerEnv(source: Record<string, string | undefined> = process.env): WorkerEnv {
  return {
    NODE_ENV: (source.NODE_ENV || 'development').trim(),
    MONGODB_URI: (
      source.MONGODB_URI ||
      source.MONGO_URI ||
      source.DATABASE_URL ||
      ''
    ).trim(),
    REDIS_URL: (source.REDIS_URL || '').trim(),
    ENCRYPTION_KEY: (source.ENCRYPTION_KEY || '').trim(),
    HMAC_KEY: (source.HMAC_KEY || source.WATCHLIST_HMAC_KEY || '').trim(),
    BREACH_PROVIDER: (source.BREACH_PROVIDER || '').trim().toLowerCase(),
  };
}

export function validateWorkerEnv(source: Record<string, string | undefined> = process.env): {
  valid: boolean;
  missing: string[];
} {
  const envValues = getWorkerEnv(source);
  const missing: string[] = [];

  if (!envValues.MONGODB_URI) {
    missing.push('MONGODB_URI');
  }
  if (!envValues.REDIS_URL) {
    missing.push('REDIS_URL');
  }
  if (!envValues.ENCRYPTION_KEY) {
    missing.push('ENCRYPTION_KEY');
  }
  if (!envValues.HMAC_KEY) {
    missing.push('HMAC_KEY');
  }
  if (!envValues.BREACH_PROVIDER) {
    missing.push('BREACH_PROVIDER');
  }

  return {
    valid: missing.length === 0,
    missing,
  };
}
