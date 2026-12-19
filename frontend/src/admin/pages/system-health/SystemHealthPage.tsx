import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  Activity,
  Zap,
  Code2,
  AlertTriangle,
  Calendar,
  Clock,
  CheckCircle2,
  MoreHorizontal,
  ChevronDown,
  ArrowUpRight,
  HardDrive,
  Cpu,
  Server,
  Database,
  Radio,
  RefreshCw,
  ExternalLink,
  Layers,
  Sparkles,
  Check,
  AlertCircle,
  X,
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
} from 'recharts';
import { adminClient } from '../../api/adminClient';

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface IServiceItem {
  id: string;
  name: string;
  status: string;
  uptime: string;
  responseTime: string;
  lastChecked: string;
}

export interface IAlertItem {
  id: string;
  title: string;
  description: string;
  timeAgo: string;
  type: 'success' | 'warning' | 'info' | 'scheduled';
}

export interface IResourceItem {
  name: string;
  value: number;
  count: number;
  color: string;
}

// ─── Empty Initial State ─────────────────────────────────────────────────────

const EMPTY_KPIS = {
  overallStatus: { status: 'Checking', subtitle: 'Probing services...', trend: '', positive: true },
  systemUptime: { value: '0h 0m', period: 'Backend Process Uptime', trend: '', positive: true },
  responseTime: { value: '0 ms', period: 'MongoDB Ping Latency', trend: '', positive: true },
  apiSuccessRate: { value: 'Checking', period: 'Queue Broker', trend: '', positive: true },
  activeIncidents: { value: 0, subtitle: 'No active incidents', footer: '', positive: true },
  scheduledMaintenance: { status: 'Checking', nextDate: '', subtitle: '' },
};

const EMPTY_PERF_METRICS = {
  cpu: '0%',
  memory: '0%',
  heap: '0 B',
  disk: '0 B',
  network: '0 ms',
  history: [] as Array<{ time: string; cpu: number; memory: number; heapMb?: number; disk?: number; network?: number }>,
};

