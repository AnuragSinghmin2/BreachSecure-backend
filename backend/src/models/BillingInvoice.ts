import { Schema, model, Document, Types } from 'mongoose';
import { BillingCycle, BillingInvoiceStatus } from '@breachradar/shared';

export interface IBillingInvoiceDocument extends Document {
  organizationId: Types.ObjectId;
  userId?: Types.ObjectId;
  subscriptionId?: Types.ObjectId;
  invoiceNumber: string;
  planId?: Types.ObjectId;
  planSlug: string;
  planName: string;
  billingCycle: BillingCycle;
  amountCents: number;
  currency: string;
  status: BillingInvoiceStatus;
  provider: string;
  providerSessionId?: string;
  providerInvoiceId?: string;
  description?: string;
  periodStart: Date;
  periodEnd: Date;
  paidAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const billingInvoiceSchema = new Schema<IBillingInvoiceDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    subscriptionId: {
      type: Schema.Types.ObjectId,
      ref: 'Subscription',
    },
    invoiceNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    planId: {
      type: Schema.Types.ObjectId,
      ref: 'SubscriptionPlan',
    },
    planSlug: {
      type: String,
      required: true,
      lowercase: true,
    },
    planName: {
      type: String,
      required: true,
    },
    billingCycle: {
      type: String,
      enum: ['monthly', 'yearly'],
      default: 'monthly',
    },
    amountCents: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
    },
    status: {
      type: String,
      enum: ['paid', 'open', 'void', 'failed'],
      default: 'open',
      index: true,
    },
    provider: {
      type: String,
      default: 'stripe',
    },
    providerSessionId: {
      type: String,
      index: true,
    },
    providerInvoiceId: {
      type: String,
      index: true,
    },
    description: {
      type: String,
    },
    periodStart: {
      type: Date,
      required: true,
    },
    periodEnd: {
      type: Date,
      required: true,
    },
    paidAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: any) {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

billingInvoiceSchema.index({ organizationId: 1, createdAt: -1 });

export const BillingInvoice = model<IBillingInvoiceDocument>('BillingInvoice', billingInvoiceSchema);
