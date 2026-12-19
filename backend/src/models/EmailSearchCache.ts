import { Schema, model, Document } from 'mongoose';

export interface IEmailSearchCacheDocument extends Document {
  emailHash: string; // SHA-256 of lowercase email, NEVER plaintext
  breachNames: string[];
  breachCount: number;
  cachedAt: Date;
  expiresAt: Date;
}

const emailSearchCacheSchema = new Schema<IEmailSearchCacheDocument>(
  {
    emailHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    breachNames: {
      type: [String],
      default: [],
    },
    breachCount: {
      type: Number,
      default: 0,
    },
    cachedAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expireAfterSeconds: 0 },
    },
  },
  {
    timestamps: true,
  }
);

export const EmailSearchCache = model<IEmailSearchCacheDocument>(
  'EmailSearchCache',
  emailSearchCacheSchema
);
