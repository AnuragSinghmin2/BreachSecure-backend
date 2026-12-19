import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Menu,
  Bell,
  CircleHelp,
  Sparkles,
  LogOut,
  Sun,
  Moon,
  Search,
  ChevronDown,
  UserRound,
  Shield,
  Settings as SettingsIcon,
} from 'lucide-react';
import { useNavigate, Link } from 'react-router-dom';

interface TopNavProps {
  onToggleSidebar?: () => void;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({ onToggleSidebar, theme = 'dark', onToggleTheme }) => {
  const { user, subscription, logout } = useAuth();
  const navigate = useNavigate();
  const searchRef = useRef<HTMLInputElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);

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
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const query = searchQuery.trim();
    if (!query) return;
    if (query.includes('@')) {
      navigate(`/search/email?q=${encodeURIComponent(query)}`);
    } else {
      navigate(`/search/domain?q=${encodeURIComponent(query)}`);
    }
  };

  const handleLogout = async () => {
    setProfileOpen(false);
    await logout();
    navigate('/login');
  };

  const userName = user?.name || 'Security Analyst';
  const userEmail = user?.email || '';
  const planTag = (subscription?.planId as { name?: string } | undefined)?.name
    ? `${(subscription?.planId as { name?: string })?.name} Plan`
    : 'Free Plan';

  return (
    <header className="sticky top-0 z-30 flex h-[var(--topbar-h)] items-center gap-3 border-b border-[var(--line)] bg-[var(--bg)]/95 px-4 backdrop-blur lg:px-6 select-none">
      {/* Mobile Menu Button */}
      <button
        type="button"
        onClick={onToggleSidebar}
        className="admin-icon-btn md:hidden"
        aria-label="Toggle Navigation Menu"
      >
        <Menu className="h-4 w-4" />
      </button>

      {/* Global Search Bar */}
      <form onSubmit={handleSearchSubmit} className="relative min-w-0 flex-1 max-w-sm sm:max-w-md lg:max-w-xl">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted-soft)]" />
        <input
          ref={searchRef}
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search email, domain, or IP exposure..."
          aria-label="Quick threat search"
          className="h-9 sm:h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--panel)] pl-9 pr-14 text-xs sm:text-sm text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:border-[var(--active-border)] transition-colors"
        />
        <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md border border-[var(--line)] bg-[var(--panel-soft)] px-1.5 py-0.5 text-[10px] text-[var(--muted-soft)] font-mono">
          Ctrl+/
        </kbd>
      </form>

      {/* Right Top Actions */}
      <div className="flex items-center gap-2 sm:gap-2.5 ml-auto">
        {/* Upgrade Plan Button */}
        <button
          type="button"
          onClick={() => navigate('/upgrade')}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[var(--primary)] to-[var(--primary-2)] px-3 text-xs font-semibold text-white shadow-sm hover:brightness-110 transition-all shrink-0"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Upgrade Plan</span>
        </button>

        {/* Notifications Button */}
        <button
          type="button"
          onClick={() => navigate('/alerts')}
          className="admin-icon-btn relative"
          aria-label="Alerts & Notifications"
          title="Notifications"
        >
          <Bell className="h-4 w-4" />
          <span className="absolute top-1 right-1 w-2 h-2 bg-[var(--primary-2)] rounded-full ring-2 ring-[var(--panel)]" />
        </button>

        {/* Help Circle Button */}
        <button
          type="button"
          onClick={() => navigate('/resources')}
          className="admin-icon-btn"
          aria-label="Help & Documentation"
          title="Help & Documentation"
        >
          <CircleHelp className="h-4 w-4" />
        </button>

        {/* Theme Toggle Button */}
        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            className="admin-icon-btn"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        )}

        {/* User Profile Dropdown */}
        <div className="relative pl-2 border-l border-[var(--line)]" ref={profileRef}>
          <button
            type="button"
            className="flex items-center gap-2 rounded-xl px-1.5 py-1 hover:bg-[var(--panel-soft)] transition-colors border border-transparent hover:border-[var(--line)]"
            aria-haspopup="menu"
            aria-expanded={profileOpen}
            onClick={() => setProfileOpen((open) => !open)}
          >
            <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[var(--primary)] to-[var(--primary-2)] text-xs font-bold text-white shadow-sm">
              {userName.charAt(0).toUpperCase()}
            </span>
            <span className="hidden lg:flex flex-col items-start leading-tight">
              <span className="text-xs font-semibold text-[var(--text)]">{userName}</span>
              <span className="text-[10px] text-[var(--muted)] font-mono">{planTag}</span>
            </span>
            <ChevronDown className="hidden lg:block h-3.5 w-3.5 text-[var(--muted)]" />
          </button>

          {profileOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-52 rounded-xl border border-[var(--line)] bg-[var(--panel)] py-1.5 shadow-2xl z-50 text-xs animate-in fade-in slide-in-from-top-1 duration-150"
            >
              <div className="px-3 py-2 border-b border-[var(--line)] mb-1">
                <p className="font-semibold text-[var(--text)] truncate">{userName}</p>
                <p className="text-[11px] text-[var(--muted)] truncate">{userEmail}</p>
              </div>

              <Link
                role="menuitem"
                to="/settings"
                className="flex items-center gap-2 px-3 py-2 text-[var(--muted)] hover:bg-[var(--panel-soft)] hover:text-[var(--text)] transition-colors"
                onClick={() => setProfileOpen(false)}
              >
                <UserRound className="h-4 w-4" />
                <span>Account Profile</span>
              </Link>

              <Link
                role="menuitem"
                to="/watchlist"
                className="flex items-center gap-2 px-3 py-2 text-[var(--muted)] hover:bg-[var(--panel-soft)] hover:text-[var(--text)] transition-colors"
                onClick={() => setProfileOpen(false)}
              >
                <Shield className="h-4 w-4" />
                <span>Monitored Watchlist</span>
              </Link>

              <Link
                role="menuitem"
                to="/settings"
                className="flex items-center gap-2 px-3 py-2 text-[var(--muted)] hover:bg-[var(--panel-soft)] hover:text-[var(--text)] transition-colors"
                onClick={() => setProfileOpen(false)}
              >
                <SettingsIcon className="h-4 w-4" />
                <span>Security Settings</span>
              </Link>

              <div className="my-1 border-t border-[var(--line)]" />

              <button
                type="button"
                role="menuitem"
                className="flex w-full items-center gap-2 px-3 py-2 text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors"
                onClick={handleLogout}
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