export const SystemHealthPage: React.FC = () => {
  const [kpis, setKpis] = useState(EMPTY_KPIS);
  const [perfMetrics, setPerfMetrics] = useState(EMPTY_PERF_METRICS);
  const [services, setServices] = useState<IServiceItem[]>([]);
  const [alerts, setAlerts] = useState<IAlertItem[]>([]);
  const [resources, setResources] = useState<IResourceItem[]>([]);
  const [incidentSummary, setIncidentSummary] = useState({ critical: 0, warning: 0, info: 0 });
  const [uptimeBars, setUptimeBars] = useState<Array<{ day: string; uptime: number; date: string }>>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Fetch summary
  const fetchHealthSummary = useCallback(async () => {
    try {
      const res = await adminClient.get('/system-health/summary');
      if (res.data) {
        if (res.data.kpis) setKpis(res.data.kpis);
        if (res.data.performanceMetrics) setPerfMetrics(res.data.performanceMetrics);
        setServices(Array.isArray(res.data.services) ? res.data.services : []);
        setAlerts(Array.isArray(res.data.alerts) ? res.data.alerts : []);
        setResources(Array.isArray(res.data.resourceDistribution) ? res.data.resourceDistribution : []);
        if (res.data.incidentSummary) setIncidentSummary(res.data.incidentSummary);
        setUptimeBars(Array.isArray(res.data.uptimeBars) ? res.data.uptimeBars : []);
      }
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to fetch live system health');
    }
  }, []);

  useEffect(() => {
    fetchHealthSummary();
  }, [fetchHealthSummary]);

  // Toast Timer
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <div className="space-y-4 font-sans text-[var(--text)] pb-12">
      {/* ─── 1. TOP ROW: 6 KPI CARDS (2 ROWS OF 3 / 6 COLS) ────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {/* KPI 1: Overall Status */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm transition-all hover:border-emerald-500/40 flex items-start justify-between">
          <div className="space-y-1">
            <span className="text-xs text-[var(--muted)] font-medium">Overall Status</span>
            <div className="text-2xl font-bold tracking-tight text-emerald-400">
              {kpis.overallStatus.status}
            </div>
            <div className="text-xs text-[var(--muted)]">{kpis.overallStatus.subtitle}</div>
            <div className="text-[11px] text-emerald-500 font-semibold font-mono pt-1">
              {kpis.overallStatus.trend}
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
        </div>

        {/* KPI 2: System Uptime */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm transition-all hover:border-blue-500/40 flex items-start justify-between">
          <div className="space-y-1">
            <span className="text-xs text-[var(--muted)] font-medium">System Uptime</span>
            <div className="flex items-center gap-2 pt-0.5">
              {/* Circular gauge indicator */}
              <div className="relative w-8 h-8 flex items-center justify-center shrink-0">
                <svg className="w-8 h-8 -rotate-90" viewBox="0 0 36 36">
                  <path
                    className="text-[var(--panel-soft)]"
                    strokeWidth="3.5"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                  <path
                    className="text-cyan-400"
                    strokeDasharray="99, 100"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                </svg>
              </div>
              <div className="text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.systemUptime.value}
              </div>
            </div>
            <div className="text-xs text-[var(--muted)]">{kpis.systemUptime.period}</div>
            <div className="text-[11px] text-emerald-500 font-semibold font-mono pt-1">
              {kpis.systemUptime.trend}
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
            <Activity className="w-5 h-5" />
          </div>
        </div>

        {/* KPI 3: Response Time (Avg) */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm transition-all hover:border-purple-500/40 flex items-start justify-between">
          <div className="space-y-1">
            <span className="text-xs text-[var(--muted)] font-medium">Response Time (Avg)</span>
            <div className="text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
              {kpis.responseTime.value}
            </div>
            <div className="text-xs text-[var(--muted)]">{kpis.responseTime.period}</div>
            <div className="text-[11px] text-amber-400 font-semibold font-mono pt-1">
              {kpis.responseTime.trend}
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400 shrink-0">
            <Zap className="w-5 h-5" />
          </div>
        </div>

        {/* KPI 4: API Success Rate */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm transition-all hover:border-blue-500/40 flex items-start justify-between">
          <div className="space-y-1">
            <span className="text-xs text-[var(--muted)] font-medium">API Success Rate</span>
            <div className="text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
              {kpis.apiSuccessRate.value}
            </div>
            <div className="text-xs text-[var(--muted)]">{kpis.apiSuccessRate.period}</div>
            <div className="text-[11px] text-emerald-500 font-semibold font-mono pt-1">
              {kpis.apiSuccessRate.trend}
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
            <Code2 className="w-5 h-5" />
          </div>
        </div>

        {/* KPI 5: Active Incidents */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm transition-all hover:border-amber-500/40 flex items-start justify-between">
          <div className="space-y-1">
            <span className="text-xs text-[var(--muted)] font-medium">Active Incidents</span>
            <div className="text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
              {kpis.activeIncidents.value}
            </div>
            <div className="text-xs text-[var(--muted)]">{kpis.activeIncidents.subtitle}</div>
            <div className="text-[11px] text-[var(--muted-soft)] font-mono pt-1">
              {kpis.activeIncidents.footer}
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        {/* KPI 6: Scheduled Maintenance */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm transition-all hover:border-sky-500/40 flex items-start justify-between">
          <div className="space-y-1">
            <span className="text-xs text-[var(--muted)] font-medium">Scheduled Maintenance</span>
            <div className="text-2xl font-bold tracking-tight text-sky-400">
              {kpis.scheduledMaintenance.status}
            </div>
            <div className="text-xs text-[var(--muted)]">Upcoming</div>
            <div className="text-[11px] text-[var(--muted-soft)] font-mono pt-1">
              {kpis.scheduledMaintenance.subtitle}
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* ─── 2. ROW 2: SYSTEM PERFORMANCE & SERVICES STATUS ─────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* LEFT: System Performance */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm space-y-3.5">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--line)]">
            <h3 className="text-sm font-bold text-[var(--text)]">System Performance</h3>
            <button
              type="button"
              className="px-2.5 py-1 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] flex items-center gap-1 hover:border-purple-400 transition-colors"
            >
              <span>Last 24 Hours</span>
              <ChevronDown className="w-3.5 h-3.5 text-[var(--muted)]" />
            </button>
          </div>

          {/* Performance Metrics Strip */}
          <div className="grid grid-cols-4 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
              <span className="text-[11px] text-[var(--muted)] block">CPU Usage</span>
              <span className="text-lg font-bold font-mono text-emerald-400">
                {perfMetrics.cpu}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
              <span className="text-[11px] text-[var(--muted)] block">Memory Usage</span>
              <span className="text-lg font-bold font-mono text-purple-400">
                {perfMetrics.memory}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
              <span className="text-[11px] text-[var(--muted)] block">Disk Usage</span>
              <span className="text-lg font-bold font-mono text-amber-400">
                {perfMetrics.disk}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
              <span className="text-[11px] text-[var(--muted)] block">Network I/O</span>
              <span className="text-lg font-bold font-mono text-blue-400">
                {perfMetrics.network}
              </span>
            </div>
          </div>

          {/* Line Chart */}
          <div className="h-48 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={perfMetrics.history} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <XAxis
                  dataKey="time"
                  stroke="var(--muted-soft)"
                  fontSize={10}
                  tickLine={false}
                  axisLine={{ stroke: 'var(--line)' }}
                />
                <YAxis
                  stroke="var(--muted-soft)"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                  unit="%"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--panel)',
                    borderColor: 'var(--line)',
                    borderRadius: '8px',
                    fontSize: '11px',
                    color: 'var(--text)',
                  }}
                />
                <Line type="monotone" dataKey="cpu" stroke="#10b981" strokeWidth={2} dot={false} name="CPU Usage" />
                <Line type="monotone" dataKey="memory" stroke="#8b5cf6" strokeWidth={2} dot={false} name="Memory Usage" />
                <Line type="monotone" dataKey="disk" stroke="#f59e0b" strokeWidth={2} dot={false} name="Disk Usage" />
                <Line type="monotone" dataKey="network" stroke="#3b82f6" strokeWidth={2} dot={false} name="Network I/O" />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Legend */}
          <div className="flex items-center justify-center gap-5 text-xs text-[var(--muted)] pt-1 border-t border-[var(--line)]">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#10b981]" />
              <span>CPU Usage</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#8b5cf6]" />
              <span>Memory Usage</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#f59e0b]" />
              <span>Disk Usage</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#3b82f6]" />
              <span>Network I/O</span>
            </div>
          </div>
        </div>

        {/* RIGHT: Services Status */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-[var(--line)]">
              <h3 className="text-sm font-bold text-[var(--text)]">Services Status</h3>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-xs font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed"
              >
                Not available yet
              </button>
            </div>

            {/* Table */}
            <div className="overflow-x-auto mt-1">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase font-mono text-[var(--muted)] border-b border-[var(--line)]">
                  <tr>
                    <th className="py-2 px-2 font-semibold">Service</th>
                    <th className="py-2 px-2 font-semibold">Status</th>
                    <th className="py-2 px-2 font-semibold">Uptime</th>
                    <th className="py-2 px-2 font-semibold">Response Time</th>
                    <th className="py-2 px-2 font-semibold text-right">Last Checked</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {services.map((srv) => (
                    <tr key={srv.id} className="hover:bg-[var(--panel-soft)]/50 transition-colors">
                      <td className="py-2.5 px-2">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                          <span className="font-semibold text-[var(--text)]">{srv.name}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            srv.status === 'Operational'
                              ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                              : srv.status === 'Degraded'
                              ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                              : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                          }`}
                        >
                          {srv.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px] text-[var(--text)]">
                        {srv.uptime}
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px] text-[var(--muted)]">
                        {srv.responseTime}
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px] text-[var(--muted-soft)] text-right">
                        {srv.lastChecked}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* ─── 3. ROW 3: RECENT INCIDENTS & UPTIME HISTORY ────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* LEFT: Recent Incidents */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-[var(--line)]">
              <h3 className="text-sm font-bold text-[var(--text)]">Recent Incidents</h3>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-xs font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed"
              >
                Not available yet
              </button>
            </div>

            {/* Empty State Banner */}
            <div className="py-8 flex flex-col items-center justify-center text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-lg shadow-emerald-500/10">
                <Check className="w-6 h-6 stroke-[3]" />
              </div>
              <h4 className="text-sm font-bold text-[var(--text)] mt-1">No Active Incidents</h4>
              <p className="text-xs text-[var(--muted)]">All systems are running smoothly.</p>
            </div>
          </div>

          {/* Incident Summary */}
          <div className="pt-3 border-t border-[var(--line)] space-y-2">
            <span className="text-[11px] font-bold text-[var(--muted)]">Subsystem Check Summary</span>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                <div className="text-lg font-bold font-mono text-rose-500">{incidentSummary.critical}</div>
                <div className="text-[10px] text-[var(--muted)]">Outages</div>
              </div>
              <div className="p-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                <div className="text-lg font-bold font-mono text-amber-500">{incidentSummary.warning}</div>
                <div className="text-[10px] text-[var(--muted)]">Warnings</div>
              </div>
              <div className="p-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                <div className="text-lg font-bold font-mono text-emerald-400">{incidentSummary.info}</div>
                <div className="text-[10px] text-[var(--muted)]">Operational</div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: Live Process & Health Summary */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-[var(--line)]">
              <h3 className="text-sm font-bold text-[var(--text)]">Live Subsystem Probes</h3>
              <button
                type="button"
                onClick={fetchHealthSummary}
                className="px-2.5 py-1 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] hover:border-purple-400 flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Re-probe</span>
              </button>
            </div>

            {uptimeBars.length > 0 ? (
              <div className="pt-6 pb-2">
                <div className="relative h-32 flex items-end justify-between gap-1.5 px-2">
                  {uptimeBars.map((bar, idx) => (
                    <div key={idx} className="relative flex-1 flex flex-col items-center justify-end h-full group z-10">
                      <div
                        className={`w-full rounded-t-sm ${bar.uptime < 100 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                        style={{ height: `${bar.uptime === 100 ? 98 : 75}%` }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-[var(--muted)] space-y-1.5">
                <p className="font-semibold text-[var(--text)]">Live health checks active (Process Uptime: {kpis.systemUptime.value})</p>
                <p>MongoDB, Redis, BullMQ queues, SMTP, and threat providers are probed in real time on every refresh.</p>
              </div>
            )}
          </div>

          <div className="flex items-center justify-center gap-1.5 text-xs text-[var(--muted)] pt-2 border-t border-[var(--line)]">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" />
            <span>{kpis.overallStatus.subtitle}</span>
          </div>
        </div>
      </div>

      {/* ─── 4. ROW 4: SYSTEM ALERTS & RESOURCE USAGE DISTRIBUTION ─────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* LEFT: System Alerts */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-[var(--line)]">
              <h3 className="text-sm font-bold text-[var(--text)]">System Alerts</h3>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-xs font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed"
              >
                Not available yet
              </button>
            </div>

            {/* Alerts List */}
            <div className="divide-y divide-[var(--line)] text-xs mt-1">
              {alerts.map((alt) => (
                <div key={alt.id} className="py-2.5 flex items-start justify-between gap-3 hover:bg-[var(--panel-soft)]/40 px-1 rounded transition-colors">
                  <div className="flex items-start gap-2.5">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        alt.type === 'success'
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : alt.type === 'warning'
                          ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                          : alt.type === 'scheduled'
                          ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                          : 'bg-purple-500/15 text-purple-400 border border-purple-500/30'
                      }`}
                    >
                      {alt.type === 'success' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : alt.type === 'warning' ? (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      ) : alt.type === 'scheduled' ? (
                        <Calendar className="w-3.5 h-3.5" />
                      ) : (
                        <Database className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div>
                      <div className="font-semibold text-[var(--text)]">{alt.title}</div>
                      <div className="text-[11px] text-[var(--muted)]">{alt.description}</div>
                    </div>
                  </div>
                  <span className="font-mono text-[10px] text-[var(--muted-soft)] shrink-0 pt-0.5">
                    {alt.timeAgo}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT: Resource Usage Distribution */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-[var(--line)]">
              <h3 className="text-sm font-bold text-[var(--text)]">Resource Usage Distribution</h3>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-xs font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1"
              >
                <span>Not available yet</span>
              </button>
            </div>

            {/* Donut and Legend */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-6 pt-3">
              {/* Donut */}
              <div className="relative w-44 h-44 shrink-0 flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={resources}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={75}
                      paddingAngle={3}
                      dataKey="value"
                      stroke="none"
                    >
                      {resources.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                {/* Center Label */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-xl font-bold font-mono text-[var(--text)]">
                    {resources.reduce((acc, r) => acc + r.count, 0)}
                  </span>
                  <span className="text-[10px] text-[var(--muted)]">MB Memory</span>
                </div>
              </div>

              {/* Legend with percentages */}
              <div className="space-y-2 text-xs flex-1 max-w-xs">
                {resources.map((item) => (
                  <div key={item.name} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: item.color }} />
                      <span className="font-medium text-[var(--text)]">{item.name}</span>
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-[var(--muted)]">
                      {item.value}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ─── TOAST NOTIFICATION ──────────────────────────────────────────────── */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl bg-[var(--panel)] border border-purple-500/50 text-[var(--text)] shadow-2xl text-xs flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span className="font-medium">{toast}</span>
        </div>
      )}
    </div>
  );
};

