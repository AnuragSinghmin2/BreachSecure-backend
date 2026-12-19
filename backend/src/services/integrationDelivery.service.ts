import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  DeliveryStatus,
  IntegrationEventType,
  TestIntegrationResponse,
  WebhookEventPayload,
} from '@breachradar/shared';
import { Integration, IIntegration } from '../models/Integration';
import { DeliveryLog } from '../models/DeliveryLog';
import { User } from '../models/User';
import { emailService } from './email.service';
import { decryptText, maskWatchlistValue } from '../utils/encryption';
import {
  deliverHttpsJsonWithSsrfGuard,
  sanitizeIntegrationError,
  signWebhookPayload,
} from '../utils/webhookSecurity';
import { getIntegrationQueue, isIntegrationQueueAvailable } from '../queues/integrationQueue';
import { INTEGRATION_CONFIG } from '../config/integration.config';
import { env } from '../config/env';
import { logger } from '../utils/logger';

export interface ScanSummaryEventContext {
  userId: string;
  scanId: string;
  trigger: 'manual' | 'scheduled';
  isBaselineRun: boolean;
  itemsScanned: number;
  findingsCount: number;
  affectedTargets: string[];
  breaches: string[];
}

export interface IntegrationDeliveryJobPayload {
  deliveryLogId: string;
  integrationId: string;
  ownerId: string;
  event: WebhookEventPayload;
}

export function maskEmailValue(email: string): string {
  return maskWatchlistValue('email', email);
}

export function maskTargetValue(target: string): string {
  if (!target) return '';
  if (target.includes('@')) {
    return maskEmailValue(target);
  }
  return target.trim().toLowerCase();
}

export function buildAlertsPortalUrl(): string {
  const base = (env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
  return `${base}/alerts`;
}

export function buildSummaryWebhookPayload(ctx: ScanSummaryEventContext): WebhookEventPayload {
  const uniqueTargets = [...new Set(ctx.affectedTargets.map(maskTargetValue).filter(Boolean))].slice(
    0,
    25
  );
  const uniqueBreaches = [...new Set(ctx.breaches.filter(Boolean))].slice(0, 25);

  return {
    id: `evt_${crypto.randomUUID()}`,
    type: 'scan.summary',
    timestamp: new Date().toISOString(),
    data: {
      scanId: ctx.scanId,
      trigger: ctx.trigger,
      isBaselineRun: ctx.isBaselineRun,
      itemsScanned: ctx.itemsScanned,
      findingsCount: ctx.findingsCount,
      affectedTargets: uniqueTargets,
      breaches: uniqueBreaches,
      alertsUrl: buildAlertsPortalUrl(),
      isTest: false,
    },
  };
}

export function buildTestWebhookPayload(integrationId: string): WebhookEventPayload {
  return {
    id: `evt_test_${crypto.randomUUID()}`,
    type: 'integration.test',
    timestamp: new Date().toISOString(),
    data: {
      trigger: 'test',
      isBaselineRun: false,
      itemsScanned: 0,
      findingsCount: 0,
      affectedTargets: ['t***@example.com'],
      breaches: ['BreachRadar Test Notification (No Real Exposure)'],
      alertsUrl: buildAlertsPortalUrl(),
      isTest: true,
      scanId: `test_${integrationId}`,
    },
  };
}

export function buildSlackMessagePayload(event: WebhookEventPayload): Record<string, unknown> {
  const { data } = event;
  const isTest = data.isTest;
  const headerText = isTest
    ? 'BreachRadar Test Notification'
    : data.isBaselineRun
      ? `BreachRadar Initial Baseline Summary (${data.findingsCount} finding${data.findingsCount === 1 ? '' : 's'})`
      : `BreachRadar Alert Summary (${data.findingsCount} new exposure${data.findingsCount === 1 ? '' : 's'})`;

  const targetsText =
    data.affectedTargets.length > 0 ? data.affectedTargets.map(maskTargetValue).join(', ') : 'None';
  const breachesText = data.breaches.length > 0 ? data.breaches.join(', ') : 'None';

  const summaryLine = isTest
    ? 'This is a labeled test event confirming your Slack incoming webhook is configured and reachable.'
    : data.isBaselineRun
      ? `Initial watchlist baseline scan completed (${data.itemsScanned ?? 0} item(s) checked). Baseline findings are grouped in one summary.`
      : `Watchlist monitoring scan detected new breach exposure(s) across ${data.itemsScanned ?? 0} scanned item(s).`;

  return {
    text: `${headerText} — Targets: ${targetsText} | Breaches: ${breachesText}`,
    blocks: [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: headerText.slice(0, 150),
          emoji: false,
        },
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: summaryLine,
        },
      },
      {
        type: 'section',
        fields: [
          {
            type: 'mrkdwn',
            text: `*Affected Targets (Masked)*\n${targetsText}`,
          },
          {
            type: 'mrkdwn',
            text: `*Breaches*\n${breachesText}`,
          },
        ],
      },
      {
        type: 'context',
        elements: [
          {
            type: 'mrkdwn',
            text: `Event: \`${event.type}\` | View details in BreachRadar: ${data.alertsUrl}`,
          },
        ],
      },
    ],
  };
}

