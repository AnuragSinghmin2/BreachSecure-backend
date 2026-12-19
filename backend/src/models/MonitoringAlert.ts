import mongoose, { Schema, Document } from 'mongoose';

export type AlertSeverity = 'critical' | 'high' | 'medium' | 'low' | 'informational';
export type AlertStatus = 'active' | 'investigating' | 'resolved' | 'false_positive';

export interface IMonitoringAlert extends Document {
  title: string;
  severity: AlertSeverity;
  source: string;
  asset: string;
  status: AlertStatus;
  triggeredAt: Date;
  details?: string;
  createdAt: Date;
  updatedAt: Date;
}

const MonitoringAlertSchema = new Schema<IMonitoringAlert>(
  {
    title: { type: String, required: true, trim: true },
    severity: {
      type: String,
      enum: ['critical', 'high', 'medium', 'low', 'informational'],
      default: 'medium',
      index: true,
    },
    source: { type: String, required: true, trim: true },
    asset: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['active', 'investigating', 'resolved', 'false_positive'],
      default: 'active',
      index: true,
    },
    triggeredAt: { type: Date, default: Date.now },
    details: { type: String },
  },
  {
    timestamps: true,
  }
);

export const MonitoringAlert =
  mongoose.models.MonitoringAlert ||
  mongoose.model<IMonitoringAlert>('MonitoringAlert', MonitoringAlertSchema);

