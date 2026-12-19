import React, { useCallback, useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { AdminSidebar } from './AdminSidebar';
import { AdminTopbar } from './AdminTopbar';
import { fetchSidebarCounts } from '../api/adminClient';
import type { SidebarCounts } from '../api/types';
import '../styles/tokens.css';

const THEME_KEY = 'breachradar.admin.theme';
const EMPTY_COUNTS: SidebarCounts = {
  pendingVerifications: 0,
  openLewUsers: 0,
  openAlerts: 0,
  openTickets: 0,
  hasNewAuditLogs: false,
};

export const AdminLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const stored = localStorage.getItem(THEME_KEY);
    return stored === 'light' ? 'light' : 'dark';
  });
  const [counts, setCounts] = useState<SidebarCounts>(EMPTY_COUNTS);

  useEffect(() => {
    let cancelled = false;
    fetchSidebarCounts()
      .then((next) => {
        if (!cancelled) setCounts(next);
      })
      .catch(() => {
        if (!cancelled) setCounts(EMPTY_COUNTS);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((current) => {
      const next = current === 'dark' ? 'light' : 'dark';
      localStorage.setItem(THEME_KEY, next);
      return next;
    });
  }, []);

  return (
    <div className="admin-shell flex min-h-screen" data-theme={theme}>
      <AdminSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} counts={counts} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AdminTopbar
          onOpenSidebar={() => setSidebarOpen(true)}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
