import { z } from 'zod';

export const passwordRangeSchema = z.object({
  prefix: z
    .string({ required_error: 'Prefix is required' })
    .trim()
    .length(5, 'Prefix must be exactly 5 hexadecimal characters')
    .regex(/^[0-9a-fA-F]{5}$/, 'Prefix must be a valid 5-character hexadecimal string'),
});

export const passwordAuditLogSchema = z.object({
  isPwned: z.boolean({ required_error: 'isPwned boolean is required' }),
  breachCount: z.number().int().min(0, 'breachCount must be 0 or greater'),
  strengthScore: z.number().min(0).max(100).optional(),
  strengthLabel: z.string().max(50).optional(),
});
