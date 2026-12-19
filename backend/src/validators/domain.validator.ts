import { z } from 'zod';
import net from 'net';
import url from 'url';

export const INTERNAL_SUFFIXES = [
  '.local',
  '.internal',
  '.localhost',
  '.test',
  '.example',
  '.invalid',
  '.lan',
  '.home',
  '.corp',
  '.arpa',
];

/**
 * Validates and normalizes a domain name according to RFC 1035 / RFC 1123,
 * safely handling IDN/punycode and rejecting IP addresses, localhost, URLs/paths,
 * wildcards, and internal non-routable suffixes.
 */
export function validateDomainString(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  if (!raw || typeof raw !== 'string') {
    return { valid: false, normalized: '', error: 'Domain name is required.' };
  }

  const rawTrimmed = raw.trim();
  if (rawTrimmed.length === 0) {
    return { valid: false, normalized: '', error: 'Domain name cannot be empty.' };
  }

  // Reject URLs, paths, protocols, and port numbers
  if (
    rawTrimmed.includes('/') ||
    rawTrimmed.includes('\\') ||
    rawTrimmed.includes('?') ||
    rawTrimmed.includes('#') ||
    rawTrimmed.includes(':') ||
    rawTrimmed.includes('@') ||
    /^https?:\/\//i.test(rawTrimmed) ||
    /^ftp:\/\//i.test(rawTrimmed)
  ) {
    return {
      valid: false,
      normalized: '',
      error: 'URLs, paths, protocols, and port numbers are not allowed. Enter a bare domain name (e.g. company.com).',
    };
  }

  // Reject wildcards
  if (rawTrimmed.includes('*')) {
    return { valid: false, normalized: '', error: 'Wildcard domains are not supported.' };
  }

  // Normalize IDN / Punycode safely
  let normalized = rawTrimmed.toLowerCase();
  try {
    const ascii = url.domainToASCII(normalized);
    if (ascii) {
      normalized = ascii.toLowerCase();
    }
  } catch {
    return { valid: false, normalized: '', error: 'Invalid internationalized domain name (IDN).' };
  }

  // Check for IP addresses (IPv4 & IPv6)
  if (
    net.isIP(normalized) !== 0 ||
    /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/.test(
      normalized
    ) ||
    /^[0-9a-fA-F:]+$/.test(normalized) && normalized.includes(':')
  ) {
    return { valid: false, normalized: '', error: 'IP addresses are not permitted. Please specify a valid domain name.' };
  }

  // Reject localhost
  if (normalized === 'localhost' || normalized.endsWith('.localhost')) {
    return { valid: false, normalized: '', error: '"localhost" is not a public domain.' };
  }

  // Reject internal / reserved suffixes
  for (const suffix of INTERNAL_SUFFIXES) {
    if (normalized.endsWith(suffix) || normalized === suffix.slice(1)) {
      return {
        valid: false,
        normalized: '',
        error: `Internal and non-routable domains (${suffix}) cannot be monitored or verified.`,
      };
    }
  }

  // Check overall length (RFC 1035 max 253 characters)
  if (normalized.length > 253) {
    return { valid: false, normalized: '', error: 'Domain name cannot exceed 253 characters.' };
  }

  // Must have at least two labels (e.g. domain.tld)
  const labels = normalized.split('.');
  if (labels.length < 2) {
    return {
      valid: false,
      normalized: '',
      error: 'Domain must have at least one dot separating name and TLD (e.g. company.com).',
    };
  }

  // Check each label (RFC 1123: 1 to 63 chars, alphanumeric + hyphen, no leading/trailing hyphen)
  const labelRegex = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
  for (const label of labels) {
    if (label.length === 0) {
      return { valid: false, normalized: '', error: 'Domain contains empty label (consecutive dots are not allowed).' };
    }
    if (label.length > 63) {
      return { valid: false, normalized: '', error: `Domain label "${label.slice(0, 15)}..." exceeds 63 characters.` };
    }
    if (!labelRegex.test(label)) {
      return {
        valid: false,
        normalized: '',
        error: `Domain label "${label}" contains invalid characters. Only alphanumeric characters and hyphens are permitted.`,
      };
    }
  }

  // TLD cannot be purely numeric
  const tld = labels[labels.length - 1];
  if (/^\d+$/.test(tld)) {
    return { valid: false, normalized: '', error: 'Top-level domain (TLD) cannot be purely numeric.' };
  }

  return { valid: true, normalized };
}

export const createDomainSchema = z.object({
  domain: z
    .string({ required_error: 'Domain is required' })
    .trim()
    .superRefine((val, ctx) => {
      const res = validateDomainString(val);
      if (!res.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: res.error || 'Invalid domain format',
          path: [],
        });
      }
    }),
});

export const searchDomainSchema = z.object({
  domain: z
    .string({ required_error: 'Domain is required' })
    .trim()
    .superRefine((val, ctx) => {
      const res = validateDomainString(val);
      if (!res.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: res.error || 'Invalid domain format',
          path: [],
        });
      }
    }),
});
