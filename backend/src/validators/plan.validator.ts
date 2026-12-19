import { z } from 'zod';

export const getPlanBySlugSchema = z.object({
  slug: z.string().min(1, 'Plan slug is required').max(50),
});

export const createPlanSchema = z.object({
  name: z.string().min(2, 'Plan name must be at least 2 characters').max(50),
  slug: z.string().min(2, 'Slug must be at least 2 characters').max(50),
  monthlyPrice: z.number().min(0, 'Monthly price cannot be negative'),
  yearlyPrice: z.number().min(0, 'Yearly price cannot be negative'),
  currency: z.string().default('USD'),
  domainLimit: z.number().int().min(0),
  seatLimit: z.number().int().min(1),
  scanLimit: z.number().int().min(0),
  searchLimit: z.number().int().min(0),
  monitoringLimit: z.number().int().min(0),
  apiLimit: z.number().int().min(0),
  reportLimit: z.number().int().min(0),
  features: z.array(z.string()).default([]),
});
