import React from 'react';

export interface TabItem {
  id: string;
  label: string;
  count?: number;
}

interface TabsProps {
  items: TabItem[];
  value: string;
  onChange: (id: string) => void;
}

export const Tabs: React.FC<TabsProps> = ({ items, value, onChange }) => {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-[var(--line)]">
      {items.map((item) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(item.id)}
            className={`whitespace-nowrap px-3 py-2.5 text-sm font-semibold border-b-2 ${
              selected
                ? 'border-[var(--primary)] text-[var(--text)]'
                : 'border-transparent text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {item.label}
            {typeof item.count === 'number' ? (
              <span className="ml-2 rounded-full bg-[var(--panel-soft)] px-1.5 py-0.5 text-[10px]">{item.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
};
