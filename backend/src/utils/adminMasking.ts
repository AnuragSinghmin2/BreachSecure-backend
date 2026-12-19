import { decryptText } from './encryption';

/**
 * Masks an email address as `a***@domain.com` for admin tables and summaries.
 */
export function maskEmail(email?: string | null): string {
  if (!email || typeof email !== 'string') return '';
  const trimmed = email.trim();
  if (!trimmed) return '';
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  if (!domain) return '***';
  return `${local[0]}***@${domain}`;
}

/**
 * Masks the last segment of an IPv4 or IPv6 address (e.g. `192.168.1.***`).
 */
export function maskIp(ip?: string | null): string {
  if (!ip || typeof ip !== 'string') return 'N/A';
  const trimmed = ip.trim();
  if (!trimmed || trimmed === 'N/A') return 'N/A';

  if (trimmed.startsWith('::ffff:')) {
    const v4 = trimmed.slice(7);
    const v4Parts = v4.split('.');
    if (v4Parts.length === 4) {
      return `::ffff:${v4Parts[0]}.${v4Parts[1]}.${v4Parts[2]}.***`;
    }
  }

  const ipv4Parts = trimmed.split('.');
  if (ipv4Parts.length === 4 && ipv4Parts.every((p) => /^\d{1,3}$/.test(p))) {
    return `${ipv4Parts[0]}.${ipv4Parts[1]}.${ipv4Parts[2]}.***`;
  }

  if (trimmed.includes(':')) {
    if (trimmed === '::1') return '::***';
    const parts = trimmed.split(':');
    if (parts.length >= 2) {
      parts[parts.length - 1] = '***';
      return parts.join(':');
    }
  }

  return `${trimmed.slice(0, Math.min(3, trimmed.length))}***`;
}

/**
 * Always masks ID proof numbers so only the trailing 4 characters (or `****`) are visible.
 */
export function maskIdProof(idNumber?: string | null): string {
  if (!idNumber || typeof idNumber !== 'string') return '****';
  const trimmed = idNumber.trim();
  if (!trimmed) return '****';
  if (trimmed.length <= 4) return '****';
  return `${'*'.repeat(Math.min(12, trimmed.length - 4))}${trimmed.slice(-4)}`;
}

/**
 * Safely produces a masked display label for a WatchlistItem without throwing on legacy/mocked records.
 */
export function formatMaskedWatchlistTarget(item: {
  _id?: unknown;
  type?: string;
  value?: string;
  valueEncrypted?: string;
  maskedValue?: string;
} | null | undefined): string {
  if (!item) return 'Watchlist target';
  if (item.maskedValue) return item.maskedValue;

  let raw = typeof item.value === 'string' ? item.value : '';
  if (!raw && typeof item.valueEncrypted === 'string' && item.valueEncrypted) {
    try {
      raw = decryptText(item.valueEncrypted);
    } catch {
      raw = '';
    }
  }

  if (!raw) {
    return item._id ? `Watchlist #${String(item._id).slice(-6)}` : 'Watchlist target';
  }

  if (item.type === 'email' || raw.includes('@')) {
    return maskEmail(raw);
  }
  if (item.type === 'ip') {
    return maskIp(raw);
  }
  if (raw.length <= 4) {
    return `${raw[0] || '*'}***`;
  }
  return `${raw.slice(0, 2)}***${raw.slice(-3)}`;
}
