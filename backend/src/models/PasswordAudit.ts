import { Schema, model, Document, Types } from 'mongoose';

export interface IPasswordAuditDocument extends Document {
  userId: Types.ObjectId;
  checkedAt: Date;
  isPwned: boolean;
  breachCount: number;
  strengthScore?: number;
  strengthLabel?: string;
  createdAt: Date;
  updatedAt: Date;
}

const passwordAuditSchema = new Schema<IPasswordAuditDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    checkedAt: {
      type: Date,
      default: Date.now,
    },
    isPwned: {
      type: Boolean,
      required: true,
    },
    breachCount: {
      type: Number,
      required: true,
      default: 0,
    },
    strengthScore: {
      type: Number,
      min: 0,
      max: 100,
    },
    strengthLabel: {
      type: String,
      maxlength: 50,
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

// TTL index to automatically purge password audit metadata older than 90 days
passwordAuditSchema.index({ checkedAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export const PasswordAudit = model<IPasswordAuditDocument>('PasswordAudit', passwordAuditSchema);
