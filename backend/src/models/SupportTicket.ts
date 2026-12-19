import { Schema, model, Document, Types } from 'mongoose';

export type SupportTicketPriority = 'High' | 'Medium' | 'Low';
export type SupportTicketStatus = 'Open' | 'Pending' | 'In Progress' | 'Resolved';
export type SupportTicketSla = 'In Progress' | 'SLA Breached' | 'Met';

export interface ISupportTicketDocument extends Document {
  ticketId: string;
  subject: string;
  description?: string;
  organization: string;
  organizationId?: Types.ObjectId | null;
  requester: string;
  requesterEmail?: string;
  owner?: Types.ObjectId | null;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  sla: SupportTicketSla;
  slaDueAt?: Date | null;
  firstRespondedAt?: Date | null;
  resolvedAt?: Date | null;
  assignee: string;
  category: string;
  createdAt: Date;
  updatedAt: Date;
}

const supportTicketSchema = new Schema<ISupportTicketDocument>(
  {
    ticketId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    subject: {
      type: String,
      required: [true, 'Ticket subject is required'],
      trim: true,
      maxlength: 200,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 4000,
    },
    organization: {
      type: String,
      default: 'Individual',
      trim: true,
      maxlength: 150,
    },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
      index: true,
    },
    requester: {
      type: String,
      required: [true, 'Requester is required'],
      trim: true,
      maxlength: 120,
    },
    requesterEmail: {
      type: String,
      trim: true,
      lowercase: true,
    },
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    priority: {
      type: String,
      enum: ['High', 'Medium', 'Low'],
      default: 'Medium',
      index: true,
    },
    status: {
      type: String,
      enum: ['Open', 'Pending', 'In Progress', 'Resolved'],
      default: 'Open',
      index: true,
    },
    sla: {
      type: String,
      enum: ['In Progress', 'SLA Breached', 'Met'],
      default: 'In Progress',
      index: true,
    },
    slaDueAt: {
      type: Date,
      default: null,
    },
    firstRespondedAt: {
      type: Date,
      default: null,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    assignee: {
      type: String,
      default: 'Unassigned',
      trim: true,
      maxlength: 120,
    },
    category: {
      type: String,
      default: 'General',
      trim: true,
      maxlength: 80,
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
  }
);

supportTicketSchema.index({ createdAt: -1 });
supportTicketSchema.index({ status: 1, priority: 1 });

export const SupportTicket = model<ISupportTicketDocument>('SupportTicket', supportTicketSchema);
