import crypto from 'crypto';
import dns from 'dns';
import https from 'https';
import net from 'net';
import mongoose from 'mongoose';
import { Job } from 'bullmq';
import { WebhookEventPayload } from '@breachradar/shared';

const ALGORITHM = 'aes-256-gcm';
const SALT = 'breachradar-watchlist-encryption-salt';
const REQUEST_TIMEOUT_MS = 5000;
const MAX_RESPONSE_BYTES = 64 * 1024;
const ALLOWED_SLACK_HOST = 'hooks.slack.com';
const CONSECUTIVE_FAILURE_THRESHOLD = 5;
const MAX_ATTEMPTS = 4;
const BACKOFF_DELAY_MS = 5000;

export interface WorkerIntegrationDeliveryJobData {
  deliveryLogId: string;
  integrationId: string;
  ownerId: string;
  event: WebhookEventPayload;
}

function getEncryptionKey(): Buffer {
  const explicitKey = process.env.ENCRYPTION_KEY;
  if (explicitKey && explicitKey.length >= 32) {
    if (/^[0-9a-fA-F]{64}$/.test(explicitKey)) {
      return Buffer.from(explicitKey, 'hex');
    }
    return crypto.scryptSync(explicitKey, SALT, 32);
  }
  const baseSecret = process.env.JWT_ACCESS_SECRET || 'breachradar-default-dev-secret';
  return crypto.scryptSync(baseSecret, SALT, 32);
}

function decryptText(encryptedString: string): string {
  if (!encryptedString) return '';
  const parts = encryptedString.split(':');
  if (parts.length !== 3) {
    return encryptedString;
  }
  const [ivHex, authTagHex, ciphertextHex] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  let decrypted = decipher.update(ciphertextHex, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

function maskEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  if (!local) return `***@${domain}`;
  return `${local[0]}***@${domain}`;
}

function sanitizeError(
  err: unknown,
  sensitiveValues: Array<string | undefined | null> = []
): string {
  let msg = err instanceof Error ? err.message : typeof err === 'string' ? err : 'Delivery failed';
  for (const secret of sensitiveValues) {
    if (secret && secret.length >= 4) {
      msg = msg.split(secret).join('[redacted]');
    }
  }
  msg = msg.replace(/https?:\/\/[^\s]+/gi, '[redacted-url]');
  return msg.slice(0, 450);
}

function isAllowPrivateTargets(): boolean {
  return (
    process.env.NODE_ENV === 'development' &&
    process.env.INTEGRATION_ALLOW_PRIVATE_TARGETS === 'true'
  );
}

function parseIpv6ToHextets(ip: string): number[] | null {
  if (!ip || ip.includes('%')) return null;
  let normalized = ip.toLowerCase();
  const lastColon = normalized.lastIndexOf(':');
  if (lastColon !== -1 && normalized.includes('.')) {
    const tail = normalized.slice(lastColon + 1);
    if (!net.isIPv4(tail)) return null;
    const octets = tail.split('.').map(Number);
    normalized = `${normalized.slice(0, lastColon + 1)}${((octets[0] << 8) | octets[1]).toString(16)}:${((octets[2] << 8) | octets[3]).toString(16)}`;
  }

  const parts = normalized.split('::');
  if (parts.length > 2) return null;
  const head = parts[0] ? parts[0].split(':') : [];
  const tail = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  const missing = 8 - (head.length + tail.length);
  if ((parts.length === 1 && head.length !== 8) || (parts.length === 2 && missing < 1)) {
    return null;
  }

  const groups =
    parts.length === 2 ? [...head, ...Array<string>(missing).fill('0'), ...tail] : head;
  if (groups.length !== 8) return null;

  const vals: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
    vals.push(parseInt(g, 16));
  }
  return vals;
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && c === 0) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function isBlockedIp(rawIp: string): boolean {
  const cleaned = rawIp.trim().replace(/^\[|\]$/g, '');
  if (!cleaned || cleaned.includes('%')) return true;
  const ver = net.isIP(cleaned);
  if (ver === 4) return isBlockedIpv4(cleaned);
  if (ver !== 6) return true;

  const h = parseIpv6ToHextets(cleaned);
  if (!h) return true;
  const zero96 = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0;
  if (zero96 && h[6] === 0 && (h[7] === 0 || h[7] === 1)) return true;
  if (zero96 && h[5] === 0 && h[6] === 0 && h[7] === 0) return true;
  if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0xffff) {
    return true;
  }
  if (zero96) {
    const v4 = `${(h[6] >> 8) & 0xff}.${h[6] & 0xff}.${(h[7] >> 8) & 0xff}.${h[7] & 0xff}`;
    return isBlockedIpv4(v4);
  }
  if ((h[0] & 0xfe00) === 0xfc00) return true;
  if ((h[0] & 0xffc0) === 0xfe80 || (h[0] & 0xffc0) === 0xfec0) return true;
  if ((h[0] & 0xff00) === 0xff00) return true;
  if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0x0001) return true;
  return false;
}

