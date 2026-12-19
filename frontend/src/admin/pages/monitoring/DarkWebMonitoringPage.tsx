import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Skull,
  Sparkles,
  Flame,
  Database,
  Globe,
  Radio,
  Search,
  Download,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  SlidersHorizontal,
  ExternalLink,
  X,
  Clock,
  ShieldAlert,
  User,
  Key,
  CreditCard,
  Code,
  CheckCircle2,
  AlertTriangle,
  Eye,
  BellRing,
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

export interface IDarkWebMention {
  id: string;
  title: string;
  subtitle: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  source: string;
  type: string;
  exposedData: string;
  detectedAt: string;
  details?: string;
}

export interface ITopExposedData {
  name: string;
  count: number;
  percent: string;
  pct: number;
}

export interface IKeywordItem {
  keyword: string;
  mentions: number;
  change: string;
}

export interface IMonitoredSource {
  source: string;
  type: string;
  mentions: number;
  status: 'active' | 'inactive';
}

export interface IDarkWebAlert {
  id: string;
  title: string;
  subtitle: string;
  timeAgo: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
}

export interface IDarkWebKPIs {
  totalMentions: { value: string; change: string; period: string };
  newMentions: { value: string; change: string; period: string };
  highRiskMentions: { value: number; change: string; period: string };
  dataBreachMentions: { value: number; change: string; period: string };
  domainsMentioned: { value: string; change: string; period: string };
  sourcesMonitored: { value: number; change: string; period: string };
}

// ─── Empty Initial State ──────────────────────────────────────────────────────

const EMPTY_KPIS: IDarkWebKPIs = {
  totalMentions: { value: '0', change: '0 catalog breaches', period: 'Last 30d' },
  newMentions: { value: '0', change: 'Unreviewed findings', period: 'Last 30d' },
  highRiskMentions: { value: 0, change: '0.0%', period: 'Last 30d' },
  dataBreachMentions: { value: 0, change: 'Catalog correlations', period: 'Last 30d' },
  domainsMentioned: { value: '0', change: 'Watched targets', period: 'Current' },
  sourcesMonitored: { value: 0, change: 'Active OSINT & Paste feeds', period: 'Current' },
};

// Custom Tooltip for Line Chart
interface CustomLineTooltipProps {
  active?: boolean;
  payload?: any[];
  label?: string;
}

