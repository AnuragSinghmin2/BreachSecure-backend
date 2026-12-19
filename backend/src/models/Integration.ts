import mongoose, { Document, Schema } from 'mongoose';
import { IntegrationConfigHint, IntegrationStatus, IntegrationType } from '@breachradar/shared';

export interface IIntegrationConfigStored {
  webhookUrlEncrypted?: string;
  webhookUrlHint?: string;
  signingSecretEncrypted?: string;
  signingSecretHint?: string;
  emailHint?: string;
}

export interface IIntegration extends Document {
  owner: mongoose.Types.ObjectId;
  type: IntegrationType;
  name: string;
  config: IIntegrationConfigStored;
  enabled: boolean;
  status: IntegrationStatus;
  lastDeliveryAt: Date | null;
  consecutiveFailures: number;
  failureNotifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function buildIntegrationConfigHint(config?: IIntegrationConfigStored): IntegrationConfigHint {
  if (!config) {
    return {};
  }

  const hint: IntegrationConfigHint = {};
  if (config.webhookUrlHint) {
    hint.maskedUrl = config.webhookUrlHint;
  }
  if (config.signingSecretEncrypted || config.signingSecretHint) {
    hint.hasSecret = true;
    if (config.signingSecretHint) {
      hint.maskedSecret = config.signingSecretHint;
    }
  } else {
    hint.hasSecret = false;
  }
  if (config.emailHint) {
    hint.maskedEmail = config.emailHint;
  }
  return hint;
}

const integrationConfigSchema = new Schema<IIntegrationConfigStored>(
  {
    webhookUrlEncrypted: { type: String },
    webhookUrlHint: { type: String },
    signingSecretEncrypted: { type: String },
    signingSecretHint: { type: String },
    emailHint: { type: String },
  },
  { _id: false }
);

const integrationSchema = new Schema<IIntegration>(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['email', 'webhook', 'slack'],
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    config: {
      type: integrationConfigSchema,
      default: () => ({}),
    },
    enabled: {
      type: Boolean,
      default: true,
    },
    status: {
      type: String,
      enum: ['active', 'failing', 'disabled'],
      default: 'active',
    },
    lastDeliveryAt: {
      type: Date,
      default: null,
    },
    consecutiveFailures: {
      type: Number,
      default: 0,
      min: 0,
    },
    failureNotifiedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: any) => {
        ret.id = ret._id?.toString();
        ret.owner = ret.owner?.toString();
        ret.configHint = buildIntegrationConfigHint(ret.config);
        delete ret._id;
        delete ret.__v;
        delete ret.config;
        return ret;
      },
    },
  }
);

integrationSchema.index({ owner: 1, createdAt: -1 });
integrationSchema.index({ owner: 1, enabled: 1, status: 1 });

export const Integration = mongoose.model<IIntegration>('Integration', integrationSchema);
