import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { Skeleton } from './Skeleton';

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
}

interface LineAreaChartProps {
  data: Array<Record<string, string | number>>;
  xKey: string;
  series: ChartSeries[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  height?: number;
}

export const LineAreaChart: React.FC<LineAreaChartProps> = ({
  data,
  xKey,
  series,
  loading,
  error,
  onRetry,
  height = 260,
}) => {
  if (loading) return <Skeleton className="h-64 w-full" />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (!data.length) return <EmptyState title="No chart data" />;

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data}>
          <CartesianGrid stroke="rgba(118,134,168,.12)" vertical={false} />
          <XAxis dataKey={xKey} stroke="var(--muted-soft)" fontSize={11} tickLine={false} />
          <YAxis stroke="var(--muted-soft)" fontSize={11} tickLine={false} axisLine={false} />
          <Tooltip
            contentStyle={{
              background: 'var(--panel)',
              border: '1px solid var(--line)',
              borderRadius: 8,
            }}
          />
          <Legend />
          {series.map((item) => (
            <Area
              key={item.key}
              type="monotone"
              dataKey={item.key}
              name={item.label}
              stroke={item.color}
              fill={item.color}
              fillOpacity={0.18}
              strokeWidth={2}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};
