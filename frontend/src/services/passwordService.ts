import { api } from './apiClient';
import type { PasswordRangeResponse, PasswordAuditRecord } from '@breachradar/shared';

/**
 * Computes a SHA-1 hash entirely client-side using the native Web Cryptography API (SubtleCrypto).
 * The full plaintext string never leaves the browser.
 */
export async function sha1(str: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(str);
  const hashBuffer = await window.crypto.subtle.digest('SHA-1', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export interface PasswordAuditResult {
  isPwned: boolean;
  breachCount: number;
  prefix: string;
  suffix: string;
}

export const passwordService = {
  /**
   * Performs k-Anonymity password exposure verification:
   * 1. Hashes the password with SHA-1 client-side.
   * 2. Extracts first 5 characters (prefix) and remaining 35 characters (suffix).
   * 3. Sends ONLY the 5-character prefix to our backend proxy.
   * 4. Matches the suffix locally against returned breach candidates.
   */
  async checkPassword(plainPassword: string): Promise<PasswordAuditResult> {
    const fullHash = await sha1(plainPassword);
    const prefix = fullHash.slice(0, 5);
    const suffix = fullHash.slice(5);

    // Transmit ONLY the 5-character prefix over the wire
    const response = await api.post<PasswordRangeResponse>('/tools/password-range', { prefix });

    const matched = (response.suffixes || []).find(
      (entry) => entry.suffix.toUpperCase() === suffix.toUpperCase()
    );

    const isPwned = Boolean(matched && matched.count > 0);
    const breachCount = matched ? matched.count : 0;

    return {
      isPwned,
      breachCount,
      prefix,
      suffix,
    };
  },

  /**
   * Persists lightweight audit metadata (timestamp, outcome, strength).
   * NEVER transmits password, hash, or prefix.
   */
  async recordAudit(metadata: {
    isPwned: boolean;
    breachCount: number;
    strengthScore?: number;
    strengthLabel?: string;
  }): Promise<void> {
    try {
      await api.post('/tools/password-history', metadata);
    } catch {
      // Non-blocking for unauthenticated or offline checks
    }
  },

  /**
   * Retrieves recent audit checks for the authenticated user.
   */
  async getHistory(): Promise<PasswordAuditRecord[]> {
    try {
      const records = await api.get<PasswordAuditRecord[]>('/tools/password-history');
      return Array.isArray(records) ? records : [];
    } catch {
      return [];
    }
  },
};
