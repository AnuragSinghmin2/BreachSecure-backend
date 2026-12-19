import crypto from 'crypto';
import { env } from '../config/env';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const SALT = 'breachradar-watchlist-encryption-salt';

/**
 * Derives a consistent 32-byte key for AES-256-GCM.
 * Prefers process.env.ENCRYPTION_KEY if set, otherwise derives deterministically
 * from JWT_ACCESS_SECRET so encryption always works in test and dev.
 */
function getEncryptionKey(): Buffer {
  const explicitKey = env.ENCRYPTION_KEY || process.env.ENCRYPTION_KEY;
  if (explicitKey && explicitKey.length >= 32) {
    if (/^[0-9a-fA-F]{64}$/.test(explicitKey)) {
      return Buffer.from(explicitKey, 'hex');
    }
    return crypto.scryptSync(explicitKey, SALT, 32);
  }

  const baseSecret = env.JWT_ACCESS_SECRET || 'breachradar-default-dev-secret';
  return crypto.scryptSync(baseSecret, SALT, 32);
}

/**
 * Encrypts a plaintext string using AES-256-GCM.
 * Format: ivHex:authTagHex:ciphertextHex
 */
export function encryptText(plaintext: string): string {
  if (!plaintext) return '';
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');

  return `${iv.toString('hex')}:${authTag}:${encrypted}`;
}

/**
 * Decrypts an AES-256-GCM encrypted string (format: ivHex:authTagHex:ciphertextHex).
 */
export function decryptText(encryptedString: string): string {
  if (!encryptedString) return '';
  const parts = encryptedString.split(':');
  if (parts.length !== 3) {
    // If not in encrypted format (e.g. legacy plain text), return as-is
    return encryptedString;
  }

  try {
    const [ivHex, authTagHex, ciphertextHex] = parts;
    const key = getEncryptionKey();
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(ciphertextHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch {
    // In case of decryption failure, fallback safely
    return encryptedString;
  }
}

/**
 * Computes a SHA-256 hash of the normalized value for deterministic database indexing.
 */
export function hashWatchlistValue(value: string): string {
  return crypto.createHash('sha256').update(value.trim().toLowerCase()).digest('hex');
}

/**
 * Masks watched value for safe logging and audit records.
 * Never writes raw watched values into logs.
 */
export function maskWatchlistValue(type: string, value: string): string {
  const clean = value.trim().toLowerCase();
  if (type === 'email') {
    const at = clean.indexOf('@');
    if (at <= 1) return `***${clean.slice(at)}`;
    const user = clean.slice(0, at);
    const domain = clean.slice(at);
    return `${user[0]}***${user[user.length - 1]}${domain}`;
  }

  if (type === 'domain') {
    const parts = clean.split('.');
    if (parts.length < 2) return `${clean[0]}***`;
    const host = parts[0];
    const tld = parts.slice(1).join('.');
    return `${host[0]}***${host[host.length - 1]}.${tld}`;
  }

  if (type === 'ip') {
    const segments = clean.split('.');
    if (segments.length === 4) {
      return `${segments[0]}.${segments[1]}.***.***`;
    }
    return `${clean.slice(0, 4)}***`;
  }

  // keyword
  if (clean.length <= 3) return '***';
  return `${clean[0]}***${clean[clean.length - 1]}`;
}
