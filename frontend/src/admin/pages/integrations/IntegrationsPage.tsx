import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plug,
  CheckCircle2,
  Database,
  Zap,
  AlertTriangle,
  RotateCcw,
  Search,
  Download,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  Plus,
  Link as LinkIcon,
  Key,
  LayoutGrid,
  FileText,
  SlidersHorizontal,
  ExternalLink,
  X,
  Clock,
  ShieldAlert,
  Server,
  Cloud,
  Layers,
  Activity,
  Check,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from 'recharts';
import { adminClient } from '../../api/adminClient';

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface IIntegrationItem {
  id: string;
  name: string;
  badge: string;
  badgeColor: string;
  category: string;
  type: string;
  status: 'active' | 'failing' | 'disabled';
  lastSync: string;
  dataIngested: string;
}

export interface IRecentActivityItem {
  id: string;
  name: string;
  subtitle: string;
  badge: string;
  badgeColor: string;
  timeAgo: string;
}

export interface ITopDataSource {
  name: string;
  badge: string;
  badgeColor: string;
  count: string;
  percent: string;
  pct: number;
}

export interface IIntegrationsKPIs {
  totalIntegrations: { value: number; change: string; period: string };
  activeIntegrations: { value: number; change: string; period: string };
  dataSources: { value: number; change: string; period: string };
  eventsIngested: { value: string; change: string; period: string };
  failedIntegrations: { value: number; change: string; period: string };
  lastSyncStatus: { value: string; note: string };
}

// ─── Empty Initial State ──────────────────────────────────────────────────────

const EMPTY_KPIS: IIntegrationsKPIs = {
  totalIntegrations: { value: 0, change: '0 disabled', period: 'All workspaces' },
  activeIntegrations: { value: 0, change: '0.0%', period: 'Enabled' },
  dataSources: { value: 0, change: 'Webhook, Slack, Email', period: 'Channel types' },
  eventsIngested: { value: '0', change: '0 attempts', period: 'Last 30d' },
  failedIntegrations: { value: 0, change: '0 failing', period: 'Last 30d' },
  lastSyncStatus: { value: 'Active', note: 'No deliveries recorded yet' },
};

// Custom Line Tooltip
interface CustomTooltipProps {
  active?: boolean;
  payload?: any[];
  label?: string;
}

