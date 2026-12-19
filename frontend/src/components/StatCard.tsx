import React from 'react';
import { LucideIcon } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  trend?: {
    value: string;
    isPositive: boolean;
  };
  badgeText?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  badgeText,
}) => {
  return (
    <div className="panel-card p-5 relative">
      <div className="flex items-start justify-between">
        <div>
          <span className="text-[11px] font-mono font-semibold text-accent-purple uppercase tracking-wider">
            {title}
          </span>
          <div className="text-2xl font-extrabold text-foreground mt-1 flex items-baseline space-x-2">
            <span>{value}</span>
          </div>
        </div>
        <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/30 flex items-center justify-center text-accent-cyan">
          <Icon className="w-5 h-5" />
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between text-xs">
        {subtitle && <span className="text-muted text-[11px]">{subtitle}</span>}
        {trend && (
          <span className={trend.isPositive ? 'text-success font-medium' : 'text-danger font-medium'}>
            {trend.value}
          </span>
        )}
        {badgeText && (
          <span className="px-2 py-0.5 rounded text-[10px] uppercase font-mono bg-primary/20 text-accent-purple border border-primary/30">
            {badgeText}
          </span>
        )}
      </div>
    </div>
  );
};
