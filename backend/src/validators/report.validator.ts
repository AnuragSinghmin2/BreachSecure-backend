import { z } from 'zod';

const isoDateString = z
  .string()
  .refine((val) => !isNaN(Date.parse(val)), {
    message: 'Invalid date format. Expected valid ISO 8601 date string.',
  })
  .optional()
  .nullable();

export const createReportSchema = z
  .object({
    type: z.enum(['exposure_summary', 'watchlist_status', 'alert_history'], {
      required_error: 'Report type is required',
      invalid_type_error: 'Type must be exposure_summary, watchlist_status, or alert_history',
    }),
    format: z.enum(['pdf', 'csv'], {
      required_error: 'Report format is required',
      invalid_type_error: 'Format must be pdf or csv',
    }),
    from: isoDateString,
    to: isoDateString,
    dateRange: z
      .object({
        from: isoDateString,
        to: isoDateString,
      })
      .optional()
      .nullable(),
  })
  .refine(
    (data) => {
      const fromVal = data.from || data.dateRange?.from;
      const toVal = data.to || data.dateRange?.to;
      if (fromVal && toVal) {
        return new Date(fromVal) <= new Date(toVal);
      }
      return true;
    },
    {
      message: '"from" date must be earlier than or equal to "to" date.',
      path: ['to'],
    }
  );

export type CreateReportSchemaType = z.infer<typeof createReportSchema>;
