import { Schema, model, Document } from 'mongoose';

export interface ISubscriptionPlanDocument extends Document {
  name: string;
  slug: string;
  monthlyPrice: number;
  yearlyPrice: number;
  currency: string;
  domainLimit: number;
  seatLimit: number;
  scanLimit: number;
  searchLimit: number;
  monitoringLimit: number;
  apiLimit: number;
  reportLimit: number;
  features: string[];
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionPlanSchema = new Schema<ISubscriptionPlanDocument>(
  {
    name: {
      type: String,
      required: [true, 'Plan name is required'],
      trim: true,
    },
    slug: {
      type: String,
      required: [true, 'Plan slug is required'],
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    monthlyPrice: {
      type: Number,
      required: [true, 'Monthly price is required'],
      min: [0, 'Monthly price cannot be negative'],
    },
    yearlyPrice: {
      type: Number,
      required: [true, 'Yearly price is required'],
      min: [0, 'Yearly price cannot be negative'],
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
    },
    domainLimit: {
      type: Number,
      required: true,
      default: 1,
    },
    seatLimit: {
      type: Number,
      required: true,
      default: 1,
    },
    scanLimit: {
      type: Number,
      required: true,
      default: 10,
    },
    searchLimit: {
      type: Number,
      required: true,
      default: 25,
    },
    monitoringLimit: {
      type: Number,
      required: true,
      default: 1,
    },
    apiLimit: {
      type: Number,
      required: true,
      default: 0,
    },
    reportLimit: {
      type: Number,
      required: true,
      default: 2,
    },
    features: {
      type: [String],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    sortOrder: {
      type: Number,
      default: 0,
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

export const SubscriptionPlan = model<ISubscriptionPlanDocument>(
  'SubscriptionPlan',
  subscriptionPlanSchema
);
