import mongoose, { Document, Schema } from 'mongoose';
import { DeliveryStatus, IntegrationEventType } from '@breachradar/shared';
import { INTEGRATION_CONFIG } from '../config/integration.config';

export interface IDeliveryLog extends Document {
  owner: mongoose.Types.ObjectId;
  integration: mongoose.Types.ObjectId;
  alertScanRef: string | null;
  eventType: IntegrationEventType;
  isTest: boolean;
  status: DeliveryStatus;
  httpStatus: number | null;
  error: string | null;
  attempt: number;
  maxAttempts: number;
  createdAt: Date;
}

const deliveryLogSchema = new Schema<IDeliveryLog>(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    integration: {
      type: Schema.Types.ObjectId,
      ref: 'Integration',
      required: true,
      index: true,
    },
    alertScanRef: {
      type: String,
      default: null,
    },
    eventType: {
      type: String,
      enum: ['scan.summary', 'integration.test'],
      required: true,
    },
    isTest: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['queued', 'sent', 'failed'],
      default: 'queued',
      required: true,
    },
    httpStatus: {
      type: Number,
      default: null,
    },
    error: {
      type: String,
      default: null,
      maxlength: 500,
    },
    attempt: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      default: INTEGRATION_CONFIG.MAX_ATTEMPTS,
      min: 1,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: false,
    toJSON: {
      transform: (_doc, ret: any) => {
        ret.id = ret._id?.toString();
        ret.owner = ret.owner?.toString();
        ret.integration = ret.integration?.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// TTL index: automatically expire delivery logs after 30 days
deliveryLogSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: INTEGRATION_CONFIG.DELIVERY_LOG_TTL_SECONDS }
);

// Fast per-user, per-integration delivery history queries
deliveryLogSchema.index({ owner: 1, integration: 1, createdAt: -1 });

export const DeliveryLog = mongoose.model<IDeliveryLog>('DeliveryLog', deliveryLogSchema);
