import React, { useMemo, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { ChevronDown, LifeBuoy, X } from 'lucide-react';
import { ADMIN_NAV, HELP_PATH } from '../nav';
import type { SidebarCounts } from '../api/types';

interface AdminSidebarProps {
  open: boolean;
  onClose: () => void;
  counts: SidebarCounts;
}

const SECTION_STORAGE_KEY = 'breachradar.admin.sidebar.sections';

function loadOpenSections(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(SECTION_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as Record<string, boolean>;
  } catch {
    /* ignore */
  }
  return Object.fromEntries(ADMIN_NAV.map((section) => [section.id, true]));
}

export const AdminSidebar: React.FC<AdminSidebarProps> = ({ open, onClose, counts }) => {
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(loadOpenSections);

  const toggleSection = (id: string) => {
    setOpenSections((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      localStorage.setItem(SECTION_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const badgeFor = useMemo(
    () => (countKey?: keyof SidebarCounts, kind?: 'new' | 'count') => {
      if (kind === 'new') {
        if (countKey) return counts[countKey] ? 'New' : null;
        return null;
      }
      if (kind === 'count' && countKey) {
        const value = counts[countKey];
        return typeof value === 'number' && value > 0 ? String(value) : null;
      }
      return null;
    },
    [counts]
  );

  return (
    <>
      {open ? (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          aria-label="Close sidebar overlay"
          onClick={onClose}
        />
      ) : null}

      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 flex w-[var(--sidebar-w)] flex-col border-r border-[var(--line)] bg-[var(--panel)] transition-transform duration-200 ${
          open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex h-[var(--topbar-h)] items-center justify-between border-b border-[var(--line)] px-5">
          <NavLink to="/admin" onClick={onClose} className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-[var(--primary)] to-[var(--primary-2)] text-white font-bold">
              B
            </span>
            <span className="font-extrabold tracking-tight">
              Breach<span className="text-[var(--primary-2)]">Radar</span>
            </span>
          </NavLink>
          <button type="button" className="admin-icon-btn lg:hidden" aria-label="Close sidebar" onClick={onClose}>
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-3" aria-label="Admin">
          {ADMIN_NAV.map((section) => {
            const expanded = openSections[section.id] !== false;
            return (
              <div key={section.id}>
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  className="flex w-full items-center justify-between px-2 py-1.5 text-[10px] font-bold tracking-[0.14em] text-[var(--muted-soft)]"
                  aria-expanded={expanded}
                >
                  {section.title}
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? '' : '-rotate-90'}`} />
                </button>
                {expanded ? (
                  <div className="space-y-0.5">
                    {section.items.map((item) => {
                      const Icon = item.icon;
                      const badge = badgeFor(item.countKey, item.badge);
                      return (
                        <NavLink
                          key={item.path}
                          to={item.path}
                          end={item.end ?? false}
                          onClick={onClose}
                          className={({ isActive }) =>
                            `flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[13px] font-medium transition-colors ${
                              isActive
                                ? 'bg-[var(--active)] text-[var(--text)] border border-[var(--active-border)]'
                                : 'text-[var(--muted)] border border-transparent hover:bg-[var(--panel-soft)] hover:text-[var(--text)]'
                            }`
                          }
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Icon className="h-4 w-4 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {badge ? (
                            <span className="rounded-full bg-[var(--primary)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--primary-2)]">
                              {badge}
                            </span>
                          ) : null}
                        </NavLink>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--line)]">
          <NavLink
            to={HELP_PATH}
            onClick={onClose}
            className="flex items-start gap-3 rounded-2xl border border-[var(--line)] bg-[var(--panel-soft)] p-3 hover:border-[var(--active-border)]"
          >
            <LifeBuoy className="mt-0.5 h-4 w-4 text-[var(--primary-2)]" />
            <span>
              <span className="block text-sm font-semibold">Need Help?</span>
              <span className="block text-xs text-[var(--muted)]">Contact Support</span>
            </span>
          </NavLink>
        </div>
      </aside>
    </>
  );
};
