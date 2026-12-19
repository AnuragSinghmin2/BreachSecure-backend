import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldAlert,
  Flame,
  AlertTriangle,
  AlertCircle,
  Info,
  CheckCircle2,
  Search,
  SlidersHorizontal,
  Download,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ArrowUpRight,
  Plus,
  Radio,
  Workflow,
  Sparkles,
  Plug,
  ExternalLink,
  X,
  Server,
  Globe,
  Database,
  Monitor,
  Cpu,
  Mail,
  Zap,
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

export interface IThreatAlert {
  id: string;
  title: string;
  subtitle: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  source: string;
  sourceType?: 'Alert' | 'MonitoringAlert' | 'IntelFinding';
  asset: string;
  status: 'open' | 'investigating' | 'in_progress' | 'resolved';
  detectedAt: string;
  details?: string;
}

export interface IThreatKPIs {
  totalAlerts: { value: string; change: string; period: string };
  criticalAlerts: { value: number; change: string; period: string };
  highAlerts: { value: number; change: string; period: string };
  mediumAlerts: { value: string; change: string; period: string };
  lowAlerts: { value: number; change: string; period: string };
  resolvedAlerts: { value: string; change: string; period: string };
}

// ─── Empty Initial State ──────────────────────────────────────────────────────

const EMPTY_KPIS: IThreatKPIs = {
  totalAlerts: { value: '0', change: '0 open', period: 'Last 24h' },
  criticalAlerts: { value: 0, change: '0.0%', period: 'Last 24h' },
  highAlerts: { value: 0, change: '0.0%', period: 'Last 24h' },
  mediumAlerts: { value: '0', change: '0.0%', period: 'Last 24h' },
  lowAlerts: { value: 0, change: '0.0%', period: 'Last 24h' },
  resolvedAlerts: { value: '0', change: '0.0%', period: 'Last 24h' },
};

// Custom Tooltip for Line Chart
interface CustomLineTooltipProps {
  active?: boolean;
  payload?: any[];
  label?: string;
}

