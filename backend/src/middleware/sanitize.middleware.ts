import { NextFunction, Request, Response } from 'express';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively strips MongoDB query operators ($-prefixed keys), dot-notation key injection,
 * prototype-pollution keys (__proto__, constructor, prototype), and null bytes from strings.
 */
export function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 15 || value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    // Strip ASCII NULL bytes which can truncate native parsers / regex engines
    return value.replace(/\0/g, '');
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }

  if (typeof value === 'object') {
    if (Buffer.isBuffer(value) || value instanceof Date) {
      return value;
    }

    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (!key || FORBIDDEN_KEYS.has(key)) {
        continue;
      }
      // Reject MongoDB $-operator keys (e.g., $gt, $ne, $where, $regex, $expr) and dotted keys
      if (key.startsWith('$') || key.includes('.')) {
        continue;
      }
      clean[key] = sanitizeValue(val, depth + 1);
    }
    return clean;
  }

  return value;
}

/**
 * Express middleware that defends all routes against NoSQL operator injection
 * and prototype pollution without altering req.rawBody used for HMAC signature verification.
 */
export function sanitizeInput(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeValue(req.query) as Request['query'];
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeValue(req.params) as Request['params'];
  }
  next();
}
