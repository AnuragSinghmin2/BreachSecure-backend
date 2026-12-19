import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { Skeleton } from './Skeleton';

interface KpiCardProps {
  title: string;
  value: string | number;
  change?: number;
  icon?: LucideIcon;
  loading?: boolean;
}

export const KpiCard: React.FC<KpiCardProps> = ({ title, value, change, icon: Icon, loading }) => {
  if (loading) {
    return (
      <div className="admin-card p-4">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-3 h-7 w-16" />
        <Skeleton className="mt-3 h-3 w-20" />
      </div>
    );
  }

  const up = typeof change === 'number' && change >= 0;

  return (
    <article className="admin-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-soft)]">{title}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight">{value}</p>
        </div>
        {Icon ? (
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--purple-soft)] text-[var(--primary-2)]">
            <Icon className="h-4 w-4" />
          </span>
        ) : null}
      </div>
      {typeof change === 'number' ? (
        <p className={`mt-3 flex items-center gap-1 text-xs font-semibold ${up ? 'text-[var(--success)]' : 'text-[var(--danger)]'}`}>
          {up ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
          {Math.abs(change).toFixed(1)}% vs last 30 days
        </p>
      ) : null}
    </article>
  );
};
