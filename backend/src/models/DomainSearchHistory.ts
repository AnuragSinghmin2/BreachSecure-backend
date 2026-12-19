import { Schema, model, Document, Types } from 'mongoose';

export interface IDomainSearchHistoryDocument extends Document {
  userId: Types.ObjectId;
  domain: string;
  catalogBreachesCount: number;
  isVerifiedDomain: boolean;
  hasDmarc: boolean;
  hasSpf: boolean;
  searchedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const domainSearchHistorySchema = new Schema<IDomainSearchHistoryDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    domain: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    catalogBreachesCount: {
      type: Number,
      required: true,
      default: 0,
    },
    isVerifiedDomain: {
      type: Boolean,
      required: true,
      default: false,
    },
    hasDmarc: {
      type: Boolean,
      default: false,
    },
    hasSpf: {
      type: Boolean,
      default: false,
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

domainSearchHistorySchema.index({ userId: 1, searchedAt: -1 });

export const DomainSearchHistory = model<IDomainSearchHistoryDocument>(
  'DomainSearchHistory',
  domainSearchHistorySchema
);
