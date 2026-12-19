import React from 'react';

export const AdminRouteFallback: React.FC = () => {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <div className="h-8 w-64 rounded-lg bg-[var(--panel-soft)] animate-pulse" />
      <div className="h-4 w-96 max-w-full rounded-lg bg-[var(--panel-soft)] animate-pulse" />
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 pt-2">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="h-28 rounded-2xl bg-[var(--panel)] border border-[var(--line)] animate-pulse" />
        ))}
      </div>
    </div>
  );
};
