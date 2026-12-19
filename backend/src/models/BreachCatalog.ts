import { Schema, model, Document } from 'mongoose';
import { BreachCatalogSource, BreachSeverity, BreachSourceRecord } from '@breachradar/shared';

export interface IBreachCatalogDocument extends Document {
  mergeKey: string;
  normalizedDomain: string;
  breachYear: string;
  normalizedName: string;
  name: string;
  title?: string | null;
  domain: string | null;
  breachedDate: string | null;
  addedDate?: string | null;
  modifiedDate?: string | null;
  description: string | null;
  industry: string | null;
  passwordRisk?: string | null;
  dataClasses: string[];
  recordsCount: number | null;
  reference?: string | null;
  severity: BreachSeverity;
  isVerified: boolean;
  isFabricated: boolean;
  isSensitive: boolean;
  isRetired: boolean;
  isSpamList: boolean;
  sources: BreachSourceRecord[];
  syncedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const breachSourceRecordSchema = new Schema<BreachSourceRecord>(
  {
    source: {
      type: String,
      enum: ['xposedornot', 'haveibeenpwned'] satisfies BreachCatalogSource[],
      required: true,
    },
    sourceName: { type: String, required: true, trim: true },
    title: { type: String, trim: true, default: null },
    domain: { type: String, trim: true, default: null },
    breachedDate: { type: String, trim: true, default: null },
    addedDate: { type: String, trim: true, default: null },
    modifiedDate: { type: String, trim: true, default: null },
    recordsCount: { type: Number, default: null },
    description: { type: String, default: null },
    dataClasses: { type: [String], default: [] },
    industry: { type: String, trim: true, default: null },
    passwordRisk: { type: String, trim: true, default: null },
    reference: { type: String, trim: true, default: null },
    isVerified: { type: Boolean, default: false },
    isFabricated: { type: Boolean, default: false },
    isSensitive: { type: Boolean, default: false },
    isRetired: { type: Boolean, default: false },
    isSpamList: { type: Boolean, default: false },
    firstSeenAt: { type: String, required: true },
    lastSyncedAt: { type: String, required: true },
  },
  { _id: false }
);

const breachCatalogSchema = new Schema<IBreachCatalogDocument>(
  {
    mergeKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    normalizedDomain: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    breachYear: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    normalizedName: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    title: {
      type: String,
      trim: true,
      default: null,
    },
    domain: {
      type: String,
      trim: true,
      index: true,
      default: null,
    },
    breachedDate: {
      type: String,
      default: null,
      index: true,
    },
    addedDate: {
      type: String,
      default: null,
    },
    modifiedDate: {
      type: String,
      default: null,
    },
    description: {
      type: String,
      default: null,
    },
    industry: {
      type: String,
      default: null,
      index: true,
    },
    passwordRisk: {
      type: String,
      default: null,
    },
    dataClasses: {
      type: [String],
      default: [],
      index: true,
    },
    recordsCount: {
      type: Number,
      default: null,
      index: true,
    },
    reference: {
      type: String,
      default: null,
    },
    severity: {
      type: String,
      enum: ['Critical', 'High', 'Medium', 'Low'],
      default: 'Low',
      index: true,
    },
    isVerified: {
      type: Boolean,
      default: false,
      index: true,
    },
    isFabricated: {
      type: Boolean,
      default: false,
      index: true,
    },
    isSensitive: {
      type: Boolean,
      default: false,
      index: true,
    },
    isRetired: {
      type: Boolean,
      default: false,
    },
    isSpamList: {
      type: Boolean,
      default: false,
      index: true,
    },
    sources: {
      type: [breachSourceRecordSchema],
      default: [],
    },
    syncedAt: {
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

// Compound index on sources.source for fast source filtering
breachCatalogSchema.index({ 'sources.source': 1 });

// Compound indexes for fast BreachCatalog stats & default sorted list queries
breachCatalogSchema.index({ isRetired: 1, isFabricated: 1, isSpamList: 1, breachedDate: -1 });
breachCatalogSchema.index({ isRetired: 1, recordsCount: -1 });

// Compound text index for search
breachCatalogSchema.index({
  name: 'text',
  title: 'text',
  domain: 'text',
  industry: 'text',
  description: 'text',
});

export const BreachCatalog = model<IBreachCatalogDocument>(
  'BreachCatalog',
  breachCatalogSchema
);
