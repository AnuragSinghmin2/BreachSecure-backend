import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  CircleHelp,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ADMIN_CREATE_ACTIONS, HELP_PATH, NOTIFICATIONS_PATH, SETTINGS_PATH } from '../nav';

interface AdminTopbarProps {
  onOpenSidebar: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export const AdminTopbar: React.FC<AdminTopbarProps> = ({ onOpenSidebar, theme, onToggleTheme }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const createRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === '/') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (createRef.current && !createRef.current.contains(target)) setCreateOpen(false);
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const onSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    if (q) navigate(`/admin/users?q=${encodeURIComponent(q)}`);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const displayName = user?.name || 'Super Admin';
  const displayEmail = user?.email || '';

  return (
    <header className="sticky top-0 z-30 flex h-[var(--topbar-h)] items-center gap-3 border-b border-[var(--line)] bg-[var(--bg)]/95 px-4 backdrop-blur lg:px-6">
      <button type="button" className="admin-icon-btn lg:hidden" aria-label="Open sidebar" onClick={onOpenSidebar}>
        <Menu className="h-4 w-4" />
      </button>

      <form onSubmit={onSearchSubmit} className="relative min-w-0 flex-1 max-w-xl">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-soft)]" />
        <input
          ref={searchRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search admin…"
          aria-label="Global admin search"
          className="h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--panel)] pl-9 pr-16 text-sm text-[var(--text)] placeholder:text-[var(--muted-soft)]"
        />
        <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md border border-[var(--line)] px-1.5 py-0.5 text-[10px] text-[var(--muted-soft)]">
          Ctrl+/
        </kbd>
      </form>

      <div className="flex items-center gap-2">
        <div className="relative" ref={createRef}>
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={createOpen}
            onClick={() => setCreateOpen((open) => !open)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 text-sm font-semibold text-white"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Create New</span>
          </button>
          {createOpen ? (
            <div role="menu" className="absolute right-0 mt-2 w-52 rounded-xl border border-[var(--line)] bg-[var(--panel)] py-1 shadow-xl">
              {ADMIN_CREATE_ACTIONS.map((action) => (
                <Link
                  key={action.path}
                  role="menuitem"
                  to={action.path}
                  onClick={() => setCreateOpen(false)}
                  className="block px-3 py-2 text-sm text-[var(--muted)] hover:bg-[var(--panel-soft)] hover:text-[var(--text)]"
                >
                  {action.label}
                </Link>
              ))}
            </div>
          ) : null}
        </div>

        <Link to={NOTIFICATIONS_PATH} className="admin-icon-btn" aria-label="Notifications">
          <Bell className="h-4 w-4" />
        </Link>
        <Link to={HELP_PATH} className="admin-icon-btn" aria-label="Help">
          <CircleHelp className="h-4 w-4" />
        </Link>
        <Link to={SETTINGS_PATH} className="admin-icon-btn" aria-label="Settings">
          <Settings className="h-4 w-4" />
        </Link>
        <button
          type="button"
          className="admin-icon-btn"
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={onToggleTheme}
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        <div className="relative pl-2 border-l border-[var(--line)]" ref={profileRef}>
          <button
            type="button"
            className="flex items-center gap-2 rounded-xl px-1.5 py-1 hover:bg-[var(--panel-soft)]"
            aria-haspopup="menu"
            aria-expanded={profileOpen}
            onClick={() => setProfileOpen((open) => !open)}
          >
            <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[var(--primary)] to-[var(--primary-2)] text-xs font-bold">
              {displayName.charAt(0).toUpperCase()}
            </span>
            <span className="hidden lg:flex flex-col items-start leading-tight">
              <span className="text-xs font-semibold">{displayName}</span>
              <span className="text-[10px] text-[var(--muted)]">{displayEmail}</span>
            </span>
            <ChevronDown className="hidden lg:block h-3.5 w-3.5 text-[var(--muted)]" />
          </button>
          {profileOpen ? (
            <div role="menu" className="absolute right-0 mt-2 w-44 rounded-xl border border-[var(--line)] bg-[var(--panel)] py-1 shadow-xl">
              <Link
                role="menuitem"
                to="/settings"
                className="flex items-center gap-2 px-3 py-2 text-sm text-[var(--muted)] hover:bg-[var(--panel-soft)] hover:text-[var(--text)]"
                onClick={() => setProfileOpen(false)}
              >
                <UserRound className="h-4 w-4" />
                Profile
              </Link>
              <button
                type="button"
                role="menuitem"
                className="flex w-full items-center gap-2 px-3 py-2 text-sm text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                onClick={handleLogout}
              >
                <LogOut className="h-4 w-4" />
                Logout
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
};
