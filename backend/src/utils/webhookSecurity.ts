import crypto from 'crypto';
import dns from 'dns';
import https from 'https';
import net from 'net';
import { IntegrationType } from '@breachradar/shared';
import { isAllowPrivateIntegrationTargetsActive } from '../config/env';
import { INTEGRATION_CONFIG } from '../config/integration.config';

export interface ValidatedWebhookTarget {
  url: URL;
  hostname: string;
  resolvedAddress: string;
  family: 4 | 6;
  allowPrivate: boolean;
}

export interface WebhookDeliveryResult {
  ok: boolean;
  httpStatus: number | null;
  error: string | null;
}

/**
 * Parses an IPv6 string (including compressed `::` and embedded IPv4 tail like `::ffff:127.0.0.1`)
 * into eight 16-bit unsigned integers, or returns null if invalid.
 */
function parseIpv6ToHextets(ip: string): number[] | null {
  if (!ip || ip.includes('%')) {
    return null;
  }

  let normalized = ip.toLowerCase();

  // Handle dotted IPv4 tail inside IPv6 (e.g., ::ffff:127.0.0.1)
  const lastColon = normalized.lastIndexOf(':');
  if (lastColon !== -1 && normalized.includes('.')) {
    const tail = normalized.slice(lastColon + 1);
    if (net.isIPv4(tail) !== true) {
      return null;
    }
    const octets = tail.split('.').map((o) => Number(o));
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    normalized = `${normalized.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const parts = normalized.split('::');
  if (parts.length > 2) {
    return null;
  }

  const head = parts[0] ? parts[0].split(':') : [];
  const tail = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  const missing = 8 - (head.length + tail.length);

  if (parts.length === 1 && head.length !== 8) {
    return null;
  }
  if (parts.length === 2 && missing < 1) {
    return null;
  }

  const groups =
    parts.length === 2
      ? [...head, ...Array<string>(missing).fill('0'), ...tail]
      : head;

  if (groups.length !== 8) {
    return null;
  }

  const values: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/i.test(g)) {
      return null;
    }
    values.push(parseInt(g, 16));
  }
  return values;
}

/**
 * Checks whether an IPv4 address falls into private, loopback, link-local,
 * cloud metadata, CGNAT, broadcast, or non-routable ranges.
 */
function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }

  const [a, b, c] = parts;

  // 0.0.0.0/8 ("this network")
  if (a === 0) return true;
  // 10.0.0.0/8 (RFC1918 private)
  if (a === 10) return true;
  // 100.64.0.0/10 (Carrier-grade NAT)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 127.0.0.0/8 (Loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (Link-local & AWS/GCP/Azure metadata 169.254.169.254)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 (RFC1918 private)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.0.0.0/24 (IETF protocol assignments)
  if (a === 192 && b === 0 && c === 0) return true;
  // 192.168.0.0/16 (RFC1918 private)
  if (a === 192 && b === 168) return true;
  // 198.18.0.0/15 (Benchmarking)
  if (a === 198 && (b === 18 || b === 19)) return true;
  // 224.0.0.0/4 (Multicast) & 240.0.0.0/4 (Reserved / Broadcast 255.255.255.255)
  if (a >= 224) return true;

  return false;
}

/**
 * Checks whether an IPv4 or IPv6 address must be blocked for SSRF protection.
 * Blocks loopback, private, link-local, metadata, unspecified, ULA, multicast,
 * and IPv4-mapped IPv6 (`::ffff:0:0/96`) ranges.
 */
export function isBlockedIp(rawIp: string): boolean {
  const cleaned = rawIp.trim().replace(/^\[|\]$/g, '');
  if (!cleaned || cleaned.includes('%')) {
    return true;
  }

  const version = net.isIP(cleaned);
  if (version === 4) {
    return isBlockedIpv4(cleaned);
  }
  if (version !== 6) {
    return true;
  }

  const h = parseIpv6ToHextets(cleaned);
  if (!h) {
    return true;
  }

  const isAllZeroPrefix96 =
    h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0;

  // ::/128 (unspecified) and ::1/128 (loopback)
  if (isAllZeroPrefix96 && h[6] === 0 && (h[7] === 0 || h[7] === 1)) {
    return true;
  }

  // ::ffff:0:0/96 (IPv4-mapped IPv6 — blocked unconditionally to prevent dual-stack bypasses)
  if (
    h[0] === 0 &&
    h[1] === 0 &&
    h[2] === 0 &&
    h[3] === 0 &&
    h[4] === 0 &&
    h[5] === 0xffff
  ) {
    return true;
  }

  // ::/96 (deprecated IPv4-compatible IPv6)
  if (isAllZeroPrefix96) {
    const v4 = `${(h[6] >> 8) & 0xff}.${h[6] & 0xff}.${(h[7] >> 8) & 0xff}.${h[7] & 0xff}`;
    return isBlockedIpv4(v4);
  }

  // fc00::/7 (Unique local IPv6 addresses)
  if ((h[0] & 0xfe00) === 0xfc00) {
    return true;
  }

  // fe80::/10 (Link-local)
  if ((h[0] & 0xffc0) === 0xfe80) {
    return true;
  }

  // fec0::/10 (Deprecated site-local)
  if ((h[0] & 0xffc0) === 0xfec0) {
    return true;
  }

  // ff00::/8 (Multicast)
  if ((h[0] & 0xff00) === 0xff00) {
    return true;
  }

  // 64:ff9b:1::/48 (Local-use NAT64)
  if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0x0001) {
    return true;
  }

  return false;
}

/**
 * Strips any occurrence of sensitive strings (raw URLs, secrets, tokens) from an error message.
 */
export function sanitizeIntegrationError(
  rawError: unknown,
  sensitiveValues: Array<string | undefined | null> = []
): string {
  let msg =
    rawError instanceof Error
      ? rawError.message
      : typeof rawError === 'string'
        ? rawError
        : 'Integration delivery failed';

  for (const secret of sensitiveValues) {
    if (secret && secret.length >= 4) {
      msg = msg.split(secret).join('[redacted]');
    }
  }

  // Also strip any URL with credentials or webhook paths that might sneak into Node network errors
  msg = msg.replace(/https?:\/\/[^\s]+/gi, '[redacted-url]');
  return msg.slice(0, 450);
}

/**
 * Returns a non-sensitive display hint for a webhook URL (never returns full path or query).
 */
export function maskWebhookUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const tail = rawUrl.length > 10 ? rawUrl.slice(-4) : '';
    return `${parsed.protocol}//${parsed.host}/...${tail}`;
  } catch {
    return '[masked-url]';
  }
}

