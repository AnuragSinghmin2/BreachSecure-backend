import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Flame,
  CheckCircle2,
  Radar,
  Clock,
  MoreHorizontal,
  ChevronDown,
  ArrowUpRight,
  Globe,
  Server,
  Mail,
  Cloud,
  Monitor,
  ShieldAlert,
  SlidersHorizontal,
  X,
  ExternalLink,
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
import { adminClient } from '../../api/adminClient';

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface IMonitoringAlert {
  _id: string;
  title: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'informational';
  source: string;
  sourceType?: 'MonitoringAlert' | 'Alert' | 'IntelFinding';
  asset: string;
  status: 'active' | 'investigating' | 'resolved' | 'false_positive';
  triggeredAt: string;
  details?: string;
}

export interface IMonitoringKPIs {
  activeMonitors: { value: number; change: string; period: string };
  eventsDetected: { value: string; change: string; period: string };
  criticalEvents: { value: number; change: string; period: string };
  resolvedEvents: { value: string; change: string; period: string };
  falsePositives: { value: number; change: string; period: string };
  mttr: { value: string; change: string; period: string };
}

// ─── Empty / Neutral Initial States ──────────────────────────────────────────

const EMPTY_KPIS: IMonitoringKPIs = {
  activeMonitors: { value: 0, change: '0 paused', period: 'Last 24h' },
  eventsDetected: { value: '0', change: '0 OSINT', period: 'Last 24h' },
  criticalEvents: { value: 0, change: 'Across watchlist', period: 'Last 24h' },
  resolvedEvents: { value: '0', change: '0.0%', period: 'Last 24h' },
  falsePositives: { value: 0, change: 'Marked false positive', period: 'All time' },
  mttr: { value: 'N/A', change: 'Measured', period: 'Last 24h' },
};

interface TopAssetRow {
  name: string;
  events: number;
  max: number;
  color: string;
  icon?: React.ElementType;
}

const EMPTY_HEALTH = [
  { name: 'Healthy', value: 0, percent: '0.0%', count: '0 (0.0%)', color: '#10b981' },
  { name: 'Paused', value: 0, percent: '0.0%', count: '0 (0.0%)', color: '#f59e0b' },
  { name: 'Error', value: 0, percent: '0.0%', count: '0 (0.0%)', color: '#ef4444' },
];

// Custom Chart Tooltip
interface CustomTooltipProps {
  active?: boolean;
  payload?: any[];
  label?: string;
}