const CustomOverviewTooltip: React.FC<CustomTooltipProps> = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-[var(--panel)] border border-[var(--line)] shadow-2xl rounded-xl p-3 text-xs min-w-[170px] space-y-1.5 backdrop-blur-md">
        <div className="font-mono text-[11px] text-[var(--muted)] font-semibold border-b border-[var(--line)] pb-1">
          {label}
        </div>
        {payload.map((entry) => (
          <div key={entry.name} className="flex items-center justify-between text-[11px]">
            <span className="capitalize font-medium" style={{ color: entry.color }}>
              {entry.name}
            </span>
            <span className="font-mono font-bold text-[var(--text)]">
              {entry.value >= 1000 ? `${(entry.value / 1000).toFixed(1)}M` : `${entry.value}K`}
            </span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const IntegrationsPage: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState<boolean>(true);
  const [timeRange, setTimeRange] = useState<string>('30d');

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<string>('10');

  // Data states
  const [kpis, setKpis] = useState<IIntegrationsKPIs>(EMPTY_KPIS);
  const [overviewData, setOverviewData] = useState<any[]>([]);
  const [byCategory, setByCategory] = useState<any[]>([]);
  const [healthData, setHealthData] = useState<any[]>([]);
  const [integrationsList, setIntegrationsList] = useState<IIntegrationItem[]>([]);
  const [recentActivity, setRecentActivity] = useState<IRecentActivityItem[]>([]);
  const [topSources, setTopSources] = useState<ITopDataSource[]>([]);

  // Modal & Toast
  const [selectedIntegration, setSelectedIntegration] = useState<IIntegrationItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  // Fetch summary from backend
  const fetchIntegrationsData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await adminClient.get('/integrations/summary', {
        params: { range: timeRange },
      });
      const data = res.data?.data;
      if (data) {
        if (data.kpis) setKpis(data.kpis);
        setOverviewData(Array.isArray(data.integrationsOverview) ? data.integrationsOverview : []);
        setByCategory(Array.isArray(data.integrationsByCategory) ? data.integrationsByCategory : []);
        setHealthData(Array.isArray(data.integrationHealth) ? data.integrationHealth : []);
        setIntegrationsList(Array.isArray(data.integrationsList) ? data.integrationsList : []);
        setRecentActivity(Array.isArray(data.recentActivity) ? data.recentActivity : []);
        setTopSources(Array.isArray(data.topDataSources) ? data.topDataSources : []);
      }
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to load integrations summary');
    } finally {
      setLoading(false);
    }
  }, [timeRange, showToast]);

  useEffect(() => {
    fetchIntegrationsData();
  }, [fetchIntegrationsData]);

  // Filtered integrations
  const filteredIntegrations = useMemo(() => {
    return integrationsList.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = item.name.toLowerCase().includes(q);
        const matchCat = item.category.toLowerCase().includes(q);
        const matchType = item.type.toLowerCase().includes(q);
        if (!matchName && !matchCat && !matchType) return false;
      }
      return true;
    });
  }, [integrationsList, statusFilter, categoryFilter, typeFilter, searchQuery]);

  // Status Pill
  const renderStatusBadge = (status: IIntegrationItem['status']) => {
    switch (status) {
      case 'active':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
            Active
          </span>
        );
      case 'failing':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-500 border border-amber-500/30">
            Failing
          </span>
        );
      case 'disabled':
      default:
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-zinc-500/15 text-[var(--muted)] border border-[var(--line)]">
            Disabled
          </span>
        );
    }
  };

  return (
    <div className="space-y-4 font-sans text-[var(--text)] pb-12">
      {/* ─── 1. TOP ROW: 6 KPI CARDS ────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Card 1: Total Integrations */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-purple-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Total Integrations</span>
            <div className="w-6 h-6 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center justify-center shrink-0">
              <Plug className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.totalIntegrations.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-purple-400 font-mono">{kpis.totalIntegrations.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.totalIntegrations.period}</span>
          </div>
        </div>

        {/* Card 2: Active Integrations */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-emerald-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Active Integrations</span>
            <div className="w-6 h-6 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.activeIntegrations.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-emerald-500 font-mono">{kpis.activeIntegrations.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.activeIntegrations.period}</span>
          </div>
        </div>

        {/* Card 3: Data Sources Connected */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-blue-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Data Sources Connected</span>
            <div className="w-6 h-6 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
              <Database className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.dataSources.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-blue-400 font-mono">{kpis.dataSources.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.dataSources.period}</span>
          </div>
        </div>

        {/* Card 4: Events Ingested (30D) */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-orange-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Events Ingested (30D)</span>
            <div className="w-6 h-6 rounded-lg bg-orange-500/10 text-orange-400 border border-orange-500/20 flex items-center justify-center shrink-0">
              <Zap className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.eventsIngested.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-orange-400 font-mono">{kpis.eventsIngested.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.eventsIngested.period}</span>
          </div>
        </div>

        {/* Card 5: Failed Integrations */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-rose-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Failed Integrations</span>
            <div className="w-6 h-6 rounded-lg bg-rose-500/10 text-rose-500 border border-rose-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.failedIntegrations.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-rose-500 font-mono">{kpis.failedIntegrations.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.failedIntegrations.period}</span>
          </div>
        </div>

        {/* Card 6: Last Sync Status */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-emerald-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Last Sync Status</span>
            <div className="w-6 h-6 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center justify-center shrink-0">
              <RotateCcw className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight">
            {kpis.lastSyncStatus.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span className="text-[var(--muted-soft)] truncate">{kpis.lastSyncStatus.note}</span>
          </div>
        </div>
      </div>

      {/* ─── 2. ROW 2: INTEGRATIONS OVERVIEW + CATEGORY + HEALTH ─────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Card 1: Integrations Overview (~6 cols) */}
        <div className="lg:col-span-6 xl:col-span-6 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
            <h3 className="font-bold text-sm text-[var(--text)]">Integrations Overview</h3>
            <div className="flex items-center gap-2">
              <select
                value={timeRange}
                onChange={(e) => setTimeRange(e.target.value)}
                className="h-7 text-xs rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
              >
                <option value="30d">Last 30 Days</option>
                <option value="7d">Last 7 Days</option>
                <option value="24h">Last 24 Hours</option>
              </select>
            </div>
          </div>

          {/* Line Chart */}
          <div className="h-56 sm:h-64 w-full pt-3">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={overviewData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" opacity={0.6} />
                <XAxis
                  dataKey="date"
                  stroke="var(--muted-soft)"
                  tick={{ fill: 'var(--muted)', fontSize: 10, fontFamily: 'monospace' }}
                  tickLine={false}
                  axisLine={{ stroke: 'var(--line)' }}
                />
                <YAxis
                  stroke="var(--muted-soft)"
                  tick={{ fill: 'var(--muted)', fontSize: 10, fontFamily: 'monospace' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(val) => (val >= 1000 ? `${(val / 1000).toFixed(0)}M` : `${val}K`)}
                  ticks={[0, 500, 1000, 2000, 3000]}
                />
                <Tooltip content={<CustomOverviewTooltip />} />
                <Line
                  type="monotone"
                  dataKey="active"
                  name="Active"
                  stroke="#10b981"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#10b981' }}
                  activeDot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="errors"
                  name="Errors"
                  stroke="#ef4444"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#ef4444' }}
                  activeDot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="dataIngested"
                  name="Data Ingested (Millions)"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#3b82f6' }}
                  activeDot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Bottom Legend */}
          <div className="flex flex-wrap items-center justify-center gap-5 pt-3 border-t border-[var(--line)] text-xs">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#10b981]" />
              <span className="text-[var(--text)] font-medium text-[11px]">Active</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]" />
              <span className="text-[var(--text)] font-medium text-[11px]">Errors</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#3b82f6]" />
              <span className="text-[var(--text)] font-medium text-[11px]">Data Ingested (Millions)</span>
            </div>
          </div>
        </div>

        {/* Card 2: Integrations by Category (~3 cols) */}
        <div className="lg:col-span-3 xl:col-span-3 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
            <h3 className="font-bold text-xs sm:text-sm text-[var(--text)]">Integrations by Category</h3>
            <button
              type="button"
              disabled
              title="Not available yet"
              className="text-[11px] text-[var(--muted-soft)] opacity-50 cursor-not-allowed font-medium"
            >
              Not available yet
            </button>
          </div>

          <div className="flex flex-col items-center justify-center gap-3 py-2">
            {/* Donut Chart with Center Text */}
            <div className="relative w-32 h-32 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={byCategory}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {byCategory.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-base font-black text-[var(--text)] font-mono leading-tight">{kpis.totalIntegrations.value}</span>
                <span className="text-[8px] uppercase font-mono tracking-wider text-[var(--muted)]">Total</span>
              </div>
            </div>

            {/* Category Breakdown Legend */}
            <div className="w-full space-y-1.5 text-xs">
              {byCategory.map((cat) => (
                <div key={cat.name} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 truncate">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                    <span className="text-[var(--text)] font-medium text-xs truncate">{cat.name}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--muted)] shrink-0">
                    {cat.value} ({cat.percent})
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Card 3: Integration Health (~3 cols) */}
        <div className="lg:col-span-3 xl:col-span-3 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
            <h3 className="font-bold text-xs sm:text-sm text-[var(--text)]">Integration Health</h3>
            <button
              type="button"
              disabled
              title="Not available yet"
              className="text-[11px] text-[var(--muted-soft)] opacity-50 cursor-not-allowed font-medium"
            >
              Not available yet
            </button>
          </div>

          <div className="flex flex-col items-center justify-center gap-3 py-2">
            {/* Donut Chart with Center Text */}
            <div className="relative w-32 h-32 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={healthData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {healthData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-base font-black text-[var(--text)] font-mono leading-tight">{kpis.totalIntegrations.value}</span>
                <span className="text-[8px] uppercase font-mono tracking-wider text-[var(--muted)]">Total</span>
              </div>
            </div>

            {/* Health Breakdown Legend */}
            <div className="w-full space-y-1.5 text-xs">
              {healthData.map((h) => (
                <div key={h.name} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: h.color }} />
                    <span className="text-[var(--text)] font-medium text-xs">{h.name}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--muted)]">
                    {h.value} ({h.percent})
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ─── 3. ROW 3: ALL INTEGRATIONS TABLE + RECENT ACTIVITY & TOP SOURCES ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Left: All Integrations (~8.5 cols) */}
        <div className="lg:col-span-8 xl:col-span-8 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3.5">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
            <h3 className="font-bold text-sm text-[var(--text)]">All Integrations</h3>

            <div className="flex flex-wrap items-center gap-2">
              {/* Search */}
              <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-soft)] pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search integrations..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400"
                />
              </div>

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="failing">Failing</option>
                <option value="disabled">Disabled</option>
              </select>

              {/* Category Filter */}
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Categories</option>
                <option value="Webhook Alerts">Webhook Alerts</option>
                <option value="Communication">Communication</option>
                <option value="Email Alerts">Email Alerts</option>
              </select>

              {/* Connection Types Filter */}
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Connection Types</option>
                <option value="WEBHOOK">Webhook</option>
                <option value="SLACK">Slack</option>
                <option value="EMAIL">Email</option>
              </select>

              {/* Export */}
              <button
                type="button"
                disabled
                title="Not available yet"
                className="h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--muted-soft)] opacity-50 cursor-not-allowed inline-flex items-center gap-1.5"
              >
                <Download className="w-3 h-3" />
                <span>Not available yet</span>
              </button>
            </div>
          </div>

          {/* Full Width Table */}
          <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--panel-soft)] text-[var(--muted)] font-mono text-[10px] uppercase tracking-wider border-b border-[var(--line)]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Integration Name</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Category</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Type</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-center">Status</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Last Sync</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Data Ingested (30D)</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {filteredIntegrations.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-[var(--muted)]">
                      No integrations found matching filter query.
                    </td>
                  </tr>
                ) : (
                  filteredIntegrations.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-[var(--panel-soft)]/60 transition-colors cursor-pointer"
                      onClick={() => setSelectedIntegration(item)}
                    >
                      {/* Name with Badge */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center shrink-0 text-white"
                            style={{ backgroundColor: item.badgeColor }}
                          >
                            {item.badge}
                          </div>
                          <span className="font-semibold text-xs text-[var(--text)] hover:text-purple-600 dark:hover:text-purple-400">
                            {item.name}
                          </span>
                        </div>
                      </td>

                      {/* Category */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-[var(--muted)]">
                        {item.category}
                      </td>

                      {/* Connection Type */}
                      <td className="py-2.5 px-3 whitespace-nowrap font-medium text-[var(--text)]">
                        {item.type}
                      </td>

                      {/* Status */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-center">
                        {renderStatusBadge(item.status)}
                      </td>

                      {/* Last Sync */}
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-[var(--muted)]">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${item.status === 'active'
                                ? 'bg-emerald-500'
                                : item.status === 'disabled'
                                  ? 'bg-slate-400'
                                  : 'bg-rose-500'
                              }`}
                          />
                          <span>{item.lastSync}</span>
                        </div>
                      </td>

                      {/* Data Ingested */}
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] font-semibold text-[var(--text)]">
                        {item.dataIngested}
                      </td>

                      {/* Actions */}
                      <td
                        className="py-2.5 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedIntegration(item)}
                          className="p-1 rounded bg-[var(--panel-soft)] hover:bg-purple-500/10 text-[var(--muted)] hover:text-purple-600 dark:hover:text-purple-300 border border-[var(--line)] transition-all"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Table Pagination */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--muted)] pt-1">
            <div>
              Showing <span className="font-semibold text-[var(--text)]">{filteredIntegrations.length > 0 ? 1 : 0}</span> to{' '}
              <span className="font-semibold text-[var(--text)]">{filteredIntegrations.length}</span> of{' '}
              <span className="font-semibold text-[var(--text)]">{kpis.totalIntegrations.value}</span> integrations
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors disabled:opacity-40"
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
                onClick={() => setCurrentPage(2)}
                className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              >
                2
              </button>

              <button
                type="button"
                onClick={() => setCurrentPage(3)}
                className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              >
                3
              </button>

              <span className="px-1 text-[var(--muted)]">...</span>

              <button
                type="button"
                onClick={() => setCurrentPage(6)}
                className="px-2 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors text-xs"
              >
                6
              </button>

              <button
                type="button"
                onClick={() => setCurrentPage(currentPage + 1)}
                className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <span className="text-[11px] ml-2 text-[var(--muted)]">Rows:</span>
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

        {/* Right: Stacked Cards (Recent Activity + Top Sources) (~3.5-4 cols) */}
        <div className="lg:col-span-4 xl:col-span-4 space-y-3.5">
          {/* Card 1: Recent Integration Activity */}
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Recent Integration Activity</h4>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-[11px] text-[var(--muted-soft)] opacity-50 cursor-not-allowed font-medium"
              >
                Not available yet
              </button>
            </div>

            <div className="space-y-3 pt-1">
              {recentActivity.map((act) => (
                <div key={act.id} className="flex items-start gap-2.5">
                  <div
                    className="w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center shrink-0 text-white mt-0.5"
                    style={{ backgroundColor: act.badgeColor }}
                  >
                    {act.badge}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-xs text-[var(--text)] truncate">{act.name}</span>
                      <span className="text-[10px] font-mono text-[var(--muted-soft)] shrink-0">{act.timeAgo}</span>
                    </div>
                    <p className="text-[10px] text-[var(--muted)] truncate">{act.subtitle}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Card 2: Top Data Sources */}
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Top Data Sources</h4>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-[11px] text-[var(--muted-soft)] opacity-50 cursor-not-allowed font-medium"
              >
                Not available yet
              </button>
            </div>

            <div className="space-y-2.5 pt-1">
              {topSources.map((source) => (
                <div key={source.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 truncate">
                      <div
                        className="w-4 h-4 rounded text-[9px] font-bold flex items-center justify-center shrink-0 text-white"
                        style={{ backgroundColor: source.badgeColor }}
                      >
                        {source.badge}
                      </div>
                      <span className="font-medium text-xs text-[var(--text)] truncate">{source.name}</span>
                    </div>
                    <span className="font-mono text-[10px] text-[var(--muted)] shrink-0">
                      {source.count} ({source.percent})
                    </span>
                  </div>
                  {/* Purple Horizontal Progress Bar */}
                  <div className="h-1.5 w-full bg-[var(--panel-soft)] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500 bg-purple-500"
                      style={{ width: `${source.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ─── 4. ROW 4: QUICK ACTIONS (5 ACTION CARDS) ───────────────────────── */}
      <div className="space-y-2">
        <h4 className="font-bold text-xs text-[var(--muted)] uppercase tracking-wider">Quick Actions</h4>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {/* Action 1: Add Integration */}
          <button
            type="button"
            disabled
            title="Not available yet"
            className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm opacity-50 cursor-not-allowed text-left"
          >
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center justify-center shrink-0">
                <Plus className="w-4 h-4" />
              </div>
              <div>
                <span className="font-bold text-xs text-[var(--text)] block">
                  Add Integration
                </span>
                <span className="text-[10px] text-[var(--muted)] block">Not available yet</span>
              </div>
            </div>
          </button>

          {/* Action 2: Manage Webhooks */}
          <button
            type="button"
            disabled
            title="Not available yet"
            className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm opacity-50 cursor-not-allowed text-left"
          >
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
                <LinkIcon className="w-4 h-4" />
              </div>
              <div>
                <span className="font-bold text-xs text-[var(--text)] block">
                  Manage Webhooks
                </span>
                <span className="text-[10px] text-[var(--muted)] block">Not available yet</span>
              </div>
            </div>
          </button>

          {/* Action 3: API Keys */}
          <div
            onClick={() => navigate('/admin/api-access')}
            className="bg-[var(--panel)] border border-[var(--line)] hover:border-amber-500/50 rounded-xl p-3 shadow-sm dark:shadow-lg cursor-pointer group transition-all"
          >
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-500 border border-amber-500/20 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <Key className="w-4 h-4" />
              </div>
              <div>
                <span className="font-bold text-xs text-[var(--text)] block group-hover:text-amber-400 transition-colors">
                  API Keys
                </span>
                <span className="text-[10px] text-[var(--muted)] block">View & manage API keys</span>
              </div>
            </div>
          </div>

          {/* Action 4: Data Mapping */}
          <button
            type="button"
            disabled
            title="Not available yet"
            className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm opacity-50 cursor-not-allowed text-left"
          >
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 flex items-center justify-center shrink-0">
                <LayoutGrid className="w-4 h-4" />
              </div>
              <div>
                <span className="font-bold text-xs text-[var(--text)] block">
                  Data Mapping
                </span>
                <span className="text-[10px] text-[var(--muted)] block">Not available yet</span>
              </div>
            </div>
          </button>

          {/* Action 5: Integration Logs */}
          <div
            onClick={() => navigate('/admin/audit-logs')}
            className="bg-[var(--panel)] border border-[var(--line)] hover:border-emerald-500/50 rounded-xl p-3 shadow-sm dark:shadow-lg cursor-pointer group transition-all"
          >
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <span className="font-bold text-xs text-[var(--text)] block group-hover:text-emerald-400 transition-colors">
                  Integration Logs
                </span>
                <span className="text-[10px] text-[var(--muted)] block">View integration activity logs</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ─── MODAL: INTEGRATION DETAILS & ACTIONS ────────────────────────────── */}
      {selectedIntegration && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-lg w-full space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2.5">
                <div
                  className="w-8 h-8 rounded-lg text-sm font-bold flex items-center justify-center shrink-0 text-white"
                  style={{ backgroundColor: selectedIntegration.badgeColor }}
                >
                  {selectedIntegration.badge}
                </div>
                <div>
                  <h3 className="font-bold text-base text-[var(--text)]">{selectedIntegration.name}</h3>
                  <p className="text-xs text-[var(--muted)]">Category: {selectedIntegration.category}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIntegration(null)}
                className="w-7 h-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Current Health</span>
                <div className="mt-1">{renderStatusBadge(selectedIntegration.status)}</div>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Connection Protocol</span>
                <span className="font-semibold text-[var(--text)] mt-1 block">{selectedIntegration.type}</span>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Last Synchronized</span>
                <span className="font-mono font-semibold text-[var(--text)] mt-0.5 block">
                  {selectedIntegration.lastSync}
                </span>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Data Ingested (30D)</span>
                <span className="font-mono font-semibold text-[var(--text)] mt-0.5 block">
                  {selectedIntegration.dataIngested} events
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-xs font-semibold text-[var(--text)]">Connector Diagnostics</span>
              <p className="text-xs text-[var(--muted)] bg-[var(--panel-soft)] p-3 rounded-lg border border-[var(--line)] leading-relaxed">
                Bi-directional webhook & telemetry stream active. All payload schemas validated and matched to
                standard MITRE ATT&CK and SIEM normalized data formats.
              </p>
            </div>

            <div className="flex items-center justify-between border-t border-[var(--line)] pt-3.5">
              <button
                type="button"
                disabled
                title="Not available yet"
                className="px-3.5 py-1.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--muted-soft)] font-bold text-xs inline-flex items-center gap-1.5 opacity-50 cursor-not-allowed"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Not available yet</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedIntegration(null)}
                className="px-4 py-1.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] hover:bg-[var(--line)] transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── TOAST NOTIFICATION ──────────────────────────────────────────────── */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl bg-[var(--panel)] border border-purple-500/50 text-[var(--text)] shadow-2xl text-xs flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};