const CustomAlertsLineTooltip: React.FC<CustomLineTooltipProps> = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-[var(--panel)] border border-[var(--line)] shadow-2xl rounded-xl p-3 text-xs min-w-[170px] space-y-1.5 backdrop-blur-md">
        <div className="font-mono text-[11px] text-[var(--muted)] font-semibold border-b border-[var(--line)] pb-1">
          May 19, {label}
        </div>
        {payload.map((entry) => (
          <div key={entry.name} className="flex items-center justify-between text-[11px]">
            <span className="capitalize font-medium" style={{ color: entry.color }}>
              {entry.name} Alerts
            </span>
            <span className="font-mono font-bold text-[var(--text)]">{entry.value}</span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const ThreatsAlertsPage: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState<boolean>(true);
  const [timeRange, setTimeRange] = useState<string>('24h');

  // Filter States
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<string>('10');

  // Data states
  const [kpis, setKpis] = useState<IThreatKPIs>(EMPTY_KPIS);
  const [alertsOverTime, setAlertsOverTime] = useState<any[]>([]);
  const [alertsBySeverity, setAlertsBySeverity] = useState<any[]>([]);
  const [alertsByStatus, setAlertsByStatus] = useState<any[]>([]);
  const [recentAlerts, setRecentAlerts] = useState<IThreatAlert[]>([]);
  const [topAssets, setTopAssets] = useState<any[]>([]);
  const [topSources, setTopSources] = useState<any[]>([]);
  const [threatFeed, setThreatFeed] = useState<any[]>([]);

  // Modal & Toast
  const [selectedAlert, setSelectedAlert] = useState<IThreatAlert | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  // Fetch summary from backend
  const fetchThreatsData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await adminClient.get('/monitoring/threats/summary', {
        params: { range: timeRange },
      });
      const data = res.data?.data;
      if (data) {
        if (data.kpis) setKpis(data.kpis);
        setAlertsOverTime(Array.isArray(data.alertsOverTime) ? data.alertsOverTime : []);
        setAlertsBySeverity(Array.isArray(data.alertsBySeverity) ? data.alertsBySeverity : []);
        setAlertsByStatus(Array.isArray(data.alertsByStatus) ? data.alertsByStatus : []);
        const assetsList = Array.isArray(data.topAffectedAssets) ? data.topAffectedAssets : [];
        const maxAsset = Math.max(1, ...assetsList.map((a: any) => Number(a.count || 0)));
        setTopAssets(assetsList.map((a: any) => ({ ...a, max: maxAsset })));
        setTopSources(Array.isArray(data.topThreatSources) ? data.topThreatSources : []);
        setThreatFeed(Array.isArray(data.threatIntelFeed) ? data.threatIntelFeed : []);
        setRecentAlerts(Array.isArray(data.recentAlerts) ? data.recentAlerts : []);
      }
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to load threats summary');
    } finally {
      setLoading(false);
    }
  }, [timeRange, showToast]);

  useEffect(() => {
    fetchThreatsData();
  }, [fetchThreatsData]);

  // Filtered Alerts Table
  const filteredAlerts = useMemo(() => {
    return recentAlerts.filter((a) => {
      if (severityFilter !== 'all' && a.severity !== severityFilter) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (sourceFilter !== 'all' && a.source !== sourceFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = a.title.toLowerCase().includes(q);
        const matchSub = a.subtitle.toLowerCase().includes(q);
        const matchAsset = a.asset.toLowerCase().includes(q);
        const matchSource = a.source.toLowerCase().includes(q);
        if (!matchTitle && !matchSub && !matchAsset && !matchSource) return false;
      }
      return true;
    });
  }, [recentAlerts, severityFilter, statusFilter, sourceFilter, searchQuery]);

  // Update Alert Status (real PATCH to backend)
  const handleUpdateStatus = async (alertId: string, newStatus: IThreatAlert['status']) => {
    try {
      const targetRow = recentAlerts.find((a) => a.id === alertId) || selectedAlert;
      await adminClient.patch(`/monitoring/alerts/${alertId}`, {
        status: newStatus === 'in_progress' ? 'investigating' : newStatus,
        sourceType: targetRow?.sourceType || 'Alert',
      });
      setRecentAlerts((prev) =>
        prev.map((a) => (a.id === alertId ? { ...a, status: newStatus } : a))
      );
      if (selectedAlert && selectedAlert.id === alertId) {
        setSelectedAlert({ ...selectedAlert, status: newStatus });
      }
      showToast(`Alert status updated to "${newStatus.replace('_', ' ')}"`);
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to update alert status');
    }
  };

  // Severity pill
  const renderSeverityBadge = (sev: IThreatAlert['severity']) => {
    switch (sev) {
      case 'critical':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-rose-500/15 text-rose-500 border border-rose-500/40">
            Critical
          </span>
        );
      case 'high':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-orange-500/15 text-orange-500 border border-orange-500/40">
            High
          </span>
        );
      case 'medium':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-500 border border-amber-500/40">
            Medium
          </span>
        );
      case 'low':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-blue-500/15 text-blue-500 border border-blue-500/40">
            Low
          </span>
        );
    }
  };

  // Status pill
  const renderStatusBadge = (status: IThreatAlert['status']) => {
    switch (status) {
      case 'open':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-blue-500/15 text-blue-500 border border-blue-500/30">
            Open
          </span>
        );
      case 'investigating':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-500 border border-amber-500/30">
            Investigating
          </span>
        );
      case 'in_progress':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-purple-500/15 text-purple-400 border border-purple-500/30">
            In Progress
          </span>
        );
      case 'resolved':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
            Resolved
          </span>
        );
    }
  };

  return (
    <div className="space-y-4 font-sans text-[var(--text)] pb-12">
      {/* ─── 1. TOP ROW: 6 KPI CARDS ────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Card 1: Total Alerts */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-purple-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Total Alerts</span>
            <div className="w-6 h-6 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.totalAlerts.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-purple-400 font-mono">{kpis.totalAlerts.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.totalAlerts.period}</span>
          </div>
        </div>

        {/* Card 2: Critical Alerts */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-rose-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Critical Alerts</span>
            <div className="w-6 h-6 rounded-lg bg-rose-500/10 text-rose-500 border border-rose-500/20 flex items-center justify-center shrink-0">
              <Flame className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.criticalAlerts.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-rose-500 font-mono">{kpis.criticalAlerts.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.criticalAlerts.period}</span>
          </div>
        </div>

        {/* Card 3: High Alerts */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-orange-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">High Alerts</span>
            <div className="w-6 h-6 rounded-lg bg-orange-500/10 text-orange-500 border border-orange-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.highAlerts.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-orange-500 font-mono">{kpis.highAlerts.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.highAlerts.period}</span>
          </div>
        </div>

        {/* Card 4: Medium Alerts */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-amber-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Medium Alerts</span>
            <div className="w-6 h-6 rounded-lg bg-amber-500/10 text-amber-500 border border-amber-500/20 flex items-center justify-center shrink-0">
              <AlertCircle className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.mediumAlerts.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-amber-500 font-mono">{kpis.mediumAlerts.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.mediumAlerts.period}</span>
          </div>
        </div>

        {/* Card 5: Low Alerts */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-blue-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Low Alerts</span>
            <div className="w-6 h-6 rounded-lg bg-blue-500/10 text-blue-500 border border-blue-500/20 flex items-center justify-center shrink-0">
              <Info className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.lowAlerts.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-blue-500 font-mono">{kpis.lowAlerts.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.lowAlerts.period}</span>
          </div>
        </div>

        {/* Card 6: Resolved Alerts */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-emerald-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Resolved Alerts</span>
            <div className="w-6 h-6 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.resolvedAlerts.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-emerald-500 font-mono">{kpis.resolvedAlerts.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.resolvedAlerts.period}</span>
          </div>
        </div>
      </div>

      {/* ─── 2. ROW 2: ALERTS OVER TIME + ALERTS BY SEVERITY + ALERTS BY STATUS ─ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Card 1: Alerts Over Time (~5.5 cols or ~46%) */}
        <div className="lg:col-span-6 xl:col-span-6 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
            <div>
              <h3 className="font-bold text-sm text-[var(--text)]">Alerts Over Time</h3>
              <div className="flex items-center gap-3 pt-1 text-[11px]">
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#ef4444]" />
                  <span className="text-[var(--muted)] text-[10px]">Critical</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#f97316]" />
                  <span className="text-[var(--muted)] text-[10px]">High</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#eab308]" />
                  <span className="text-[var(--muted)] text-[10px]">Medium</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#3b82f6]" />
                  <span className="text-[var(--muted)] text-[10px]">Low</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={timeRange}
                onChange={(e) => setTimeRange(e.target.value)}
                className="h-7 text-xs rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
              >
                <option value="24h">Last 24 Hours</option>
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last 30 Days</option>
              </select>

              <button
                type="button"
                disabled
                title="Not available yet"
                className="w-7 h-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center justify-center"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Line Chart */}
          <div className="h-56 sm:h-64 w-full pt-3">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={alertsOverTime} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" opacity={0.6} />
                <XAxis
                  dataKey="time"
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
                  tickFormatter={(val) => (val >= 1000 ? `${val / 1000}K` : `${val}`)}
                  ticks={[0, 300, 600, 900, 1200, 1500]}
                />
                <Tooltip content={<CustomAlertsLineTooltip />} />
                {/* 1. Critical Line */}
                <Line
                  type="monotone"
                  dataKey="critical"
                  stroke="#ef4444"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#ef4444' }}
                  activeDot={{ r: 4 }}
                />
                {/* 2. High Line */}
                <Line
                  type="monotone"
                  dataKey="high"
                  stroke="#f97316"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#f97316' }}
                  activeDot={{ r: 4 }}
                />
                {/* 3. Medium Line */}
                <Line
                  type="monotone"
                  dataKey="medium"
                  stroke="#eab308"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#eab308' }}
                  activeDot={{ r: 4 }}
                />
                {/* 4. Low Line */}
                <Line
                  type="monotone"
                  dataKey="low"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#3b82f6' }}
                  activeDot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Card 2: Alerts by Severity (~3 cols or ~27%) */}
        <div className="lg:col-span-3 xl:col-span-3 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
            <h3 className="font-bold text-xs sm:text-sm text-[var(--text)]">Alerts by Severity</h3>
            <span className="text-[10px] text-[var(--muted)] font-mono">Last 24 Hours</span>
          </div>

          <div className="flex flex-col items-center justify-center gap-3 py-2">
            {/* Donut Chart with Center Text */}
            <div className="relative w-32 h-32 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={alertsBySeverity}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {alertsBySeverity.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-base font-black text-[var(--text)] font-mono leading-tight">{kpis.totalAlerts.value}</span>
                <span className="text-[8px] uppercase font-mono tracking-wider text-[var(--muted)]">Total</span>
              </div>
            </div>

            {/* Severity Breakdown Legend */}
            <div className="w-full space-y-1.5 text-xs">
              {alertsBySeverity.map((sev) => (
                <div key={sev.name} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: sev.color }} />
                    <span className="text-[var(--text)] font-medium text-xs">{sev.name}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--muted)]">
                    {sev.value.toLocaleString()} ({sev.percent})
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Card 3: Alerts by Status (~3 cols or ~27%) */}
        <div className="lg:col-span-3 xl:col-span-3 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
            <h3 className="font-bold text-xs sm:text-sm text-[var(--text)]">Alerts by Status</h3>
            <span className="text-[10px] text-[var(--muted)] font-mono">Last 24 Hours</span>
          </div>

          <div className="flex flex-col items-center justify-center gap-3 py-2">
            {/* Donut Chart with Center Text */}
            <div className="relative w-32 h-32 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={alertsByStatus}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {alertsByStatus.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-base font-black text-[var(--text)] font-mono leading-tight">{kpis.totalAlerts.value}</span>
                <span className="text-[8px] uppercase font-mono tracking-wider text-[var(--muted)]">Total</span>
              </div>
            </div>

            {/* Status Breakdown Legend */}
            <div className="w-full space-y-1.5 text-xs">
              {alertsByStatus.map((st) => (
                <div key={st.name} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: st.color }} />
                    <span className="text-[var(--text)] font-medium text-xs">{st.name}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--muted)]">
                    {st.value.toLocaleString()} ({st.percent})
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ─── 3. ROW 3: RECENT ALERTS FULL-WIDTH TABLE ───────────────────────── */}
      <div className="w-full bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3.5">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
          <h3 className="font-bold text-sm text-[var(--text)]">Recent Alerts</h3>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search Input */}
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-soft)] pointer-events-none" />
              <input
                type="text"
                placeholder="Search alerts, IP, asset, rule..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400"
              />
            </div>

            {/* Severity Filter */}
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>

            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Status</option>
              <option value="open">Open</option>
              <option value="investigating">Investigating</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
            </select>

            {/* Sources Filter */}
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Sources</option>
              <option value="Security Scanner">Security Scanner</option>
              <option value="EDR / Endpoint">EDR / Endpoint</option>
              <option value="Network Monitor">Network Monitor</option>
              <option value="Email Security">Email Security</option>
              <option value="SIEM / Logs">SIEM / Logs</option>
              <option value="API Gateway">API Gateway</option>
            </select>

            {/* Reset Filters Button */}
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSeverityFilter('all');
                setStatusFilter('all');
                setSourceFilter('all');
              }}
              className="h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] hover:border-purple-400 text-xs text-[var(--text)] inline-flex items-center gap-1.5 transition-colors"
            >
              <SlidersHorizontal className="w-3 h-3 text-[var(--muted)]" />
              <span>Reset</span>
            </button>

            {/* Export Button */}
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

        {/* Full-Width Table */}
        <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--panel-soft)] text-[var(--muted)] font-mono text-[10px] uppercase tracking-wider border-b border-[var(--line)]">
              <tr>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Alert</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-center">Severity</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Source</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Asset</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-center">Status</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Detected At</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {filteredAlerts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-[var(--muted)]">
                    No threat alerts found matching criteria.
                  </td>
                </tr>
              ) : (
                filteredAlerts.map((alert) => (
                  <tr
                    key={alert.id}
                    className="hover:bg-[var(--panel-soft)]/60 transition-colors cursor-pointer"
                    onClick={() => setSelectedAlert(alert)}
                  >
                    {/* Alert Title & Subtitle */}
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] flex items-center justify-center shrink-0">
                          {alert.severity === 'critical' || alert.severity === 'high' ? (
                            <Flame className="w-3.5 h-3.5 text-rose-500" />
                          ) : (
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                          )}
                        </div>
                        <div>
                          <div className="font-semibold text-xs text-[var(--text)] hover:text-purple-600 dark:hover:text-purple-400">
                            {alert.title}
                          </div>
                          <div className="text-[10px] text-[var(--muted)]">{alert.subtitle}</div>
                        </div>
                      </div>
                    </td>

                    {/* Severity */}
                    <td className="py-2.5 px-3 whitespace-nowrap text-center">
                      {renderSeverityBadge(alert.severity)}
                    </td>

                    {/* Source */}
                    <td className="py-2.5 px-3 whitespace-nowrap text-[var(--muted)] font-medium">
                      {alert.source}
                    </td>

                    {/* Asset */}
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-[var(--text)]">
                      {alert.asset}
                    </td>

                    {/* Status */}
                    <td className="py-2.5 px-3 whitespace-nowrap text-center">
                      {renderStatusBadge(alert.status)}
                    </td>

                    {/* Detected At */}
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-[var(--muted)]">
                      {alert.detectedAt}
                    </td>

                    {/* Actions */}
                    <td
                      className="py-2.5 px-3 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedAlert(alert)}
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
            Showing <span className="font-semibold text-[var(--text)]">{filteredAlerts.length > 0 ? 1 : 0}</span> to{' '}
            <span className="font-semibold text-[var(--text)]">{filteredAlerts.length}</span> of{' '}
            <span className="font-semibold text-[var(--text)]">{kpis.totalAlerts.value}</span> alerts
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
              onClick={() => setCurrentPage(407)}
              className="px-2 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors text-xs"
            >
              407
            </button>

            <button
              type="button"
              className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              onClick={() => setCurrentPage(currentPage + 1)}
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

      {/* ─── 4. ROW 4: TOP AFFECTED ASSETS + TOP SOURCES + THREAT INTEL FEED ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        {/* Card 1: Top Affected Assets */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Top Affected Assets</h4>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-[11px] text-[var(--muted-soft)] opacity-50 cursor-not-allowed font-medium"
              >
                Not available yet
              </button>
            </div>

            <div className="space-y-3 pt-3">
              {topAssets.map((asset) => {
                const pct = Math.min(100, Math.round((asset.count / asset.max) * 100));
                return (
                  <div key={asset.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--text)] font-medium truncate">{asset.name}</span>
                      <span className="font-mono text-xs font-bold text-[var(--text)]">{asset.count}</span>
                    </div>
                    {/* Horizontal Progress Bar */}
                    <div className="h-1.5 w-full bg-[var(--panel-soft)] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, backgroundColor: asset.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Card 2: Top Threat Sources */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Top Threat Sources</h4>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-[11px] text-[var(--muted-soft)] opacity-50 cursor-not-allowed font-medium"
              >
                Not available yet
              </button>
            </div>

            <div className="space-y-3 pt-3">
              {topSources.map((src) => {
                return (
                  <div key={src.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <div
                          className="w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center shrink-0 text-white"
                          style={{ backgroundColor: src.color }}
                        >
                          {src.badge}
                        </div>
                        <span className="text-[var(--text)] font-medium truncate">{src.name}</span>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--muted)]">
                        {src.count.toLocaleString()} ({src.percent})
                      </span>
                    </div>
                    {/* Horizontal Progress Bar */}
                    <div className="h-1.5 w-full bg-[var(--panel-soft)] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${src.percent}`, backgroundColor: src.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Card 3: Threat Intelligence Feed */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Threat Intelligence Feed</h4>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-[10px] text-emerald-500 font-mono font-semibold">Live Feed</span>
              </div>
            </div>

            <div className="space-y-3 pt-3">
              {threatFeed.map((feed) => {
                return (
                  <div
                    key={feed.id}
                    className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] hover:border-purple-400 transition-colors flex items-start justify-between gap-2"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-semibold text-xs text-[var(--text)] truncate">{feed.title}</div>
                      <div className="text-[10px] text-[var(--muted)] truncate">{feed.subtitle}</div>
                    </div>
                    <span className="text-[10px] font-mono text-[var(--muted-soft)] whitespace-nowrap shrink-0">
                      {feed.timeAgo}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* ─── 5. ROW 5: QUICK ACTIONS (5 HORIZONTAL CARDS) ───────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {/* Action 1: Create Alert Rule */}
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
                Create Alert Rule
              </span>
              <span className="text-[10px] text-[var(--muted)] block">Not available yet</span>
            </div>
          </div>
        </button>

        {/* Action 2: View All Alerts */}
        <div
          onClick={() => navigate('/admin/monitoring')}
          className="bg-[var(--panel)] border border-[var(--line)] hover:border-blue-500/50 rounded-xl p-3 shadow-sm dark:shadow-lg cursor-pointer group transition-all"
        >
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Radio className="w-4 h-4" />
            </div>
            <div>
              <span className="font-bold text-xs text-[var(--text)] block group-hover:text-blue-400 transition-colors">
                Monitor Dashboard
              </span>
              <span className="text-[10px] text-[var(--muted)] block">Browse live alert telemetry</span>
            </div>
          </div>
        </div>

        {/* Action 3: Incident Response */}
        <button
          type="button"
          disabled
          title="Not available yet"
          className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm opacity-50 cursor-not-allowed text-left"
        >
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-500 border border-rose-500/20 flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4" />
            </div>
            <div>
              <span className="font-bold text-xs text-[var(--text)] block">
                Incident Response
              </span>
              <span className="text-[10px] text-[var(--muted)] block">Not available yet</span>
            </div>
          </div>
        </button>

        {/* Action 4: Threat Investigation */}
        <div
          onClick={() => navigate('/admin/osint')}
          className="bg-[var(--panel)] border border-[var(--line)] hover:border-amber-500/50 rounded-xl p-3 shadow-sm dark:shadow-lg cursor-pointer group transition-all"
        >
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-500 border border-amber-500/20 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <span className="font-bold text-xs text-[var(--text)] block group-hover:text-amber-400 transition-colors">
                Threat Investigation
              </span>
              <span className="text-[10px] text-[var(--muted)] block">Open OSINT investigation hub</span>
            </div>
          </div>
        </div>

        {/* Action 5: Integrations */}
        <div
          onClick={() => navigate('/admin/integrations')}
          className="bg-[var(--panel)] border border-[var(--line)] hover:border-emerald-500/50 rounded-xl p-3 shadow-sm dark:shadow-lg cursor-pointer group transition-all"
        >
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Plug className="w-4 h-4" />
            </div>
            <div>
              <span className="font-bold text-xs text-[var(--text)] block group-hover:text-emerald-400 transition-colors">
                Integrations
              </span>
              <span className="text-[10px] text-[var(--muted)] block">View webhook & Slack channels</span>
            </div>
          </div>
        </div>
      </div>

      {/* ─── MODAL: ALERT DETAILS & ACTION ───────────────────────────────────── */}
      {selectedAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-lg w-full space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div>
                <h3 className="font-bold text-base text-[var(--text)]">{selectedAlert.title}</h3>
                <p className="text-xs text-[var(--muted)]">{selectedAlert.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAlert(null)}
                className="w-7 h-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Severity</span>
                <div className="mt-1">{renderSeverityBadge(selectedAlert.severity)}</div>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Status</span>
                <div className="mt-1">{renderStatusBadge(selectedAlert.status)}</div>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Source</span>
                <span className="font-semibold text-[var(--text)] mt-0.5 block">{selectedAlert.source}</span>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Target Asset</span>
                <span className="font-mono font-semibold text-[var(--text)] mt-0.5 block">
                  {selectedAlert.asset}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-xs font-semibold text-[var(--text)]">Telemetry Analysis</span>
              <p className="text-xs text-[var(--muted)] bg-[var(--panel-soft)] p-3 rounded-lg border border-[var(--line)] leading-relaxed">
                {selectedAlert.details ||
                  'Automated telemetry stream matched high-confidence detection signature.'}
              </p>
            </div>

            <div className="space-y-1.5 pt-2">
              <span className="text-xs font-semibold text-[var(--text)]">Change Threat Status</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleUpdateStatus(selectedAlert.id, 'open')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${selectedAlert.status === 'open'
                    ? 'bg-blue-500/20 text-blue-500 border-blue-500'
                    : 'bg-[var(--panel-soft)] text-[var(--muted)] border-[var(--line)] hover:text-[var(--text)]'
                    }`}
                >
                  Open
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdateStatus(selectedAlert.id, 'investigating')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${selectedAlert.status === 'investigating'
                    ? 'bg-amber-500/20 text-amber-500 border-amber-500'
                    : 'bg-[var(--panel-soft)] text-[var(--muted)] border-[var(--line)] hover:text-[var(--text)]'
                    }`}
                >
                  Investigating
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdateStatus(selectedAlert.id, 'in_progress')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${selectedAlert.status === 'in_progress'
                    ? 'bg-purple-500/20 text-purple-400 border-purple-500'
                    : 'bg-[var(--panel-soft)] text-[var(--muted)] border-[var(--line)] hover:text-[var(--text)]'
                    }`}
                >
                  In Progress
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdateStatus(selectedAlert.id, 'resolved')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${selectedAlert.status === 'resolved'
                    ? 'bg-emerald-500/20 text-emerald-500 border-emerald-500'
                    : 'bg-[var(--panel-soft)] text-[var(--muted)] border-[var(--line)] hover:text-[var(--text)]'
                    }`}
                >
                  Resolved
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--line)] pt-3.5">
              <button
                type="button"
                onClick={() => setSelectedAlert(null)}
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
