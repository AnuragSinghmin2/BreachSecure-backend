import { Request } from 'express';
import { AuditLog, AuditRiskLevel, IAuditActor } from '../models/AuditLog';
import { logger } from './logger';

const SENSITIVE = /(password|token|secret|authorization|cookie|api[_-]?key|private|hash|credential)/i;

export interface WriteAuditInput {
  actor: IAuditActor;
  action: string;
  resource: string;
  resourceId?: string;
  ip?: string;
  riskLevel?: AuditRiskLevel;
  meta?: Record<string, unknown>;
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[truncated]';
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => sanitizeValue(item, depth + 1));
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      output[key] = SENSITIVE.test(key) ? '[redacted]' : sanitizeValue(nested, depth + 1);
    }
    return output;
  }
  if (typeof value === 'string' && value.length > 2000) return `${value.slice(0, 2000)}…`;
  return value;
}

export function sanitizeAuditMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  return sanitizeValue(meta) as Record<string, unknown>;
}

export function actorFromRequest(req: Request): IAuditActor {
  return {
    id: req.user?.userId || 'unknown',
    email: req.user?.email,
    role: req.user?.role,
  };
}

export function ipFromRequest(req: Request): string | undefined {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length) return forwarded.split(',')[0]?.trim();
  return req.ip;
}

export async function writeAudit(input: WriteAuditInput): Promise<void> {
  await AuditLog.create({
    actor: input.actor,
    action: input.action,
    resource: input.resource,
    resourceId: input.resourceId,
    ip: input.ip,
    riskLevel: input.riskLevel || 'low',
    meta: sanitizeAuditMeta(input.meta),
  });
}

export async function writeAuditSafe(input: WriteAuditInput): Promise<void> {
  try {
    await writeAudit(input);
  } catch (error) {
    logger.error('[audit] Failed to persist audit log');
    if (error instanceof Error) {
      logger.error(error.message);
    }
  }
}