/**
 * Returns a masked hint for a signing secret.
 */
export function maskSecret(secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) {
    return '';
  }
  if (trimmed.length <= 4) {
    return '••••';
  }
  return `••••${trimmed.slice(-4)}`;
}

/**
 * Generates a high-entropy webhook HMAC signing secret.
 */
export function generateWebhookSecret(): string {
  return `whsec_${crypto.randomBytes(24).toString('hex')}`;
}

/**
 * Computes X-BreachRadar-Signature (`v1=<hex>`) and X-BreachRadar-Timestamp for raw JSON body.
 */
export function signWebhookPayload(
  secret: string,
  rawBody: string,
  timestampSec?: number
): { timestamp: string; signature: string } {
  const ts = typeof timestampSec === 'number' ? Math.floor(timestampSec) : Math.floor(Date.now() / 1000);
  const digest = crypto
    .createHmac('sha256', secret)
    .update(`${ts}.${rawBody}`, 'utf8')
    .digest('hex');

  return {
    timestamp: String(ts),
    signature: `v1=${digest}`,
  };
}

/**
 * Verifies a BreachRadar webhook HMAC-SHA256 signature and timestamp window (constant-time comparison).
 */
export function verifyWebhookSignature(
  secret: string,
  rawBody: string,
  timestampHeader: string,
  signatureHeader: string,
  maxAgeSeconds: number = INTEGRATION_CONFIG.REPLAY_WINDOW_SECONDS,
  nowSec?: number
): boolean {
  const parsedTs = Number(timestampHeader);
  if (!Number.isFinite(parsedTs) || parsedTs <= 0) {
    return false;
  }

  const currentSec = typeof nowSec === 'number' ? nowSec : Math.floor(Date.now() / 1000);
  if (Math.abs(currentSec - parsedTs) > maxAgeSeconds) {
    return false;
  }

  if (!signatureHeader || !signatureHeader.startsWith('v1=')) {
    return false;
  }

  const expected = signWebhookPayload(secret, rawBody, parsedTs).signature;
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(signatureHeader.trim(), 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Validates URL scheme/host/port/credentials and resolves DNS with full SSRF validation.
 * Re-called at both save-time and delivery-time to block DNS rebinding.
 */
export async function validateAndResolveTargetUrl(
  rawUrl: string,
  type: Extract<IntegrationType, 'webhook' | 'slack'>
): Promise<ValidatedWebhookTarget> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error('Webhook URL must be a valid HTTPS URL up to 2048 characters.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Webhook URL is not a valid URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS URLs are permitted for integration webhooks.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in webhook URLs are not permitted.');
  }

  if (parsed.port !== '' && parsed.port !== String(INTEGRATION_CONFIG.ALLOWED_HTTPS_PORT)) {
    throw new Error('Non-standard ports are not permitted; only standard HTTPS port 443 is allowed.');
  }

  const cleanHost = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!cleanHost || cleanHost.includes('%')) {
    throw new Error('Webhook URL hostname is invalid.');
  }

  if (type === 'slack' && cleanHost !== INTEGRATION_CONFIG.ALLOWED_SLACK_HOST) {
    throw new Error(`Slack webhooks must target ${INTEGRATION_CONFIG.ALLOWED_SLACK_HOST}.`);
  }

  const allowPrivate = isAllowPrivateIntegrationTargetsActive();
  const ipLiteralVersion = net.isIP(cleanHost);

  if (ipLiteralVersion !== 0) {
    if (!allowPrivate && isBlockedIp(cleanHost)) {
      throw new Error('Target IP address is in a blocked private, loopback, or metadata range.');
    }
    return {
      url: parsed,
      hostname: cleanHost,
      resolvedAddress: cleanHost,
      family: ipLiteralVersion as 4 | 6,
      allowPrivate,
    };
  }

  let resolvedRecords: dns.LookupAddress[];
  try {
    resolvedRecords = await dns.promises.lookup(cleanHost, { all: true, verbatim: true });
  } catch {
    throw new Error('Failed to resolve webhook hostname via DNS.');
  }

  if (!Array.isArray(resolvedRecords) || resolvedRecords.length === 0) {
    throw new Error('Webhook hostname did not resolve to any IP address.');
  }

  if (!allowPrivate) {
    for (const record of resolvedRecords) {
      if (isBlockedIp(record.address)) {
        throw new Error(
          'Target hostname resolved to a blocked private, loopback, link-local, or metadata IP address.'
        );
      }
    }
  }

  const preferred = resolvedRecords.find((r) => r.family === 4) || resolvedRecords[0];
  return {
    url: parsed,
    hostname: cleanHost,
    resolvedAddress: preferred.address,
    family: preferred.family === 6 ? 6 : 4,
    allowPrivate,
  };
}

