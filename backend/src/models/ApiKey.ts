import mongoose, { Document, Schema } from 'mongoose';
import { ApiKeyScope } from '@breachradar/shared';

export const ALLOWED_API_KEY_SCOPES: ApiKeyScope[] = [
  'breaches:read',
  'email:search',
  'domain:lookup',
  'passwords:check',
];

export type ApiKeyEnvironment = 'production' | 'staging' | 'development';

export interface IApiKeyDocument extends Document {
  owner: mongoose.Types.ObjectId;
  name: string;
  prefix: string;
  last4: string;
  hashedKey: string;
  scopes: ApiKeyScope[];
  environment: ApiKeyEnvironment;
  rpmLimitOverride?: number | null;
  dailyLimitOverride?: number | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const apiKeySchema = new Schema<IApiKeyDocument>(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    prefix: {
      type: String,
      required: true,
      trim: true,
    },
    last4: {
      type: String,
      required: true,
      trim: true,
    },
    hashedKey: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    scopes: {
      type: [String],
      enum: ALLOWED_API_KEY_SCOPES,
      required: true,
      validate: {
        validator: (arr: string[]) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one API scope is required.',
      },
    },
    environment: {
      type: String,
      enum: ['production', 'staging', 'development'],
      default: 'production',
      index: true,
    },
    rpmLimitOverride: {
      type: Number,
      default: null,
      min: 1,
      max: 10000,
    },
    dailyLimitOverride: {
      type: Number,
      default: null,
      min: 1,
      max: 1000000,
    },
    lastUsedAt: {
      type: Date,
      default: null,
    },
    revokedAt: {
      type: Date,
      default: null,
      index: true,
    },
    expiresAt: {
      type: Date,
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: any) {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        ret.owner = ret.owner ? ret.owner.toString() : ret.owner;
        delete ret._id;
        delete ret.__v;
        delete ret.hashedKey;
        return ret;
      },
    },
  }
);

apiKeySchema.index({ owner: 1, createdAt: -1 });
apiKeySchema.index({ owner: 1, revokedAt: 1 });

export const ApiKey = mongoose.model<IApiKeyDocument>('ApiKey', apiKeySchema);