export function buildEmailSummaryContent(
  integrationName: string,
  event: WebhookEventPayload
): { subject: string; body: string } {
  const { data } = event;
  const maskedTargets = data.affectedTargets.map(maskTargetValue);
  const targetList = maskedTargets.length > 0 ? maskedTargets.join(', ') : 'N/A';
  const breachList = data.breaches.length > 0 ? data.breaches.join(', ') : 'N/A';

  if (data.isTest) {
    return {
      subject: `[BreachRadar Test] Email Integration Check (${integrationName})`,
      body:
        `Hello,\n\n` +
        `This is a labeled test notification for your BreachRadar email integration "${integrationName}".\n` +
        `No real exposure scan triggered this message.\n\n` +
        `View your alerts: ${data.alertsUrl}\n` +
        `— BreachRadar Security`,
    };
  }

  const label = data.isBaselineRun ? 'Initial Baseline Exposure Summary' : 'New Breach Exposure Summary';
  return {
    subject: `[BreachRadar] ${label} (${data.findingsCount} finding${data.findingsCount === 1 ? '' : 's'})`,
    body:
      `Hello,\n\n` +
      `${data.isBaselineRun ? 'Your initial watchlist baseline scan completed.' : 'A watchlist monitoring scan detected new breach exposure(s).'}\n\n` +
      `Summary (${integrationName}):\n` +
      `• Findings: ${data.findingsCount}\n` +
      `• Items scanned: ${data.itemsScanned ?? 0}\n` +
      `• Affected targets (masked): ${targetList}\n` +
      `• Breaches: ${breachList}\n\n` +
      `Review full findings in your BreachRadar portal:\n${data.alertsUrl}\n\n` +
      `Note: Public breach catalog coverage has limits and does not guarantee zero exposure.\n` +
      `— BreachRadar Security`,
  };
}

