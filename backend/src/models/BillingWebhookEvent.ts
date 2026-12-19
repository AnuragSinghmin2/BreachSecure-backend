import { Schema, model, Document, Types } from 'mongoose';

export interface IBillingWebhookEventDocument extends Document {
  eventId: string;
  provider: 'stripe';
  eventType: string;
  organizationId?: Types.ObjectId;
  payloadHash: string;
  status: 'processed' | 'ignored' | 'failed';
  processedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const billingWebhookEventSchema = new Schema<IBillingWebhookEventDocument>(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    provider: {
      type: String,
      enum: ['stripe'],
      default: 'stripe',
    },
    eventType: {
      type: String,
      required: true,
    },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      index: true,
    },
    payloadHash: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['processed', 'ignored', 'failed'],
      default: 'processed',
    },
    processedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

export const BillingWebhookEvent = model<IBillingWebhookEventDocument>(
  'BillingWebhookEvent',
  billingWebhookEventSchema
);
