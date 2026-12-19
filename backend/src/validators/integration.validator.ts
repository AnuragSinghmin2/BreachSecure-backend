import { z } from 'zod';

const optionalTrimmedString = (minLen: number, minMsg: string, maxLen: number) =>
  z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v.length === 0 || v.length >= minLen, { message: minMsg })
    .refine((v) => v.length <= maxLen, { message: `Must be at most ${maxLen} characters` })
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined));

export const integrationIdParamSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid integration ID format'),
});

export const deliveriesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const createIntegrationSchema = z
  .object({
    type: z.enum(['email', 'webhook', 'slack']),
    name: z
      .string()
      .trim()
      .min(1, 'Integration name is required')
      .max(100, 'Integration name must be at most 100 characters'),
    webhookUrl: optionalTrimmedString(8, 'Webhook URL must be a valid HTTPS URL', 2048),
    secret: optionalTrimmedString(8, 'Signing secret must be at least 8 characters', 256),
    enabled: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if ((data.type === 'webhook' || data.type === 'slack') && !data.webhookUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['webhookUrl'],
        message: 'A webhook URL is required for Slack and generic webhook integrations',
      });
    }
  });

export const updateIntegrationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Integration name cannot be empty')
    .max(100, 'Integration name must be at most 100 characters')
    .optional(),
  webhookUrl: optionalTrimmedString(8, 'Webhook URL must be a valid HTTPS URL', 2048),
  secret: optionalTrimmedString(8, 'Signing secret must be at least 8 characters', 256),
  enabled: z.boolean().optional(),
});
