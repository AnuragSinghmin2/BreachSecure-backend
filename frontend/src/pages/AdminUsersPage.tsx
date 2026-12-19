import React, { useState, useMemo } from 'react';
import {
  Users,
  Search,
  Filter,
  MoreVertical,
  UserCheck,
  UserX,
  ShieldAlert,
  Shield,
  Mail,
  Trash2,
  ChevronDown,
  ChevronUp,
  Download,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Crown,
  Star,
  Zap,
  Building,
  Calendar,
  Eye,
  XCircle,
  UserCog,
} from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { StatCard } from '../components/StatCard';

// ─── Types ───────────────────────────────────────────────────────────────────

type PlanTier = 'Free' | 'Starter' | 'Professional' | 'Enterprise';
type UserStatus = 'active' | 'suspended' | 'pending';
type UserRole = 'user' | 'admin' | 'superadmin';
type SortKey = 'name' | 'email' | 'plan' | 'status' | 'joined' | 'lastActive';
type SortDir = 'asc' | 'desc';

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  plan: PlanTier;
  status: UserStatus;
  emailVerified: boolean;
  orgName: string;
  joined: string;
  lastActive: string;
  assetsMonitored: number;
  alertsTriggered: number;
  apiCalls: number;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const MOCK_USERS: AdminUser[] = [
  {
    id: 'usr_01',
    name: 'Arjun Mehta',
    email: 'arjun.mehta@techcorp.io',
    role: 'admin',
    plan: 'Enterprise',
    status: 'active',
    emailVerified: true,
    orgName: 'TechCorp Security',
    joined: '2025-01-12',
    lastActive: '2 min ago',
    assetsMonitored: 214,
    alertsTriggered: 38,
    apiCalls: 14820,
  },
  {
    id: 'usr_02',
    name: 'Priya Sharma',
    email: 'priya@finvault.com',
    role: 'user',
    plan: 'Professional',
    status: 'active',
    emailVerified: true,
    orgName: 'FinVault Inc.',
    joined: '2025-03-08',
    lastActive: '1 hr ago',
    assetsMonitored: 87,
    alertsTriggered: 12,
    apiCalls: 5430,
  },
  {
    id: 'usr_03',
    name: 'David Okonkwo',
    email: 'david@cyberlock.ng',
    role: 'user',
    plan: 'Starter',
    status: 'active',
    emailVerified: true,
    orgName: 'CyberLock NG',
    joined: '2025-05-20',
    lastActive: '3 hr ago',
    assetsMonitored: 32,
    alertsTriggered: 5,
    apiCalls: 1204,
  },
  {
    id: 'usr_04',
    name: 'Sofia Kovacs',
    email: 'sofia.k@solodev.eu',
    role: 'user',
    plan: 'Free',
    status: 'pending',
    emailVerified: false,
    orgName: '—',
    joined: '2025-10-01',
    lastActive: '12 hr ago',
    assetsMonitored: 3,
    alertsTriggered: 0,
    apiCalls: 45,
  },
  {
    id: 'usr_05',
    name: 'Marcus Brennan',
    email: 'mbrennan@ironwall.io',
    role: 'user',
    plan: 'Professional',
    status: 'suspended',
    emailVerified: true,
    orgName: 'IronWall IO',
    joined: '2025-02-14',
    lastActive: '5 days ago',
    assetsMonitored: 61,
    alertsTriggered: 9,
    apiCalls: 3800,
  },
  {
    id: 'usr_06',
    name: 'Lena Fischer',
    email: 'lena@nebula-sec.de',
    role: 'user',
    plan: 'Enterprise',
    status: 'active',
    emailVerified: true,
    orgName: 'Nebula Security GmbH',
    joined: '2024-11-30',
    lastActive: '30 min ago',
    assetsMonitored: 178,
    alertsTriggered: 27,
    apiCalls: 9200,
  },
  {
    id: 'usr_07',
    name: 'Ravi Subramaniam',
    email: 'ravi@cloudguardian.in',
    role: 'user',
    plan: 'Starter',
    status: 'active',
    emailVerified: true,
    orgName: 'CloudGuardian',
    joined: '2025-07-19',
    lastActive: '6 hr ago',
    assetsMonitored: 18,
    alertsTriggered: 2,
    apiCalls: 620,
  },
  {
    id: 'usr_08',
    name: 'Amaka Eze',
    email: 'amaka@datashield.co',
    role: 'user',
    plan: 'Free',
    status: 'active',
    emailVerified: false,
    orgName: '—',
    joined: '2025-09-11',
    lastActive: '2 days ago',
    assetsMonitored: 5,
    alertsTriggered: 1,
    apiCalls: 110,
  },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

const PLAN_CONFIG: Record<PlanTier, { icon: React.ElementType; color: string; bg: string }> = {
  Free: { icon: Star, color: 'text-slate-400', bg: 'bg-slate-700/40 border-slate-600/40' },
  Starter: { icon: Zap, color: 'text-sky-400', bg: 'bg-sky-900/30 border-sky-500/30' },
  Professional: { icon: Crown, color: 'text-purple-400', bg: 'bg-purple-900/30 border-purple-500/30' },
  Enterprise: { icon: Shield, color: 'text-amber-400', bg: 'bg-amber-900/20 border-amber-500/30' },
};

const ROLE_CONFIG: Record<UserRole, { label: string; color: string }> = {
  user: { label: 'User', color: 'text-slate-400' },
  admin: { label: 'Admin', color: 'text-purple-400' },
  superadmin: { label: 'Super Admin', color: 'text-amber-400' },
};

function PlanBadge({ plan }: { plan: PlanTier }) {
  const cfg = PLAN_CONFIG[plan];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${cfg.bg} ${cfg.color}`}
    >
      <Icon className="w-2.5 h-2.5" />
      {plan.toUpperCase()}
    </span>
  );
}

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) return <ChevronDown className="w-3 h-3 text-slate-600" />;
  return dir === 'asc' ? (
    <ChevronUp className="w-3 h-3 text-purple-400" />
  ) : (
    <ChevronDown className="w-3 h-3 text-purple-400" />
  );
}

// ─── Action Menu ──────────────────────────────────────────────────────────────

interface ActionMenuProps {
  user: AdminUser;
  onAction: (action: string, userId: string) => void;
}

function ActionMenu({ user, onAction }: ActionMenuProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((p) => !p)}
        className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-8 z-20 w-48 bg-[#0b1026] border border-purple-500/25 rounded-xl shadow-2xl overflow-hidden">
            <div className="py-1">
              <button
                onClick={() => { onAction('view', user.id); setOpen(false); }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs text-slate-300 hover:bg-purple-600/15 hover:text-white transition-colors"
              >
                <Eye className="w-3.5 h-3.5 text-purple-400" />
                View Profile
              </button>
              <button
                onClick={() => { onAction('impersonate', user.id); setOpen(false); }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs text-slate-300 hover:bg-purple-600/15 hover:text-white transition-colors"
              >
                <UserCog className="w-3.5 h-3.5 text-sky-400" />
                Impersonate
              </button>
              <button
                onClick={() => { onAction('email', user.id); setOpen(false); }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs text-slate-300 hover:bg-purple-600/15 hover:text-white transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                Send Email
              </button>

              <div className="my-1 border-t border-white/5" />

              {user.status === 'active' ? (
                <button
                  onClick={() => { onAction('suspend', user.id); setOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs text-orange-400 hover:bg-orange-600/10 hover:text-orange-300 transition-colors"
                >
                  <UserX className="w-3.5 h-3.5" />
                  Suspend User
                </button>
              ) : (
                <button
                  onClick={() => { onAction('activate', user.id); setOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs text-green-400 hover:bg-green-600/10 hover:text-green-300 transition-colors"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Activate User
                </button>
              )}

              {user.role !== 'admin' ? (
                <button
                  onClick={() => { onAction('makeAdmin', user.id); setOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs text-purple-400 hover:bg-purple-600/10 transition-colors"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Make Admin
                </button>
              ) : (
                <button
                  onClick={() => { onAction('removeAdmin', user.id); setOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs text-slate-400 hover:bg-white/5 transition-colors"
                >
                  <Shield className="w-3.5 h-3.5" />
                  Remove Admin
                </button>
              )}

              <div className="my-1 border-t border-white/5" />

              <button
                onClick={() => { onAction('delete', user.id); setOpen(false); }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs text-red-400 hover:bg-red-600/10 hover:text-red-300 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete User
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Confirm Modal ────────────────────────────────────────────────────────────

interface ConfirmModalProps {
  action: string;
  userName: string;
  onConfirm: () => void;
  onCancel: () => void;
}

function ConfirmModal({ action, userName, onConfirm, onCancel }: ConfirmModalProps) {
  const isDangerous = action === 'delete' || action === 'suspend';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-[#0b1026] border border-purple-500/25 rounded-2xl p-6 w-full max-w-md shadow-2xl">
        <div className="flex items-center gap-3 mb-4">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${isDangerous ? 'bg-red-500/15 border border-red-500/30' : 'bg-purple-600/15 border border-purple-500/30'}`}>
            <AlertTriangle className={`w-5 h-5 ${isDangerous ? 'text-red-400' : 'text-purple-400'}`} />
          </div>
          <div>
            <h3 className="text-white font-bold capitalize">{action} User</h3>
            <p className="text-slate-400 text-xs">This action requires confirmation</p>
          </div>
        </div>
        <p className="text-slate-300 text-sm mb-6">
          Are you sure you want to{' '}
          <span className={`font-bold ${isDangerous ? 'text-red-400' : 'text-purple-400'}`}>{action}</span>{' '}
          <span className="text-white font-semibold">{userName}</span>? This action will be logged
          in the system audit trail.
        </p>
        <div className="flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 py-2.5 rounded-xl text-xs font-semibold border border-white/10 text-slate-400 hover:text-white hover:bg-white/5 transition-all"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all ${
              isDangerous
                ? 'bg-red-600/80 hover:bg-red-600 text-white border border-red-500/50'
                : 'bg-purple-600/80 hover:bg-purple-600 text-white border border-purple-500/50'
            }`}
          >
            Confirm {action.charAt(0).toUpperCase() + action.slice(1)}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Toast ────────────────────────────────────────────────────────────────────

interface ToastMsg {
  id: number;
  text: string;
  type: 'success' | 'error' | 'info';
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export const AdminUsersPage: React.FC = () => {
  const [users, setUsers] = useState<AdminUser[]>(MOCK_USERS);
  const [search, setSearch] = useState('');
  const [filterPlan, setFilterPlan] = useState<PlanTier | 'All'>('All');
  const [filterStatus, setFilterStatus] = useState<UserStatus | 'All'>('All');
  const [filterRole, setFilterRole] = useState<UserRole | 'All'>('All');
  const [sortKey, setSortKey] = useState<SortKey>('joined');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pendingAction, setPendingAction] = useState<{ action: string; userId: string } | null>(null);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // ── Stats ──────────────────────────────────────────────────────────────────
  const stats = useMemo(() => ({
    total: users.length,
    active: users.filter((u) => u.status === 'active').length,
    suspended: users.filter((u) => u.status === 'suspended').length,
    pending: users.filter((u) => u.status === 'pending').length,
    unverified: users.filter((u) => !u.emailVerified).length,
    enterprise: users.filter((u) => u.plan === 'Enterprise').length,
  }), [users]);

  // ── Filter + Sort ──────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    let list = [...users];
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (u) =>
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.orgName.toLowerCase().includes(q),
      );
    }
    if (filterPlan !== 'All') list = list.filter((u) => u.plan === filterPlan);
    if (filterStatus !== 'All') list = list.filter((u) => u.status === filterStatus);
    if (filterRole !== 'All') list = list.filter((u) => u.role === filterRole);

    list.sort((a, b) => {
      let av: string | number = '';
      let bv: string | number = '';
      switch (sortKey) {
        case 'name': av = a.name; bv = b.name; break;
        case 'email': av = a.email; bv = b.email; break;
        case 'plan': av = a.plan; bv = b.plan; break;
        case 'status': av = a.status; bv = b.status; break;
        case 'joined': av = a.joined; bv = b.joined; break;
        case 'lastActive': av = a.lastActive; bv = b.lastActive; break;
      }
      const cmp = av < bv ? -1 : av > bv ? 1 : 0;
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [users, search, filterPlan, filterStatus, filterRole, sortKey, sortDir]);

  // ── Helpers ────────────────────────────────────────────────────────────────
  const addToast = (text: string, type: ToastMsg['type'] = 'success') => {
    const id = Date.now();
    setToasts((p) => [...p, { id, text, type }]);
    setTimeout(() => setToasts((p) => p.filter((t) => t.id !== id)), 3500);
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((u) => u.id)));
    }
  };

  const handleAction = (action: string, userId: string) => {
    if (['suspend', 'delete', 'activate', 'makeAdmin', 'removeAdmin'].includes(action)) {
      setPendingAction({ action, userId });
    } else if (action === 'view') {
      addToast(`Opening profile for user ${userId}`, 'info');
    } else if (action === 'impersonate') {
      addToast('Impersonation session would open in production', 'info');
    } else if (action === 'email') {
      addToast('Email composer would open in production', 'info');
    }
  };

  const executeAction = () => {
    if (!pendingAction) return;
    const { action, userId } = pendingAction;

    setUsers((prev) =>
      prev.map((u) => {
        if (u.id !== userId) return u;
        switch (action) {
          case 'suspend': return { ...u, status: 'suspended' as UserStatus };
          case 'activate': return { ...u, status: 'active' as UserStatus };
          case 'makeAdmin': return { ...u, role: 'admin' as UserRole };
          case 'removeAdmin': return { ...u, role: 'user' as UserRole };
          default: return u;
        }
      }).filter((u) => !(action === 'delete' && u.id === userId)),
    );

    const target = users.find((u) => u.id === userId);
    const msgs: Record<string, string> = {
      suspend: `${target?.name} has been suspended`,
      activate: `${target?.name} has been activated`,
      makeAdmin: `${target?.name} is now an admin`,
      removeAdmin: `Admin role removed from ${target?.name}`,
      delete: `${target?.name} has been deleted`,
    };
    addToast(msgs[action] || 'Action completed', action === 'delete' ? 'error' : 'success');
    setPendingAction(null);
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      setIsRefreshing(false);
      addToast('User list refreshed', 'info');
    }, 1000);
  };

  const handleBulkSuspend = () => {
    setUsers((prev) =>
      prev.map((u) => (selectedIds.has(u.id) ? { ...u, status: 'suspended' as UserStatus } : u)),
    );
    addToast(`${selectedIds.size} users suspended`, 'success');
    setSelectedIds(new Set());
  };

  const pendingUser = pendingAction ? users.find((u) => u.id === pendingAction.userId) : null;

  // ── Column Header ──────────────────────────────────────────────────────────
  const ColHeader = ({ label, k }: { label: string; k: SortKey }) => (
    <button
      onClick={() => toggleSort(k)}
      className="flex items-center gap-1 text-[11px] font-mono font-semibold text-slate-500 hover:text-purple-300 uppercase tracking-wider transition-colors"
    >
      {label}
      <SortIcon active={sortKey === k} dir={sortDir} />
    </button>
  );

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 min-h-full">
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-7 h-7 rounded-lg bg-purple-600/20 border border-purple-500/30 flex items-center justify-center">
              <Users className="w-4 h-4 text-purple-400" />
            </div>
            <span className="text-[11px] font-mono text-purple-400 uppercase tracking-widest">
              Admin / Users
            </span>
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">
            User Management
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Manage accounts, roles, plans, and access across all tenants.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleRefresh}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border border-white/10 text-slate-400 hover:text-white hover:bg-white/5 transition-all ${isRefreshing ? 'opacity-60' : ''}`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border border-white/10 text-slate-400 hover:text-white hover:bg-white/5 transition-all">
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* ── Stat Cards ── */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <StatCard
          title="Total Users"
          value={stats.total}
          icon={Users}
          subtitle="All registered accounts"
        />
        <StatCard
          title="Active"
          value={stats.active}
          icon={CheckCircle2}
          trend={{ value: '+4 this week', isPositive: true }}
        />
        <StatCard
          title="Suspended"
          value={stats.suspended}
          icon={XCircle}
          subtitle="Access blocked"
        />
        <StatCard
          title="Pending"
          value={stats.pending}
          icon={Clock}
          subtitle="Awaiting verification"
        />
        <StatCard
          title="Unverified"
          value={stats.unverified}
          icon={Mail}
          badgeText="Needs Action"
        />
        <StatCard
          title="Enterprise"
          value={stats.enterprise}
          icon={Building}
          trend={{ value: '+1 this month', isPositive: true }}
        />
      </div>

      {/* ── Filters Row ── */}
      <div className="panel-card p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          {/* Search */}
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
            <input
              type="text"
              placeholder="Search by name, email or org…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#030612] border border-purple-500/20 text-white text-sm placeholder:text-slate-600 focus:outline-none focus:border-purple-500/60 focus:ring-1 focus:ring-purple-500/30 transition-all"
            />
          </div>

          {/* Plan Filter */}
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <select
              value={filterPlan}
              onChange={(e) => setFilterPlan(e.target.value as PlanTier | 'All')}
              className="px-3 py-2.5 rounded-xl bg-[#030612] border border-purple-500/20 text-slate-300 text-xs focus:outline-none focus:border-purple-500/50 transition-all cursor-pointer"
            >
              <option value="All">All Plans</option>
              <option value="Free">Free</option>
              <option value="Starter">Starter</option>
              <option value="Professional">Professional</option>
              <option value="Enterprise">Enterprise</option>
            </select>
          </div>

          {/* Status Filter */}
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as UserStatus | 'All')}
            className="px-3 py-2.5 rounded-xl bg-[#030612] border border-purple-500/20 text-slate-300 text-xs focus:outline-none focus:border-purple-500/50 transition-all cursor-pointer"
          >
            <option value="All">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="pending">Pending</option>
          </select>

          {/* Role Filter */}
          <select
            value={filterRole}
            onChange={(e) => setFilterRole(e.target.value as UserRole | 'All')}
            className="px-3 py-2.5 rounded-xl bg-[#030612] border border-purple-500/20 text-slate-300 text-xs focus:outline-none focus:border-purple-500/50 transition-all cursor-pointer"
          >
            <option value="All">All Roles</option>
            <option value="user">User</option>
            <option value="admin">Admin</option>
            <option value="superadmin">Super Admin</option>
          </select>
        </div>

        {/* Bulk Actions */}
        {selectedIds.size > 0 && (
          <div className="mt-3 flex items-center gap-3 pt-3 border-t border-white/5">
            <span className="text-xs text-purple-300 font-semibold">
              {selectedIds.size} selected
            </span>
            <button
              onClick={handleBulkSuspend}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-orange-600/20 border border-orange-500/30 text-orange-400 hover:bg-orange-600/30 transition-all"
            >
              <UserX className="w-3 h-3" />
              Bulk Suspend
            </button>
            <button
              onClick={() => setSelectedIds(new Set())}
              className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
            >
              Clear selection
            </button>
          </div>
        )}
      </div>

      {/* ── Table ── */}
      <div className="panel-card overflow-hidden">
        {/* Result count */}
        <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between">
          <span className="text-xs text-slate-500 font-mono">
            {filtered.length} of {users.length} users
          </span>
          {(search || filterPlan !== 'All' || filterStatus !== 'All' || filterRole !== 'All') && (
            <button
              onClick={() => { setSearch(''); setFilterPlan('All'); setFilterStatus('All'); setFilterRole('All'); }}
              className="text-xs text-purple-400 hover:text-purple-300 font-semibold transition-colors"
            >
              Clear filters
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {/* Checkbox */}
                <th className="px-4 py-3 w-10">
                  <input
                    type="checkbox"
                    checked={selectedIds.size === filtered.length && filtered.length > 0}
                    onChange={toggleSelectAll}
                    className="w-4 h-4 rounded border-purple-500/40 bg-transparent accent-purple-500 cursor-pointer"
                  />
                </th>
                <th className="px-4 py-3 text-left">
                  <ColHeader label="User" k="name" />
                </th>
                <th className="px-4 py-3 text-left hidden md:table-cell">
                  <ColHeader label="Plan" k="plan" />
                </th>
                <th className="px-4 py-3 text-left hidden sm:table-cell">
                  <ColHeader label="Status" k="status" />
                </th>
                <th className="px-4 py-3 text-left hidden lg:table-cell">
                  <span className="text-[11px] font-mono font-semibold text-slate-500 uppercase tracking-wider">
                    Role
                  </span>
                </th>
                <th className="px-4 py-3 text-left hidden xl:table-cell">
                  <ColHeader label="Joined" k="joined" />
                </th>
                <th className="px-4 py-3 text-left hidden lg:table-cell">
                  <ColHeader label="Last Active" k="lastActive" />
                </th>
                <th className="px-4 py-3 text-left hidden xl:table-cell">
                  <span className="text-[11px] font-mono font-semibold text-slate-500 uppercase tracking-wider">
                    Assets
                  </span>
                </th>
                <th className="px-4 py-3 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-16 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <div className="w-12 h-12 rounded-2xl bg-purple-600/10 border border-purple-500/20 flex items-center justify-center">
                        <Users className="w-6 h-6 text-purple-500/50" />
                      </div>
                      <p className="text-slate-500 text-sm font-medium">No users match your filters</p>
                      <button
                        onClick={() => { setSearch(''); setFilterPlan('All'); setFilterStatus('All'); setFilterRole('All'); }}
                        className="text-xs text-purple-400 hover:underline"
                      >
                        Clear all filters
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((user) => (
                  <tr
                    key={user.id}
                    className={`group transition-colors hover:bg-purple-600/5 ${selectedIds.has(user.id) ? 'bg-purple-600/8' : ''}`}
                  >
                    {/* Checkbox */}
                    <td className="px-4 py-3.5">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(user.id)}
                        onChange={() => toggleSelect(user.id)}
                        className="w-4 h-4 rounded border-purple-500/40 bg-transparent accent-purple-500 cursor-pointer"
                      />
                    </td>

                    {/* User info */}
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3 min-w-0">
                        {/* Avatar */}
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-purple-600/60 to-indigo-600/60 border border-purple-500/30 flex items-center justify-center shrink-0 text-xs font-bold text-white uppercase">
                          {user.name.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-semibold text-white truncate">{user.name}</span>
                            {!user.emailVerified && (
                              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-yellow-500/15 text-yellow-400 border border-yellow-500/30 whitespace-nowrap">
                                UNVERIFIED
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-xs text-slate-500 truncate max-w-[160px]">{user.email}</span>
                          </div>
                          {user.orgName !== '—' && (
                            <div className="flex items-center gap-1 mt-0.5">
                              <Building className="w-2.5 h-2.5 text-slate-600 shrink-0" />
                              <span className="text-[10px] text-slate-600 truncate">{user.orgName}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Plan */}
                    <td className="px-4 py-3.5 hidden md:table-cell">
                      <PlanBadge plan={user.plan} />
                    </td>

                    {/* Status */}
                    <td className="px-4 py-3.5 hidden sm:table-cell">
                      <StatusBadge status={user.status} />
                    </td>

                    {/* Role */}
                    <td className="px-4 py-3.5 hidden lg:table-cell">
                      <span className={`text-xs font-semibold ${ROLE_CONFIG[user.role].color}`}>
                        {user.role === 'admin' || user.role === 'superadmin' ? (
                          <span className="flex items-center gap-1">
                            <ShieldAlert className="w-3 h-3" />
                            {ROLE_CONFIG[user.role].label}
                          </span>
                        ) : (
                          ROLE_CONFIG[user.role].label
                        )}
                      </span>
                    </td>

                    {/* Joined */}
                    <td className="px-4 py-3.5 hidden xl:table-cell">
                      <div className="flex items-center gap-1.5 text-xs text-slate-400">
                        <Calendar className="w-3 h-3 text-slate-600 shrink-0" />
                        {new Date(user.joined).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </div>
                    </td>

                    {/* Last active */}
                    <td className="px-4 py-3.5 hidden lg:table-cell">
                      <div className="flex items-center gap-1.5 text-xs text-slate-400">
                        <Clock className="w-3 h-3 text-slate-600 shrink-0" />
                        {user.lastActive}
                      </div>
                    </td>

                    {/* Assets */}
                    <td className="px-4 py-3.5 hidden xl:table-cell">
                      <div className="flex items-center gap-1 text-xs font-mono font-semibold text-purple-300">
                        <Zap className="w-3 h-3 text-purple-500" />
                        {user.assetsMonitored}
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3.5">
                      <ActionMenu user={user} onAction={handleAction} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination stub */}
        {filtered.length > 0 && (
          <div className="px-5 py-3 border-t border-white/5 flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-600 font-mono">
              Showing {filtered.length} results
            </span>
            <div className="flex items-center gap-1">
              {[1, 2, 3].map((p) => (
                <button
                  key={p}
                  className={`w-7 h-7 rounded-lg text-xs font-mono font-semibold transition-all ${
                    p === 1
                      ? 'bg-purple-600/30 text-purple-300 border border-purple-500/40'
                      : 'text-slate-600 hover:text-slate-400 hover:bg-white/5'
                  }`}
                >
                  {p}
                </button>
              ))}
              <span className="text-slate-600 text-xs px-1">…</span>
            </div>
          </div>
        )}
      </div>

      {/* ── Confirm Modal ── */}
      {pendingAction && pendingUser && (
        <ConfirmModal
          action={pendingAction.action}
          userName={pendingUser.name}
          onConfirm={executeAction}
          onCancel={() => setPendingAction(null)}
        />
      )}

      {/* ── Toast Stack ── */}
      <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-center gap-2.5 px-4 py-3 rounded-xl text-xs font-semibold shadow-2xl border pointer-events-auto backdrop-blur-sm transition-all ${
              t.type === 'success'
                ? 'bg-[#0b1026]/95 border-green-500/30 text-green-300'
                : t.type === 'error'
                ? 'bg-[#0b1026]/95 border-red-500/30 text-red-400'
                : 'bg-[#0b1026]/95 border-purple-500/30 text-purple-300'
            }`}
          >
            {t.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : t.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
};

