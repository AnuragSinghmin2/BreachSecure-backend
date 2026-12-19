import { Schema, model, Document, Types } from 'mongoose';
import { AlertSeverityLevel, AlertStatusState, AlertBreachDetails } from '@breachradar/shared';

export interface IAlertDocument extends Document {
  owner: Types.ObjectId;
  watchlistItem: Types.ObjectId;
  breachName: string;
  breachDetails: AlertBreachDetails;
  severity: AlertSeverityLevel;
  status: AlertStatusState;
  isBaseline: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const alertSchema = new Schema<IAlertDocument>(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Alert owner is required'],
      index: true,
    },
    watchlistItem: {
      type: Schema.Types.ObjectId,
      ref: 'WatchlistItem',
      required: [true, 'Associated watchlist item is required'],
      index: true,
    },
    breachName: {
      type: String,
      required: [true, 'Breach name is required'],
      trim: true,
      index: true,
    },
    breachDetails: {
      recordsCount: { type: Number, default: 0 },
      dataClasses: { type: [String], default: [] },
      date: { type: String },
      description: { type: String },
      industry: { type: String },
      logoUrl: { type: String },
      isVerified: { type: Boolean, default: true },
    },
    severity: {
      type: String,
      enum: ['Critical', 'High', 'Medium', 'Low'],
      default: 'Medium',
      index: true,
    },
    status: {
      type: String,
      enum: ['new', 'read', 'resolved'],
      default: 'new',
      index: true,
    },
    isBaseline: {
      type: Boolean,
      default: false,
      index: true,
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
  }
);

// Compound Unique Index: prevents duplicate alerts for the same user, target item, and breach
alertSchema.index({ owner: 1, watchlistItem: 1, breachName: 1 }, { unique: true });
alertSchema.index({ owner: 1, status: 1, createdAt: -1 });
alertSchema.index({ owner: 1, isBaseline: 1 });
alertSchema.index({ owner: 1, createdAt: -1 });

export const Alert = model<IAlertDocument>('Alert', alertSchema);
