import { z } from 'zod';

const apiScopeEnum = z.enum([
  'breaches:read',
  'email:search',
  'domain:lookup',
  'passwords:check',
]);

export const createApiKeySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'API key name is required')
    .max(100, 'API key name must be at most 100 characters'),
  scopes: z
    .array(apiScopeEnum)
    .min(1, 'Select at least one API key scope')
    .max(4)
    .transform((arr) => Array.from(new Set(arr))),
  expiresInDays: z
    .union([z.coerce.number().int().min(1).max(3650), z.null()])
    .optional(),
});

export const apiKeyIdParamSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid API key ID format'),
});

export const apiUsageQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(30),
});
