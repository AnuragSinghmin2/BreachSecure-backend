import React from 'react';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { Skeleton } from './Skeleton';
import { ProgressBar } from './ProgressBar';

export interface BarListItem {
  label: string;
  value: number;
}

interface BarListProps {
  items: BarListItem[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export const BarList: React.FC<BarListProps> = ({ items, loading, error, onRetry }) => {
  if (loading) return <Skeleton rows={5} className="h-6 w-full" />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (!items.length) return <EmptyState title="No items" />;

  const max = Math.max(...items.map((item) => item.value), 1);

  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item.label}>
          <div className="mb-1 flex items-center justify-between gap-3 text-xs">
            <span className="truncate text-[var(--muted)]" title={item.label}>
              {item.label}
            </span>
            <span className="font-semibold tabular-nums">{item.value}</span>
          </div>
          <ProgressBar value={item.value} max={max} />
        </li>
      ))}
    </ul>
  );
};
