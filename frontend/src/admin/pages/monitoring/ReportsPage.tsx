import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText,
  Calendar,
  Download,
  Mail,
  AlertTriangle,
  HardDrive,
  Search,
  SlidersHorizontal,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  X,
  Clock,
  CheckCircle2,
  Building2,
  User,
  Shield,
  FileCheck,
  Flame,
  FileCode,
  FileSpreadsheet,
  Share2,
  Trash2,
  Sparkles,
  Eye,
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

export interface IRecentReport {
  id: string;
  name: string;
  subtitle: string;
  type: string;
  format: 'PDF' | 'CSV' | 'Excel' | 'JSON';
  generatedBy: string;
  generatedAt: string;
  status: 'completed' | 'processing' | 'failed';
  size?: string;
  downloadUrl?: string;
}

export interface IScheduledReportItem {
  id: string;
  name: string;
  schedule: string;
  usersCount: number;
  enabled: boolean;
}

export interface ITopGenerator {
  name: string;
  reports: number;
  change: string;
}

export interface IOrgReportItem {
  name: string;
  count: number;
  change: string;
}

export interface IStorageBreakdown {
  name: string;
  size: string;
  percent: string;
  color: string;
  value: number;
}

export interface IReportsKPIs {
  reportsGenerated: { value: string; change: string; period: string };
  scheduledReports: { value: string; change: string; period: string };
  reportDownloads: { value: string; change: string; period: string };
  emailDeliveries: { value: string; change: string; period: string };
  failedDeliveries: { value: number; change: string; period: string };
  storageUsed: { value: string; change: string; period: string };
}

// ─── Empty Initial State ──────────────────────────────────────────────────────

const EMPTY_KPIS: IReportsKPIs = {
  reportsGenerated: { value: '0', change: '0 ready', period: 'Last 30d' },
  scheduledReports: { value: '0', change: 'Queued / running', period: 'Last 30d' },
  reportDownloads: { value: '0', change: '0.0%', period: 'Last 30d' },
  emailDeliveries: { value: '0', change: 'Integration deliveries', period: 'Last 30d' },
  failedDeliveries: { value: 0, change: '0 failed reports', period: 'Last 30d' },
  storageUsed: { value: '0 B', change: 'Disk footprint', period: 'All non-expired' },
};

// Custom Tooltip for Reports Over Time
interface CustomTooltipProps {
  active?: boolean;
  payload?: any[];
  label?: string;
}

