import { Schema, model, Document, Types } from 'mongoose';

export interface IEmailVerificationOtpDocument extends Document {
  userId: Types.ObjectId;
  email: string;
  emailHash: string;
  otpHash: string;
  attempts: number;
  expiresAt: Date;
  verified: boolean;
  verifiedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const emailVerificationOtpSchema = new Schema<IEmailVerificationOtpDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    emailHash: {
      type: String,
      required: true,
      index: true,
    },
    otpHash: {
      type: String,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expireAfterSeconds: 0 },
    },
    verified: {
      type: Boolean,
      default: false,
    },
    verifiedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

emailVerificationOtpSchema.index({ userId: 1, emailHash: 1 });

export const EmailVerificationOtp = model<IEmailVerificationOtpDocument>(
  'EmailVerificationOtp',
  emailVerificationOtpSchema
);
