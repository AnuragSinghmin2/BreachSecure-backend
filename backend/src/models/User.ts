import { Schema, model, Document } from 'mongoose';
import {
  NotificationPreferencesDto,
  PrivacyPreferencesDto,
  SignupPersona,
  UserRole,
  UserStatus,
} from '@breachradar/shared';

export interface IUserDocument extends Document {
  name: string;
  email: string;
  passwordHash: string;
  emailVerified: boolean;
  verificationToken?: string;
  verificationTokenExpires?: Date;
  resetPasswordToken?: string;
  resetPasswordExpires?: Date;
  signupPersona?: SignupPersona;
  role: UserRole;
  status: UserStatus;
  notificationsEnabled?: boolean;
  notificationPreferences?: NotificationPreferencesDto;
  privacyPreferences?: PrivacyPreferencesDto;
  lastLoginAt?: Date;
  failedLoginAttempts?: number;
  lockoutUntil?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUserDocument>(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
      select: false,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    verificationToken: {
      type: String,
      select: false,
    },
    verificationTokenExpires: {
      type: Date,
      select: false,
    },
    resetPasswordToken: {
      type: String,
      select: false,
    },
    resetPasswordExpires: {
      type: Date,
      select: false,
    },
    signupPersona: {
      type: String,
      enum: ['security_professional', 'business_owner', 'other'],
    },
    role: {
      type: String,
      enum: ['user', 'admin', 'super_admin'],
      default: 'user',
    },
    status: {
      type: String,
      enum: ['active', 'suspended', 'pending'],
      default: 'active',
    },
    notificationsEnabled: {
      type: Boolean,
      default: true,
    },
    notificationPreferences: {
      type: {
        securityAdvisories: { type: Boolean, default: true },
        weeklyDigest: { type: Boolean, default: true },
        productUpdates: { type: Boolean, default: false },
        breachAlerts: { type: Boolean, default: true },
        scanCompleted: { type: Boolean, default: true },
        billingAlerts: { type: Boolean, default: true },
      },
      default: () => ({
        securityAdvisories: true,
        weeklyDigest: true,
        productUpdates: false,
        breachAlerts: true,
        scanCompleted: true,
        billingAlerts: true,
      }),
    },
    privacyPreferences: {
      type: {
        shareUsageTelemetry: { type: Boolean, default: false },
        threatModelImprovements: { type: Boolean, default: false },
        personalizedAdvisories: { type: Boolean, default: true },
        emailHistoryRetentionDays: { type: Number, default: 90 },
        domainHistoryRetentionDays: { type: Number, default: 90 },
        reportRetentionDays: { type: Number, default: 180 },
        activityRetentionDays: { type: Number, default: 365 },
      },
      default: () => ({
        shareUsageTelemetry: false,
        threatModelImprovements: false,
        personalizedAdvisories: true,
        emailHistoryRetentionDays: 90,
        domainHistoryRetentionDays: 90,
        reportRetentionDays: 180,
        activityRetentionDays: 365,
      }),
    },
    lastLoginAt: {
      type: Date,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    lockoutUntil: {
      type: Date,
      select: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: any) {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        delete ret.verificationToken;
        delete ret.verificationTokenExpires;
        delete ret.resetPasswordToken;
        delete ret.resetPasswordExpires;
        delete ret.failedLoginAttempts;
        delete ret.lockoutUntil;
        return ret;
      },
    },
  }
);

userSchema.pre('save', async function (next) {
  if (this.isModified('passwordHash') && this.passwordHash) {
    if (!this.passwordHash.startsWith('$2b$') && !this.passwordHash.startsWith('$2a$')) {
      const bcrypt = await import('bcryptjs');
      this.passwordHash = await bcrypt.hash(this.passwordHash, 12);
    }
  }
  next();
});

export const User = model<IUserDocument>('User', userSchema);
