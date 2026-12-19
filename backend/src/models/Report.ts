import { Schema, model, Document, Types } from 'mongoose';
import { ReportType, ReportFormat, ReportStatus } from '@breachradar/shared';

export interface IReportDocument extends Document {
  owner: Types.ObjectId;
  type: ReportType;
  format: ReportFormat;
  status: ReportStatus;
  dateRange: {
    from: Date | null;
    to: Date | null;
  };
  fileRef: string | null;
  fileName: string;
  sizeBytes: number | null;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date;
}

const reportSchema = new Schema<IReportDocument>(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Report owner is required'],
      index: true,
    },
    type: {
      type: String,
      enum: ['exposure_summary', 'watchlist_status', 'alert_history'],
      required: [true, 'Report type is required'],
      index: true,
    },
    format: {
      type: String,
      enum: ['pdf', 'csv'],
      required: [true, 'Report format is required'],
    },
    status: {
      type: String,
      enum: ['queued', 'running', 'done', 'failed'],
      default: 'queued',
      index: true,
    },
    dateRange: {
      from: { type: Date, default: null },
      to: { type: Date, default: null },
    },
    fileRef: {
      type: String,
      default: null,
    },
    fileName: {
      type: String,
      required: [true, 'Report file name is required'],
    },
    sizeBytes: {
      type: Number,
      default: null,
    },
    error: {
      type: String,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expireAfterSeconds: 0 },
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(_doc, ret: any) {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      virtuals: true,
      transform(_doc, ret: any) {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Compound index for user listing and monthly usage queries
reportSchema.index({ owner: 1, createdAt: -1 });

export const Report = model<IReportDocument>('Report', reportSchema);
