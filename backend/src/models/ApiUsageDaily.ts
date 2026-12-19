import mongoose, { Document, Schema } from 'mongoose';

export interface IApiUsageDailyDocument extends Document {
  owner: mongoose.Types.ObjectId;
  apiKey: mongoose.Types.ObjectId;
  date: string; // YYYY-MM-DD (UTC)
  requestsCount: number;
  successCount: number;
  errorCount: number;
  rateLimitedCount: number;
  lastEndpoint: string | null;
  lastStatusCode: number | null;
  createdAt: Date;
  updatedAt: Date;
}

const apiUsageDailySchema = new Schema<IApiUsageDailyDocument>(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    apiKey: {
      type: Schema.Types.ObjectId,
      ref: 'ApiKey',
      required: true,
      index: true,
    },
    date: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    requestsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    successCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    errorCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    rateLimitedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastEndpoint: {
      type: String,
      default: null,
    },
    lastStatusCode: {
      type: Number,
      default: null,
    },
  },
  { timestamps: true }
);

apiUsageDailySchema.index({ apiKey: 1, date: 1 }, { unique: true });
apiUsageDailySchema.index({ owner: 1, date: -1 });

export const ApiUsageDaily = mongoose.model<IApiUsageDailyDocument>(
  'ApiUsageDaily',
  apiUsageDailySchema
);