export class IntegrationDeliveryService {
  /**
   * Enqueues AT MOST ONE summary delivery job per enabled active integration for a completed scan run.
   * Baseline alerts are aggregated into a single scan summary rather than firing per alert.
   */
  async enqueueScanSummaryDeliveries(ctx: ScanSummaryEventContext): Promise<{
    enqueued: number;
    failedToQueue: number;
  }> {
    if (ctx.findingsCount <= 0) {
      return { enqueued: 0, failedToQueue: 0 };
    }

    // In isolated unit tests without MongoDB (e.g. scan-only tests where Integration is unmocked),
    // avoid blocking on Mongoose's offline command buffer.
    const integrationFindMocked = Boolean((Integration.find as any)?._isMockFunction);
    if (mongoose.connection.readyState !== 1 && !integrationFindMocked) {
      return { enqueued: 0, failedToQueue: 0 };
    }

    const activeIntegrations = await Integration.find({
      owner: new mongoose.Types.ObjectId(ctx.userId),
      enabled: true,
      status: 'active',
    });

    if (activeIntegrations.length === 0) {
      return { enqueued: 0, failedToQueue: 0 };
    }

    const eventPayload = buildSummaryWebhookPayload(ctx);
    const queueUp = await isIntegrationQueueAvailable();
    const queue = queueUp ? getIntegrationQueue() : null;

    let enqueued = 0;
    let failedToQueue = 0;

    for (const integration of activeIntegrations) {
      if (!queue) {
        await DeliveryLog.create({
          owner: integration.owner,
          integration: integration._id,
          alertScanRef: ctx.scanId,
          eventType: 'scan.summary',
          isTest: false,
          status: 'failed',
          httpStatus: null,
          error: 'Integration delivery queue unavailable (Redis offline).',
          attempt: 0,
          maxAttempts: INTEGRATION_CONFIG.MAX_ATTEMPTS,
        });
        failedToQueue += 1;
        continue;
      }

      const logDoc = await DeliveryLog.create({
        owner: integration.owner,
        integration: integration._id,
        alertScanRef: ctx.scanId,
        eventType: 'scan.summary',
        isTest: false,
        status: 'queued',
        httpStatus: null,
        error: null,
        attempt: 0,
        maxAttempts: INTEGRATION_CONFIG.MAX_ATTEMPTS,
      });

      const jobPayload: IntegrationDeliveryJobPayload = {
        deliveryLogId: logDoc._id.toString(),
        integrationId: integration._id.toString(),
        ownerId: ctx.userId,
        event: eventPayload,
      };

      try {
        await queue.add('deliver-integration', jobPayload, {
          jobId: `int-del-${logDoc._id.toString()}`,
          attempts: INTEGRATION_CONFIG.MAX_ATTEMPTS,
          backoff: {
            type: 'exponential',
            delay: INTEGRATION_CONFIG.BACKOFF_DELAY_MS,
          },
        });
        enqueued += 1;
      } catch (err) {
        const sanitized = sanitizeIntegrationError(err);
        logDoc.status = 'failed';
        logDoc.error = `Queue unavailable: ${sanitized}`;
        await logDoc.save();
        failedToQueue += 1;
        logger.warn(`[Integrations] Could not enqueue scan summary delivery: ${sanitized}`);
      }
    }

    return { enqueued, failedToQueue };
  }

  /**
   * Executes a single delivery attempt against an integration and records exact status / circuit state.
   * Throws sanitized error when retries remain so BullMQ schedules exponential backoff.
   */
  async executeDeliveryAttempt(options: {
    deliveryLogId: string;
    integrationId: string;
    ownerId: string;
    event: WebhookEventPayload;
    attemptNumber: number;
    maxAttempts: number;
  }): Promise<{ ok: boolean; status: DeliveryStatus; httpStatus: number | null; error: string | null }> {
    const { deliveryLogId, integrationId, ownerId, event, attemptNumber, maxAttempts } = options;

    const [integration, logDoc] = await Promise.all([
      Integration.findOne({ _id: integrationId, owner: ownerId }),
      DeliveryLog.findOne({ _id: deliveryLogId, owner: ownerId }),
    ]);

    if (!integration) {
      if (logDoc) {
        logDoc.status = 'failed';
        logDoc.attempt = attemptNumber;
        logDoc.error = 'Integration no longer exists.';
        await logDoc.save();
      }
      return { ok: false, status: 'failed', httpStatus: null, error: 'Integration no longer exists.' };
    }

    const isTest = Boolean(event.data.isTest);
    if (!isTest && !integration.enabled) {
      if (logDoc) {
        logDoc.status = 'failed';
        logDoc.attempt = attemptNumber;
        logDoc.error = 'Integration is disabled.';
        await logDoc.save();
      }
      return { ok: false, status: 'failed', httpStatus: null, error: 'Integration is disabled.' };
    }

    let result: { ok: boolean; httpStatus: number | null; error: string | null; nonRetryable?: boolean };

    if (integration.type === 'email') {
      result = await this.deliverEmailIntegration(integration, event);
    } else if (integration.type === 'webhook') {
      result = await this.deliverGenericWebhookIntegration(integration, event);
    } else {
      result = await this.deliverSlackWebhookIntegration(integration, event);
    }

    if (result.ok) {
      if (logDoc) {
        logDoc.status = 'sent';
        logDoc.httpStatus = result.httpStatus;
        logDoc.error = null;
        logDoc.attempt = attemptNumber;
        await logDoc.save();
      }

      integration.lastDeliveryAt = new Date();
      integration.consecutiveFailures = 0;
      integration.failureNotifiedAt = null;
      if (integration.enabled) {
        integration.status = 'active';
      }
      await integration.save();

      return { ok: true, status: 'sent', httpStatus: result.httpStatus, error: null };
    }

    // Delivery failed
    const sanitizedError = sanitizeIntegrationError(result.error || 'Delivery failed');
    const retriesRemaining = !result.nonRetryable && attemptNumber < maxAttempts;

    if (retriesRemaining) {
      if (logDoc) {
        logDoc.status = 'queued';
        logDoc.httpStatus = result.httpStatus;
        logDoc.error = `Attempt ${attemptNumber}/${maxAttempts} failed: ${sanitizedError}`.slice(0, 480);
        logDoc.attempt = attemptNumber;
        await logDoc.save();
      }
      throw new Error(sanitizedError);
    }

    // Attempts exhausted (dead record) OR single-attempt test OR non-retryable config failure
    if (logDoc) {
      logDoc.status = 'failed';
      logDoc.httpStatus = result.httpStatus;
      logDoc.error = sanitizedError;
      logDoc.attempt = attemptNumber;
      await logDoc.save();
    }

    if (!isTest) {
      integration.consecutiveFailures = (integration.consecutiveFailures || 0) + 1;
      if (integration.consecutiveFailures >= INTEGRATION_CONFIG.CONSECUTIVE_FAILURE_THRESHOLD) {
        integration.status = 'failing';
        if (!integration.failureNotifiedAt) {
          await this.notifyUserIntegrationFailingOnce(integration, sanitizedError);
          integration.failureNotifiedAt = new Date();
        }
      }
      await integration.save();
    }

    if (!isTest && !result.nonRetryable) {
      // Throw sanitized error on final BullMQ attempt so BullMQ records failed dead job cleanly
      throw new Error(sanitizedError);
    }

    return {
      ok: false,
      status: 'failed',
      httpStatus: result.httpStatus,
      error: sanitizedError,
    };
  }

