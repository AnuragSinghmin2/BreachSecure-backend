import mongoose from 'mongoose';
import {
  CreateIntegrationInput,
  DeliveryLogDto,
  DeliveryLogListResponse,
  IntegrationDto,
  IntegrationListResponse,
  TestIntegrationResponse,
  UpdateIntegrationInput,
} from '@breachradar/shared';
import {
  buildIntegrationConfigHint,
  IIntegration,
  IIntegrationConfigStored,
  Integration,
} from '../models/Integration';
import { DeliveryLog, IDeliveryLog } from '../models/DeliveryLog';
import { User } from '../models/User';
import { organizationService } from './organization.service';
import { entitlementsService } from './entitlements.service';
import { integrationDeliveryService } from './integrationDelivery.service';
import { isIntegrationQueueAvailable } from '../queues/integrationQueue';
import { DEFAULT_INTEGRATION_LIMIT, PLAN_LIMITS_CONFIG } from '../config/planLimits.config';
import { encryptText, maskWatchlistValue } from '../utils/encryption';
import {
  generateWebhookSecret,
  maskSecret,
  maskWebhookUrl,
  validateAndResolveTargetUrl,
} from '../utils/webhookSecurity';
import { AppError } from '../middleware/error.middleware';

export class IntegrationService {
  mapToDto(doc: IIntegration): IntegrationDto {
    return {
      id: doc._id.toString(),
      owner: doc.owner.toString(),
      type: doc.type,
      name: doc.name,
      configHint: buildIntegrationConfigHint(doc.config),
      enabled: doc.enabled,
      status: doc.status,
      lastDeliveryAt: doc.lastDeliveryAt ? doc.lastDeliveryAt.toISOString() : null,
      consecutiveFailures: doc.consecutiveFailures || 0,
      failureNotifiedAt: doc.failureNotifiedAt ? doc.failureNotifiedAt.toISOString() : null,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  }

  mapDeliveryToDto(doc: IDeliveryLog): DeliveryLogDto {
    return {
      id: doc._id.toString(),
      owner: doc.owner.toString(),
      integration: doc.integration.toString(),
      alertScanRef: doc.alertScanRef || null,
      eventType: doc.eventType,
      isTest: Boolean(doc.isTest),
      status: doc.status,
      httpStatus: doc.httpStatus ?? null,
      error: doc.error ?? null,
      attempt: doc.attempt,
      maxAttempts: doc.maxAttempts,
      createdAt: doc.createdAt.toISOString(),
    };
  }

  async resolveIntegrationLimit(userId: string): Promise<number> {
    const resolved = await entitlementsService.resolveForUser(userId);
    return resolved.limits.integrations;
  }

  private async getOwnedIntegrationOrThrow(userId: string, integrationId: string): Promise<IIntegration> {
    if (!mongoose.Types.ObjectId.isValid(integrationId)) {
      throw new AppError(400, 'Invalid integration ID.');
    }
    const doc = await Integration.findOne({
      _id: new mongoose.Types.ObjectId(integrationId),
      owner: new mongoose.Types.ObjectId(userId),
    });
    if (!doc) {
      throw new AppError(404, 'Integration not found.');
    }
    return doc;
  }

  async listIntegrations(
    userId: string,
    page = 1,
    limit = 100
  ): Promise<IntegrationListResponse> {
    const ownerId = new mongoose.Types.ObjectId(userId);
    const safePage = Math.max(1, page);
    const safeLimit = Math.max(1, Math.min(100, limit));
    const skip = (safePage - 1) * safeLimit;

    let query: any = Integration.find({ owner: ownerId }).sort({ createdAt: -1 });
    if (query && typeof query.skip === 'function' && typeof query.limit === 'function') {
      query = query.skip(skip).limit(safeLimit);
    }

    const [rawDocs, maxLimit, queueAvailable] = await Promise.all([
      query,
      this.resolveIntegrationLimit(userId),
      isIntegrationQueueAvailable(),
    ]);
    const docs = Array.isArray(rawDocs) ? rawDocs.slice(0, safeLimit) : [];

    return {
      integrations: docs.map((d) => this.mapToDto(d)),
      total: docs.length,
      maxLimit,
      queueAvailable,
    };
  }

  async createIntegration(
    userId: string,
    input: CreateIntegrationInput
  ): Promise<{ integration: IntegrationDto; generatedSecret?: string }> {
    const ownerId = new mongoose.Types.ObjectId(userId);
    const [existingCount, maxLimit] = await Promise.all([
      Integration.countDocuments({ owner: ownerId }),
      this.resolveIntegrationLimit(userId),
    ]);

    if (existingCount >= maxLimit) {
      throw new AppError(
        403,
        `Integration limit reached (${maxLimit}). Upgrade your plan or delete an existing integration.`
      );
    }

    const enabled = input.enabled !== undefined ? input.enabled : true;
    const storedConfig: IIntegrationConfigStored = {};
    let generatedSecret: string | undefined;

    if (input.type === 'email') {
      const user = await User.findById(ownerId).select('email');
      if (!user?.email) {
        throw new AppError(404, 'Authenticated user account email not found.');
      }
      storedConfig.emailHint = maskWatchlistValue('email', user.email);
    } else {
      if (!input.webhookUrl) {
        throw new AppError(400, 'Webhook URL is required for webhook and Slack integrations.');
      }

      try {
        await validateAndResolveTargetUrl(input.webhookUrl, input.type);
      } catch (err: any) {
        throw new AppError(400, err.message || 'Invalid or blocked webhook URL.');
      }

      storedConfig.webhookUrlEncrypted = encryptText(input.webhookUrl.trim());
      storedConfig.webhookUrlHint = maskWebhookUrl(input.webhookUrl.trim());

      if (input.type === 'webhook') {
        const plainSecret = input.secret?.trim() || generateWebhookSecret();
        if (!input.secret?.trim()) {
          generatedSecret = plainSecret;
        }
        storedConfig.signingSecretEncrypted = encryptText(plainSecret);
        storedConfig.signingSecretHint = maskSecret(plainSecret);
      }
    }

    const doc = await Integration.create({
      owner: ownerId,
      type: input.type,
      name: input.name.trim(),
      config: storedConfig,
      enabled,
      status: enabled ? 'active' : 'disabled',
      lastDeliveryAt: null,
      consecutiveFailures: 0,
      failureNotifiedAt: null,
    });

    return {
      integration: this.mapToDto(doc),
      ...(generatedSecret ? { generatedSecret } : {}),
    };
  }

  async updateIntegration(
    userId: string,
    integrationId: string,
    input: UpdateIntegrationInput
  ): Promise<{ integration: IntegrationDto; generatedSecret?: string }> {
    const doc = await this.getOwnedIntegrationOrThrow(userId, integrationId);

    if (input.name !== undefined) {
      doc.name = input.name.trim();
    }

    let endpointChanged = false;
    let generatedSecret: string | undefined;

    if (input.webhookUrl !== undefined) {
      if (doc.type === 'email') {
        throw new AppError(400, 'Email integrations do not accept a webhook URL.');
      }

      try {
        await validateAndResolveTargetUrl(input.webhookUrl, doc.type);
      } catch (err: any) {
        throw new AppError(400, err.message || 'Invalid or blocked webhook URL.');
      }

      doc.config = {
        ...doc.config,
        webhookUrlEncrypted: encryptText(input.webhookUrl.trim()),
        webhookUrlHint: maskWebhookUrl(input.webhookUrl.trim()),
      };
      endpointChanged = true;
    }

    if (input.secret !== undefined) {
      if (doc.type !== 'webhook') {
        throw new AppError(400, 'Signing secrets are only supported on generic webhook integrations.');
      }
      const trimmedSecret = input.secret.trim();
      doc.config = {
        ...doc.config,
        signingSecretEncrypted: encryptText(trimmedSecret),
        signingSecretHint: maskSecret(trimmedSecret),
      };
    }

    if (input.enabled !== undefined) {
      doc.enabled = input.enabled;
      if (!input.enabled) {
        doc.status = 'disabled';
      } else {
        doc.status = 'active';
        doc.consecutiveFailures = 0;
        doc.failureNotifiedAt = null;
      }
    } else if (endpointChanged && doc.enabled) {
      doc.status = 'active';
      doc.consecutiveFailures = 0;
      doc.failureNotifiedAt = null;
    }

    await doc.save();
    return {
      integration: this.mapToDto(doc),
      ...(generatedSecret ? { generatedSecret } : {}),
    };
  }

  async setIntegrationEnabled(
    userId: string,
    integrationId: string,
    enabled: boolean
  ): Promise<IntegrationDto> {
    const { integration } = await this.updateIntegration(userId, integrationId, { enabled });
    return integration;
  }

  async deleteIntegration(userId: string, integrationId: string): Promise<void> {
    const doc = await this.getOwnedIntegrationOrThrow(userId, integrationId);
    await Promise.all([
      DeliveryLog.deleteMany({ owner: doc.owner, integration: doc._id }),
      Integration.deleteOne({ _id: doc._id, owner: doc.owner }),
    ]);
  }

  async testIntegration(userId: string, integrationId: string): Promise<TestIntegrationResponse> {
    const doc = await this.getOwnedIntegrationOrThrow(userId, integrationId);
    return integrationDeliveryService.sendTestDelivery(userId, doc);
  }

  async listDeliveries(
    userId: string,
    integrationId: string,
    page = 1,
    limit = 20
  ): Promise<DeliveryLogListResponse> {
    const doc = await this.getOwnedIntegrationOrThrow(userId, integrationId);
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const skip = (safePage - 1) * safeLimit;

    const filter = { owner: doc.owner, integration: doc._id };
    const [logs, total] = await Promise.all([
      DeliveryLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(safeLimit),
      DeliveryLog.countDocuments(filter),
    ]);

    return {
      deliveries: logs.map((l) => this.mapDeliveryToDto(l)),
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    };
  }
}

export const integrationService = new IntegrationService();
