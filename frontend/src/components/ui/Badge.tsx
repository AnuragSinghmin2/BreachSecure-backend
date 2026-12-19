import React from 'react';

export interface BadgeProps {
  variant?: 'success' | 'danger' | 'warning' | 'info' | 'primary' | 'muted';
  children: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  variant = 'primary',
  children,
  className = '',
}) => {
  let styles = 'bg-primary/10 text-accent-purple border-primary/30';
  if (variant === 'success') styles = 'bg-success/15 text-success border-success/30';
  if (variant === 'danger') styles = 'bg-danger/15 text-danger border-danger/30';
  if (variant === 'warning') styles = 'bg-warning/15 text-warning border-warning/30';
  if (variant === 'info') styles = 'bg-info/15 text-accent-cyan border-info/30';
  if (variant === 'muted') styles = 'bg-slate-800 text-muted border-slate-700';

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-mono font-bold border tracking-wide uppercase ${styles} ${className}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current mr-1.5 animate-pulse" />
      {children}
    </span>
  );
};
