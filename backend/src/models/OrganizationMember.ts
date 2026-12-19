import { Schema, model, Document, Types } from 'mongoose';
import { OrgMemberRole, OrgMemberStatus } from '@breachradar/shared';

export interface IOrganizationMemberDocument extends Document {
  organizationId: Types.ObjectId;
  userId: Types.ObjectId;
  role: OrgMemberRole;
  status: OrgMemberStatus;
  createdAt: Date;
  updatedAt: Date;
}

const organizationMemberSchema = new Schema<IOrganizationMemberDocument>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: [true, 'Organization ID is required'],
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      index: true,
    },
    role: {
      type: String,
      enum: ['owner', 'admin', 'member', 'analyst'],
      default: 'member',
    },
    status: {
      type: String,
      enum: ['active', 'invited'],
      default: 'active',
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

organizationMemberSchema.index({ organizationId: 1, userId: 1 }, { unique: true });

export const OrganizationMember = model<IOrganizationMemberDocument>(
  'OrganizationMember',
  organizationMemberSchema
);