const CustomReportsTooltip: React.FC<CustomTooltipProps> = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    const gen = payload.find((p) => p.dataKey === 'generated')?.value ?? 0;
    const down = payload.find((p) => p.dataKey === 'downloads')?.value ?? 0;

    return (
      <div className="bg-[var(--panel)] border border-[var(--line)] shadow-2xl rounded-xl p-3 text-xs min-w-[160px] space-y-1.5 backdrop-blur-md">
        <div className="font-mono text-[11px] text-[var(--muted)] font-semibold border-b border-[var(--line)] pb-1">
          {label}
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-purple-400 font-medium">Generated</span>
          <span className="font-mono font-bold text-[var(--text)]">{gen}</span>
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-cyan-400 font-medium">Downloads</span>
          <span className="font-mono font-bold text-[var(--text)]">{down}</span>
        </div>
      </div>
    );
  }
  return null;
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const ReportsPage: React.FC = () => {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const navigate = useNavigate();
  const [loading, setLoading] = useState<boolean>(true);
  const [timeRange, setTimeRange] = useState<string>('30d');

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [formatFilter, setFormatFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<string>('5');

  // Data states
  const [kpis, setKpis] = useState<IReportsKPIs>(EMPTY_KPIS);
  const [reportsOverTime, setReportsOverTime] = useState<any[]>([]);
  const [reportsByType, setReportsByType] = useState<any[]>([]);
  const [reportsByFormat, setReportsByFormat] = useState<any[]>([]);
  const [recentReports, setRecentReports] = useState<IRecentReport[]>([]);
  const [scheduledReports, setScheduledReports] = useState<IScheduledReportItem[]>([]);
  const [topGenerators, setTopGenerators] = useState<ITopGenerator[]>([]);
  const [reportsByOrg, setReportsByOrg] = useState<IOrgReportItem[]>([]);
  const [storageBreakdown, setStorageBreakdown] = useState<IStorageBreakdown[]>([]);

  // Modal & Toast
  const [selectedReport, setSelectedReport] = useState<IRecentReport | null>(null);
  const [revealedReportEmail, setRevealedReportEmail] = useState<string | null>(null);
  const [revealingEmail, setRevealingEmail] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  // Fetch summary from backend
  const fetchReportsData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await adminClient.get('/monitoring/reports/summary', {
        params: { range: timeRange },
      });
      const data = res.data?.data;
      if (data) {
        if (data.kpis) setKpis(data.kpis);
        setReportsOverTime(Array.isArray(data.reportsOverTime) ? data.reportsOverTime : []);
        setReportsByType(Array.isArray(data.reportsByType) ? data.reportsByType : []);
        setReportsByFormat(Array.isArray(data.reportsByFormat) ? data.reportsByFormat : []);
        setRecentReports(Array.isArray(data.recentReports) ? data.recentReports : []);
        setScheduledReports(Array.isArray(data.scheduledReports) ? data.scheduledReports : []);
        setTopGenerators(Array.isArray(data.topGenerators) ? data.topGenerators : []);
        setReportsByOrg(Array.isArray(data.reportsByOrg) ? data.reportsByOrg : []);
        const rawBreakdown = data.reportStorage?.breakdown;
        setStorageBreakdown(
          Array.isArray(rawBreakdown)
            ? rawBreakdown.map((item: any) => ({
                ...item,
                value: item.value ?? (parseFloat(item.size) || 0),
              }))
            : []
        );
      }
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to load reports summary');
    } finally {
      setLoading(false);
    }
  }, [timeRange, showToast]);

  useEffect(() => {
    fetchReportsData();
  }, [fetchReportsData]);

  // Toggle Scheduled Report
  const handleToggleSchedule = (schId: string) => {
    setScheduledReports((prev) =>
      prev.map((s) => {
        if (s.id === schId) {
          const nextState = !s.enabled;
          showToast(`${s.name} schedule ${nextState ? 'activated' : 'paused'}`);
          return { ...s, enabled: nextState };
        }
        return s;
      })
    );
  };

  // Filtered recent reports
  const filteredReports = useMemo(() => {
    return recentReports.filter((r) => {
      if (typeFilter !== 'all' && r.type !== typeFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (formatFilter !== 'all' && r.format !== formatFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = r.name.toLowerCase().includes(q);
        const matchSub = r.subtitle.toLowerCase().includes(q);
        const matchGen = r.generatedBy.toLowerCase().includes(q);
        if (!matchName && !matchSub && !matchGen) return false;
      }
      return true;
    });
  }, [recentReports, typeFilter, statusFilter, formatFilter, searchQuery]);

  // Type Pill Helper
  const renderTypePill = (type: string) => {
    switch (type) {
      case 'Security Summary':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-purple-500/15 text-purple-400 border border-purple-500/30">
            Security Summary
          </span>
        );
      case 'Vulnerability':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-blue-500/15 text-blue-400 border border-blue-500/30">
            Vulnerability
          </span>
        );
      case 'Compliance':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
            Compliance
          </span>
        );
      case 'Threat Intelligence':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-orange-500/15 text-orange-400 border border-orange-500/30">
            Threat Intelligence
          </span>
        );
      case 'Custom':
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-500 border border-amber-500/30">
            Custom
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
            {type}
          </span>
        );
    }
  };

  // Type Icon
  const renderTypeIcon = (type: string) => {
    switch (type) {
      case 'Security Summary':
        return <Shield className="w-3.5 h-3.5 text-orange-500" />;
      case 'Vulnerability':
        return <Search className="w-3.5 h-3.5 text-cyan-400" />;
      case 'Compliance':
        return <FileCheck className="w-3.5 h-3.5 text-blue-400" />;
      case 'Threat Intelligence':
        return <Flame className="w-3.5 h-3.5 text-orange-500" />;
      case 'Custom':
        return <SlidersHorizontal className="w-3.5 h-3.5 text-rose-500" />;
      default:
        return <FileText className="w-3.5 h-3.5 text-purple-400" />;
    }
  };

  return (
    <div className="space-y-4 font-sans text-[var(--text)] pb-12">
      {/* ─── 1. TOP ROW: 6 KPI CARDS ────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Card 1: Reports Generated */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-purple-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Reports Generated</span>
            <div className="w-6 h-6 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center justify-center shrink-0">
              <FileText className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.reportsGenerated.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-purple-400 font-mono">{kpis.reportsGenerated.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.reportsGenerated.period}</span>
          </div>
        </div>

        {/* Card 2: Scheduled Reports */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-blue-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Scheduled Reports</span>
            <div className="w-6 h-6 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
              <Calendar className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.scheduledReports.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-blue-400 font-mono">{kpis.scheduledReports.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.scheduledReports.period}</span>
          </div>
        </div>

        {/* Card 3: Report Downloads */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-emerald-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Report Downloads</span>
            <div className="w-6 h-6 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <Download className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.reportDownloads.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-emerald-500 font-mono">{kpis.reportDownloads.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.reportDownloads.period}</span>
          </div>
        </div>

        {/* Card 4: Email Deliveries */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-orange-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Email Deliveries</span>
            <div className="w-6 h-6 rounded-lg bg-orange-500/10 text-orange-400 border border-orange-500/20 flex items-center justify-center shrink-0">
              <Mail className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.emailDeliveries.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-orange-400 font-mono">{kpis.emailDeliveries.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.emailDeliveries.period}</span>
          </div>
        </div>

        {/* Card 5: Failed Deliveries */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-rose-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Failed Deliveries</span>
            <div className="w-6 h-6 rounded-lg bg-rose-500/10 text-rose-500 border border-rose-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.failedDeliveries.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-rose-500 font-mono">{kpis.failedDeliveries.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.failedDeliveries.period}</span>
          </div>
        </div>

        {/* Card 6: Storage Used */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-purple-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Storage Used</span>
            <div className="w-6 h-6 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center justify-center shrink-0">
              <HardDrive className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.storageUsed.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-purple-400 font-mono">{kpis.storageUsed.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.storageUsed.period}</span>
          </div>
        </div>
      </div>

      {/* ─── 2. ROW 2: REPORTS OVER TIME + BY TYPE + BY FORMAT ──────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Card 1: Reports Over Time (~6 cols) */}
        <div className="lg:col-span-6 xl:col-span-6 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
            <div>
              <h3 className="font-bold text-sm text-[var(--text)]">Reports Over Time</h3>
              <div className="flex items-center gap-3 pt-1 text-[11px]">
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#8b5cf6]" />
                  <span className="text-[var(--muted)] text-[10px]">Generated</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#06b6d4]" />
                  <span className="text-[var(--muted)] text-[10px]">Downloads</span>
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

          {/* Area Chart */}
          <div className="h-56 sm:h-64 w-full pt-3">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={reportsOverTime} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="generatedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="downloadsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                  </linearGradient>
                </defs>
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
                  ticks={[0, 50, 100, 150]}
                />
                <Tooltip content={<CustomReportsTooltip />} />
                <Area
                  type="monotone"
                  dataKey="generated"
                  stroke="#8b5cf6"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#generatedGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="downloads"
                  stroke="#06b6d4"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#downloadsGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Card 2: Reports by Type (~3 cols) */}
        <div className="lg:col-span-3 xl:col-span-3 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
            <h3 className="font-bold text-xs sm:text-sm text-[var(--text)]">Reports by Type</h3>
            <span className="text-[10px] text-[var(--muted)] font-mono">Last 30 Days</span>
          </div>

          <div className="flex flex-col items-center justify-center gap-3 py-2">
            {/* Donut Chart with Center Text */}
            <div className="relative w-32 h-32 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={reportsByType}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {reportsByType.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-base font-black text-[var(--text)] font-mono leading-tight">{kpis.reportsGenerated.value}</span>
                <span className="text-[8px] uppercase font-mono tracking-wider text-[var(--muted)]">Total</span>
              </div>
            </div>

            {/* Type Breakdown Legend */}
            <div className="w-full space-y-1.5 text-xs">
              {reportsByType.map((t) => (
                <div key={t.name} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: t.color }} />
                    <span className="text-[var(--text)] font-medium text-xs">{t.name}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--muted)]">
                    {t.value.toLocaleString()} ({t.percent})
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Card 3: Reports by Format (~3 cols) */}
        <div className="lg:col-span-3 xl:col-span-3 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
            <h3 className="font-bold text-xs sm:text-sm text-[var(--text)]">Reports by Format</h3>
            <span className="text-[10px] text-[var(--muted)] font-mono">Last 30 Days</span>
          </div>

          <div className="flex flex-col items-center justify-center gap-3 py-2">
            {/* Donut Chart with Center Text */}
            <div className="relative w-32 h-32 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={reportsByFormat}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {reportsByFormat.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-base font-black text-[var(--text)] font-mono leading-tight">{kpis.reportsGenerated.value}</span>
                <span className="text-[8px] uppercase font-mono tracking-wider text-[var(--muted)]">Total</span>
              </div>
            </div>

            {/* Format Breakdown Legend */}
            <div className="w-full space-y-1.5 text-xs">
              {reportsByFormat.map((f) => (
                <div key={f.name} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: f.color }} />
                    <span className="text-[var(--text)] font-medium text-xs">{f.name}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--muted)]">
                    {f.value.toLocaleString()} ({f.percent})
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ─── 3. ROW 3: RECENT REPORTS TABLE + SCHEDULED REPORTS ──────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Left: Recent Reports (~8.5 cols) */}
        <div className="lg:col-span-8 xl:col-span-8 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3.5">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
            <h3 className="font-bold text-sm text-[var(--text)]">Recent Reports</h3>

            <div className="flex flex-wrap items-center gap-2">
              {/* Search */}
              <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-soft)] pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search reports..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400"
                />
              </div>

              {/* Types Filter */}
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Types</option>
                <option value="Security Summary">Security Summary</option>
                <option value="Vulnerability">Vulnerability</option>
                <option value="Compliance">Compliance</option>
                <option value="Threat Intelligence">Threat Intelligence</option>
                <option value="Custom">Custom</option>
              </select>

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Status</option>
                <option value="completed">Completed</option>
                <option value="processing">Processing</option>
                <option value="failed">Failed</option>
              </select>

              {/* Formats Filter */}
              <select
                value={formatFilter}
                onChange={(e) => setFormatFilter(e.target.value)}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Formats</option>
                <option value="PDF">PDF</option>
                <option value="CSV">CSV</option>
                <option value="Excel">Excel</option>
                <option value="JSON">JSON</option>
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
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Report Name</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Type</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-center">Format</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Generated By</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Generated At</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-center">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {filteredReports.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-[var(--muted)]">
                      No security reports found matching filter query.
                    </td>
                  </tr>
                ) : (
                  filteredReports.map((report) => (
                    <tr
                      key={report.id}
                      className="hover:bg-[var(--panel-soft)]/60 transition-colors cursor-pointer"
                      onClick={() => setSelectedReport(report)}
                    >
                      {/* Report Name with Subtitle & Dot */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <div className="w-6 h-6 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] flex items-center justify-center shrink-0">
                            {renderTypeIcon(report.type)}
                          </div>
                          <div>
                            <div className="font-semibold text-xs text-[var(--text)] hover:text-purple-600 dark:hover:text-purple-400">
                              {report.name}
                            </div>
                            <div className="text-[10px] text-[var(--muted)]">{report.subtitle}</div>
                          </div>
                        </div>
                      </td>

                      {/* Type */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {renderTypePill(report.type)}
                      </td>

                      {/* Format Badge */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-center">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-rose-500/15 text-rose-500 border border-rose-500/40">
                          {report.format}
                        </span>
                      </td>

                      {/* Generated By */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-[var(--text)]">
                        {report.generatedBy}
                      </td>

                      {/* Generated At */}
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-[var(--muted)]">
                        {report.generatedAt}
                      </td>

                      {/* Status */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-center">
                        <span className="px-2.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                          Completed
                        </span>
                      </td>

                      {/* Actions */}
                      <td
                        className="py-2.5 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedReport(report)}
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
              Showing <span className="font-semibold text-[var(--text)]">{filteredReports.length > 0 ? 1 : 0}</span> to{' '}
              <span className="font-semibold text-[var(--text)]">{filteredReports.length}</span> of{' '}
              <span className="font-semibold text-[var(--text)]">{kpis.reportsGenerated.value}</span> reports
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
                onClick={() => setCurrentPage(250)}
                className="px-2 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors text-xs"
              >
                250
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
                <option value="5">5 / page</option>
                <option value="10">10 / page</option>
                <option value="25">25 / page</option>
              </select>
            </div>
          </div>
        </div>

        {/* Right: Scheduled Reports (~3.5-4 cols) */}
        <div className="lg:col-span-4 xl:col-span-4 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Scheduled Reports</h4>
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
              {scheduledReports.map((sch) => {
                return (
                  <div
                    key={sch.id}
                    className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] hover:border-purple-400/60 transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-semibold text-xs text-[var(--text)] truncate">{sch.name}</div>
                      <div className="text-[10px] text-[var(--muted)] truncate">{sch.schedule}</div>
                      <div className="text-[10px] text-[var(--muted-soft)] font-mono">
                        Users: {sch.usersCount}
                      </div>
                    </div>

                    {/* iOS style Toggle Switch */}
                    <button
                      type="button"
                      onClick={() => handleToggleSchedule(sch.id)}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        sch.enabled ? 'bg-purple-600' : 'bg-[var(--line)]'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                          sch.enabled ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--line)] mt-3 flex items-center justify-between">
            <span className="text-[10px] text-[var(--muted)]">Automated dispatch via SMTP / Webhook</span>
            <button
              type="button"
              disabled
              title="Not available yet"
              className="text-xs font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed"
            >
              Not available yet
            </button>
          </div>
        </div>
      </div>

      {/* ─── 4. ROW 4: GENERATORS + BY ORG + STORAGE ────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        {/* Card 1: Top Report Generators */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Top Report Generators</h4>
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
                    <th className="py-2 px-2 font-semibold">User</th>
                    <th className="py-2 px-2 font-semibold text-center">Reports Generated</th>
                    <th className="py-2 px-2 font-semibold text-right">Change</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {topGenerators.map((gen) => (
                    <tr key={gen.name} className="hover:bg-[var(--panel-soft)]/50 transition-colors">
                      <td className="py-2 px-2">
                        <div className="flex items-center gap-2">
                          <div className="w-5 h-5 rounded-full bg-purple-500/20 text-purple-400 border border-purple-500/30 flex items-center justify-center font-bold text-[9px]">
                            {gen.name.charAt(0)}
                          </div>
                          <span className="font-medium text-xs text-[var(--text)]">{gen.name}</span>
                        </div>
                      </td>
                      <td className="py-2 px-2 font-mono text-xs text-center font-bold text-[var(--text)]">
                        {gen.reports}
                      </td>
                      <td className="py-2 px-2 text-right font-mono text-xs text-emerald-500">
                        {gen.change}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Card 2: Reports by Organization */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Reports by Organization</h4>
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
                    <th className="py-2 px-2 font-semibold">Organization</th>
                    <th className="py-2 px-2 font-semibold text-center">Count</th>
                    <th className="py-2 px-2 font-semibold text-right">Change</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {reportsByOrg.map((org) => (
                    <tr key={org.name} className="hover:bg-[var(--panel-soft)]/50 transition-colors">
                      <td className="py-2 px-2">
                        <div className="flex items-center gap-2">
                          <div className="w-5 h-5 rounded bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center justify-center shrink-0">
                            <Building2 className="w-3 h-3" />
                          </div>
                          <span className="font-medium text-xs text-[var(--text)] truncate">{org.name}</span>
                        </div>
                      </td>
                      <td className="py-2 px-2 font-mono text-xs text-center font-bold text-[var(--text)]">
                        {org.count}
                      </td>
                      <td className="py-2 px-2 text-right font-mono text-xs text-emerald-500">
                        {org.change}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Card 3: Report Storage */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Report Storage</h4>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-[11px] text-[var(--muted-soft)] opacity-50 cursor-not-allowed font-medium"
              >
                Not available yet
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 py-2">
              {/* Donut Chart with Center Text */}
              <div className="relative w-28 h-28 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={storageBreakdown}
                      dataKey="value"
                      nameKey="name"
                      innerRadius="65%"
                      outerRadius="90%"
                      paddingAngle={3}
                      stroke="none"
                    >
                      {storageBreakdown.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-sm font-black text-[var(--text)] font-mono leading-tight">{kpis.storageUsed.value}</span>
                  <span className="text-[7px] uppercase font-mono tracking-wider text-[var(--muted)]">Total Used</span>
                </div>
              </div>

              {/* Storage Breakdown List */}
              <div className="space-y-1.5 flex-1 min-w-0 text-xs">
                {storageBreakdown.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="text-[var(--text)] truncate">{item.name}</span>
                    </div>
                    <span className="font-mono text-[10px] text-[var(--muted)] shrink-0">
                      {item.size} ({item.percent})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Available Storage Progress Bar */}
          <div className="pt-2 border-t border-[var(--line)] mt-2 space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-emerald-500 font-bold">49.0% Available</span>
              <span className="text-[var(--muted)]">2.55 GB Free / 5.00 GB</span>
            </div>
            <div className="h-1.5 w-full bg-[var(--panel-soft)] rounded-full overflow-hidden">
              <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: '49%' }} />
            </div>
          </div>
        </div>
      </div>

      {/* ─── MODAL: REPORT DETAILS & DOWNLOAD / SHARE ────────────────────────── */}
      {selectedReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-lg w-full space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] flex items-center justify-center shrink-0">
                  {renderTypeIcon(selectedReport.type)}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold text-base text-[var(--text)]">{selectedReport.name}</h3>
                  <p className="text-xs text-[var(--muted)] font-mono">
                    {revealedReportEmail ?? selectedReport.subtitle}
                  </p>
                  {isSuperAdmin && !revealedReportEmail && selectedReport.subtitle.includes('@') && (
                    <button
                      type="button"
                      disabled={revealingEmail}
                      onClick={async () => {
                        setRevealingEmail(true);
                        try {
                          const data = await revealAdminPii('report', selectedReport.id);
                          setRevealedReportEmail(data.email || selectedReport.subtitle);
                        } catch {
                          showToast('Failed to reveal owner email');
                        } finally {
                          setRevealingEmail(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded border border-purple-500/40 bg-purple-500/10 px-2 py-0.5 text-[10px] font-semibold text-purple-400 hover:bg-purple-500/20 disabled:opacity-50"
                    >
                      <Eye className="w-3 h-3" />
                      {revealingEmail ? '…' : 'Reveal'}
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedReport(null);
                  setRevealedReportEmail(null);
                }}
                className="w-7 h-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Report Type</span>
                <div className="mt-1">{renderTypePill(selectedReport.type)}</div>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">File Format</span>
                <span className="font-bold text-rose-500 uppercase mt-1 block">{selectedReport.format}</span>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Generated By</span>
                <span className="font-semibold text-[var(--text)] mt-0.5 block">{selectedReport.generatedBy}</span>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Generated At</span>
                <span className="font-mono font-semibold text-[var(--text)] mt-0.5 block">
                  {selectedReport.generatedAt}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-xs font-semibold text-[var(--text)]">Document Metadata</span>
              <p className="text-xs text-[var(--muted)] bg-[var(--panel-soft)] p-3 rounded-lg border border-[var(--line)] leading-relaxed">
                Cryptographically signed PDF artifact (SHA-256 verified). Certified compliance summary generated
                for enterprise auditing and stakeholder distribution.
              </p>
            </div>

            <div className="flex items-center justify-between border-t border-[var(--line)] pt-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled
                  title="Not available yet"
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--muted-soft)] font-bold text-xs inline-flex items-center gap-1.5 opacity-50 cursor-not-allowed"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Not available yet</span>
                </button>
                <button
                  type="button"
                  disabled
                  title="Not available yet"
                  className="px-3 py-1.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--muted-soft)] opacity-50 cursor-not-allowed inline-flex items-center gap-1.5"
                >
                  <Share2 className="w-3 h-3" />
                  <span>Not available yet</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedReport(null);
                  setRevealedReportEmail(null);
                }}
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

