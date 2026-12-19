import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ScanSearch,
  CheckCircle2,
  RefreshCw,
  Calendar,
  Flame,
  Layers,
  Search,
  Download,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  Play,
  RotateCcw,
  SlidersHorizontal,
  ExternalLink,
  X,
  Clock,
  Globe,
  Network,
  Cpu,
  Cloud,
  Database,
  ShieldCheck,
  AlertTriangle,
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

export interface IScanVulnCounts {
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
}

export interface IRecentScan {
  id: string;
  name: string;
  target: string;
  scanType: string;
  typeBadge: string;
  status: 'completed' | 'running' | 'failed' | 'canceled';
  vulnerabilities: IScanVulnCounts | null;
  startedAt: string;
  duration: string;
}

export interface ITopVulnerableAsset {
  name: string;
  badge: string;
  count: number;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  severityColor: string;
  pct: number;
}

export interface IScanTypeItem {
  name: string;
  badge: string;
  count: number;
  change: string;
  color: string;
}

export interface IScheduledScan {
  id: string;
  name: string;
  target: string;
  schedule: string;
  nextRun: string;
  status: 'active' | 'paused';
}

export interface IScansKPIs {
  totalScans: { value: string; change: string; period: string };
  completedScans: { value: string; change: string; period: string };
  runningScans: { value: number; change: string; period: string };
  scheduledScans: { value: number; change: string; period: string };
  criticalFindings: { value: number; change: string; period: string };
  assetsScanned: { value: string; change: string; period: string };
}

// ─── Empty Initial State ──────────────────────────────────────────────────────

const EMPTY_KPIS: IScansKPIs = {
  totalScans: { value: '0', change: '0 queued', period: 'Last 30d' },
  completedScans: { value: '0', change: '0.0%', period: 'Last 30d' },
  runningScans: { value: 0, change: '0 failed', period: 'Last 30d' },
  scheduledScans: { value: 0, change: 'Active watchlist targets', period: 'Current' },
  criticalFindings: { value: 0, change: 'Critical alerts created', period: 'Last 30d' },
  assetsScanned: { value: '0', change: 'Items evaluated', period: 'Last 30d' },
};

// Custom Line Tooltip
interface CustomLineTooltipProps {
  active?: boolean;
  payload?: any[];
  label?: string;
}

