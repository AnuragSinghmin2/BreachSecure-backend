import { Document, Schema, model } from 'mongoose';

export type AnnouncementStatus = 'sent' | 'scheduled' | 'draft' | 'archived';
export type AnnouncementChannel = 'email' | 'in_app' | 'sms' | 'push';

export interface IAnnouncementDocument extends Document {
  title: string;
  content: string;
  audience: string;
  audienceCount: number;
  channels: AnnouncementChannel[];
  status: AnnouncementStatus;
  scheduledFor?: Date;
  sentAt?: Date;
  readRate: number;
  readCount: number;
  recipientCount: number;
  author: {
    id?: string;
    name: string;
    email?: string;
  };
  letterBadge: string;
  badgeBg: string;
  createdAt: Date;
  updatedAt: Date;
}

const announcementSchema = new Schema<IAnnouncementDocument>(
  {
    title: { type: String, required: true, trim: true, index: true },
    content: { type: String, required: true },
    audience: { type: String, default: 'All Users', index: true },
    audienceCount: { type: Number, default: 284769 },
    channels: {
      type: [String],
      enum: ['email', 'in_app', 'sms', 'push'],
      default: ['email'],
    },
    status: {
      type: String,
      enum: ['sent', 'scheduled', 'draft', 'archived'],
      default: 'draft',
      index: true,
    },
    scheduledFor: { type: Date },
    sentAt: { type: Date },
    readRate: { type: Number, default: 0 },
    readCount: { type: Number, default: 0 },
    recipientCount: { type: Number, default: 0 },
    author: {
      id: { type: String },
      name: { type: String, default: 'Admin' },
      email: { type: String },
    },
    letterBadge: { type: String, default: 'A' },
    badgeBg: { type: String, default: 'bg-purple-500/20 text-purple-400 border border-purple-500/30' },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

announcementSchema.index({ createdAt: -1 });
announcementSchema.index({ status: 1, createdAt: -1 });

export const Announcement = model<IAnnouncementDocument>('Announcement', announcementSchema);

