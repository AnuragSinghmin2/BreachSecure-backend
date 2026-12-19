import React from 'react';
import { Inbox } from 'lucide-react';

interface EmptyStateProps {
  title?: string;
  message?: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title = 'Nothing to show',
  message = 'There is no data for this view yet.',
  action,
}) => {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <Inbox className="h-8 w-8 text-[var(--muted-soft)]" />
      <h3 className="mt-3 text-sm font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-[var(--muted)]">{message}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
};
