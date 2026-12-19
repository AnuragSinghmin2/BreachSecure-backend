import { z } from 'zod';

export const emailSearchSchema = z.object({
  email: z
    .string()
    .trim()
    .min(3, 'Email must be at least 3 characters')
    .max(254, 'Email must not exceed 254 characters')
    .email('Invalid email address format'),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Verification code must be exactly 6 digits')
    .optional(),
  bypassVerification: z.boolean().optional(),
});

export const requestOtpSchema = z.object({
  email: z
    .string()
    .trim()
    .min(3, 'Email must be at least 3 characters')
    .max(254, 'Email must not exceed 254 characters')
    .email('Invalid email address format'),
});

const optionalBooleanQuery = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((v) => v === true || v === 'true')
  .optional();

export const breachQuerySchema = z
  .object({
    search: z.string().trim().max(100).optional(),
    source: z.enum(['All', 'xposedornot', 'haveibeenpwned']).optional(),
    industry: z.string().trim().max(100).optional(),
    dataClass: z.string().trim().max(100).optional(),
    year: z.string().trim().regex(/^\d{4}$/, 'Year must be a 4-digit year').optional(),
    yearFrom: z.string().trim().regex(/^\d{4}$/, 'yearFrom must be a 4-digit year').optional(),
    yearTo: z.string().trim().regex(/^\d{4}$/, 'yearTo must be a 4-digit year').optional(),
    minRecords: z.coerce.number().int().min(0).max(100_000_000_000).optional(),
    maxRecords: z.coerce.number().int().min(0).max(100_000_000_000).optional(),
    verified: z.enum(['all', 'verified', 'unverified']).optional(),
    sensitive: z.enum(['all', 'sensitive', 'standard']).optional(),
    includeFabricated: optionalBooleanQuery,
    includeSpamList: optionalBooleanQuery,
    severity: z.enum(['Critical', 'High', 'Medium', 'Low', 'All']).optional(),
    sortBy: z.enum(['date', 'records', 'name']).optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    page: z.coerce.number().int().min(1).max(10000).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.yearFrom && data.yearTo && Number(data.yearFrom) > Number(data.yearTo)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['yearFrom'],
        message: 'yearFrom cannot be greater than yearTo',
      });
    }
    if (
      data.minRecords !== undefined &&
      data.maxRecords !== undefined &&
      data.minRecords > data.maxRecords
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minRecords'],
        message: 'minRecords cannot be greater than maxRecords',
      });
    }
  });

export const breachStatsQuerySchema = z.object({
  includeNoise: optionalBooleanQuery,
  includeFabricated: optionalBooleanQuery,
  includeSpamList: optionalBooleanQuery,
});

export const breachParamSchema = z.object({
  id: z.string().trim().min(1, 'Breach identifier is required').max(200),
});