async function deliverHttpsJson(
  rawUrl: string,
  type: 'webhook' | 'slack',
  rawBody: string,
  headers: Record<string, string>,
  sensitiveValues: Array<string | undefined | null>
): Promise<{ ok: boolean; httpStatus: number | null; error: string | null }> {
  const allowPrivate = isAllowPrivateTargets();
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, httpStatus: null, error: 'Invalid webhook URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, httpStatus: null, error: 'Only HTTPS URLs are permitted.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, httpStatus: null, error: 'Embedded URL credentials are not permitted.' };
  }
  if (parsed.port !== '' && parsed.port !== '443') {
    return { ok: false, httpStatus: null, error: 'Only standard HTTPS port 443 is allowed.' };
  }

  const cleanHost = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!cleanHost || cleanHost.includes('%')) {
    return { ok: false, httpStatus: null, error: 'Invalid webhook hostname.' };
  }
  if (type === 'slack' && cleanHost !== ALLOWED_SLACK_HOST) {
    return { ok: false, httpStatus: null, error: `Slack webhooks must target ${ALLOWED_SLACK_HOST}.` };
  }

  let resolvedAddress: string;
  let family: 4 | 6;
  const literalVer = net.isIP(cleanHost);

  if (literalVer !== 0) {
    if (!allowPrivate && isBlockedIp(cleanHost)) {
      return { ok: false, httpStatus: null, error: 'Blocked private or metadata IP address.' };
    }
    resolvedAddress = cleanHost;
    family = literalVer as 4 | 6;
  } else {
    let records: dns.LookupAddress[];
    try {
      records = await dns.promises.lookup(cleanHost, { all: true, verbatim: true });
    } catch {
      return { ok: false, httpStatus: null, error: 'DNS lookup failed for webhook hostname.' };
    }
    if (!records.length) {
      return { ok: false, httpStatus: null, error: 'Webhook hostname did not resolve.' };
    }
    if (!allowPrivate && records.some((r) => isBlockedIp(r.address))) {
      return {
        ok: false,
        httpStatus: null,
        error: 'Target hostname resolved to a blocked private, loopback, or metadata IP.',
      };
    }
    const chosen = records.find((r) => r.family === 4) || records[0];
    resolvedAddress = chosen.address;
    family = chosen.family === 6 ? 6 : 4;
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: { ok: boolean; httpStatus: number | null; error: string | null }) => {
      if (!settled) {
        settled = true;
        resolve(res);
      }
    };

    const req = https.request(
      {
        protocol: 'https:',
        hostname: parsed.hostname,
        port: 443,
        path: `${parsed.pathname}${parsed.search}`,
        method: 'POST',
        timeout: REQUEST_TIMEOUT_MS,
        servername: literalVer === 0 ? parsed.hostname : undefined,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(rawBody, 'utf8'),
          'User-Agent': 'BreachRadar-Worker-Integrations/1.0',
          ...headers,
        },
        lookup: ((
          _h: string,
          opts: any,
          cb: (err: NodeJS.ErrnoException | null, address: any, family?: number) => void
        ) => {
          if (typeof opts === 'function') return opts(null, resolvedAddress, family);
          if (opts && opts.all) return cb(null, [{ address: resolvedAddress, family }]);
          return cb(null, resolvedAddress, family);
        }) as any,
      },
      (res) => {
        const statusCode = res.statusCode ?? null;
        let receivedBytes = 0;

        if (statusCode !== null && statusCode >= 300 && statusCode < 400) {
          res.destroy();
          return finish({
            ok: false,
            httpStatus: statusCode,
            error: `HTTP redirects (${statusCode}) are blocked for webhook deliveries.`,
          });
        }

        res.on('data', (chunk: Buffer | string) => {
          receivedBytes += typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.length;
          if (receivedBytes > MAX_RESPONSE_BYTES) {
            res.destroy();
            return finish({
              ok: false,
              httpStatus: statusCode,
              error: 'Webhook response exceeded the 64 KB size limit.',
            });
          }
        });

        res.on('end', () => {
          if (statusCode !== null && statusCode >= 200 && statusCode < 300) {
            return finish({ ok: true, httpStatus: statusCode, error: null });
          }
          return finish({
            ok: false,
            httpStatus: statusCode,
            error: `Remote endpoint responded with HTTP ${statusCode ?? 'unknown'}.`,
          });
        });

        res.on('error', (err) => {
          finish({ ok: false, httpStatus: statusCode, error: sanitizeError(err, sensitiveValues) });
        });
      }
    );

    req.on('socket', (socket) => {
      const checkIp = () => {
        if (!allowPrivate && socket.remoteAddress && isBlockedIp(socket.remoteAddress)) {
          socket.destroy(new Error('Blocked target IP address detected at connection time.'));
        }
      };
      if (socket.remoteAddress) checkIp();
      else socket.once('connect', checkIp);
    });

    req.on('timeout', () => {
      req.destroy(new Error(`Webhook request timed out after ${REQUEST_TIMEOUT_MS}ms.`));
    });

    req.on('error', (err) => {
      finish({ ok: false, httpStatus: null, error: sanitizeError(err, sensitiveValues) });
    });

    req.write(rawBody, 'utf8');
    req.end();
  });
}