const CustomMentionsTooltip: React.FC<CustomLineTooltipProps> = ({ active, payload, label }) => {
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

export const DarkWebMonitoringPage: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState<boolean>(true);
  const [timeRange, setTimeRange] = useState<string>('30d');

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<string>('5');

  // Data states
  const [kpis, setKpis] = useState<IDarkWebKPIs>(EMPTY_KPIS);
  const [mentionsOverTime, setMentionsOverTime] = useState<any[]>([]);
  const [mentionsBySeverity, setMentionsBySeverity] = useState<any[]>([]);
  const [mentionsBySourceType, setMentionsBySourceType] = useState<any[]>([]);
  const [recentMentions, setRecentMentions] = useState<IDarkWebMention[]>([]);
  const [topExposedData, setTopExposedData] = useState<ITopExposedData[]>([]);
  const [topKeywords, setTopKeywords] = useState<IKeywordItem[]>([]);
  const [monitoredSources, setMonitoredSources] = useState<IMonitoredSource[]>([]);
  const [darkWebAlerts, setDarkWebAlerts] = useState<IDarkWebAlert[]>([]);

  // Modal & Toast
  const [selectedMention, setSelectedMention] = useState<IDarkWebMention | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  // Fetch summary from backend
  const fetchDarkWebData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await adminClient.get('/monitoring/dark-web/summary', {
        params: { range: timeRange },
      });
      const data = res.data?.data;
      if (data) {
        if (data.kpis) setKpis(data.kpis);
        setMentionsOverTime(Array.isArray(data.mentionsOverTime) ? data.mentionsOverTime : []);
        setMentionsBySeverity(Array.isArray(data.mentionsBySeverity) ? data.mentionsBySeverity : []);
        setMentionsBySourceType(Array.isArray(data.mentionsBySourceType) ? data.mentionsBySourceType : []);
        setRecentMentions(Array.isArray(data.recentMentions) ? data.recentMentions : []);
        setTopExposedData(Array.isArray(data.topExposedDataTypes) ? data.topExposedDataTypes : []);
        setTopKeywords(Array.isArray(data.topKeywords) ? data.topKeywords : []);
        setMonitoredSources(Array.isArray(data.monitoredSources) ? data.monitoredSources : []);
        setDarkWebAlerts(Array.isArray(data.darkWebAlerts) ? data.darkWebAlerts : []);
      }
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to load dark web intelligence summary');
    } finally {
      setLoading(false);
    }
  }, [timeRange, showToast]);

  useEffect(() => {
    fetchDarkWebData();
  }, [fetchDarkWebData]);

  // Filtered recent mentions
  const filteredMentions = useMemo(() => {
    return recentMentions.filter((m) => {
      if (severityFilter !== 'all' && m.severity !== severityFilter) return false;
      if (sourceFilter !== 'all' && m.source !== sourceFilter) return false;
      if (typeFilter !== 'all' && m.type !== typeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = m.title.toLowerCase().includes(q);
        const matchSub = m.subtitle.toLowerCase().includes(q);
        const matchExp = m.exposedData.toLowerCase().includes(q);
        const matchSrc = m.source.toLowerCase().includes(q);
        if (!matchTitle && !matchSub && !matchExp && !matchSrc) return false;
      }
      return true;
    });
  }, [recentMentions, severityFilter, sourceFilter, typeFilter, searchQuery]);

  // Severity pill
  const renderSeverityBadge = (sev: IDarkWebMention['severity']) => {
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

  // Mention icon helper
  const renderMentionIcon = (type: string) => {
    switch (type) {
      case 'Database':
        return <Database className="w-3.5 h-3.5 text-rose-500" />;
      case 'Credentials':
        return <User className="w-3.5 h-3.5 text-orange-500" />;
      case 'API Key':
        return <Key className="w-3.5 h-3.5 text-amber-500" />;
      case 'Payment Data':
        return <CreditCard className="w-3.5 h-3.5 text-orange-500" />;
      case 'Source Code':
        return <Code className="w-3.5 h-3.5 text-yellow-500" />;
      default:
        return <ShieldAlert className="w-3.5 h-3.5 text-purple-400" />;
    }
  };

  return (
    <div className="space-y-4 font-sans text-[var(--text)] pb-12">
      {/* ─── HEADER: TITLE & SYSTEM TIME ────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)]">
            Dark Web Monitoring
          </h2>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Monitor and detect exposed data, credentials and threats on the dark web.
          </p>
        </div>
        <div className="text-[11px] font-mono text-[var(--muted)] bg-[var(--panel-soft)] px-3 py-1.5 rounded-lg border border-[var(--line)] shrink-0 flex items-center gap-1.5 self-start sm:self-auto">
          <Clock className="w-3 h-3 text-[var(--muted-soft)]" />
          <span>System Time: May 15, 2025 - 10:30 AM</span>
        </div>
      </div>

      {/* ─── 1. TOP ROW: 6 KPI CARDS ────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Card 1: Total Mentions */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-purple-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Total Mentions</span>
            <div className="w-6 h-6 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center justify-center shrink-0">
              <Skull className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.totalMentions.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-purple-400 font-mono">{kpis.totalMentions.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.totalMentions.period}</span>
          </div>
        </div>

        {/* Card 2: New Mentions */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-blue-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">New Mentions</span>
            <div className="w-6 h-6 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.newMentions.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-blue-400 font-mono">{kpis.newMentions.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.newMentions.period}</span>
          </div>
        </div>

        {/* Card 3: High Risk Mentions */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-rose-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">High Risk Mentions</span>
            <div className="w-6 h-6 rounded-lg bg-rose-500/10 text-rose-500 border border-rose-500/20 flex items-center justify-center shrink-0">
              <Flame className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.highRiskMentions.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-rose-500 font-mono">{kpis.highRiskMentions.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.highRiskMentions.period}</span>
          </div>
        </div>

        {/* Card 4: Data Breach Mentions */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-purple-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Data Breach Mentions</span>
            <div className="w-6 h-6 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center justify-center shrink-0">
              <Database className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.dataBreachMentions.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-purple-400 font-mono">{kpis.dataBreachMentions.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.dataBreachMentions.period}</span>
          </div>
        </div>

        {/* Card 5: Domains Mentioned */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-blue-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Domains Mentioned</span>
            <div className="w-6 h-6 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
              <Globe className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.domainsMentioned.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-blue-400 font-mono">{kpis.domainsMentioned.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.domainsMentioned.period}</span>
          </div>
        </div>

        {/* Card 6: Sources Monitored */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-purple-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Sources Monitored</span>
            <div className="w-6 h-6 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center justify-center shrink-0">
              <Radio className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.sourcesMonitored.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-purple-400 font-mono">{kpis.sourcesMonitored.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.sourcesMonitored.period}</span>
          </div>
        </div>
      </div>

      {/* ─── 2. ROW 2: MENTIONS OVER TIME + SEVERITY + SOURCE TYPE ────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Card 1: Mentions Over Time (~6 cols) */}
        <div className="lg:col-span-6 xl:col-span-6 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
            <div>
              <h3 className="font-bold text-sm text-[var(--text)]">Mentions Over Time</h3>
              <div className="flex items-center gap-3 pt-1 text-[11px]">
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#8b5cf6]" />
                  <span className="text-[var(--muted)] text-[10px]">Total Mentions</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#ef4444]" />
                  <span className="text-[var(--muted)] text-[10px]">High Risk Mentions</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#f59e0b]" />
                  <span className="text-[var(--muted)] text-[10px]">Data Breach Mentions</span>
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
              <LineChart data={mentionsOverTime} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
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
                  ticks={[0, 50, 100, 150, 200]}
                />
                <Tooltip content={<CustomMentionsTooltip />} />
                {/* 1. Total Mentions Line */}
                <Line
                  type="monotone"
                  dataKey="total"
                  name="Total"
                  stroke="#8b5cf6"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#8b5cf6' }}
                  activeDot={{ r: 4 }}
                />
                {/* 2. High Risk Line */}
                <Line
                  type="monotone"
                  dataKey="highRisk"
                  name="High Risk"
                  stroke="#ef4444"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#ef4444' }}
                  activeDot={{ r: 4 }}
                />
                {/* 3. Data Breach Line */}
                <Line
                  type="monotone"
                  dataKey="breaches"
                  name="Breach"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#f59e0b' }}
                  activeDot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Card 2: Mentions by Severity (~3 cols) */}
        <div className="lg:col-span-3 xl:col-span-3 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
            <h3 className="font-bold text-xs sm:text-sm text-[var(--text)]">Mentions by Severity</h3>
            <span className="text-[10px] text-[var(--muted)] font-mono">Last 30 Days</span>
          </div>

          <div className="flex flex-col items-center justify-center gap-3 py-2">
            {/* Donut Chart with Center Text */}
            <div className="relative w-32 h-32 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={mentionsBySeverity}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {mentionsBySeverity.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-base font-black text-[var(--text)] font-mono leading-tight">{kpis.totalMentions.value}</span>
                <span className="text-[8px] uppercase font-mono tracking-wider text-[var(--muted)]">Total</span>
              </div>
            </div>

            {/* Severity Breakdown Legend */}
            <div className="w-full space-y-1.5 text-xs">
              {mentionsBySeverity.map((sev) => (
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

        {/* Card 3: Mentions by Source Type (~3 cols) */}
        <div className="lg:col-span-3 xl:col-span-3 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
            <h3 className="font-bold text-xs sm:text-sm text-[var(--text)]">Mentions by Source Type</h3>
            <span className="text-[10px] text-[var(--muted)] font-mono">Last 30 Days</span>
          </div>

          <div className="flex flex-col items-center justify-center gap-3 py-2">
            {/* Donut Chart with Center Text */}
            <div className="relative w-32 h-32 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={mentionsBySourceType}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {mentionsBySourceType.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-base font-black text-[var(--text)] font-mono leading-tight">{kpis.totalMentions.value}</span>
                <span className="text-[8px] uppercase font-mono tracking-wider text-[var(--muted)]">Total</span>
              </div>
            </div>

            {/* Source Type Breakdown Legend */}
            <div className="w-full space-y-1.5 text-xs">
              {mentionsBySourceType.map((st) => (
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

      {/* ─── 3. ROW 3: RECENT DARK WEB MENTIONS + TOP EXPOSED DATA TYPES ─────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Left: Recent Dark Web Mentions (~9.5 cols) */}
        <div className="lg:col-span-9 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3.5">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
            <h3 className="font-bold text-sm text-[var(--text)]">Recent Dark Web Mentions</h3>

            <div className="flex flex-wrap items-center gap-2">
              {/* Search */}
              <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-soft)] pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search mentions, keywords, sources..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400"
                />
              </div>

              {/* Severities Filter */}
              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Severities</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
              </select>

              {/* Sources Filter */}
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Sources</option>
                <option value="Exploit Forum">Exploit Forum</option>
                <option value="Dark Market">Dark Market</option>
                <option value="Paste.bin">Paste.bin</option>
              </select>

              {/* Types Filter */}
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Types</option>
                <option value="Database">Database</option>
                <option value="Credentials">Credentials</option>
                <option value="API Key">API Key</option>
                <option value="Payment Data">Payment Data</option>
                <option value="Source Code">Source Code</option>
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
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Mention Title</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-center">Severity</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Source</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Type</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Exposed / Data</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Detected At</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {filteredMentions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-[var(--muted)]">
                      No dark web mentions found matching filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredMentions.map((mention) => (
                    <tr
                      key={mention.id}
                      className="hover:bg-[var(--panel-soft)]/60 transition-colors cursor-pointer"
                      onClick={() => setSelectedMention(mention)}
                    >
                      {/* Title & Subtitle with Icon */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] flex items-center justify-center shrink-0">
                            {renderMentionIcon(mention.type)}
                          </div>
                          <div>
                            <div className="font-semibold text-xs text-[var(--text)] hover:text-purple-600 dark:hover:text-purple-400">
                              {mention.title}
                            </div>
                            <div className="text-[10px] text-[var(--muted)]">{mention.subtitle}</div>
                          </div>
                        </div>
                      </td>

                      {/* Severity */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-center">
                        {renderSeverityBadge(mention.severity)}
                      </td>

                      {/* Source */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-[var(--muted)] font-medium">
                        {mention.source}
                      </td>

                      {/* Type */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-[var(--text)]">
                        {mention.type}
                      </td>

                      {/* Exposed Data */}
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-[var(--muted)]">
                        {mention.exposedData}
                      </td>

                      {/* Detected At */}
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-[var(--muted)]">
                        {mention.detectedAt}
                      </td>

                      {/* Actions */}
                      <td
                        className="py-2.5 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedMention(mention)}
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
              Showing <span className="font-semibold text-[var(--text)]">{filteredMentions.length > 0 ? 1 : 0}</span> to{' '}
              <span className="font-semibold text-[var(--text)]">{filteredMentions.length}</span> of{' '}
              <span className="font-semibold text-[var(--text)]">{kpis.totalMentions.value}</span> mentions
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
                onClick={() => setCurrentPage(650)}
                className="px-2 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors text-xs"
              >
                650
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

        {/* Right: Top Exposed Data Types (~2.5 cols) */}
        <div className="lg:col-span-3 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Top Exposed Data Types</h4>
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
              {topExposedData.map((item) => {
                return (
                  <div key={item.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--text)] font-medium truncate">{item.name}</span>
                      <span className="font-mono text-xs text-[var(--muted)]">
                        {item.count.toLocaleString()} ({item.percent})
                      </span>
                    </div>
                    {/* Purple Horizontal Progress Bar */}
                    <div className="h-1.5 w-full bg-[var(--panel-soft)] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500 bg-purple-500"
                        style={{ width: `${item.pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--line)] mt-3 text-center">
            <span className="text-[10px] text-[var(--muted)]">Monitored across 840+ underground dumps</span>
          </div>
        </div>
      </div>

      {/* ─── 4. ROW 4: KEYWORDS + SOURCES + DARK WEB ALERTS ─────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        {/* Card 1: Top Keywords / Entities */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Top Keywords / Entities</h4>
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
                    <th className="py-2 px-2 font-semibold">Keyword / Entity</th>
                    <th className="py-2 px-2 font-semibold text-center">Mentions</th>
                    <th className="py-2 px-2 font-semibold text-right">Change</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {topKeywords.map((kw) => (
                    <tr key={kw.keyword} className="hover:bg-[var(--panel-soft)]/50 transition-colors">
                      <td className="py-2 px-2 font-mono text-xs text-[var(--text)]">{kw.keyword}</td>
                      <td className="py-2 px-2 font-mono text-xs text-center font-bold text-[var(--text)]">
                        {kw.mentions}
                      </td>
                      <td className="py-2 px-2 text-right font-mono text-xs text-emerald-500">
                        {kw.change}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Card 2: Monitored Sources */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Monitored Sources</h4>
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
                    <th className="py-2 px-2 font-semibold">Source</th>
                    <th className="py-2 px-2 font-semibold">Type</th>
                    <th className="py-2 px-2 font-semibold text-center">Mentions</th>
                    <th className="py-2 px-2 font-semibold text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {monitoredSources.map((src) => (
                    <tr key={src.source} className="hover:bg-[var(--panel-soft)]/50 transition-colors">
                      <td className="py-2 px-2 font-medium text-xs text-[var(--text)]">{src.source}</td>
                      <td className="py-2 px-2 text-[11px] text-[var(--muted)]">{src.type}</td>
                      <td className="py-2 px-2 font-mono text-xs text-center font-bold text-[var(--text)]">
                        {src.mentions}
                      </td>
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
        </div>

        {/* Card 3: Dark Web Alerts */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Dark Web Alerts</h4>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-[11px] text-[var(--muted-soft)] opacity-50 cursor-not-allowed font-medium"
              >
                Not available yet
              </button>
            </div>

            <div className="space-y-2.5 pt-2.5">
              {darkWebAlerts.map((alt) => (
                <div
                  key={alt.id}
                  className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] hover:border-purple-400 transition-colors flex items-start justify-between gap-2"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-xs text-[var(--text)] truncate">{alt.title}</div>
                    <div className="text-[10px] text-[var(--muted)] truncate">{alt.subtitle}</div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-[10px] font-mono text-[var(--muted-soft)]">{alt.timeAgo}</span>
                    {renderSeverityBadge(alt.severity)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ─── FOOTER BAR ──────────────────────────────────────────────────────── */}
      <div className="border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)] flex flex-col sm:flex-row items-center justify-between gap-3">
        <span>© 2026 BreachRadar. All rights reserved.</span>
        <div className="flex flex-wrap items-center gap-4 text-[11px]">
          <a href="#" className="hover:text-[var(--text)] transition-colors">Help Center</a>
          <a href="#" className="hover:text-[var(--text)] transition-colors">Documentation</a>
          <a href="#" className="hover:text-[var(--text)] transition-colors">API Docs</a>
          <a href="#" className="hover:text-[var(--text)] transition-colors">Status Page</a>
          <a href="#" className="hover:text-[var(--text)] transition-colors">Privacy Policy</a>
          <a href="#" className="hover:text-[var(--text)] transition-colors">Terms of Service</a>
        </div>
        <span className="font-medium text-[11px] text-[var(--text)]">English</span>
      </div>

      {/* ─── MODAL: MENTION DETAILS & INTEL DOSSIER ──────────────────────────── */}
      {selectedMention && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-lg w-full space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] flex items-center justify-center shrink-0">
                  {renderMentionIcon(selectedMention.type)}
                </div>
                <div>
                  <h3 className="font-bold text-base text-[var(--text)]">{selectedMention.title}</h3>
                  <p className="text-xs text-[var(--muted)]">{selectedMention.subtitle}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMention(null)}
                className="w-7 h-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Threat Severity</span>
                <div className="mt-1">{renderSeverityBadge(selectedMention.severity)}</div>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Exposed Data Type</span>
                <span className="font-semibold text-[var(--text)] mt-1 block">{selectedMention.type}</span>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Source Platform</span>
                <span className="font-semibold text-[var(--text)] mt-0.5 block">{selectedMention.source}</span>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Detection Timestamp</span>
                <span className="font-mono font-semibold text-[var(--text)] mt-0.5 block">
                  {selectedMention.detectedAt}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-xs font-semibold text-[var(--text)]">Exposed Entity / Pattern</span>
              <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] font-mono text-xs text-rose-500 break-all">
                {selectedMention.exposedData}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-xs font-semibold text-[var(--text)]">Intelligence Summary</span>
              <p className="text-xs text-[var(--muted)] bg-[var(--panel-soft)] p-3 rounded-lg border border-[var(--line)] leading-relaxed">
                {selectedMention.details ||
                  'Automated crawler telemetry matched high-confidence underground pattern.'}
              </p>
            </div>

            <div className="flex items-center justify-between border-t border-[var(--line)] pt-3.5">
              <button
                type="button"
                disabled
                title="Not available yet"
                className="px-3.5 py-1.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--muted-soft)] font-bold text-xs inline-flex items-center gap-1.5 opacity-50 cursor-not-allowed"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Not available yet</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMention(null)}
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
