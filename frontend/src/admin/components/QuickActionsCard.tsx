import React from 'react';
import type { LucideIcon } from 'lucide-react';

export interface QuickAction {
  id: string;
  label: string;
  icon: LucideIcon;
  onClick: () => void;
}

interface QuickActionsCardProps {
  title?: string;
  actions: QuickAction[];
}

export const QuickActionsCard: React.FC<QuickActionsCardProps> = ({ title = 'Quick Actions', actions }) => {
  return (
    <section className="admin-card p-4">
      <h3 className="mb-3 text-sm font-bold">{title}</h3>
      <div className="space-y-1.5">
        {actions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.id}
              type="button"
              onClick={action.onClick}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-[var(--muted)] hover:bg-[var(--panel-soft)] hover:text-[var(--text)]"
            >
              <Icon className="h-4 w-4 text-[var(--primary-2)]" />
              {action.label}
            </button>
          );
        })}
      </div>
    </section>
  );
};
