import { Document, Schema, model } from 'mongoose';

export type VerificationStatus = 'pending' | 'approved' | 'rejected';

export interface IVerificationRequestDocument extends Document {
  name: string;
  email: string;
  organization: string;
  department?: string;
  designation?: string;
  idProofType?: string;
  idProofNumber?: string;
  status: VerificationStatus;
  avatarBg: string;
  avatarText: string;
  notes?: string;
  reviewedBy?: string;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const verificationRequestSchema = new Schema<IVerificationRequestDocument>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true, index: true },
    organization: { type: String, required: true, trim: true, index: true },
    department: { type: String, default: 'Cyber Cell' },
    designation: { type: String, default: 'Investigating Officer' },
    idProofType: { type: String, default: 'Government Identity Card' },
    idProofNumber: { type: String },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    avatarBg: { type: String, default: 'bg-purple-500/20 text-purple-400 border border-purple-500/30' },
    avatarText: { type: String, default: 'R' },
    notes: { type: String },
    reviewedBy: { type: String },
    reviewedAt: { type: Date },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

verificationRequestSchema.index({ createdAt: -1 });

export const VerificationRequest = model<IVerificationRequestDocument>(
  'VerificationRequest',
  verificationRequestSchema
);