const CustomEventsTooltip: React.FC<CustomTooltipProps> = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    const total = payload.find((p) => p.dataKey === 'totalEvents')?.value ?? 0;
    const critical = payload.find((p) => p.dataKey === 'criticalEvents')?.value ?? 0;
    const resolved = payload.find((p) => p.dataKey === 'resolvedEvents')?.value ?? 0;

    return (
      <div className="bg-[var(--panel)] border border-[var(--line)] shadow-2xl rounded-xl p-3 text-xs min-w-[170px] space-y-1.5 backdrop-blur-md">
        <div className="font-mono text-[11px] text-[var(--muted)] font-semibold border-b border-[var(--line)] pb-1">
          May 20, {label}
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-purple-400 font-medium">Total Events</span>
          <span className="font-mono font-bold text-[var(--text)]">{total.toLocaleString()}</span>
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-rose-400 font-medium">Critical Events</span>
          <span className="font-mono font-bold text-[var(--text)]">{critical}</span>
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-emerald-400 font-medium">Resolved Events</span>
          <span className="font-mono font-bold text-[var(--text)]">{resolved.toLocaleString()}</span>
        </div>
      </div>
    );
  }
  return null;
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const MonitoringDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState<boolean>(true);
  const [timeRange, setTimeRange] = useState<string>('24h');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Data states
  const [kpis, setKpis] = useState<IMonitoringKPIs>(EMPTY_KPIS);
  const [eventsOverTime, setEventsOverTime] = useState<Array<{ time: string; totalEvents: number; criticalEvents: number; resolvedEvents: number }>>([]);
  const [eventsBySeverity, setEventsBySeverity] = useState<Array<{ name: string; value: number; percent: string; color: string }>>([]);
  const [topAssets, setTopAssets] = useState<TopAssetRow[]>([]);
  const [eventsBySource, setEventsBySource] = useState<Array<{ name: string; badge: string; count: number; percent: string; color: string }>>([]);
  const [topRules, setTopRules] = useState<Array<{ name: string; count: number; change: string }>>([]);
  const [alerts, setAlerts] = useState<IMonitoringAlert[]>([]);
  const [monitoringHealth, setMonitoringHealth] = useState(EMPTY_HEALTH);

  // Modal & Toast
  const [selectedAlert, setSelectedAlert] = useState<IMonitoringAlert | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  // Fetch summary from backend
  const fetchDashboardData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await adminClient.get('/monitoring/summary', {
        params: { range: timeRange },
      });
      const data = res.data?.data;
      if (data) {
        if (data.kpis) setKpis(data.kpis);
        setEventsOverTime(Array.isArray(data.eventsOverTime) ? data.eventsOverTime : []);
        setEventsBySeverity(Array.isArray(data.eventsBySeverity) ? data.eventsBySeverity : []);
        setTopAssets(Array.isArray(data.topAssets) ? data.topAssets : []);
        setTopRules(Array.isArray(data.topRules) ? data.topRules : []);
        setEventsBySource(Array.isArray(data.eventsBySource) ? data.eventsBySource : []);
        setMonitoringHealth(
          Array.isArray(data.monitoringHealth)
            ? data.monitoringHealth.map((h: any) => ({ ...h, count: `${h.value} (${h.percent})` }))
            : EMPTY_HEALTH
        );
        const rawAlerts = Array.isArray(data.activeAlerts) ? data.activeAlerts : [];
        setAlerts(
          rawAlerts.map((a: any) => ({
            ...a,
            triggeredAt: a.triggeredAt
              ? new Date(a.triggeredAt).toLocaleString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Not reported',
          }))
        );
      }
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to load monitoring summary');
    } finally {
      setLoading(false);
    }
  }, [timeRange, showToast]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  // Filter alerts in table
  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (severityFilter !== 'all' && a.severity !== severityFilter) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      return true;
    });
  }, [alerts, severityFilter, statusFilter]);

  // Handle status change
  const handleUpdateAlertStatus = async (alertId: string, newStatus: IMonitoringAlert['status']) => {
    try {
      const targetRow = alerts.find((a) => a._id === alertId) || selectedAlert;
      await adminClient.patch(`/monitoring/alerts/${alertId}`, {
        status: newStatus,
        sourceType: targetRow?.sourceType,
      });
      setAlerts((prev) =>
        prev.map((a) => (a._id === alertId ? { ...a, status: newStatus } : a))
      );
      if (selectedAlert && selectedAlert._id === alertId) {
        setSelectedAlert({ ...selectedAlert, status: newStatus });
      }
      showToast(`Alert status updated to ${newStatus}`);
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to update alert status');
    }
  };

  // Severity pill helper
  const renderSeverityBadge = (sev: IMonitoringAlert['severity']) => {
    switch (sev) {
      case 'critical':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-rose-500/15 text-rose-500 border border-rose-500/40">
            Critical
          </span>
        );
      case 'high':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-orange-500/15 text-orange-500 border border-orange-500/40">
            High
          </span>
        );
      case 'medium':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-500 border border-amber-500/40">
            Medium
          </span>
        );
      case 'low':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-blue-500/15 text-blue-500 border border-blue-500/40">
            Low
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-500 border border-emerald-500/40">
            Info
          </span>
        );
    }
  };

  // Status pill helper
  const renderStatusBadge = (status: IMonitoringAlert['status']) => {
    switch (status) {
      case 'active':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-500/15 text-rose-500 border border-rose-500/30">
            Active
          </span>
        );
      case 'investigating':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-500 border border-amber-500/30">
            Investigating
          </span>
        );
      case 'resolved':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
            Resolved
          </span>
        );
      case 'false_positive':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-purple-500/15 text-purple-400 border border-purple-500/30">
            False Positive
          </span>
        );
    }
  };

  return (
    <div className="space-y-4 font-sans text-[var(--text)] pb-12">
      {/* ─── 1. TOP ROW: 6 KPI CARDS ────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Card 1: Active Monitors */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-emerald-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Active Monitors</span>
            <div className="w-6 h-6 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <Activity className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.activeMonitors.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-emerald-500 font-mono">{kpis.activeMonitors.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.activeMonitors.period}</span>
          </div>
        </div>

        {/* Card 2: Events Detected */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-amber-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Events Detected</span>
            <div className="w-6 h-6 rounded-lg bg-amber-500/10 text-amber-500 border border-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.eventsDetected.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-emerald-500 font-mono">{kpis.eventsDetected.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.eventsDetected.period}</span>
          </div>
        </div>

        {/* Card 3: Critical Events */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-rose-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Critical Events</span>
            <div className="w-6 h-6 rounded-lg bg-rose-500/10 text-rose-500 border border-rose-500/20 flex items-center justify-center shrink-0">
              <Flame className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.criticalEvents.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-rose-500 font-mono">{kpis.criticalEvents.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.criticalEvents.period}</span>
          </div>
        </div>

        {/* Card 4: Resolved Events */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-emerald-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">Resolved Events</span>
            <div className="w-6 h-6 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.resolvedEvents.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-emerald-500 font-mono">{kpis.resolvedEvents.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.resolvedEvents.period}</span>
          </div>
        </div>

        {/* Card 5: False Positives */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-purple-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">False Positives</span>
            <div className="w-6 h-6 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center justify-center shrink-0">
              <Radar className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.falsePositives.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-purple-400 font-mono">{kpis.falsePositives.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.falsePositives.period}</span>
          </div>
        </div>

        {/* Card 6: MTTR */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 shadow-sm dark:shadow-lg hover:border-cyan-500/40 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[var(--muted)] truncate">MTTR</span>
            <div className="w-6 h-6 rounded-lg bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 flex items-center justify-center shrink-0">
              <Clock className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight font-mono">
            {kpis.mttr.value}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px]">
            <span className="font-semibold text-emerald-500 font-mono">{kpis.mttr.change}</span>
            <span className="text-[var(--muted-soft)] truncate">{kpis.mttr.period}</span>
          </div>
        </div>
      </div>

      {/* ─── 2. ROW 2: EVENTS OVER TIME & EVENTS BY SEVERITY ──────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Left: Events Over Time (Spline / Area Chart) */}
        <div className="lg:col-span-8 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
            <h3 className="font-bold text-sm text-[var(--text)]">Events Over Time</h3>
            <div className="flex items-center gap-2">
              <select
                value={timeRange}
                onChange={(e) => setTimeRange(e.target.value)}
                className="h-7 text-xs rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400 cursor-pointer"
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

          {/* Area / Line Chart */}
          <div className="h-56 sm:h-64 w-full pt-3">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={eventsOverTime} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="totalEventsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="resolvedEventsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="criticalEventsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                  </linearGradient>
                </defs>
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
                <Tooltip content={<CustomEventsTooltip />} />
                {/* 1. Total Events (Purple) */}
                <Area
                  type="monotone"
                  dataKey="totalEvents"
                  stroke="#8b5cf6"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#totalEventsGrad)"
                />
                {/* 2. Resolved Events (Emerald) */}
                <Area
                  type="monotone"
                  dataKey="resolvedEvents"
                  stroke="#10b981"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#resolvedEventsGrad)"
                />
                {/* 3. Critical Events (Rose) */}
                <Area
                  type="monotone"
                  dataKey="criticalEvents"
                  stroke="#f43f5e"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#criticalEventsGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* Legend Bottom */}
          <div className="flex flex-wrap items-center justify-center gap-5 pt-3 border-t border-[var(--line)] text-xs">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#8b5cf6]" />
              <span className="text-[var(--text)] font-medium">Total Events</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#f43f5e]" />
              <span className="text-[var(--text)] font-medium">Critical Events</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#10b981]" />
              <span className="text-[var(--text)] font-medium">Resolved Events</span>
            </div>
          </div>
        </div>

        {/* Right: Events by Severity (Donut Chart) */}
        <div className="lg:col-span-4 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
            <h3 className="font-bold text-sm text-[var(--text)]">Events by Severity</h3>
            <span className="text-xs text-[var(--muted)] font-mono">Last 24 Hours</span>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-row items-center justify-between gap-4 py-2">
            {/* Donut Chart with Center Text */}
            <div className="relative w-36 h-36 shrink-0 mx-auto">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={eventsBySeverity}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {eventsBySeverity.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[10px] uppercase font-mono tracking-wider text-[var(--muted)]">Total</span>
                <span className="text-lg font-black text-[var(--text)] font-mono leading-tight">{kpis.eventsDetected.value}</span>
              </div>
            </div>

            {/* Severity Breakdown Legend */}
            <div className="w-full sm:w-auto flex-1 space-y-2 text-xs">
              {eventsBySeverity.map((sev) => (
                <div key={sev.name} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: sev.color }} />
                    <span className="text-[var(--text)] font-medium text-xs">{sev.name}</span>
                  </div>
                  <span className="font-mono text-xs text-[var(--muted)]">
                    {sev.value.toLocaleString()} ({sev.percent})
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="text-[11px] text-[var(--muted)] text-center pt-2 border-t border-[var(--line)]">
            High & Critical account for 20.4% of all detected events
          </div>
        </div>
      </div>

      {/* ─── 3. ROW 3: THREE CARDS (ASSETS, SOURCE, ALERTING RULES) ─────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {/* Card 1: Top Monitored Assets */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Top Monitored Assets</h4>
              <span className="text-[10px] text-[var(--muted)] font-mono">By Events</span>
            </div>

            <div className="space-y-3.5 pt-3">
              {topAssets.map((asset) => {
                const IconComp = asset.icon || Globe;
                const pct = Math.min(100, Math.round((asset.events / asset.max) * 100));
                return (
                  <div key={asset.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <div className="w-5 h-5 rounded bg-[var(--panel-soft)] border border-[var(--line)] flex items-center justify-center shrink-0 text-[var(--muted)]">
                          <IconComp className="w-3 h-3" />
                        </div>
                        <span className="text-[var(--text)] font-medium text-xs truncate">{asset.name}</span>
                      </div>
                      <span className="font-mono text-xs font-bold text-[var(--text)]">
                        {asset.events.toLocaleString()}
                      </span>
                    </div>
                    {/* Horizontal Bar */}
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

          <div className="pt-3 border-t border-[var(--line)] mt-3">
            <button
              type="button"
              disabled
              title="Not available yet"
              className="text-xs font-medium text-[var(--muted-soft)] opacity-50 cursor-not-allowed inline-flex items-center gap-1"
            >
              <span>Not available yet</span>
            </button>
          </div>
        </div>

        {/* Card 2: Events by Source */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Events by Source</h4>
              <span className="text-[10px] text-[var(--muted)] font-mono">Last 24 Hours</span>
            </div>

            <div className="space-y-3.5 pt-3">
              {eventsBySource.map((src) => {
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
                        <span className="text-[var(--text)] font-medium text-xs truncate">{src.name}</span>
                      </div>
                      <span className="font-mono text-xs text-[var(--muted)]">
                        {src.count.toLocaleString()} ({src.percent})
                      </span>
                    </div>
                    {/* Horizontal Bar */}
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

          <div className="pt-3 border-t border-[var(--line)] mt-3">
            <button
              type="button"
              disabled
              title="Not available yet"
              className="text-xs font-medium text-[var(--muted-soft)] opacity-50 cursor-not-allowed inline-flex items-center gap-1"
            >
              <span>Not available yet</span>
            </button>
          </div>
        </div>

        {/* Card 3: Top Alerting Rules */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h4 className="font-bold text-xs sm:text-sm text-[var(--text)]">Top Alerting Rules</h4>
              <span className="text-[10px] text-[var(--muted)] font-mono">By Triggered Events</span>
            </div>

            <div className="space-y-3 pt-3">
              {topRules.map((rule) => {
                return (
                  <div key={rule.name} className="flex items-center justify-between text-xs py-0.5">
                    <div className="flex items-center gap-2">
                      <div className="w-5 h-5 rounded bg-rose-500/10 text-rose-500 border border-rose-500/20 flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-3 h-3" />
                      </div>
                      <span className="text-[var(--text)] font-medium text-xs truncate">{rule.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-xs">
                      <span className="font-bold text-[var(--text)]">{rule.count}</span>
                      <span className="text-rose-500 font-semibold text-[11px]">{rule.change}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--line)] mt-3">
            <button
              type="button"
              disabled
              title="Not available yet"
              className="text-xs font-medium text-[var(--muted-soft)] opacity-50 cursor-not-allowed inline-flex items-center gap-1"
            >
              <span>Not available yet</span>
            </button>
          </div>
        </div>
      </div>

      {/* ─── 4. ROW 4: ACTIVE ALERTS & MONITORING HEALTH ─────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Left: Active Alerts Table (~8 cols) */}
        <div className="lg:col-span-8 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
            <h3 className="font-bold text-sm text-[var(--text)]">Active Alerts</h3>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                className="h-7 text-xs rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] px-2 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Severities</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-7 text-xs rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] px-2 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="investigating">Investigating</option>
                <option value="resolved">Resolved</option>
              </select>

              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-xs font-medium text-[var(--muted-soft)] opacity-50 cursor-not-allowed inline-flex items-center gap-1 ml-1"
              >
                <span>Not available yet</span>
              </button>
            </div>
          </div>

          {/* Alerts Table */}
          <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--panel-soft)] text-[var(--muted)] font-mono text-[10px] uppercase tracking-wider border-b border-[var(--line)]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Alert Name</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-center">Severity</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Source</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Asset</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-center">Status</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Triggered At</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {filteredAlerts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-xs text-[var(--muted)]">
                      No active alerts matching the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredAlerts.map((alert) => (
                    <tr
                      key={alert._id}
                      className="hover:bg-[var(--panel-soft)]/60 transition-colors cursor-pointer"
                      onClick={() => setSelectedAlert(alert)}
                    >
                      {/* Alert Name */}
                      <td className="py-2.5 px-3 whitespace-nowrap font-medium text-[var(--text)]">
                        {alert.title}
                      </td>

                      {/* Severity */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-center">
                        {renderSeverityBadge(alert.severity)}
                      </td>

                      {/* Source */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-[var(--muted)]">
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

                      {/* Triggered At */}
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-[var(--muted)]">
                        {alert.triggeredAt}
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
        </div>

        {/* Right: Monitoring Health (~4 cols) */}
        <div className="lg:col-span-4 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
            <h3 className="font-bold text-sm text-[var(--text)]">Monitoring Health</h3>
            <button
              type="button"
              disabled
              title="Not available yet"
              className="text-xs font-medium text-[var(--muted-soft)] opacity-50 cursor-not-allowed inline-flex items-center gap-1"
            >
              <span>Not available yet</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-row items-center justify-between gap-4 py-2">
            {/* Donut Chart */}
            <div className="relative w-36 h-36 shrink-0 mx-auto">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={monitoringHealth}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {monitoringHealth.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xl font-black text-[var(--text)] font-mono leading-tight">128</span>
                <span className="text-[9px] uppercase font-mono tracking-wider text-[var(--muted)]">
                  Total Monitors
                </span>
              </div>
            </div>

            {/* Health Breakdown */}
            <div className="w-full sm:w-auto flex-1 space-y-2 text-xs">
              {monitoringHealth.map((health) => (
                <div key={health.name} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: health.color }} />
                    <span className="text-[var(--text)] font-medium text-xs">{health.name}</span>
                  </div>
                  <span className="font-mono text-xs text-[var(--muted)]">{health.count}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="text-[11px] text-[var(--muted)] text-center pt-2 border-t border-[var(--line)]">
            Overall monitor uptime is at <strong className="text-emerald-500">99.98%</strong> across all zones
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
                <p className="text-xs text-[var(--muted)] font-mono">Alert ID: {selectedAlert._id}</p>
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
                <span className="text-[10px] text-[var(--muted)] block">Current Status</span>
                <div className="mt-1">{renderStatusBadge(selectedAlert.status)}</div>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Source</span>
                <span className="font-semibold text-[var(--text)] mt-0.5 block">{selectedAlert.source}</span>
              </div>
              <div className="bg-[var(--panel-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Affected Asset</span>
                <span className="font-mono font-semibold text-[var(--text)] mt-0.5 block">
                  {selectedAlert.asset}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-xs font-semibold text-[var(--text)]">Incident Details</span>
              <p className="text-xs text-[var(--muted)] bg-[var(--panel-soft)] p-3 rounded-lg border border-[var(--line)] leading-relaxed">
                {selectedAlert.details ||
                  'No further telemetry data provided. Investigation in progress.'}
              </p>
            </div>

            <div className="space-y-1.5 pt-2">
              <span className="text-xs font-semibold text-[var(--text)]">Change Alert Status</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleUpdateAlertStatus(selectedAlert._id, 'active')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                    selectedAlert.status === 'active'
                      ? 'bg-rose-500/20 text-rose-500 border-rose-500'
                      : 'bg-[var(--panel-soft)] text-[var(--muted)] border-[var(--line)] hover:text-[var(--text)]'
                  }`}
                >
                  Active
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdateAlertStatus(selectedAlert._id, 'investigating')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                    selectedAlert.status === 'investigating'
                      ? 'bg-amber-500/20 text-amber-500 border-amber-500'
                      : 'bg-[var(--panel-soft)] text-[var(--muted)] border-[var(--line)] hover:text-[var(--text)]'
                  }`}
                >
                  Investigating
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdateAlertStatus(selectedAlert._id, 'resolved')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                    selectedAlert.status === 'resolved'
                      ? 'bg-emerald-500/20 text-emerald-500 border-emerald-500'
                      : 'bg-[var(--panel-soft)] text-[var(--muted)] border-[var(--line)] hover:text-[var(--text)]'
                  }`}
                >
                  Resolved
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdateAlertStatus(selectedAlert._id, 'false_positive')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                    selectedAlert.status === 'false_positive'
                      ? 'bg-purple-500/20 text-purple-400 border-purple-500'
                      : 'bg-[var(--panel-soft)] text-[var(--muted)] border-[var(--line)] hover:text-[var(--text)]'
                  }`}
                >
                  False Positive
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

