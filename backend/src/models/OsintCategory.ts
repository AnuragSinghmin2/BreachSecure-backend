import { Document, Schema, model } from 'mongoose';

export interface IOsintCategoryDocument extends Document {
  name: string;
  description: string;
  toolsCount: number;
  status: 'active' | 'inactive';
  visibility: 'visible_to_lew' | 'hidden_from_lew';
  sortOrder: number;
  iconName: string;
  createdAt: Date;
  updatedAt: Date;
}

const osintCategorySchema = new Schema<IOsintCategoryDocument>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    description: { type: String, required: true },
    toolsCount: { type: Number, default: 0 },
    status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
    visibility: {
      type: String,
      enum: ['visible_to_lew', 'hidden_from_lew'],
      default: 'visible_to_lew',
      index: true,
    },
    sortOrder: { type: Number, default: 1 },
    iconName: { type: String, default: 'Search' },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

osintCategorySchema.index({ sortOrder: 1 });

export const OsintCategory = model<IOsintCategoryDocument>('OsintCategory', osintCategorySchema);

