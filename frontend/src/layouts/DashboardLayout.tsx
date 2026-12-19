import React, { useCallback, useState } from 'react';
import { Outlet, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Sidebar } from '../components/Sidebar';
import { TopNav } from '../components/TopNav';
import { LoadingSpinner } from '../components/LoadingSpinner';
import '../admin/styles/tokens.css';

const THEME_KEY = 'breachradar.theme';
const ADMIN_THEME_KEY = 'breachradar.admin.theme';

export const DashboardLayout: React.FC = () => {
  const { user, isAuthenticated, isLoading } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const stored = localStorage.getItem(THEME_KEY) || localStorage.getItem(ADMIN_THEME_KEY);
    return stored === 'light' ? 'light' : 'dark';
  });

  const toggleTheme = useCallback(() => {
    setTheme((curr) => {
      const next = curr === 'dark' ? 'light' : 'dark';
      localStorage.setItem(THEME_KEY, next);
      localStorage.setItem(ADMIN_THEME_KEY, next);
      return next;
    });
  }, []);

  React.useEffect(() => {
    const onThemeSync = (e: Event) => {
      const detail = (e as CustomEvent<'dark' | 'light'>).detail;
      if (detail === 'dark' || detail === 'light') {
        localStorage.setItem(THEME_KEY, detail);
        localStorage.setItem(ADMIN_THEME_KEY, detail);
        setTheme(detail);
      }
    };
    window.addEventListener('breachradar-theme-change', onThemeSync);
    return () => window.removeEventListener('breachradar-theme-change', onThemeSync);
  }, []);

  if (isLoading) {
    return <LoadingSpinner fullScreen />;
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (user?.role === 'admin' || user?.role === 'super_admin') {
    return <Navigate to="/admin" replace />;
  }

  return (
    <div className="admin-shell flex min-h-screen" data-theme={theme}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0">
        <TopNav
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        <main className="flex-1 p-4 md:p-6 lg:p-6 overflow-y-auto w-full max-w-[1920px] mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
