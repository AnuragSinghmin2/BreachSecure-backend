import { Schema, model, Document, Types } from 'mongoose';
import { ScanTrigger, ScanStatus } from '@breachradar/shared';

export interface IScanDocument extends Document {
  owner: Types.ObjectId;
  trigger: ScanTrigger;
  status: ScanStatus;
  startedAt: Date;
  finishedAt?: Date | null;
  itemsScanned: number;
  newFindings: number;
  error?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const scanSchema = new Schema<IScanDocument>(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Scan owner is required'],
      index: true,
    },
    trigger: {
      type: String,
      enum: ['scheduled', 'manual'],
      required: [true, 'Trigger type is required'],
    },
    status: {
      type: String,
      enum: ['pending', 'running', 'completed', 'failed', 'partial'],
      default: 'pending',
      index: true,
    },
    startedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    finishedAt: {
      type: Date,
      default: null,
    },
    itemsScanned: {
      type: Number,
      default: 0,
      min: 0,
    },
    newFindings: {
      type: Number,
      default: 0,
      min: 0,
    },
    error: {
      type: String,
      default: null,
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

scanSchema.index({ owner: 1, createdAt: -1 });

export const Scan = model<IScanDocument>('Scan', scanSchema);