async function sendWorkerEmail(to: string, subject: string, text: string): Promise<boolean> {
  const host = process.env.SMTP_HOST || '';
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true';
  const user = process.env.SMTP_USER || '';
  const pass = process.env.SMTP_PASS || process.env.SMTP_PASSWORD || '';
  const from = process.env.SMTP_FROM || '';

  if (!host || !from) {
    if (process.env.NODE_ENV === 'development') {
      console.log(
        `[Worker:IntegrationEmail Dev Fallback] To: ${maskEmail(to)} | Subject: ${subject}`
      );
      return true;
    }
    throw new Error('SMTP delivery is not configured.');
  }

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const nodemailer = require('nodemailer');
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    ...(user ? { auth: { user, pass } } : {}),
  });
  await transporter.sendMail({ from, to, subject, text });
  return true;
}

function buildSlackPayload(event: WebhookEventPayload): Record<string, unknown> {
  const { data } = event;
  const maskedTargets = data.affectedTargets.map((t) => (t.includes('@') ? maskEmail(t) : t));
  const targetText = maskedTargets.length > 0 ? maskedTargets.join(', ') : 'None';
  const breachesText = data.breaches.length > 0 ? data.breaches.join(', ') : 'None';
  const header = data.isTest
    ? 'BreachRadar Test Notification'
    : data.isBaselineRun
      ? `BreachRadar Initial Baseline Summary (${data.findingsCount} finding${data.findingsCount === 1 ? '' : 's'})`
      : `BreachRadar Alert Summary (${data.findingsCount} new exposure${data.findingsCount === 1 ? '' : 's'})`;

  return {
    text: `${header} — Targets: ${targetText} | Breaches: ${breachesText}`,
    blocks: [
      { type: 'header', text: { type: 'plain_text', text: header.slice(0, 150), emoji: false } },
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*Affected Targets (Masked)*\n${targetText}` },
          { type: 'mrkdwn', text: `*Breaches*\n${breachesText}` },
        ],
      },
      {
        type: 'context',
        elements: [{ type: 'mrkdwn', text: `Event: \`${event.type}\` | Alerts: ${data.alertsUrl}` }],
      },
    ],
  };
}