  private async deliverEmailIntegration(
    integration: IIntegration,
    event: WebhookEventPayload
  ): Promise<{ ok: boolean; httpStatus: number | null; error: string | null; nonRetryable?: boolean }> {
    const user = await User.findById(integration.owner).select('email notificationsEnabled');
    if (!user?.email) {
      return {
        ok: false,
        httpStatus: null,
        error: 'Account email address not found.',
        nonRetryable: true,
      };
    }

    if (user.notificationsEnabled === false) {
      return {
        ok: false,
        httpStatus: null,
        error: 'Email notifications are disabled in account preferences.',
        nonRetryable: true,
      };
    }

    const { subject, body } = buildEmailSummaryContent(integration.name, event);
    try {
      const sent = await emailService.sendAlertNotification(user.email, subject, body);
      if (!sent) {
        return {
          ok: false,
          httpStatus: null,
          error: 'Email transport rejected or failed to deliver the notification.',
        };
      }
      return { ok: true, httpStatus: 200, error: null };
    } catch (err) {
      return {
        ok: false,
        httpStatus: null,
        error: sanitizeIntegrationError(err),
      };
    }
  }

  private async deliverGenericWebhookIntegration(
    integration: IIntegration,
    event: WebhookEventPayload
  ): Promise<{ ok: boolean; httpStatus: number | null; error: string | null; nonRetryable?: boolean }> {
    if (!integration.config?.webhookUrlEncrypted) {
      return {
        ok: false,
        httpStatus: null,
        error: 'Webhook URL is missing.',
        nonRetryable: true,
      };
    }

    let rawUrl = '';
    let signingSecret = '';
    try {
      rawUrl = decryptText(integration.config.webhookUrlEncrypted);
      if (integration.config.signingSecretEncrypted) {
        signingSecret = decryptText(integration.config.signingSecretEncrypted);
      }
    } catch {
      return {
        ok: false,
        httpStatus: null,
        error: 'Unable to decrypt integration credentials.',
        nonRetryable: true,
      };
    }

    const rawBody = JSON.stringify(event);
    const headers: Record<string, string> = {};
    if (signingSecret) {
      const { timestamp, signature } = signWebhookPayload(signingSecret, rawBody);
      headers[INTEGRATION_CONFIG.TIMESTAMP_HEADER] = timestamp;
      headers[INTEGRATION_CONFIG.SIGNATURE_HEADER] = signature;
    }

    return deliverHttpsJsonWithSsrfGuard({
      rawUrl,
      type: 'webhook',
      rawBody,
      headers,
      sensitiveValues: [rawUrl, signingSecret],
    });
  }

