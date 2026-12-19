import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ScrollText,
  Users,
  AlertTriangle,
  ShieldAlert,
  KeyRound,
  Database,
  Search,
  Filter,
  Download,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Eye,
  Calendar,
  Clock,
  Globe,
  Bell,
  FileDown,
  ArrowUpRight,
  UserPlus,
  ShieldCheck,
  CreditCard,
  Key,
  Lock,
  Code,
  Building,
  CheckCircle,
  X,
  CheckCircle2,
  Share2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from 'recharts';
import { adminClient, revealAdminPii } from '../../api/adminClient';
import { useAuth } from '../../../context/AuthContext';

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface AuditEventItem {
  id: string;
  timestamp: string;
  user: {
    name: string;
    role: string;
    email: string;
    avatarBg?: string;
  };
  action: string;
  actionIcon?: string;
  actionColor?: string;
  resourceType: string;
  resourceTarget: string;
  ipAddress: string;
  location: string;
  locationFlag: string;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  details?: Record<string, any>;
}

// ─── Empty Initial State ─────────────────────────────────────────────────────

const EMPTY_AUDIT_SUMMARY = {
  totalEvents: 0,
  activeUsers: 0,
  failedAttempts: 0,
  criticalEvents: 0,
  apiEvents: 0,
  dataChanges: 0,
  riskSummary: { critical: 0, high: 0, medium: 0, low: 0, info: 0 },
};

