import { z } from 'zod';

export const scansQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(10),
  status: z.enum(['pending', 'running', 'completed', 'failed', 'partial', 'all']).optional(),
  trigger: z.enum(['scheduled', 'manual', 'all']).optional(),
  sortBy: z.enum(['createdAt', 'startedAt']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
});

export const alertsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(10),
  status: z.enum(['new', 'read', 'resolved', 'all']).optional(),
  severity: z.enum(['Critical', 'High', 'Medium', 'Low', 'all']).optional(),
  search: z.string().trim().max(100).optional(),
  sortBy: z.enum(['createdAt', 'severity', 'breachName']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
});

export const updateAlertSchema = z.object({
  status: z.enum(['read', 'resolved'], {
    required_error: 'Alert status must be "read" or "resolved"',
  }),
});

export const bulkReadAlertsSchema = z.object({
  ids: z.array(z.string().min(1)).optional(),
  all: z.boolean().optional(),
});
