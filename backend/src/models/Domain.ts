import { Schema, model, Document, Types } from 'mongoose';
import {
  DomainStatus,
  DomainVerificationFailureType,
  DomainVerificationMethod,
} from '@breachradar/shared';

export interface IDomainDocument extends Document {
  owner: Types.ObjectId;
  domain: string;
  verificationToken: string;
  status: DomainStatus;
  method: DomainVerificationMethod;
  verifiedAt: Date | null;
  lastCheckedAt: Date | null;
  recheckDueAt: Date | null;
  lastVerificationReason?: string | null;
  lastVerificationFailureType?: DomainVerificationFailureType | null;
  createdAt: Date;
  updatedAt: Date;
}

const domainSchema = new Schema<IDomainDocument>(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner is required'],
      index: true,
    },
    domain: {
      type: String,
      required: [true, 'Domain is required'],
      trim: true,
      lowercase: true,
      index: true,
    },
    verificationToken: {
      type: String,
      required: [true, 'Verification token is required'],
      trim: true,
    },
    status: {
      type: String,
      enum: ['unverified', 'verified'],
      default: 'unverified',
      index: true,
    },
    method: {
      type: String,
      enum: ['dns_txt'],
      default: 'dns_txt',
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    lastCheckedAt: {
      type: Date,
      default: null,
    },
    recheckDueAt: {
      type: Date,
      default: null,
    },
    lastVerificationReason: {
      type: String,
      default: null,
    },
    lastVerificationFailureType: {
      type: String,
      enum: ['record_not_found', 'wrong_value', 'dns_timeout', 'dns_error', null],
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

// Compound unique index ensuring an owner cannot add the exact same domain twice
domainSchema.index({ owner: 1, domain: 1 }, { unique: true });
domainSchema.index({ owner: 1, status: 1 });

export const Domain = model<IDomainDocument>('Domain', domainSchema);
