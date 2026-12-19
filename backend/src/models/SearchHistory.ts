import { Schema, model, Document, Types } from 'mongoose';
import { BreachSeverity } from '@breachradar/shared';

export interface ISearchHistoryDocument extends Document {
  userId: Types.ObjectId;
  maskedEmail: string;
  emailHash: string; // SHA-256 hash
  breachCount: number;
  breachNames: string[];
  severity: BreachSeverity;
  searchedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const searchHistorySchema = new Schema<ISearchHistoryDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    maskedEmail: {
      type: String,
      required: true,
      trim: true,
    },
    emailHash: {
      type: String,
      required: true,
      index: true,
    },
    breachCount: {
      type: Number,
      required: true,
      default: 0,
    },
    breachNames: {
      type: [String],
      default: [],
    },
    severity: {
      type: String,
      enum: ['Critical', 'High', 'Medium', 'Low'],
      default: 'Low',
    },
    searchedAt: {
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

searchHistorySchema.index({ userId: 1, searchedAt: -1 });

export const SearchHistory = model<ISearchHistoryDocument>(
  'SearchHistory',
  searchHistorySchema
);
