import { Schema, model, Document, Types } from 'mongoose';

export interface ITeamDocument extends Document {
  name: string;
  description: string;
  organizationId?: Types.ObjectId;
  members: Types.ObjectId[];
  status: 'active' | 'archived';
  createdAt: Date;
  updatedAt: Date;
}

const teamSchema = new Schema<ITeamDocument>(
  {
    name: {
      type: String,
      required: [true, 'Team name is required'],
      trim: true,
      maxlength: [100, 'Team name cannot exceed 100 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Team description cannot exceed 500 characters'],
      default: '',
    },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      index: true,
    },
    members: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        ret.id = ret._id ? String(ret._id) : ret.id;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

teamSchema.index({ name: 1 });

export const Team = model<ITeamDocument>('Team', teamSchema);