const CustomScanActivityTooltip: React.FC<CustomLineTooltipProps> = ({ active, payload, label }) => {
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
            <span className="font-mono font-bold text-[var(--text)]">{entry.value}</span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const ScansPage: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState<boolean>(true);
  const [timeRange, setTimeRange] = useState<string>('30d');

  // Filter States
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<string>('5');

  // Data states
  const [kpis, setKpis] = useState<IScansKPIs>(EMPTY_KPIS);
  const [scanActivity, setScanActivity] = useState<any[]>([]);
  const [vulnsBySeverity, setVulnsBySeverity] = useState<any[]>([]);
  const [statusDistribution, setStatusDistribution] = useState<any[]>([]);
  const [recentScans, setRecentScans] = useState<IRecentScan[]>([]);
  const [topAssets, setTopAssets] = useState<ITopVulnerableAsset[]>([]);
  const [scanTypes, setScanTypes] = useState<IScanTypeItem[]>([]);
  const [scheduledScans, setScheduledScans] = useState<IScheduledScan[]>([]);

  // Modal & Toast
  const [selectedScan, setSelectedScan] = useState<IRecentScan | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  // Fetch summary from backend
  const fetchScansData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await adminClient.get('/monitoring/scans/summary', {
        params: { range: timeRange },
      });
      const data = res.data?.data;
      if (data) {
        if (data.kpis) setKpis(data.kpis);
        setScanActivity(Array.isArray(data.scanActivityOverTime) ? data.scanActivityOverTime : []);
        setVulnsBySeverity(Array.isArray(data.vulnerabilitiesBySeverity) ? data.vulnerabilitiesBySeverity : []);
        setStatusDistribution(Array.isArray(data.scanStatusDistribution) ? data.scanStatusDistribution : []);
        setRecentScans(Array.isArray(data.recentScans) ? data.recentScans : []);
        setTopAssets(Array.isArray(data.topVulnerableAssets) ? data.topVulnerableAssets : []);
        setScanTypes(Array.isArray(data.scanTypes) ? data.scanTypes : []);
        setScheduledScans(Array.isArray(data.scheduledScans) ? data.scheduledScans : []);
      }
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to load scans summary');
    } finally {
      setLoading(false);
    }
  }, [timeRange, showToast]);

  useEffect(() => {
    fetchScansData();
  }, [fetchScansData]);

  // Filtered recent scans
  const filteredScans = useMemo(() => {
    return recentScans.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (typeFilter !== 'all' && s.scanType !== typeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = s.name.toLowerCase().includes(q);
        const matchTarget = s.target.toLowerCase().includes(q);
        const matchType = s.scanType.toLowerCase().includes(q);
        if (!matchName && !matchTarget && !matchType) return false;
      }
      return true;
    });
  }, [recentScans, statusFilter, typeFilter, searchQuery]);

  // Badge Color Map for Scan Types
  const getBadgeColor = (badge: string) => {
    switch (badge) {
      case 'W':
        return 'bg-blue-600 text-white';
      case 'N':
        return 'bg-emerald-600 text-white';
      case 'A':
        return 'bg-purple-600 text-white';
      case 'C':
        return 'bg-amber-600 text-white';
      case 'D':
        return 'bg-rose-600 text-white';
      default:
        return 'bg-indigo-600 text-white';
    }
  };

  // Status Pill
  const renderStatusPill = (status: IRecentScan['status']) => {
    switch (status) {
      case 'completed':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
            Completed
          </span>
        );
      case 'running':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-blue-500/15 text-blue-500 border border-blue-500/30 flex items-center justify-center gap-1">
            <RefreshCw className="w-2.5 h-2.5 animate-spin" />
            <span>Running</span>
          </span>
        );
      case 'failed':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-rose-500/15 text-rose-500 border border-rose-500/30">
            Failed
          </span>
        );
      case 'canceled':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
            Canceled
          </span>
        );
    }
  };

  return (
    <div className="space-y-4 font-sans text-[var(--text)] pb-12">
      {/* ─── 1. TOP ROW: 6 KPI CARDS ────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Card 1: Total Scans */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-purple-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Total Scans</span>
            <div className="w-6 h-6 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center justify-center shrink-0">
              <ScanSearch className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.totalScans.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-purple-400 font-mono">{kpis.totalScans.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.totalScans.period}</span>
          </div>
        </div>

        {/* Card 2: Completed Scans */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-emerald-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Completed Scans</span>
            <div className="w-6 h-6 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.completedScans.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-emerald-500 font-mono">{kpis.completedScans.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.completedScans.period}</span>
          </div>
        </div>

        {/* Card 3: Running Scans */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-blue-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Running Scans</span>
            <div className="w-6 h-6 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
              <RefreshCw className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.runningScans.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-blue-400 font-mono">{kpis.runningScans.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.runningScans.period}</span>
          </div>
        </div>

        {/* Card 4: Scheduled Scans */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-purple-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Scheduled Scans</span>
            <div className="w-6 h-6 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center justify-center shrink-0">
              <Calendar className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.scheduledScans.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-purple-400 font-mono">{kpis.scheduledScans.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.scheduledScans.period}</span>
          </div>
        </div>

        {/* Card 5: Critical Findings */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-rose-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Critical Findings</span>
            <div className="w-6 h-6 rounded-lg bg-rose-500/10 text-rose-500 border border-rose-500/20 flex items-center justify-center shrink-0">
              <Flame className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.criticalFindings.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-rose-500 font-mono">{kpis.criticalFindings.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.criticalFindings.period}</span>
          </div>
        </div>

        {/* Card 6: Assets Scanned */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-emerald-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Assets Scanned</span>
            <div className="w-6 h-6 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <Layers className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.assetsScanned.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-emerald-500 font-mono">{kpis.assetsScanned.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.assetsScanned.period}</span>
          </div>
        </div>
      </div>

      {/* ─── 2. ROW 2: ACTIVITY OVER TIME + VULNS SEVERITY + STATUS DISTRIBUTION */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Card 1: Scan Activity Over Time (~6 cols) */}
        <div className="lg:col-span-6 xl:col-span-6 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
            <div>
              <h3 className="font-bold text-sm text-[var(--text)]">Scan Activity Over Time</h3>
              <div className="flex items-center gap-3 pt-1 text-[11px]">
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#10b981]" />
                  <span className="text-[var(--muted)] text-[10px]">Completed</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#3b82f6]" />
                  <span className="text-[var(--muted)] text-[10px]">Running</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#ef4444]" />
                  <span className="text-[var(--muted)] text-[10px]">Failed</span>
                </div>
              </div>
            </div>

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
              <LineChart data={scanActivity} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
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
                  ticks={[0, 25, 50, 75, 100, 125]}
                />
                <Tooltip content={<CustomScanActivityTooltip />} />
                {/* 1. Completed Line */}
                <Line
                  type="monotone"
                  dataKey="completed"
                  stroke="#10b981"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#10b981' }}
                  activeDot={{ r: 4 }}
                />
                {/* 2. Running Line */}
                <Line
                  type="monotone"
                  dataKey="running"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#3b82f6' }}
                  activeDot={{ r: 4 }}
                />
                {/* 3. Failed Line */}
                <Line
                  type="monotone"
                  dataKey="failed"
                  stroke="#ef4444"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#ef4444' }}
                  activeDot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Card 2: Vulnerabilities by Severity (~3 cols) */}
        <div className="lg:col-span-3 xl:col-span-3 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
            <h3 className="font-bold text-xs sm:text-sm text-[var(--text)]">Vulnerabilities by Severity</h3>
            <span className="text-[10px] text-[var(--muted)] font-mono">Last 30 Days</span>
          </div>

          <div className="flex flex-col items-center justify-center gap-3 py-2">
            {/* Donut Chart with Center Text */}
            <div className="relative w-32 h-32 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={vulnsBySeverity}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {vulnsBySeverity.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-base font-black text-[var(--text)] font-mono leading-tight">2,456</span>
                <span className="text-[8px] uppercase font-mono tracking-wider text-[var(--muted)]">Total</span>
              </div>
            </div>

            {/* Severity Breakdown Legend */}
            <div className="w-full space-y-1.5 text-xs">
              {vulnsBySeverity.map((sev) => (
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

        {/* Card 3: Scan Status Distribution (~3 cols) */}
        <div className="lg:col-span-3 xl:col-span-3 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
            <h3 className="font-bold text-xs sm:text-sm text-[var(--text)]">Scan Status Distribution</h3>
            <span className="text-[10px] text-[var(--muted)] font-mono">Last 30 Days</span>
          </div>

          <div className="flex flex-col items-center justify-center gap-3 py-2">
            {/* Donut Chart with Center Text */}
            <div className="relative w-32 h-32 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusDistribution}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {statusDistribution.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-base font-black text-[var(--text)] font-mono leading-tight">{kpis.totalScans.value}</span>
                <span className="text-[8px] uppercase font-mono tracking-wider text-[var(--muted)]">Total</span>
              </div>
            </div>

            {/* Status Breakdown Legend */}
            <div className="w-full space-y-1.5 text-xs">
              {statusDistribution.map((st) => (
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

      {/* ─── 3. ROW 3: RECENT SCANS TABLE + TOP VULNERABLE ASSETS ─────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Left: Recent Scans (~9.5 cols or ~80%) */}
        <div className="lg:col-span-9 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3.5">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
            <h3 className="font-bold text-sm text-[var(--text)]">Recent Scans</h3>

            <div className="flex flex-wrap items-center gap-2">
              {/* Search */}
              <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-soft)] pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search scans, assets, IP, domain..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400"
                />
              </div>

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Status</option>
                <option value="completed">Completed</option>
                <option value="running">Running</option>
                <option value="failed">Failed</option>
              </select>

              {/* Scan Types */}
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Scan Types</option>
                <option value="Web Application">Web Application</option>
                <option value="Network">Network</option>
                <option value="API">API</option>
                <option value="Cloud">Cloud</option>
                <option value="Database">Database</option>
              </select>

              {/* Severity */}
              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Severity</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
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
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Scan Name</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Target</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Scan Type</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-center">Status</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-center">Vulnerabilities</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Started At</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Duration</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {filteredScans.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-xs text-[var(--muted)]">
                      No security scans found matching query.
                    </td>
                  </tr>
                ) : (
                  filteredScans.map((scan) => (
                    <tr
                      key={scan.id}
                      className="hover:bg-[var(--panel-soft)]/60 transition-colors cursor-pointer"
                      onClick={() => setSelectedScan(scan)}
                    >
                      {/* Scan Name with Badge */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div
                            className={`w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center shrink-0 ${getBadgeColor(
                              scan.typeBadge
                            )}`}
                          >
                            {scan.typeBadge}
                          </div>
                          <span className="font-semibold text-xs text-[var(--text)] hover:text-purple-600 dark:hover:text-purple-400">
                            {scan.name}
                          </span>
                        </div>
                      </td>

                      {/* Target */}
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-[var(--muted)]">
                        {scan.target}
                      </td>

                      {/* Scan Type */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-[var(--muted)]">
                        {scan.scanType}
                      </td>

                      {/* Status */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-center">
                        {renderStatusPill(scan.status)}
                      </td>

                      {/* Vulnerabilities Chips */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-center">
                        {scan.vulnerabilities ? (
                          <div className="inline-flex items-center gap-1 font-mono text-[10px] font-bold">
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-500 border border-rose-500/40">
                              {scan.vulnerabilities.critical}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-500 border border-orange-500/40">
                              {scan.vulnerabilities.high}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-500 border border-amber-500/40">
                              {scan.vulnerabilities.medium}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-500 border border-blue-500/40">
                              {scan.vulnerabilities.low}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-500 border border-emerald-500/40">
                              {scan.vulnerabilities.info}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[var(--muted)] font-mono">-</span>
                        )}
                      </td>

                      {/* Started At */}
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-[var(--muted)]">
                        {scan.startedAt}
                      </td>

                      {/* Duration */}
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-[var(--text)]">
                        {scan.duration}
                      </td>

                      {/* Actions */}
                      <td
                        className="py-2.5 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedScan(scan)}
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

          {/* Pagination */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--muted)] pt-1">
            <div>
              Showing <span className="font-semibold text-[var(--text)]">{filteredScans.length > 0 ? 1 : 0}</span> to{' '}
              <span className="font-semibold text-[var(--text)]">{filteredScans.length}</span> of{' '}
              <span className="font-semibold text-[var(--text)]">{kpis.totalScans.value}</span> scans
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
                onClick={() => setCurrentPage(432)}
                className="px-2 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors text-xs"
              >
                432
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
                <option value="5">5 / page</option>
                <option value="10">10 / page</option>
                <option value="25">25 / page</option>
              </select>
            </div>
          </div>
        </div>

        {/* Right: Top Vulnerable Assets (~2.5 cols or ~20%) */}
        <div className="lg:col-span-3 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Top Vulnerable Assets</h4>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-[11px] text-[var(--muted-soft)] opacity-50 cursor-not-allowed font-medium"
              >
                Not available yet
              </button>
            </div>

            <div className="space-y-3.5 pt-3">
              {topAssets.map((asset) => {
                return (
                  <div key={asset.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5 truncate">
                        <div className="w-4 h-4 rounded text-[9px] font-bold bg-blue-600 text-white flex items-center justify-center shrink-0">
                          {asset.badge}
                        </div>
                        <span className="text-[var(--text)] font-mono text-[11px] truncate">
                          {asset.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono text-[10px] shrink-0">
                        <span className="font-bold text-[var(--text)]">{asset.count}</span>
                        <span
                          className="px-1 rounded text-[9px] font-semibold text-white"
                          style={{ backgroundColor: asset.severityColor }}
                        >
                          {asset.severity}
                        </span>
                      </div>
                    </div>
                    {/* Progress Bar */}
                    <div className="h-1.5 w-full bg-[var(--panel-soft)] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500 bg-blue-500"
                        style={{ width: `${asset.pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--line)] mt-3 text-center">
            <span className="text-[10px] text-[var(--muted)]">Scan telemetry aggregated across all hosts</span>
          </div>
        </div>
      </div>

      {/* ─── 4. ROW 4: SCAN TYPES + SCHEDULED SCANS ─────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Left: Scan Types (~5 cols) */}
        <div className="lg:col-span-5 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Scan Types</h4>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-[11px] text-[var(--muted-soft)] opacity-50 cursor-not-allowed font-medium"
              >
                Not available yet
              </button>
            </div>

            {/* 5 Items in Horizontal Row */}
            <div className="grid grid-cols-5 gap-2 pt-3">
              {scanTypes.map((st) => (
                <div
                  key={st.name}
                  className="bg-[var(--panel-soft)] border border-[var(--line)] rounded-lg p-2 flex flex-col justify-between hover:border-purple-400/50 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <div
                      className={`w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center shrink-0 ${getBadgeColor(
                        st.badge
                      )}`}
                    >
                      {st.badge}
                    </div>
                  </div>
                  <div className="mt-2">
                    <span className="text-[10px] font-medium text-[var(--muted)] block truncate">{st.name}</span>
                    <span className="text-sm font-black font-mono text-[var(--text)] block mt-0.5">
                      {st.count}
                    </span>
                    <span className="text-[9px] text-emerald-500 font-mono block mt-0.5">{st.change}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 text-[10px] text-[var(--muted)] mt-2 border-t border-[var(--line)]">
            Active scanning engines enabled across all 5 workload tiers
          </div>
        </div>

        {/* Right: Scheduled Scans (~7 cols) */}
        <div className="lg:col-span-7 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Scheduled Scans</h4>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-[11px] text-[var(--muted-soft)] opacity-50 cursor-not-allowed font-medium"
              >
                Not available yet
              </button>
            </div>

            <div className="overflow-x-auto pt-2">
              <table className="w-full text-left text-xs">
                <thead className="text-[var(--muted)] font-mono text-[10px] uppercase tracking-wider border-b border-[var(--line)]">
                  <tr>
                    <th className="py-2 px-2 font-semibold">Scan Name</th>
                    <th className="py-2 px-2 font-semibold">Target</th>
                    <th className="py-2 px-2 font-semibold">Schedule</th>
                    <th className="py-2 px-2 font-semibold">Next Run</th>
                    <th className="py-2 px-2 font-semibold text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {scheduledScans.map((sched) => (
                    <tr key={sched.id} className="hover:bg-[var(--panel-soft)]/50 transition-colors">
                      <td className="py-2 px-2 font-medium text-xs text-[var(--text)]">{sched.name}</td>
                      <td className="py-2 px-2 font-mono text-[11px] text-[var(--muted)]">{sched.target}</td>
                      <td className="py-2 px-2 text-[11px] text-[var(--muted)]">{sched.schedule}</td>
                      <td className="py-2 px-2 font-mono text-[11px] text-[var(--text)]">{sched.nextRun}</td>
                      <td className="py-2 px-2 text-center">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                          Active
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="pt-2 text-[10px] text-[var(--muted)] mt-2 border-t border-[var(--line)] flex items-center justify-between">
            <span>Automated recurring vulnerability discovery schedules</span>
            <button
              type="button"
              disabled
              title="Not available yet"
              className="text-[var(--muted-soft)] font-semibold opacity-50 cursor-not-allowed"
            >
              Not available yet
            </button>
          </div>
        </div>
      </div>

      {/* ─── MODAL: SCAN DETAILS & ACTIONS ──────────────────────────────────── */}
      {selectedScan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-lg w-full space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-7 h-7 rounded text-xs font-bold flex items-center justify-center shrink-0 ${getBadgeColor(
                    selectedScan.typeBadge
                  )}`}
                >
                  {selectedScan.typeBadge}
                </div>
                <div>
                  <h3 className="font-bold text-base text-[var(--text)]">{selectedScan.name}</h3>
                  <p className="text-xs text-[var(--muted)] font-mono">{selectedScan.target}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedScan(null)}
                className="w-7 h-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Execution Status</span>
                <div className="mt-1">{renderStatusPill(selectedScan.status)}</div>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Scan Duration</span>
                <span className="font-mono font-semibold text-[var(--text)] mt-1 block">
                  {selectedScan.duration}
                </span>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Scan Type</span>
                <span className="font-semibold text-[var(--text)] mt-0.5 block">{selectedScan.scanType}</span>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Started Timestamp</span>
                <span className="font-mono font-semibold text-[var(--text)] mt-0.5 block">
                  {selectedScan.startedAt}
                </span>
              </div>
            </div>

            {selectedScan.vulnerabilities && (
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-[var(--text)]">Findings Breakdown</span>
                <div className="grid grid-cols-5 gap-2 text-center">
                  <div className="p-2 rounded bg-rose-500/10 border border-rose-500/30">
                    <span className="text-[10px] text-rose-500 font-semibold block">Critical</span>
                    <span className="text-sm font-black text-rose-500 font-mono">
                      {selectedScan.vulnerabilities.critical}
                    </span>
                  </div>
                  <div className="p-2 rounded bg-orange-500/10 border border-orange-500/30">
                    <span className="text-[10px] text-orange-500 font-semibold block">High</span>
                    <span className="text-sm font-black text-orange-500 font-mono">
                      {selectedScan.vulnerabilities.high}
                    </span>
                  </div>
                  <div className="p-2 rounded bg-amber-500/10 border border-amber-500/30">
                    <span className="text-[10px] text-amber-500 font-semibold block">Medium</span>
                    <span className="text-sm font-black text-amber-500 font-mono">
                      {selectedScan.vulnerabilities.medium}
                    </span>
                  </div>
                  <div className="p-2 rounded bg-blue-500/10 border border-blue-500/30">
                    <span className="text-[10px] text-blue-500 font-semibold block">Low</span>
                    <span className="text-sm font-black text-blue-500 font-mono">
                      {selectedScan.vulnerabilities.low}
                    </span>
                  </div>
                  <div className="p-2 rounded bg-emerald-500/10 border border-emerald-500/30">
                    <span className="text-[10px] text-emerald-500 font-semibold block">Info</span>
                    <span className="text-sm font-black text-emerald-500 font-mono">
                      {selectedScan.vulnerabilities.info}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-[var(--line)] pt-3.5">
              <button
                type="button"
                disabled
                title="Not available yet"
                className="px-3 py-1.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--muted-soft)] font-bold text-xs inline-flex items-center gap-1.5 opacity-50 cursor-not-allowed"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Not available yet</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedScan(null)}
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