/**
 * Executes an HTTPS POST JSON delivery with:
 * - pre-connect SSRF DNS validation and IP pinning
 * - socket connect-time IP re-verification (prevents DNS rebinding)
 * - no redirects followed (3xx treated as failure)
 * - strict 5-second timeout and 64KB response cap
 * - zero secret/URL leakage in errors
 */
export async function deliverHttpsJsonWithSsrfGuard(options: {
  rawUrl: string;
  type: Extract<IntegrationType, 'webhook' | 'slack'>;
  rawBody: string;
  headers?: Record<string, string>;
  sensitiveValues?: Array<string | undefined | null>;
}): Promise<WebhookDeliveryResult> {
  const { rawUrl, type, rawBody, headers = {}, sensitiveValues = [] } = options;
  const secretsToRedact = [rawUrl, ...sensitiveValues];

  let target: ValidatedWebhookTarget;
  try {
    target = await validateAndResolveTargetUrl(rawUrl, type);
  } catch (err) {
    return {
      ok: false,
      httpStatus: null,
      error: sanitizeIntegrationError(err, secretsToRedact),
    };
  }

  return new Promise<WebhookDeliveryResult>((resolve) => {
    let settled = false;
    const finish = (result: WebhookDeliveryResult) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };

    const requestOptions: https.RequestOptions = {
      protocol: 'https:',
      hostname: target.url.hostname,
      port: INTEGRATION_CONFIG.ALLOWED_HTTPS_PORT,
      path: `${target.url.pathname}${target.url.search}`,
      method: 'POST',
      timeout: INTEGRATION_CONFIG.REQUEST_TIMEOUT_MS,
      servername: net.isIP(target.hostname) === 0 ? target.url.hostname : undefined,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(rawBody, 'utf8'),
        'User-Agent': 'BreachRadar-Integrations/1.0',
        ...headers,
      },
      // Pin resolved IP so Node never performs a second unvalidated DNS lookup
      lookup: ((
        _hostname: string,
        lookupOpts: any,
        callback: (err: NodeJS.ErrnoException | null, address: any, family?: number) => void
      ) => {
        if (typeof lookupOpts === 'function') {
          return lookupOpts(null, target.resolvedAddress, target.family);
        }
        if (lookupOpts && lookupOpts.all) {
          return callback(null, [{ address: target.resolvedAddress, family: target.family }]);
        }
        return callback(null, target.resolvedAddress, target.family);
      }) as any,
    };

    const req = https.request(requestOptions, (res) => {
      const statusCode = res.statusCode ?? null;
      let receivedBytes = 0;

      // Reject redirects immediately (no redirect following)
      if (statusCode !== null && statusCode >= 300 && statusCode < 400) {
        res.destroy();
        return finish({
          ok: false,
          httpStatus: statusCode,
          error: `HTTP redirects (${statusCode}) are blocked for webhook deliveries.`,
        });
      }

      res.on('data', (chunk: Buffer | string) => {
        const size = typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.length;
        receivedBytes += size;
        if (receivedBytes > INTEGRATION_CONFIG.MAX_RESPONSE_BYTES) {
          res.destroy();
          return finish({
            ok: false,
            httpStatus: statusCode,
            error: 'Webhook response exceeded the 64 KB maximum size limit.',
          });
        }
      });

      res.on('end', () => {
        if (statusCode !== null && statusCode >= 200 && statusCode < 300) {
          return finish({
            ok: true,
            httpStatus: statusCode,
            error: null,
          });
        }
        return finish({
          ok: false,
          httpStatus: statusCode,
          error: `Remote endpoint responded with HTTP ${statusCode ?? 'unknown'}.`,
        });
      });

      res.on('error', (resErr) => {
        return finish({
          ok: false,
          httpStatus: statusCode,
          error: sanitizeIntegrationError(resErr, secretsToRedact),
        });
      });
    });

    // Defense-in-depth: validate connected socket remoteAddress against SSRF blocklist
    req.on('socket', (socket) => {
      const checkSocketIp = () => {
        if (!target.allowPrivate && socket.remoteAddress && isBlockedIp(socket.remoteAddress)) {
          socket.destroy(new Error('Blocked private or metadata IP address detected at connection time.'));
        }
      };

      if (socket.remoteAddress) {
        checkSocketIp();
      } else {
        socket.once('connect', checkSocketIp);
      }
    });

    req.on('timeout', () => {
      req.destroy(new Error(`Webhook request timed out after ${INTEGRATION_CONFIG.REQUEST_TIMEOUT_MS}ms.`));
    });

    req.on('error', (reqErr) => {
      return finish({
        ok: false,
        httpStatus: null,
        error: sanitizeIntegrationError(reqErr, secretsToRedact),
      });
    });

    req.write(rawBody, 'utf8');
    req.end();
  });
}
