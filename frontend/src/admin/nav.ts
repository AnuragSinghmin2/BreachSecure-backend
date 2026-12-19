import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  Building2,
  CreditCard,
  FileBarChart,
  Globe,
  HeartPulse,
  KeyRound,
  LayoutDashboard,
  Megaphone,
  Plug,
  Radar,
  ScanSearch,
  ScrollText,
  Settings,
  Shield,
  ShieldAlert,
  Skull,
  Ticket,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import type { SidebarCounts } from './api/types';

export type CountKey = keyof SidebarCounts;

export interface AdminNavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  badge?: 'new' | 'count';
  countKey?: CountKey;
  end?: boolean;
}

export interface AdminNavSection {
  id: string;
  title: string;
  items: AdminNavItem[];
}

export const ADMIN_NAV: AdminNavSection[] = [
  {
    id: 'manage',
    title: 'MANAGE',
    items: [
      { label: 'Overview', path: '/admin', icon: LayoutDashboard, end: true },
      { label: 'Users & Teams', path: '/admin/users', icon: Users, badge: 'count', countKey: 'totalUsers' },
      { label: 'Subscriptions', path: '/admin/subscriptions', icon: CreditCard },
      { label: 'Organizations', path: '/admin/organizations', icon: Building2 },
      { label: 'Roles & Permissions', path: '/admin/roles', icon: Shield },
      { label: 'API Access', path: '/admin/api-access', icon: KeyRound },
      { label: 'Audit Logs', path: '/admin/audit-logs', icon: ScrollText, badge: 'new', countKey: 'hasNewAuditLogs' },
      { label: 'Announcements', path: '/admin/announcements', icon: Megaphone },
    ],
  },
  {
    id: 'osint',
    title: 'OSINT',
    items: [
      { label: 'Dashboard', path: '/admin/osint', icon: Radar, end: true },
      { label: 'User Management', path: '/admin/osint/users', icon: Users, badge: 'count', countKey: 'openLewUsers' },
      {
        label: 'Verification Requests',
        path: '/admin/osint/verification-requests',
        icon: UserCheck,
        badge: 'count',
        countKey: 'pendingVerifications',
      },
      { label: 'OSINT Intelligence', path: '/admin/osint/intelligence', icon: Globe },
    ],
  },
  {
    id: 'monitor',
    title: 'MONITOR',
    items: [
      { label: 'Dashboard', path: '/admin/monitoring', icon: Activity, end: true },
      {
        label: 'Threats & Alerts',
        path: '/admin/monitoring/threats',
        icon: ShieldAlert,
        badge: 'count',
        countKey: 'openAlerts',
      },
      { label: 'Scans', path: '/admin/monitoring/scans', icon: ScanSearch },
      { label: 'Dark Web Monitoring', path: '/admin/monitoring/dark-web', icon: Skull },
      { label: 'Reports', path: '/admin/monitoring/reports', icon: FileBarChart },
    ],
  },
  {
    id: 'configure',
    title: 'CONFIGURE',
    items: [
      { label: 'Integrations', path: '/admin/integrations', icon: Plug },
      { label: 'Settings', path: '/admin/settings', icon: Settings },
      { label: 'Billing & Plans', path: '/admin/billing', icon: Wallet },
    ],
  },
  {
    id: 'system',
    title: 'SYSTEM',
    items: [
      { label: 'System Health', path: '/admin/system-health', icon: HeartPulse },
      { label: 'Support Tickets', path: '/admin/support', icon: Ticket, badge: 'count', countKey: 'openTickets' },
    ],
  },
];

export const ADMIN_CREATE_ACTIONS = [
  { label: 'Invite user', path: '/admin/users' },
  { label: 'Create organization', path: '/admin/organizations' },
  { label: 'New announcement', path: '/admin/announcements' },
];

export const HELP_PATH = '/admin/support';
export const NOTIFICATIONS_PATH = '/admin/monitoring/threats';
export const SETTINGS_PATH = '/admin/settings';
