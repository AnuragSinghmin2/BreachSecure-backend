import React from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { Skeleton } from './Skeleton';

export interface DonutSlice {
  name: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  data: DonutSlice[];
  totalLabel?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  height?: number;
}

export const DonutChart: React.FC<DonutChartProps> = ({
  data,
  totalLabel = 'Total',
  loading,
  error,
  onRetry,
  height = 180,
}) => {
  if (loading) return <Skeleton className="h-44 w-full" />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (!data.length) return <EmptyState title="No chart data" />;

  const total = data.reduce((sum, slice) => sum + slice.value, 0);

  return (
    <div className="admin-donut">
      <div className="relative" style={{ width: height, height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="88%" stroke="none">
              {data.map((slice) => (
                <Cell key={slice.name} fill={slice.color} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[10px] uppercase tracking-wide text-[var(--muted-soft)]">{totalLabel}</span>
          <span className="text-lg font-bold">{total}</span>
        </div>
      </div>
      <ul className="admin-donut-legend">
        {data.map((slice) => (
          <li key={slice.name}>
            <span className="swatch" style={{ background: slice.color }} />
            <span className="label" title={slice.name}>
              {slice.name}
            </span>
            <span className="value">{slice.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};
