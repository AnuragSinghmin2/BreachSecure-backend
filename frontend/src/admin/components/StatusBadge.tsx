import React from 'react';

export type StatusBadgeVariant = 'success' | 'danger' | 'warning' | 'info' | 'neutral' | 'purple';

const VARIANT_CLASS: Record<StatusBadgeVariant, string> = {
  success: 'bg-[var(--success-soft)] text-[var(--success)]',
  danger: 'bg-[var(--danger-soft)] text-[var(--danger)]',
  warning: 'bg-[var(--warning-soft)] text-[var(--warning)]',
  info: 'bg-[var(--info-soft)] text-[var(--info)]',
  neutral: 'bg-[var(--neutral-soft)] text-[var(--neutral)]',
  purple: 'bg-[var(--purple-soft)] text-[var(--purple)]',
};

interface StatusBadgeProps {
  variant?: StatusBadgeVariant;
  children: React.ReactNode;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ variant = 'neutral', children }) => {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${VARIANT_CLASS[variant]}`}>
      {children}
    </span>
  );
};
