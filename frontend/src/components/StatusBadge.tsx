import React from 'react';

interface StatusBadgeProps {
  status: 'active' | 'suspended' | 'pending' | 'critical' | 'high' | 'medium' | 'low' | 'clean' | string;
  label?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, label }) => {
  const displayLabel = label || status;
  const lower = status.toLowerCase();

  let styles = 'bg-slate-800 text-muted border-slate-700';

  if (['active', 'clean'].includes(lower)) {
    styles = 'bg-success/15 text-success border-success/30';
  } else if (['critical'].includes(lower)) {
    styles = 'bg-danger/15 text-danger border-danger/30';
  } else if (['high', 'suspended'].includes(lower)) {
    styles = 'bg-orange-500/15 text-orange-400 border-orange-500/30';
  } else if (['medium', 'pending'].includes(lower)) {
    styles = 'bg-warning/15 text-warning border-warning/30';
  } else if (['low'].includes(lower)) {
    styles = 'bg-info/15 text-accent-cyan border-info/30';
  }

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold border tracking-wider ${styles}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current mr-1.5 animate-pulse" />
      {displayLabel.toUpperCase()}
    </span>
  );
};
