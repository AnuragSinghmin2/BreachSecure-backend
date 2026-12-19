import { z } from 'zod';

export const createWatchlistItemSchema = z
  .object({
    type: z.enum(['email', 'domain', 'keyword', 'ip'], {
      required_error: 'Watchlist type is required (email, domain, keyword, ip)',
    }),
    value: z
      .string({ required_error: 'Target value is required' })
      .trim()
      .min(1, 'Target value cannot be empty')
      .max(254, 'Target value cannot exceed 254 characters'),
    notes: z.string().trim().max(200, 'Notes cannot exceed 200 characters').optional(),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Verification code must be exactly 6 digits')
      .optional(),
    bypassVerification: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    const val = data.value.toLowerCase().trim();
    if (data.type === 'email') {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Invalid email address format',
          path: ['value'],
        });
      }
    } else if (data.type === 'domain') {
      const domainRegex = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
      if (!domainRegex.test(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Invalid domain format (e.g. company.com)',
          path: ['value'],
        });
      }
    } else if (data.type === 'ip') {
      const ipRegex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
      if (!ipRegex.test(val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Invalid IPv4 address format (e.g. 192.168.1.1)',
          path: ['value'],
        });
      }
    }
  });

export const updateWatchlistItemSchema = z.object({
  status: z.enum(['active', 'paused']).optional(),
  notes: z.string().trim().max(200, 'Notes cannot exceed 200 characters').optional(),
});

export const bulkCreateWatchlistSchema = z.object({
  items: z
    .array(
      z.object({
        type: z.enum(['email', 'domain', 'keyword', 'ip']),
        value: z.string().trim().min(1).max(254),
        notes: z.string().trim().max(200).optional(),
      })
    )
    .min(1, 'At least 1 item is required for bulk import')
    .max(50, 'Cannot bulk import more than 50 items in a single request'),
});

export const bulkDeleteWatchlistSchema = z.object({
  ids: z
    .array(z.string().trim().min(1))
    .min(1, 'At least 1 ID is required for bulk deletion')
    .max(100, 'Cannot bulk delete more than 100 items at once'),
});

export const watchlistQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  type: z.enum(['email', 'domain', 'keyword', 'ip', 'all']).optional(),
  status: z.enum(['active', 'paused', 'unverified', 'compromised', 'all']).optional(),
  riskLevel: z.enum(['High', 'Medium', 'Low', 'No Risk', 'all']).optional(),
  sortBy: z.enum(['createdAt', 'lastCheckedAt', 'value', 'lastResultCount']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  page: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .optional(),
  limit: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .optional(),
});
