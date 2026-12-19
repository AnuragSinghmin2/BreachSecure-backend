export const WATCHLIST_CONFIG = {
  // Sensible default watchlist size limits per subscription plan slug
  DEFAULT_LIMITS_BY_PLAN_SLUG: {
    free: 5,
    starter: 15,
    pro: 50,
    enterprise: 250,
  } as Record<string, number>,

  // Absolute fallback limit if plan information cannot be retrieved
  FALLBACK_LIMIT: 5,

  // Maximum number of items allowed in a single bulk CSV/list import request
  MAX_BULK_IMPORT: 50,

  // Encryption algorithm used for values stored at rest
  ENCRYPTION_ALGORITHM: 'aes-256-gcm',
};
