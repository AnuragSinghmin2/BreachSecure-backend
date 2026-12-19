import React, { useEffect, useId, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';

export interface RowAction {
  id: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

interface RowActionsMenuProps {
  actions: RowAction[];
  label?: string;
}

export const RowActionsMenu: React.FC<RowActionsMenuProps> = ({ actions, label = 'Row actions' }) => {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setIndex((current) => (current + 1) % actions.length);
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setIndex((current) => (current - 1 + actions.length) % actions.length);
      }
      if (event.key === 'Enter' && actions[index] && !actions[index].disabled) {
        actions[index].onSelect();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, actions, index]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        className="admin-icon-btn h-8 w-8"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          className="absolute right-0 z-20 mt-1 w-40 rounded-xl border border-[var(--line)] bg-[var(--panel)] py-1 shadow-xl"
        >
          {actions.map((action, actionIndex) => (
            <button
              key={action.id}
              type="button"
              role="menuitem"
              disabled={action.disabled}
              className={`block w-full px-3 py-2 text-left text-sm ${
                action.danger ? 'text-[var(--danger)]' : 'text-[var(--muted)]'
              } hover:bg-[var(--panel-soft)] disabled:opacity-40 ${actionIndex === index ? 'bg-[var(--panel-soft)]' : ''}`}
              onClick={() => {
                if (action.disabled) return;
                action.onSelect();
                setOpen(false);
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};