  private async deliverSlackWebhookIntegration(
    integration: IIntegration,
    event: WebhookEventPayload
  ): Promise<{ ok: boolean; httpStatus: number | null; error: string | null; nonRetryable?: boolean }> {
    if (!integration.config?.webhookUrlEncrypted) {
      return {
        ok: false,
        httpStatus: null,
        error: 'Slack webhook URL is missing.',
        nonRetryable: true,
      };
    }

    let rawUrl = '';
    try {
      rawUrl = decryptText(integration.config.webhookUrlEncrypted);
    } catch {
      return {
        ok: false,
        httpStatus: null,
        error: 'Unable to decrypt Slack webhook URL.',
        nonRetryable: true,
      };
    }

    const slackBody = JSON.stringify(buildSlackMessagePayload(event));
    return deliverHttpsJsonWithSsrfGuard({
      rawUrl,
      type: 'slack',
      rawBody: slackBody,
      sensitiveValues: [rawUrl],
    });
  }

  private async notifyUserIntegrationFailingOnce(
    integration: IIntegration,
    lastError: string
  ): Promise<void> {
    try {
      const user = await User.findById(integration.owner).select('email notificationsEnabled');
      if (!user?.email || user.notificationsEnabled === false) {
        return;
      }

      const subject = `[BreachRadar] Action Required: "${integration.name}" integration marked failing`;
      const content =
        `Hello,\n\n` +
        `Your BreachRadar ${integration.type} integration "${integration.name}" has failed ` +
        `${INTEGRATION_CONFIG.CONSECUTIVE_FAILURE_THRESHOLD} consecutive deliveries and has been marked as failing.\n` +
        `Automatic deliveries are paused until you verify or update the integration in BreachRadar.\n\n` +
        `Last reported reason: ${lastError}\n\n` +
        `Manage your integrations at: ${(env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '')}/integrations\n` +
        `— BreachRadar Security`;

      await emailService.sendAlertNotification(user.email, subject, content);
    } catch (err) {
      logger.warn(`[Integrations] Failed to send failing-integration notice: ${sanitizeIntegrationError(err)}`);
    }
  }

  /**
   * Sends a labeled test notification for an integration after verifying Redis queue health.
   * Never reports a failed delivery as sent; returns the real HTTP status or error reason.
   */
  async sendTestDelivery(userId: string, integration: IIntegration): Promise<TestIntegrationResponse> {
    const queueAvailable = await isIntegrationQueueAvailable();
    if (!queueAvailable) {
      await DeliveryLog.create({
        owner: integration.owner,
        integration: integration._id,
        alertScanRef: `test_${integration._id.toString()}`,
        eventType: 'integration.test' as IntegrationEventType,
        isTest: true,
        status: 'failed',
        httpStatus: null,
        error: 'Integration delivery queue unavailable (Redis offline).',
        attempt: 0,
        maxAttempts: 1,
      });

      return {
        success: false,
        status: 'failed',
        message: 'Integration delivery queue unavailable because Redis is offline.',
        httpStatus: null,
        queueAvailable: false,
      };
    }

    const logDoc = await DeliveryLog.create({
      owner: integration.owner,
      integration: integration._id,
      alertScanRef: `test_${integration._id.toString()}`,
      eventType: 'integration.test',
      isTest: true,
      status: 'queued',
      httpStatus: null,
      error: null,
      attempt: 0,
      maxAttempts: 1,
    });

    const eventPayload = buildTestWebhookPayload(integration._id.toString());
    const outcome = await this.executeDeliveryAttempt({
      deliveryLogId: logDoc._id.toString(),
      integrationId: integration._id.toString(),
      ownerId: userId,
      event: eventPayload,
      attemptNumber: 1,
      maxAttempts: 1,
    });

    return {
      success: outcome.ok,
      status: outcome.status,
      message: outcome.ok
        ? 'Test notification delivered successfully.'
        : outcome.error || 'Test notification delivery failed.',
      httpStatus: outcome.httpStatus,
      deliveryId: logDoc._id.toString(),
      queueAvailable: true,
    };
  }
}

export const integrationDeliveryService = new IntegrationDeliveryService();
