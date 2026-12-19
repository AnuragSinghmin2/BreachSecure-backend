import { FilterQuery, Model, SortOrder } from 'mongoose';
import { z } from 'zod';

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .default(20)
    .transform((value) => Math.min(value, 100)),
  sort: z.string().trim().max(80).optional(),
  q: z.string().trim().max(200).optional(),
  status: z.string().trim().max(60).optional(),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
});

export type ListQuery = z.infer<typeof listQuerySchema>;

export interface ListMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ListResult<T> {
  data: T[];
  meta: ListMeta;
}

export function parseListQuery(input: unknown): ListQuery {
  return listQuerySchema.parse(input);
}

export function parseSort(sort?: string): Record<string, SortOrder> {
  if (!sort) return { createdAt: -1 };
  const [rawField, rawDir] = sort.includes(':') ? sort.split(':') : sort.startsWith('-') ? [sort.slice(1), 'desc'] : [sort, 'asc'];
  const field = rawField.replace(/[^a-zA-Z0-9_.]/g, '');
  if (!field) return { createdAt: -1 };
  const dir: SortOrder = rawDir === 'asc' || rawDir === '1' ? 1 : -1;
  return { [field]: dir };
}

export function dateRangeFilter(from?: string, to?: string): FilterQuery<{ createdAt: Date }> {
  const createdAt: { $gte?: Date; $lte?: Date } = {};
  if (from) {
    const start = new Date(from);
    if (!Number.isNaN(start.getTime())) createdAt.$gte = start;
  }
  if (to) {
    const end = new Date(to);
    if (!Number.isNaN(end.getTime())) createdAt.$lte = end;
  }
  return Object.keys(createdAt).length ? { createdAt } : {};
}

export async function listDocuments<T>(
  model: Model<T>,
  filter: FilterQuery<T>,
  query: ListQuery
): Promise<ListResult<T>> {
  const { page, limit, sort } = query;
  const skip = (page - 1) * limit;
  const [data, total] = await Promise.all([
    model.find(filter).sort(parseSort(sort)).skip(skip).limit(limit).lean(),
    model.countDocuments(filter),
  ]);
  return {
    data: data as T[],
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit) || 1),
    },
  };
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseRangeStart(range?: string): Date {
  const now = Date.now();
  const normalized = (range || '30d').toLowerCase().trim();
  if (normalized === '24h' || normalized === '1d') {
    return new Date(now - 24 * 60 * 60 * 1000);
  }
  if (normalized === '7d') {
    return new Date(now - 7 * 24 * 60 * 60 * 1000);
  }
  if (normalized === '90d') {
    return new Date(now - 90 * 24 * 60 * 60 * 1000);
  }
  const numericDays = parseInt(normalized, 10);
  const days = Number.isFinite(numericDays) && numericDays > 0 && numericDays <= 365 ? numericDays : 30;
  return new Date(now - days * 24 * 60 * 60 * 1000);
}

export function percentLabel(part: number, total: number): string {
  if (!total || total <= 0) return '0.0%';
  return `${((part / total) * 100).toFixed(1)}%`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatRelativeTime(input?: Date | string | null): string {
  if (!input) return 'Never';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return 'Never';
  const diffMs = Math.max(0, Date.now() - d.getTime());
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return `${sec} sec ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hr ago`;
  const days = Math.floor(hr / 24);
  return `${days}d ago`;
}