export async function processIntegrationDeliveryJob(
  job: Job<WorkerIntegrationDeliveryJobData>
): Promise<any> {
  const { deliveryLogId, integrationId, ownerId, event } = job.data;
  const maxAttempts = job.opts.attempts || MAX_ATTEMPTS;
  const attemptNumber = (job.attemptsMade || 0) + 1;

  console.log(
    `[Worker] Job started: queue=integration-delivery, jobId=${job.id}, attempt=${attemptNumber}/${maxAttempts}`
  );

  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection not ready in worker');
  }

  const integrationsCol = db.collection('integrations');
  const deliveryLogsCol = db.collection('deliverylogs');
  const usersCol = db.collection('users');

  const integrationObjectId = new mongoose.Types.ObjectId(integrationId);
  const ownerObjectId = new mongoose.Types.ObjectId(ownerId);
  const logObjectId = new mongoose.Types.ObjectId(deliveryLogId);

  const integration = await integrationsCol.findOne({
    _id: integrationObjectId,
    owner: ownerObjectId,
  });

  if (!integration) {
    await deliveryLogsCol.updateOne(
      { _id: logObjectId },
      { $set: { status: 'failed', attempt: attemptNumber, error: 'Integration not found.' } }
    );
    return { status: 'failed', reason: 'integration_missing' };
  }

  let outcome: { ok: boolean; httpStatus: number | null; error: string | null; nonRetryable?: boolean };

  if (integration.type === 'email') {
    const userDoc = await usersCol.findOne({ _id: ownerObjectId });
    if (!userDoc?.email) {
      outcome = { ok: false, httpStatus: null, error: 'Account email not found.', nonRetryable: true };
    } else if (userDoc.notificationsEnabled === false) {
      outcome = {
        ok: false,
        httpStatus: null,
        error: 'Email notifications are disabled in account preferences.',
        nonRetryable: true,
      };
    } else {
      try {
        const maskedTargets = event.data.affectedTargets.map((t) => (t.includes('@') ? maskEmail(t) : t));
        const subject = event.data.isBaselineRun
          ? `[BreachRadar] Initial Baseline Exposure Summary (${event.data.findingsCount} finding${event.data.findingsCount === 1 ? '' : 's'})`
          : `[BreachRadar] New Breach Exposure Summary (${event.data.findingsCount} finding${event.data.findingsCount === 1 ? '' : 's'})`;
        const content =
          `Summary (${integration.name}):\n` +
          `• Findings: ${event.data.findingsCount}\n` +
          `• Items scanned: ${event.data.itemsScanned ?? 0}\n` +
          `• Affected targets (masked): ${maskedTargets.join(', ') || 'N/A'}\n` +
          `• Breaches: ${event.data.breaches.join(', ') || 'N/A'}\n\n` +
          `Review alerts: ${event.data.alertsUrl}`;
        await sendWorkerEmail(userDoc.email, subject, content);
        outcome = { ok: true, httpStatus: 200, error: null };
      } catch (err) {
        outcome = { ok: false, httpStatus: null, error: sanitizeError(err) };
      }
    }
  } else if (integration.type === 'webhook') {
    let rawUrl = '';
    let signingSecret = '';
    try {
      rawUrl = decryptText(integration.config?.webhookUrlEncrypted || '');
      if (integration.config?.signingSecretEncrypted) {
        signingSecret = decryptText(integration.config.signingSecretEncrypted);
      }
    } catch {
      outcome = {
        ok: false,
        httpStatus: null,
        error: 'Unable to decrypt integration credentials.',
        nonRetryable: true,
      };
      rawUrl = '';
    }

    if (rawUrl) {
      const rawBody = JSON.stringify(event);
      const headers: Record<string, string> = {};
      if (signingSecret) {
        const ts = String(Math.floor(Date.now() / 1000));
        const sig = crypto
          .createHmac('sha256', signingSecret)
          .update(`${ts}.${rawBody}`, 'utf8')
          .digest('hex');
        headers['X-BreachRadar-Timestamp'] = ts;
        headers['X-BreachRadar-Signature'] = `v1=${sig}`;
      }
      outcome = await deliverHttpsJson(rawUrl, 'webhook', rawBody, headers, [rawUrl, signingSecret]);
    } else {
      outcome = { ok: false, httpStatus: null, error: 'Webhook URL is missing.', nonRetryable: true };
    }
  } else {
    let rawUrl = '';
    try {
      rawUrl = decryptText(integration.config?.webhookUrlEncrypted || '');
    } catch {
      rawUrl = '';
    }

    if (rawUrl) {
      const rawBody = JSON.stringify(buildSlackPayload(event));
      outcome = await deliverHttpsJson(rawUrl, 'slack', rawBody, {}, [rawUrl]);
    } else {
      outcome = { ok: false, httpStatus: null, error: 'Slack webhook URL is missing.', nonRetryable: true };
    }
  }

  if (outcome.ok) {
    await Promise.all([
      deliveryLogsCol.updateOne(
        { _id: logObjectId },
        { $set: { status: 'sent', httpStatus: outcome.httpStatus, error: null, attempt: attemptNumber } }
      ),
      integrationsCol.updateOne(
        { _id: integrationObjectId },
        {
          $set: {
            lastDeliveryAt: new Date(),
            consecutiveFailures: 0,
            failureNotifiedAt: null,
            ...(integration.enabled ? { status: 'active' } : {}),
            updatedAt: new Date(),
          },
        }
      ),
    ]);
    console.log(
      `[Worker] Job finished: queue=integration-delivery, jobId=${job.id}, status=sent`
    );
    return { status: 'sent', httpStatus: outcome.httpStatus };
  }

  const cleanErr = sanitizeError(outcome.error || 'Delivery failed');
  const retriesLeft = !outcome.nonRetryable && attemptNumber < maxAttempts;

  if (retriesLeft) {
    await deliveryLogsCol.updateOne(
      { _id: logObjectId },
      {
        $set: {
          status: 'queued',
          httpStatus: outcome.httpStatus,
          error: `Attempt ${attemptNumber}/${maxAttempts} failed: ${cleanErr}`.slice(0, 480),
          attempt: attemptNumber,
        },
      }
    );
    throw new Error(cleanErr);
  }

  // Final exhausted attempt (dead record)
  await deliveryLogsCol.updateOne(
    { _id: logObjectId },
    {
      $set: {
        status: 'failed',
        httpStatus: outcome.httpStatus,
        error: cleanErr,
        attempt: attemptNumber,
      },
    }
  );

  const newFailures = (integration.consecutiveFailures || 0) + 1;
  const markFailing = newFailures >= CONSECUTIVE_FAILURE_THRESHOLD;

  const updateFields: Record<string, any> = {
    consecutiveFailures: newFailures,
    updatedAt: new Date(),
  };

  if (markFailing) {
    updateFields.status = 'failing';
    if (!integration.failureNotifiedAt) {
      updateFields.failureNotifiedAt = new Date();
      try {
        const userDoc = await usersCol.findOne({ _id: ownerObjectId });
        if (userDoc?.email && userDoc.notificationsEnabled !== false) {
          const frontendBase = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
          await sendWorkerEmail(
            userDoc.email,
            `[BreachRadar] Action Required: "${integration.name}" integration marked failing`,
            `Your ${integration.type} integration "${integration.name}" failed ${CONSECUTIVE_FAILURE_THRESHOLD} consecutive deliveries and was marked failing.\n\nLast error: ${cleanErr}\nManage: ${frontendBase}/integrations`
          );
        }
      } catch (notifyErr) {
        console.warn('[Worker:Integrations] Could not notify owner of failing integration:', sanitizeError(notifyErr));
      }
    }
  }

  await integrationsCol.updateOne({ _id: integrationObjectId }, { $set: updateFields });

  if (!outcome.nonRetryable) {
    throw new Error(cleanErr);
  }
  return { status: 'failed', error: cleanErr };
}

