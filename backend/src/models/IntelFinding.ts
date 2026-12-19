import { Schema, model, Document, Types } from 'mongoose';
import {
  AlertSeverityLevel,
  IntelFindingCategory,
  IntelFindingStatus,
  IntelFindingType,
} from '@breachradar/shared';
import { maskSensitiveData } from '../utils/masking';

export interface IIntelFindingDocument extends Document {
  owner: Types.ObjectId;
  watchlistItem?: Types.ObjectId | null;
  matchedWatchTargetMasked: string;
  matchedQuery: string;
  source: string;
  sourceLabel: string;
  category: IntelFindingCategory;
  type: IntelFindingType;
  title: string;
  severity: AlertSeverityLevel;
  snippet: string;
  redactedFields: string[];
  referenceUrl?: string;
  status: IntelFindingStatus;
  alertId?: Types.ObjectId | null;
  findingHash: string;
  detectedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const intelFindingSchema = new Schema<IIntelFindingDocument>(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    watchlistItem: {
      type: Schema.Types.ObjectId,
      ref: 'WatchlistItem',
      default: null,
      index: true,
    },
    matchedWatchTargetMasked: {
      type: String,
      required: true,
      trim: true,
    },
    matchedQuery: {
      type: String,
      required: true,
      trim: true,
    },
    source: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    sourceLabel: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: ['dark_web', 'paste', 'osint', 'brand_keyword'],
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: [
        'paste_mention',
        'brand_mention',
        'lookalike_cert',
        'breach_catalog_match',
        'infra_exposure',
        'keyword_match',
      ],
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 240,
    },
    severity: {
      type: String,
      enum: ['Critical', 'High', 'Medium', 'Low'],
      required: true,
      index: true,
    },
    snippet: {
      type: String,
      default: '',
      maxlength: 500,
    },
    redactedFields: {
      type: [String],
      default: [],
    },
    referenceUrl: {
      type: String,
      trim: true,
    },
    status: {
      type: String,
      enum: ['new', 'reviewing', 'resolved', 'false_positive'],
      default: 'new',
      index: true,
    },
    alertId: {
      type: Schema.Types.ObjectId,
      ref: 'Alert',
      default: null,
    },
    findingHash: {
      type: String,
      required: true,
    },
    detectedAt: {
      type: Date,
      default: Date.now,
      index: true,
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

intelFindingSchema.index({ owner: 1, findingHash: 1 }, { unique: true });
intelFindingSchema.index({ owner: 1, category: 1, severity: 1, status: 1, detectedAt: -1 });

// Defense-in-depth: never persist raw credentials/tokens inside snippets
intelFindingSchema.pre('validate', function (next) {
  if (this.snippet) {
    const masked = maskSensitiveData(this.snippet);
    this.snippet = masked.maskedText;
    if (masked.redactedTypes.length > 0) {
      const merged = new Set([...(this.redactedFields || []), ...masked.redactedTypes]);
      this.redactedFields = Array.from(merged);
    }
  }
  if (this.referenceUrl && !/^https:\/\//i.test(this.referenceUrl)) {
    this.referenceUrl = undefined;
  }
  next();
});

export const IntelFinding = model<IIntelFindingDocument>('IntelFinding', intelFindingSchema);
