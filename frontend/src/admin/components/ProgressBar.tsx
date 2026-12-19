import React from 'react';

interface ProgressBarProps {
  value: number;
  max?: number;
  tone?: 'success' | 'warning' | 'danger' | 'purple';
}

const TONE: Record<NonNullable<ProgressBarProps['tone']>, string> = {
  success: 'bg-[var(--success)]',
  warning: 'bg-[var(--warning)]',
  danger: 'bg-[var(--danger)]',
  purple: 'bg-[var(--primary)]',
};

export const ProgressBar: React.FC<ProgressBarProps> = ({ value, max = 100, tone = 'purple' }) => {
  const pct = max === 0 ? 0 : Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--panel-soft)]" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${TONE[tone]}`} style={{ width: `${pct}%` }} />
    </div>
  );
};