export async function enqueueWorkerScanSummaryDeliveries(params: {
  userId: string;
  scanId: string;
  isBaselineRun: boolean;
  itemsScanned: number;
  findingsCount: number;
  affectedTargets: string[];
  breaches: string[];
  queue: { add: (name: string, data: any, opts?: any) => Promise<any> };
}): Promise<void> {
  const { userId, scanId, isBaselineRun, itemsScanned, findingsCount, affectedTargets, breaches, queue } =
    params;
  if (findingsCount <= 0 || !mongoose.connection.db) return;

  const db = mongoose.connection.db;
  const ownerObjectId = new mongoose.Types.ObjectId(userId);
  const integrationsCol = db.collection('integrations');
  const deliveryLogsCol = db.collection('deliverylogs');

  const activeIntegrations = await integrationsCol
    .find({ owner: ownerObjectId, enabled: true, status: 'active' })
    .toArray();

  if (!activeIntegrations.length) return;

  const frontendBase = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
  const event: WebhookEventPayload = {
    id: `evt_${crypto.randomUUID()}`,
    type: 'scan.summary',
    timestamp: new Date().toISOString(),
    data: {
      scanId,
      trigger: 'scheduled',
      isBaselineRun,
      itemsScanned,
      findingsCount,
      affectedTargets: [...new Set(affectedTargets.map((t) => (t.includes('@') ? maskEmail(t) : t)))].slice(
        0,
        25
      ),
      breaches: [...new Set(breaches)].slice(0, 25),
      alertsUrl: `${frontendBase}/alerts`,
      isTest: false,
    },
  };

  for (const integration of activeIntegrations) {
    const insertRes = await deliveryLogsCol.insertOne({
      owner: ownerObjectId,
      integration: integration._id,
      alertScanRef: scanId,
      eventType: 'scan.summary',
      isTest: false,
      status: 'queued',
      httpStatus: null,
      error: null,
      attempt: 0,
      maxAttempts: MAX_ATTEMPTS,
      createdAt: new Date(),
    });

    const logId = insertRes.insertedId.toString();
    try {
      await queue.add(
        'deliver-integration',
        {
          deliveryLogId: logId,
          integrationId: integration._id.toString(),
          ownerId: userId,
          event,
        },
        {
          jobId: `int-del-${logId}`,
          attempts: MAX_ATTEMPTS,
          backoff: { type: 'exponential', delay: BACKOFF_DELAY_MS },
          removeOnComplete: 50,
          removeOnFail: 100,
        }
      );
    } catch (err) {
      await deliveryLogsCol.updateOne(
        { _id: insertRes.insertedId },
        { $set: { status: 'failed', error: `Queue unavailable: ${sanitizeError(err)}` } }
      );
    }
  }
}
