import { Schema, model, Document, Types } from 'mongoose';
import { WatchlistType, WatchlistStatus, WatchlistRiskLevel, ScanState } from '@breachradar/shared';
import { encryptText, decryptText, hashWatchlistValue } from '../utils/encryption';

export interface IWatchlistItemDocument extends Document {
  owner: Types.ObjectId;
  type: WatchlistType;
  valueEncrypted: string;
  valueHash: string;
  value: string; // Virtual property
  status: WatchlistStatus;
  riskLevel: WatchlistRiskLevel;
  scanState: ScanState;
  scanError?: string;
  lastCheckedAt?: Date | null;
  lastResultCount: number;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const watchlistItemSchema = new Schema<IWatchlistItemDocument>(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner is required'],
      index: true,
    },
    type: {
      type: String,
      enum: ['email', 'domain', 'keyword', 'ip'],
      required: [true, 'Watchlist item type is required'],
      index: true,
    },
    valueEncrypted: {
      type: String,
      required: [true, 'Encrypted value is required'],
    },
    valueHash: {
      type: String,
      required: [true, 'Value hash is required for indexing'],
      index: true,
    },
    status: {
      type: String,
      enum: ['active', 'paused', 'unverified', 'verified'],
      default: 'active',
      index: true,
    },
    riskLevel: {
      type: String,
      enum: ['High', 'Medium', 'Low', 'No Risk'],
      default: 'No Risk',
    },
    scanState: {
      type: String,
      enum: ['never_scanned', 'clean', 'exposed', 'scan_failed', 'not_supported'],
      default: function (this: any) {
        return this.type === 'email' || this.type === 'keyword' ? 'never_scanned' : 'not_supported';
      },
      index: true,
    },
    scanError: {
      type: String,
      trim: true,
    },
    lastCheckedAt: {
      type: Date,
      default: null,
    },
    lastResultCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [200, 'Notes cannot exceed 200 characters'],
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(_doc, ret: any) {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        delete ret._id;
        delete ret.valueEncrypted;
        delete ret.valueHash;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      virtuals: true,
      transform(_doc, ret: any) {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        delete ret._id;
        return ret;
      },
    },
  }
);

// Virtual property for transparent AES-256-GCM encryption & decryption
watchlistItemSchema
  .virtual('value')
  .get(function (this: IWatchlistItemDocument) {
    return decryptText(this.valueEncrypted);
  })
  .set(function (this: IWatchlistItemDocument, val: string) {
    const normalized = val.trim().toLowerCase();
    this.valueEncrypted = encryptText(normalized);
    this.valueHash = hashWatchlistValue(normalized);
  });

// Compound unique index ensuring an owner cannot monitor the exact same target twice
watchlistItemSchema.index({ owner: 1, type: 1, valueHash: 1 }, { unique: true });
watchlistItemSchema.index({ owner: 1, scanState: 1 });
watchlistItemSchema.index({ owner: 1, status: 1 });

export const WatchlistItem = model<IWatchlistItemDocument>('WatchlistItem', watchlistItemSchema);
