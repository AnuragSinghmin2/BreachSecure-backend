import { Schema, model, Document } from 'mongoose';
import { BreachCatalogSource } from '@breachradar/shared';

export interface ICatalogSourceSyncState {
  source: BreachCatalogSource;
  lastAttemptAt: Date | null;
  lastSuccessAt: Date | null;
  status: 'never_synced' | 'not_configured' | 'syncing' | 'succeeded' | 'partial' | 'failed';
  lastError: string | null;
  fetchedCount: number;
  ingestedCount: number;
  retiredExcludedCount: number;
}

export interface ICatalogSyncStatusDocument extends Document {
  key: string;
  status: 'idle' | 'syncing' | 'partial' | 'succeeded' | 'failed';
  lastSyncAt: Date | null;
  lastSuccessAt: Date | null;
  totalCatalogCount: number;
  sources: {
    xposedornot: ICatalogSourceSyncState;
    haveibeenpwned: ICatalogSourceSyncState;
  };
  createdAt: Date;
  updatedAt: Date;
}

const sourceSyncStateSchema = new Schema<ICatalogSourceSyncState>(
  {
    source: {
      type: String,
      enum: ['xposedornot', 'haveibeenpwned'],
      required: true,
    },
    lastAttemptAt: { type: Date, default: null },
    lastSuccessAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ['never_synced', 'not_configured', 'syncing', 'succeeded', 'partial', 'failed'],
      default: 'never_synced',
    },
    lastError: { type: String, default: null },
    fetchedCount: { type: Number, default: 0 },
    ingestedCount: { type: Number, default: 0 },
    retiredExcludedCount: { type: Number, default: 0 },
  },
  { _id: false }
);

const catalogSyncStatusSchema = new Schema<ICatalogSyncStatusDocument>(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: 'global_breach_catalog',
    },
    status: {
      type: String,
      enum: ['idle', 'syncing', 'partial', 'succeeded', 'failed'],
      default: 'idle',
    },
    lastSyncAt: { type: Date, default: null },
    lastSuccessAt: { type: Date, default: null },
    totalCatalogCount: { type: Number, default: 0 },
    sources: {
      xposedornot: {
        type: sourceSyncStateSchema,
        default: () => ({
          source: 'xposedornot',
          status: 'never_synced',
          lastAttemptAt: null,
          lastSuccessAt: null,
          lastError: null,
          fetchedCount: 0,
          ingestedCount: 0,
          retiredExcludedCount: 0,
        }),
      },
      haveibeenpwned: {
        type: sourceSyncStateSchema,
        default: () => ({
          source: 'haveibeenpwned',
          status: 'never_synced',
          lastAttemptAt: null,
          lastSuccessAt: null,
          lastError: null,
          fetchedCount: 0,
          ingestedCount: 0,
          retiredExcludedCount: 0,
        }),
      },
    },
  },
  { timestamps: true }
);

export const CatalogSyncStatus = model<ICatalogSyncStatusDocument>(
  'CatalogSyncStatus',
  catalogSyncStatusSchema
);
