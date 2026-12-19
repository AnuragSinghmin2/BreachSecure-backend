import { Document, Schema, model } from 'mongoose';

export type LewUserStatus = 'verified' | 'pending' | 'rejected' | 'suspended';
export type LewPlan = 'LEW Basic' | 'LEW Professional' | 'LEW Enterprise' | 'None';

export interface ILewUserDocument extends Document {
  lewId: string;
  name: string;
  email: string;
  organization: string;
  designation: string;
  department?: string;
  status: LewUserStatus;
  statusDetail?: string;
  subscriptionPlan: LewPlan;
  joinedOn: string;
  lastActive: string;
  avatarText: string;
  avatarBg: string;
  idProofType?: string;
  idProofNumber?: string;
  createdAt: Date;
  updatedAt: Date;
}

const lewUserSchema = new Schema<ILewUserDocument>(
  {
    lewId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, index: true },
    email: { type: String, required: true, trim: true, lowercase: true, index: true },
    organization: { type: String, required: true, trim: true, index: true },
    designation: { type: String, required: true, trim: true },
    department: { type: String, default: 'Cyber Cell' },
    status: {
      type: String,
      enum: ['verified', 'pending', 'rejected', 'suspended'],
      default: 'pending',
      index: true,
    },
    statusDetail: { type: String, default: 'Active' },
    subscriptionPlan: {
      type: String,
      enum: ['LEW Basic', 'LEW Professional', 'LEW Enterprise', 'None'],
      default: 'LEW Professional',
    },
    joinedOn: { type: String, default: '20 May 2026' },
    lastActive: { type: String, default: 'Just now' },
    avatarText: { type: String, default: 'L' },
    avatarBg: { type: String, default: 'bg-purple-500/20 text-purple-400 border border-purple-500/30' },
    idProofType: { type: String, default: 'Police Identity Card' },
    idProofNumber: { type: String },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

lewUserSchema.index({ createdAt: -1 });

export const LewUser = model<ILewUserDocument>('LewUser', lewUserSchema);