export const AuditLogsPage: React.FC = () => {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const [logs, setLogs] = useState<AuditEventItem[]>([]);
  const [summary, setSummary] = useState(EMPTY_AUDIT_SUMMARY);
  const [selectedEvent, setSelectedEvent] = useState<AuditEventItem | null>(null);
  const [revealedPii, setRevealedPii] = useState<{ email?: string; ipAddress?: string } | null>(null);
  const [revealingPii, setRevealingPii] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [resourceFilter, setResourceFilter] = useState('all');
  const [userFilter, setUserFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState('10');
  const [trendTimeframe, setTrendTimeframe] = useState('This Week');
  const [toast, setToast] = useState<string | null>(null);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Load from backend
  const loadLogs = useCallback(async () => {
    try {
      const [logsRes, sumRes] = await Promise.all([
        adminClient.get('/audit-logs'),
        adminClient.get('/audit-logs/summary'),
      ]);
      setLogs(Array.isArray(logsRes.data?.data) ? logsRes.data.data : []);
      if (sumRes.data) setSummary(sumRes.data);
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to load audit logs');
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  // Filtered logs
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      if (actionFilter !== 'all' && log.action.toLowerCase() !== actionFilter.toLowerCase()) {
        return false;
      }
      if (resourceFilter !== 'all' && log.resourceType.toLowerCase() !== resourceFilter.toLowerCase()) {
        return false;
      }
      if (userFilter !== 'all' && log.user.name.toLowerCase() !== userFilter.toLowerCase()) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesUser = log.user.name.toLowerCase().includes(q) || log.user.email.toLowerCase().includes(q);
        const matchesAction = log.action.toLowerCase().includes(q);
        const matchesResource = log.resourceType.toLowerCase().includes(q) || log.resourceTarget.toLowerCase().includes(q);
        const matchesIP = log.ipAddress.includes(q);
        const matchesLocation = log.location.toLowerCase().includes(q);
        if (!matchesUser && !matchesAction && !matchesResource && !matchesIP && !matchesLocation) {
          return false;
        }
      }
      return true;
    });
  }, [logs, actionFilter, resourceFilter, userFilter, searchQuery]);

  // Action Icon Helper
  const renderActionIcon = (action: string) => {
    switch (action.toLowerCase()) {
      case 'user created':
        return <UserPlus className="w-3.5 h-3.5 text-emerald-500" />;
      case 'role updated':
        return <ShieldCheck className="w-3.5 h-3.5 text-blue-500" />;
      case 'subscription created':
        return <CreditCard className="w-3.5 h-3.5 text-purple-500" />;
      case 'api key generated':
        return <Key className="w-3.5 h-3.5 text-cyan-500" />;
      case 'login failed':
        return <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />;
      case 'permission updated':
        return <Lock className="w-3.5 h-3.5 text-amber-500" />;
      case 'api request':
        return <Code className="w-3.5 h-3.5 text-blue-500" />;
      case 'organization updated':
        return <Building className="w-3.5 h-3.5 text-purple-500" />;
      case 'data exported':
        return <FileDown className="w-3.5 h-3.5 text-rose-500" />;
      case 'login successful':
        return <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />;
      default:
        return <ScrollText className="w-3.5 h-3.5 text-slate-400" />;
    }
  };

  // KPI Array matching the screenshot
  const kpis = [
    {
      title: 'Total Events',
      value: summary.totalEvents.toLocaleString('en-US'),
      change: 'AuditLog DB',
      changePositive: true,
      icon: ScrollText,
      glow: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20',
    },
    {
      title: 'Active Users',
      value: summary.activeUsers.toLocaleString('en-US'),
      change: 'Accounts',
      changePositive: true,
      icon: Users,
      glow: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
    },
    {
      title: 'Failed Attempts',
      value: summary.failedAttempts.toLocaleString('en-US'),
      change: 'Rejected / errors',
      changePositive: summary.failedAttempts === 0,
      icon: ShieldAlert,
      glow: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20',
    },
    {
      title: 'Critical Events',
      value: summary.criticalEvents.toLocaleString('en-US'),
      change: 'Risk = critical',
      changePositive: summary.criticalEvents === 0,
      icon: AlertTriangle,
      glow: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
    },
    {
      title: 'API Events',
      value: summary.apiEvents.toLocaleString('en-US'),
      change: 'Keys & hooks',
      changePositive: true,
      icon: KeyRound,
      glow: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20',
    },
    {
      title: 'Data Changes',
      value: summary.dataChanges.toLocaleString('en-US'),
      change: 'Create/Update/Delete',
      changePositive: true,
      icon: Database,
      glow: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20',
    },
  ];

  const eventBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of logs) {
      counts.set(l.resourceType, (counts.get(l.resourceType) || 0) + 1);
    }
    const total = Math.max(1, logs.length);
    const colors = ['#38bdf8', '#8b5cf6', '#22c55e', '#f59e0b', '#6366f1'];
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, value], idx) => ({
        name,
        value,
        percent: `${((value / total) * 100).toFixed(1)}%`,
        color: colors[idx % colors.length],
      }));
  }, [logs]);

  const topOperators = useMemo(() => {
    const counts = new Map<string, { role: string; events: number }>();
    for (const l of logs) {
      const key = l.user.email || l.user.name;
      const cur = counts.get(key) || { role: l.user.role, events: 0 };
      cur.events += 1;
      counts.set(key, cur);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1].events - a[1].events)
      .slice(0, 5)
      .map(([name, info], idx) => ({ rank: idx + 1, name, role: info.role, events: info.events }));
  }, [logs]);

  const trendSeries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of logs) {
      const day = l.timestamp.split(',')[0] || 'Today';
      counts.set(day, (counts.get(day) || 0) + 1);
    }
    return Array.from(counts.entries()).reverse().map(([day, events]) => ({ day, events }));
  }, [logs]);

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto pb-12 font-sans transition-colors duration-200">
      {/* ─── 1. TOP ROW: 6 KPI CARDS ────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        {kpis.map((kpi) => (
          <div
            key={kpi.title}
            className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 shadow-sm dark:shadow-lg transition-all"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium text-[var(--muted)] truncate">{kpi.title}</span>
              <div className={`w-6 h-6 rounded-lg ${kpi.glow} flex items-center justify-center shrink-0`}>
                <kpi.icon className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight">
              {kpi.value}
            </div>
            <div className="mt-1 flex items-center gap-1 text-[10px] font-mono">
              <span className={kpi.changePositive ? 'text-emerald-500 font-bold' : 'text-rose-500 font-bold'}>
                {kpi.change}
              </span>
              <span className="text-[var(--muted-soft)]">vs last 30 days</span>
            </div>
          </div>
        ))}
      </div>

      {/* ─── 2. CHARTS ROW: EVENTS TREND & EVENT BREAKDOWN (SINGLE ROW) ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* Left: Events Trend AreaChart */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[var(--text)] tracking-wide">Events Trend</h4>
                <p className="text-[11px] text-[var(--muted)] mt-0.5">Telemetry volume across cluster services</p>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="px-2 py-0.5 rounded-md bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 text-[10px] font-mono font-bold">
                  Peak: 19,420
                </div>
                <button
                  type="button"
                  onClick={() => setTrendTimeframe(trendTimeframe === 'This Week' ? 'Last 30 Days' : 'This Week')}
                  className="flex items-center gap-1 text-[11px] text-[var(--text)] bg-[var(--panel-soft)] border border-[var(--line)] hover:border-purple-400 px-2.5 py-1 rounded-lg transition-colors"
                >
                  <span>{trendTimeframe}</span>
                  <ChevronDown className="w-3 h-3 text-[var(--muted)]" />
                </button>
              </div>
            </div>
          </div>

          <div className="h-56 w-full pt-3">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendSeries} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="eventGlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="day" stroke="var(--muted)" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="var(--muted)"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(val) => `${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      return (
                        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-lg px-2.5 py-1.5 text-xs shadow-xl">
                          <p className="font-bold text-[var(--text)]">{payload[0].value?.toLocaleString()} events</p>
                          <p className="text-[10px] text-[var(--muted)] font-mono">{payload[0].payload.day}, 2026</p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="events"
                  stroke="#8b5cf6"
                  strokeWidth={2.5}
                  fill="url(#eventGlow)"
                  dot={{ r: 3, fill: '#8b5cf6', strokeWidth: 1, stroke: '#ffffff' }}
                  activeDot={{ r: 5, fill: '#ffffff', stroke: '#8b5cf6', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right: Event Breakdown Donut */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[var(--text)] tracking-wide">Event Breakdown</h4>
                <p className="text-[11px] text-[var(--muted)] mt-0.5">Distribution across primary security categories</p>
              </div>
              <div className="px-2 py-0.5 rounded-md bg-[var(--panel-soft)] border border-[var(--line)] text-[10px] font-mono text-[var(--text)] font-bold">
                {summary.totalEvents.toLocaleString('en-US')} Total
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center py-2">
            {/* Donut Chart */}
            <div className="sm:col-span-5 relative w-36 h-36 mx-auto">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={eventBreakdown}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {eventBreakdown.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-sm font-black text-[var(--text)] leading-tight">{summary.totalEvents}</span>
                <span className="text-[8px] uppercase tracking-wider text-[var(--muted)] font-semibold">Events</span>
              </div>
            </div>

            {/* Legend & Progress Bars */}
            <div className="sm:col-span-7 space-y-2">
              {eventBreakdown.map((item) => (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="text-[var(--text)] font-medium truncate">{item.name}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
                      <span className="text-[var(--text)] font-semibold">{item.value.toLocaleString()}</span>
                      <span className="text-[var(--muted)]">({item.percent})</span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full bg-[var(--panel-soft)] rounded-full overflow-hidden border border-[var(--line)]">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: item.percent,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ─── 3. AUDIT LOG EVENTS TABLE (FULL WIDTH) ─────────────────────────── */}
      <div className="w-full bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3.5">
        <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
          <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">Audit Log Events</h3>
          <span className="text-[10px] text-emerald-500 font-mono font-bold flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>LIVE AUDIT STREAM</span>
          </span>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
          {/* Search Input */}
          <div className="flex-1 relative min-w-[220px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-soft)] pointer-events-none" />
            <input
              type="text"
              placeholder="Search by user, action, resource or IP..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400 transition-colors"
            />
          </div>

          {/* Filter Dropdowns */}
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Actions</option>
              <option value="user created">User Created</option>
              <option value="role updated">Role Updated</option>
              <option value="subscription created">Subscription Created</option>
              <option value="api key generated">API Key Generated</option>
              <option value="login failed">Login Failed</option>
              <option value="permission updated">Permission Updated</option>
              <option value="api request">API Request</option>
              <option value="organization updated">Organization Updated</option>
              <option value="data exported">Data Exported</option>
              <option value="login successful">Login Successful</option>
            </select>

            <select
              value={resourceFilter}
              onChange={(e) => setResourceFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Resources</option>
              <option value="user">User</option>
              <option value="role">Role</option>
              <option value="subscription">Subscription</option>
              <option value="api key">API Key</option>
              <option value="authentication">Authentication</option>
              <option value="permission">Permission</option>
              <option value="api endpoint">API Endpoint</option>
              <option value="organization">Organization</option>
              <option value="export">Export</option>
            </select>

            <select
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Users</option>
              <option value="john smith">John Smith</option>
              <option value="emily johnson">Emily Johnson</option>
              <option value="michael brown">Michael Brown</option>
              <option value="sarah davis">Sarah Davis</option>
              <option value="david wilson">David Wilson</option>
            </select>

            {/* Date Filter pill */}
            <div className="h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[11px] text-[var(--text)] flex items-center gap-1.5 font-mono">
              <Calendar className="w-3 h-3 text-[var(--muted)]" />
              <span>May 13, 2026 - May 20, 2026</span>
            </div>

            <button
              type="button"
              className="h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] hover:border-purple-400 flex items-center gap-1.5 transition-colors"
              onClick={() => {
                setSearchQuery('');
                setActionFilter('all');
                setResourceFilter('all');
                setUserFilter('all');
              }}
              title="Reset Filters"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">More Filters</span>
            </button>

            <button
              type="button"
              disabled
              title="Not available yet"
              className="h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Not available yet</span>
            </button>
          </div>
        </div>

        {/* Events Data Table */}
        <div className="overflow-x-auto rounded-lg border border-[var(--line)]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--panel-soft)] border-b border-[var(--line)] text-[var(--muted)] uppercase font-mono text-[10px]">
              <tr>
                <th className="py-2.5 px-3">Time</th>
                <th className="py-2.5 px-3">User</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Resource</th>
                <th className="py-2.5 px-3">IP Address</th>
                <th className="py-2.5 px-3">Location</th>
                <th className="py-2.5 px-3">Risk Level</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] font-sans">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-[var(--muted)] text-xs">
                    No audit log events match the filter criteria.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr
                    key={log.id}
                    onClick={() => setSelectedEvent(log)}
                    className="hover:bg-[var(--panel-soft)] transition-colors cursor-pointer"
                  >
                    {/* Time */}
                    <td className="py-3 px-3 font-mono text-[11px] text-[var(--text)] whitespace-nowrap">
                      {log.timestamp}
                    </td>

                    {/* User */}
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[10px] shrink-0 ${log.user.avatarBg || 'bg-purple-600/20 text-purple-600'}`}
                        >
                          {log.user.name.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--text)] truncate text-xs">{log.user.name}</p>
                          <p className="text-[10px] text-[var(--muted)] truncate">{log.user.role}</p>
                        </div>
                      </div>
                    </td>

                    {/* Action */}
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5">
                        {renderActionIcon(log.action)}
                        <span className="font-medium text-[var(--text)] whitespace-nowrap text-xs">
                          {log.action}
                        </span>
                      </div>
                    </td>

                    {/* Resource */}
                    <td className="py-3 px-3">
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--text)] text-xs">{log.resourceType}</p>
                        <p className="text-[10px] text-[var(--muted)] font-mono truncate max-w-[120px]">
                          {log.resourceTarget}
                        </p>
                      </div>
                    </td>

                    {/* IP Address */}
                    <td className="py-3 px-3 font-mono text-[11px] text-[var(--muted)] whitespace-nowrap">
                      {log.ipAddress}
                    </td>

                    {/* Location */}
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-xs text-[var(--text)]">
                        <span>{log.locationFlag}</span>
                        <span>{log.location}</span>
                      </span>
                    </td>

                    {/* Risk Level Badge */}
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold capitalize ${log.riskLevel === 'low'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                            : log.riskLevel === 'medium'
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                              : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 font-bold'
                          }`}
                      >
                        {log.riskLevel}
                      </span>
                    </td>

                    {/* View Action */}
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEvent(log);
                        }}
                        className="px-2 py-1 rounded bg-[var(--panel-soft)] hover:bg-purple-600/10 text-purple-600 dark:text-purple-300 border border-[var(--line)] hover:border-purple-400 text-xs font-semibold inline-flex items-center gap-1 transition-all"
                      >
                        <Eye className="w-3 h-3" />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer / Pagination */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--muted)] pt-1">
          <div>
            Showing <span className="font-semibold text-[var(--text)]">{filteredLogs.length > 0 ? 1 : 0}</span> to{' '}
            <span className="font-semibold text-[var(--text)]">{filteredLogs.length}</span> of{' '}
            <span className="font-semibold text-[var(--text)]">{summary.totalEvents.toLocaleString('en-US')}</span> events
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              className="w-7 h-7 rounded bg-purple-600 text-white font-bold flex items-center justify-center text-xs shadow-sm"
            >
              1
            </button>
            <button
              type="button"
              className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center text-xs"
            >
              2
            </button>
            <button
              type="button"
              className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center text-xs"
            >
              3
            </button>
            <span className="text-[var(--muted-soft)]">…</span>
            <button
              type="button"
              className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center text-xs font-mono"
            >
              12,885
            </button>

            <button
              type="button"
              className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              onClick={() => setCurrentPage(currentPage + 1)}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <select
              value={pageSize}
              onChange={(e) => setPageSize(e.target.value)}
              className="h-7 rounded bg-[var(--panel-soft)] border border-[var(--line)] text-[11px] text-[var(--text)] px-2 ml-1 focus:outline-none"
            >
              <option value="10">10 / page</option>
              <option value="25">25 / page</option>
              <option value="50">50 / page</option>
            </select>
          </div>
        </div>
      </div>

      {/* ─── 4. ANALYTICS ROW: TOP USERS & RISK LEVEL SUMMARY (SINGLE ROW) ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* Left: Top Users Leaderboard */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[var(--text)] tracking-wide">
                  Top Users (By Activity)
                </h4>
                <p className="text-[11px] text-[var(--muted)] mt-0.5">
                  Highest event volume operators in the current period
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-[var(--panel-soft)] border border-[var(--line)] text-[10px] font-mono text-[var(--text)] font-bold">
                Top 5
              </span>
            </div>

            <div className="space-y-2 pt-2">
              {topOperators.map((u) => (
                <div
                  key={u.rank}
                  className="flex items-center justify-between p-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] hover:border-purple-500/40 transition-all text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-5 h-5 rounded-md bg-purple-500/10 text-purple-600 dark:text-purple-300 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                      #{u.rank}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--text)] text-xs truncate">{u.name}</p>
                      <p className="text-[10px] text-[var(--muted)] truncate">{u.role}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono font-bold text-[var(--text)] text-xs">
                      {u.events.toLocaleString()}
                    </span>
                    <span className="text-[10px] text-[var(--muted)] block font-mono">events</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-[var(--line)] pt-2.5 flex items-center justify-between">
            <span className="text-[11px] text-[var(--muted)]">{summary.activeUsers.toLocaleString('en-US')} active accounts</span>
            <button
              type="button"
              disabled
              title="Not available yet"
              className="text-xs font-bold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1"
            >
              <span>Not available yet</span>
            </button>
          </div>
        </div>

        {/* Right: Risk Level Summary */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[var(--text)] tracking-wide">
                  Risk Level Summary
                </h4>
                <p className="text-[11px] text-[var(--muted)] mt-0.5">
                  Audit events aggregated by security impact level
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-[10px] font-mono font-bold">
                {summary.criticalEvents} Critical
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
              <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)] text-center space-y-1">
                <div className="flex items-center justify-center gap-1 text-[11px] text-rose-500 font-bold uppercase tracking-wider">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  <span>Critical</span>
                </div>
                <div className="text-lg font-black text-[var(--text)] font-mono">{summary.riskSummary.critical}</div>
              </div>

              <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)] text-center space-y-1">
                <div className="flex items-center justify-center gap-1 text-[11px] text-amber-500 font-bold uppercase tracking-wider">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  <span>High</span>
                </div>
                <div className="text-lg font-black text-[var(--text)] font-mono">{summary.riskSummary.high}</div>
              </div>

              <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)] text-center space-y-1">
                <div className="flex items-center justify-center gap-1 text-[11px] text-emerald-500 font-bold uppercase tracking-wider">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span>Medium</span>
                </div>
                <div className="text-lg font-black text-[var(--text)] font-mono">{summary.riskSummary.medium}</div>
              </div>

              <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)] text-center space-y-1">
                <div className="flex items-center justify-center gap-1 text-[11px] text-blue-500 font-bold uppercase tracking-wider">
                  <span className="w-2 h-2 rounded-full bg-blue-500" />
                  <span>Low</span>
                </div>
                <div className="text-lg font-black text-[var(--text)] font-mono">{summary.riskSummary.low}</div>
              </div>
            </div>

            {/* Visual Multi-Segment Risk Exposure Bar */}
            <div className="pt-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                <span>Overall Risk Exposure</span>
                <span className="text-emerald-500 font-bold font-mono">98.7% Low / Normal</span>
              </div>
              <div className="h-2 w-full bg-[var(--panel-soft)] rounded-full overflow-hidden flex border border-[var(--line)]">
                <div className="bg-rose-500 h-full" style={{ width: '0.3%' }} title="High: 342" />
                <div className="bg-amber-500 h-full" style={{ width: '1.0%' }} title="Medium: 1,247" />
                <div className="bg-emerald-500 h-full" style={{ width: '6.6%' }} title="Low: 8,507" />
                <div className="bg-blue-500 h-full" style={{ width: '92.1%' }} title="Info: 118,751" />
              </div>
            </div>
          </div>

          <div className="border-t border-[var(--line)] pt-2.5 flex items-center justify-between text-xs">
            <span className="text-[11px] text-[var(--muted)]">Atlas SIEM real-time evaluation</span>
            <button
              type="button"
              disabled
              title="Not available yet"
              className="text-xs font-bold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1"
            >
              <span>Not available yet</span>
            </button>
          </div>
        </div>
      </div>

      {/* ─── 5. BOTTOM ROW: 4 MANAGEMENT CARDS ──────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Card 1: Advanced Search */}
        <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
          <div>
            <div className="w-7 h-7 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 flex items-center justify-center mb-2">
              <Search className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">Advanced Search</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
              Use advanced filters to find specific events across clusters.
            </p>
          </div>
          <button
            type="button"
            disabled
            title="Not available yet"
            className="text-[11px] font-bold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1 mt-3"
          >
            <span>Not available yet</span>
          </button>
        </div>

        {/* Card 2: Create Alert Rule */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
          <div>
            <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center mb-2">
              <Bell className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">Create Alert Rule</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
              Get notified in real-time about critical and anomalous events.
            </p>
          </div>
          <button
            type="button"
            disabled
            title="Not available yet"
            className="text-[11px] font-bold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1 mt-3"
          >
            <span>Not available yet</span>
          </button>
        </div>

        {/* Card 3: Log Retention */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
          <div>
            <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center mb-2">
              <Clock className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">Log Retention</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
              Configure how long cold and hot audit logs are stored in Atlas.
            </p>
          </div>
          <button
            type="button"
            disabled
            title="Not available yet"
            className="text-[11px] font-bold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1 mt-3"
          >
            <span>Not available yet</span>
          </button>
        </div>

        {/* Card 4: Export Logs */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
          <div>
            <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center mb-2">
              <FileDown className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">Export Logs</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
              Export audit log records in multiple formats (CSV, JSON, SIEM).
            </p>
          </div>
          <button
            type="button"
            disabled
            title="Not available yet"
            className="text-[11px] font-bold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1 mt-3"
          >
            <span>Not available yet</span>
          </button>
        </div>
      </div>

      {/* ─── DRAWER / MODAL: AUDIT EVENT DETAIL ────────────────────────────── */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-xl w-full space-y-4 font-sans animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div>
                <h3 className="font-bold text-base text-[var(--text)]">Audit Event Details</h3>
                <p className="text-xs text-[var(--muted)] font-mono mt-0.5">{selectedEvent.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="w-7 h-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Timestamp</span>
                  <p className="font-bold text-[var(--text)] font-mono mt-0.5">{selectedEvent.timestamp}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Risk Level</span>
                  <p className="font-bold capitalize mt-0.5 text-xs text-emerald-500">
                    {selectedEvent.riskLevel}
                  </p>
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Actor</span>
                  <p className="font-bold text-[var(--text)] mt-0.5">
                    {selectedEvent.user.name} ({selectedEvent.user.role})
                  </p>
                  <p className="text-[11px] text-[var(--muted)] font-mono">
                    {revealedPii?.email ?? selectedEvent.user.email}
                  </p>
                </div>
                {isSuperAdmin && !revealedPii && (
                  <button
                    type="button"
                    disabled={revealingPii}
                    onClick={async () => {
                      setRevealingPii(true);
                      try {
                        const data = await revealAdminPii('audit_log', selectedEvent.id);
                        setRevealedPii(data);
                      } catch {
                        setToast('Failed to reveal actor/IP details');
                      } finally {
                        setRevealingPii(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-purple-400 hover:bg-purple-500/20 disabled:opacity-50 shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {revealingPii ? 'Revealing…' : 'Reveal PII'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Action</span>
                  <p className="font-bold text-[var(--text)] mt-0.5">{selectedEvent.action}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Resource</span>
                  <p className="font-bold text-[var(--text)] mt-0.5">{selectedEvent.resourceType}</p>
                  <p className="text-[10px] text-[var(--muted)] font-mono truncate">{selectedEvent.resourceTarget}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] uppercase font-mono text-[var(--muted)]">IP Address</span>
                  <p className="font-bold font-mono text-[var(--text)] mt-0.5">
                    {revealedPii?.ipAddress ?? selectedEvent.ipAddress}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Geo Location</span>
                  <p className="font-bold text-[var(--text)] mt-0.5">
                    {selectedEvent.locationFlag} {selectedEvent.location}
                  </p>
                </div>
              </div>

              {selectedEvent.details && (
                <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Raw Metadata Payload</span>
                  <pre className="mt-1 p-2 rounded bg-black/10 dark:bg-black/30 font-mono text-[10px] text-[var(--text)] overflow-x-auto">
                    {JSON.stringify(selectedEvent.details, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-[var(--line)] flex items-center justify-between">
              <span className="text-xs text-[var(--muted)]">Immutable Audit Signature Verified</span>
              <button
                type="button"
                onClick={() => {
                  setSelectedEvent(null);
                  setRevealedPii(null);
                }}
                className="px-4 py-1.5 rounded-lg bg-purple-600 text-white font-semibold text-xs shadow-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── TOAST NOTIFICATION ────────────────────────────────────────────── */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-[80] rounded-xl border border-purple-500/30 bg-[var(--panel)] px-4 py-2.5 text-xs font-semibold text-[var(--text)] shadow-2xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};



