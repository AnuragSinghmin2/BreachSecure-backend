import { Document, Schema, model } from 'mongoose';

export type AuditRiskLevel = 'low' | 'medium' | 'high' | 'critical';

export interface IAuditActor {
  id: string;
  email?: string;
  role?: string;
  name?: string;
}

export interface IAuditLogDocument extends Document {
  actor: IAuditActor;
  action: string;
  resource: string;
  resourceId?: string;
  ip?: string;
  riskLevel: AuditRiskLevel;
  meta?: Record<string, unknown>;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLogDocument>(
  {
    actor: {
      id: { type: String, required: true, index: true },
      email: { type: String },
      role: { type: String },
      name: { type: String },
    },
    action: { type: String, required: true, index: true },
    resource: { type: String, required: true, index: true },
    resourceId: { type: String, index: true },
    ip: { type: String },
    riskLevel: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'low',
      index: true,
    },
    meta: { type: Schema.Types.Mixed },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ 'actor.id': 1, createdAt: -1 });

const BLOCKED = /updateOne|updateMany|findOneAndUpdate|findOneAndReplace|deleteOne|deleteMany|findOneAndDelete|replaceOne/;

auditLogSchema.pre('save', function preSave(next) {
  if (!this.isNew) {
    next(new Error('Audit logs are append-only.'));
    return;
  }
  next();
});

function rejectMutation(this: { op?: string }, next: (err?: Error) => void): void {
  const op = this.op || '';
  if (BLOCKED.test(op)) {
    next(new Error('Audit logs are append-only.'));
    return;
  }
  next();
}

auditLogSchema.pre('updateOne', rejectMutation);
auditLogSchema.pre('updateMany', rejectMutation);
auditLogSchema.pre('deleteOne', rejectMutation);
auditLogSchema.pre('deleteMany', rejectMutation);
auditLogSchema.pre('findOneAndUpdate', rejectMutation);
auditLogSchema.pre('findOneAndDelete', rejectMutation);
auditLogSchema.pre('findOneAndReplace', rejectMutation);

export const AuditLog = model<IAuditLogDocument>('AuditLog', auditLogSchema);
