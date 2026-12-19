import React, { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { alertService } from '../services/alertService';
import { monitoringService } from '../services/monitoringService';
import {
  LayoutDashboard,
  MailSearch,
  Globe,
  Activity,
  Database,
  ShieldCheck,
  Radar,
  Flame,
  FileText,
  Bell,
  Eye,
  Code,
  Settings,
  ShieldAlert,
  Users,
  X,
  Sparkles,
  LifeBuoy,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const { subscription, user } = useAuth();
  const planName = (subscription?.planId as { name?: string } | undefined)?.name || 'Free';
  const isSuperAdmin = user?.role === 'super_admin';

  const [unreadAlerts, setUnreadAlerts] = useState<number>(0);
  const [activeTargets, setActiveTargets] = useState<number>(0);

  useEffect(() => {
    let isMounted = true;
    const fetchBadgeCounts = async () => {
      try {
        const [alertsCount, overview] = await Promise.all([
          alertService.getUnreadCount(),
          monitoringService.getOverview(),
        ]);
        if (isMounted) {
          setUnreadAlerts(alertsCount);
          setActiveTargets(overview.activeTargets || 0);
        }
      } catch {
        // Silently keep default 0 on network error
      }
    };

    fetchBadgeCounts();
    const interval = setInterval(fetchBadgeCounts, 30000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  const navItems = [
    { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
    { label: 'Email Search', path: '/search/email', icon: MailSearch },
    { label: 'Domain Search', path: '/search/domain', icon: Globe },
    {
      label: 'Monitoring',
      path: '/monitoring',
      icon: Activity,
      badge: activeTargets > 0 ? String(activeTargets) : undefined,
      badgeType: 'purple',
    },
    { label: 'Data Breaches', path: '/breaches', icon: Database },
    { label: 'Password Checker', path: '/password-checker', icon: ShieldCheck },
    {
      label: 'OSINT Intelligence',
      path: '/osint',
      icon: Radar,
      badge: 'UNRESTRICTED',
      badgeType: 'glowing',
      highlighted: true,
    },
    { label: 'Leak and Exposure Intelligence', path: '/dark-web', icon: Flame },
    { label: 'My Reports', path: '/reports', icon: FileText },
    {
      label: 'Alerts',
      path: '/alerts',
      icon: Bell,
      badge: unreadAlerts > 0 ? String(unreadAlerts) : undefined,
      badgeType: 'purple',
    },
    { label: 'Watchlist', path: '/watchlist', icon: Eye },
    { label: 'API Access', path: '/api-access', icon: Code },
    { label: 'Settings', path: '/settings', icon: Settings },
    { label: 'Admin Panel', path: '/admin', icon: ShieldAlert, badge: 'ADMIN', badgeType: 'purple' },
    { label: 'User Management', path: '/admin/users', icon: Users, badge: undefined, badgeType: undefined },
  ];

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          aria-label="Close sidebar overlay"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed md:sticky top-0 left-0 z-50 flex h-screen w-[var(--sidebar-w)] flex-col border-r border-[var(--line)] bg-[var(--panel)] transition-transform duration-200 select-none ${
          isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-[var(--topbar-h)] items-center justify-between border-b border-[var(--line)] px-5 shrink-0">
          <NavLink to="/dashboard" onClick={onClose} className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-[var(--primary)] to-[var(--primary-2)] text-white shadow-sm font-bold">
              <svg viewBox="0 0 32 32" className="w-4 h-4 fill-white">
                <path d="M16 2.5 27 7v8.8c0 6.8-4.5 11.3-11 13.7C9.5 27.1 5 22.6 5 15.8V7l11-4.5Z" />
                <path
                  d="m11 15.2 3.2 3.4L21.5 10"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="stroke-[var(--primary)] dark:stroke-[#020812]"
                />
              </svg>
            </span>
            <span className="font-extrabold tracking-tight text-base text-[var(--text)]">
              Breach<span className="text-[var(--primary-2)]">Radar</span>
            </span>
          </NavLink>
          {onClose && (
            <button
              type="button"
              className="admin-icon-btn md:hidden"
              aria-label="Close sidebar"
              onClick={onClose}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Navigation List */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1 scrollbar-thin" aria-label="User navigation">
          {navItems
            .filter((item) => isSuperAdmin || !item.path.startsWith('/admin'))
            .map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={onClose}
                  end={item.path === '/settings' || item.path === '/dashboard'}
                  className={({ isActive }) =>
                    `flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-colors ${
                      item.highlighted
                        ? isActive
                          ? 'bg-gradient-to-r from-purple-900/40 to-indigo-900/40 text-[var(--text)] border border-[var(--active-border)] shadow-sm font-semibold'
                          : 'bg-purple-950/20 text-purple-300 border border-purple-500/25 hover:bg-purple-950/40 hover:text-white'
                        : isActive
                        ? 'bg-[var(--active)] text-[var(--text)] border border-[var(--active-border)] shadow-sm font-semibold'
                        : 'text-[var(--muted)] border border-transparent hover:bg-[var(--panel-soft)] hover:text-[var(--text)]'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 transition-colors ${
                            isActive || item.highlighted ? 'text-[var(--primary-2)]' : 'text-[var(--muted-soft)]'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </div>

                      {item.badge && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                            item.badgeType === 'glowing'
                              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 px-2 text-white shadow-[0_0_8px_rgba(168,85,247,0.4)] tracking-wider text-[9px]'
                              : 'bg-[var(--primary)]/15 border border-[var(--primary)]/25 text-[var(--primary-2)] font-mono'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              );
            })}
        </nav>

        {/* Bottom Plan & Help Card */}
        <div className="p-3 border-t border-[var(--line)] bg-[var(--panel)] shrink-0 space-y-2">
          {/* Current Plan Card */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel-soft)] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted-soft)]">
                Current Plan
              </span>
              <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[9px] font-semibold px-1.5 py-0.2 rounded-full">
                Active
              </span>
            </div>
            <div className="text-sm font-bold text-[var(--text)] tracking-tight">
              {planName} Plan
            </div>
            <NavLink
              to="/upgrade"
              onClick={onClose}
              className="w-full py-1.5 px-3 rounded-xl text-xs font-semibold bg-[var(--primary)] text-white hover:brightness-110 transition-all flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Upgrade Plan</span>
            </NavLink>
          </div>

          {/* Need Help Link matching Admin Sidebar */}
          <NavLink
            to="/resources"
            onClick={onClose}
            className="flex items-center gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2 text-xs font-medium text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--active-border)] transition-colors"
          >
            <LifeBuoy className="h-3.5 w-3.5 text-[var(--primary-2)] shrink-0" />
            <div className="flex-1 min-w-0">
              <span className="block text-[11px] font-semibold text-[var(--text)] leading-tight">Need Help?</span>
              <span className="block text-[10px] text-[var(--muted)] leading-tight">Support & Guides</span>
            </div>
          </NavLink>
        </div>
      </aside>
    </>
  );
};
