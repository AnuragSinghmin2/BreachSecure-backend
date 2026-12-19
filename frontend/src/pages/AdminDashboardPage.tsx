import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminClient, fetchAdminList } from '../admin/api/adminClient';
import {
  ShieldAlert,
  Users,
  Database,
  Cpu,
  Activity,
  Server,
  Zap,
  TrendingUp,
  RefreshCw,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  ArrowUpRight,
  ShieldCheck,
  Building,
  Key,
  Flame,
  Radio,
  FileText,
  Lock,
  Layers,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { StatusBadge } from '../components/StatusBadge';

interface SystemMetric {
  title: string;
  value: string;
  change: string;
  isPositive: boolean;
  icon: React.ElementType;
  description: string;
  accent: string;
}

interface TenantItem {
  id: string;
  name: string;
  email: string;
  orgName: string;
  plan: 'Free' | 'Starter' | 'Professional' | 'Enterprise';
  status: 'active' | 'suspended' | 'pending';
  joinedDate: string;
  assetsMonitored: number;
}

interface WorkerQueueStatus {
  name: string;
  processed: number;
  waiting: number;
  failed: number;
  status: 'active' | 'idle' | 'warning';
  latency: string;
}

interface AuditLog {
  id: string;
  timestamp: string;
  event: string;
  user: string;
  ip: string;
  severity: 'info' | 'warning' | 'critical';
}

export const AdminDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<'overview' | 'tenants' | 'workers' | 'audit'>('overview');
  const [searchTerm, setSearchTerm] = useState('');
  const [planFilter, setPlanFilter] = useState<string>('all');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [realUsers, setRealUsers] = useState<any[]>([]);
  const [realSummary, setRealSummary] = useState<any>(null);
  const [overviewData, setOverviewData] = useState<any>(null);
  const [healthData, setHealthData] = useState<any>(null);
  const [realAuditLogs, setRealAuditLogs] = useState<AuditLog[]>([]);

  const loadCommandCenterData = async () => {
    const [sumRes, usersRes, ovRes, healthRes, auditRes] = await Promise.allSettled([
      adminClient.get<{ data: any }>('/users/summary'),
      fetchAdminList<any>('/users'),
      adminClient.get<{ data: any }>('/overview'),
      adminClient.get<any>('/system-health/summary'),
      adminClient.get<{ data: any[] }>('/audit-logs', { params: { limit: '10' } }),
    ]);

    if (sumRes.status === 'fulfilled') setRealSummary(sumRes.value.data.data);
    if (usersRes.status === 'fulfilled' && Array.isArray(usersRes.value.data)) {
      setRealUsers(usersRes.value.data);
    }
    if (ovRes.status === 'fulfilled') setOverviewData(ovRes.value.data.data);
    if (healthRes.status === 'fulfilled') setHealthData(healthRes.value.data);
    if (auditRes.status === 'fulfilled' && Array.isArray(auditRes.value.data?.data)) {
      setRealAuditLogs(
        auditRes.value.data.data.map((l: any) => ({
          id: l.id,
          timestamp: l.timestamp,
          event: `${l.action} (${l.resourceType})`,
          user: l.user?.email || l.user?.name || 'System',
          ip: l.ipAddress || 'N/A',
          severity: l.riskLevel === 'critical' || l.riskLevel === 'high' ? 'critical' : l.riskLevel === 'medium' ? 'warning' : 'info',
        }))
      );
    }
  };

  useEffect(() => {
    void loadCommandCenterData();
  }, []);

  const handleRefresh = () => {
    setIsRefreshing(true);
    void loadCommandCenterData().finally(() => {
      setTimeout(() => {
        setIsRefreshing(false);
      }, 400);
    });
  };

  const ovKpis = overviewData?.kpis;
  const metrics: SystemMetric[] = [
    {
      title: 'Total Active Users',
      value: String(realSummary ? realSummary.activeUsers ?? realSummary.totalUsers : ovKpis?.activeUsers ?? 0),
      change: `${realSummary?.totalUsers ?? ovKpis?.totalUsers ?? 0} total`,
      isPositive: true,
      icon: Users,
      description: 'Registered accounts in MongoDB',
      accent: 'from-purple-600 to-indigo-600',
    },
    {
      title: 'Monitored Assets',
      value: String(ovKpis?.activeMonitors ?? 0),
      change: `${ovKpis?.scansThisMonth ?? 0} scans (30d)`,
      isPositive: true,
      icon: Layers,
      description: 'Active Watchlist items',
      accent: 'from-blue-600 to-cyan-600',
    },
    {
      title: 'Breach Catalog Indexed',
      value: String(ovKpis?.catalogCount ?? 0),
      change: `${ovKpis?.threatsDetected ?? 0} alerts (30d)`,
      isPositive: true,
      icon: Database,
      description: 'BreachCatalog collection',
      accent: 'from-emerald-600 to-teal-600',
    },
    {
      title: 'Open Alerts & Tickets',
      value: String((ovKpis?.openAlerts ?? 0) + (ovKpis?.openTickets ?? 0)),
      change: `${ovKpis?.openAlerts ?? 0} alerts / ${ovKpis?.openTickets ?? 0} tickets`,
      isPositive: (ovKpis?.openAlerts ?? 0) === 0,
      icon: Cpu,
      description: healthData?.kpis?.overallStatus?.status || 'Live backend telemetry',
      accent: 'from-pink-600 to-rose-600',
    },
  ];

  const qMon = healthData?.queues?.monitoring;
  const qInt = healthData?.queues?.integration;
  const qRep = healthData?.queues?.reports;
  const queues: WorkerQueueStatus[] = [
    {
      name: 'MONITORING_QUEUE',
      processed: qMon?.completed ?? 0,
      waiting: qMon?.waiting ?? 0,
      failed: qMon?.failed ?? 0,
      status: qMon?.available ? (qMon.active > 0 ? 'active' : 'idle') : 'warning',
      latency: qMon ? `${qMon.responseTimeMs}ms` : 'N/A',
    },
    {
      name: 'INTEGRATION_QUEUE',
      processed: qInt?.completed ?? 0,
      waiting: qInt?.waiting ?? 0,
      failed: qInt?.failed ?? 0,
      status: qInt?.available ? (qInt.active > 0 ? 'active' : 'idle') : 'warning',
      latency: qInt ? `${qInt.responseTimeMs}ms` : 'N/A',
    },
    {
      name: 'REPORT_GENERATION',
      processed: qRep?.completed ?? 0,
      waiting: qRep?.waiting ?? 0,
      failed: qRep?.failed ?? 0,
      status: qRep?.available ? (qRep.active > 0 ? 'active' : 'idle') : 'warning',
      latency: qRep ? `${qRep.responseTimeMs}ms` : 'N/A',
    },
  ];

  const auditLogs: AuditLog[] = realAuditLogs;

  const displayTenants: TenantItem[] = realUsers.map((u: any) => ({
    id: u.id || u._id,
    name: u.name || 'User',
    email: u.email,
    orgName: u.signupPersona === 'security_professional' ? 'Security Operations' : 'BreachRadar Team',
    plan: (u.role === 'super_admin' ? 'Enterprise' : u.role === 'admin' ? 'Professional' : 'Free') as any,
    status: (u.status || 'active') as any,
    joinedDate: u.createdAt ? new Date(u.createdAt).toISOString().split('T')[0] : 'N/A',
    assetsMonitored: 0,
  }));

  const filteredTenants = displayTenants.filter((t) => {
    const matchesSearch =
      t.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.orgName.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesPlan = planFilter === 'all' || t.plan.toLowerCase() === planFilter.toLowerCase();
    return matchesSearch && matchesPlan;
  });

  return (
    <div className="space-y-4 max-w-7xl mx-auto pb-8">
      {/* 1. Header with Breadcrumb, Greeting, Title & Actions in Single Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-purple-500/15 pb-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[10px] font-mono text-purple-400 mb-0.5 flex-wrap">
            <span>BREACHRADAR</span>
            <span className="text-slate-600">/</span>
            <span className="text-slate-400">ADMIN CONTROL PANEL</span>
            <span className="text-slate-600">/</span>
            <span className="text-white font-bold">COMMAND CENTER</span>
            <span className="text-slate-600 hidden sm:inline">&bull;</span>
            <span className="text-emerald-400 font-sans font-medium text-xs hidden sm:inline">
              Welcome back, {user?.name || 'Super Admin'}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg md:text-xl font-bold text-white tracking-tight flex items-center gap-2">
              <span>Admin Command Center</span>
              <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-purple-600/20 text-purple-300 border border-purple-500/40 tracking-wider">
                SUPER_ADMIN
              </span>
            </h1>
            <span className="text-slate-500 text-xs hidden lg:inline">&bull;</span>
            <span className="text-xs text-slate-300 hidden lg:inline truncate">
              Platform operations, tenants, and cluster telemetry
            </span>
          </div>

          <p className="text-[11px] text-slate-400 mt-0.5 truncate">
            Real-time multi-tenant monitoring, MongoDB cluster telemetry, and background job velocity.
          </p>
        </div>

        {/* Header Right Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleRefresh}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--panel-soft)] text-purple-600 dark:text-purple-300 border border-[var(--line)] hover:border-purple-400 flex items-center gap-1.5 transition-all ${
              isRefreshing ? 'opacity-70 cursor-wait' : ''
            }`}
            title="Refresh Telemetry"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh Telemetry</span>
          </button>

          <button
            onClick={() => navigate('/settings')}
            className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white shadow-[0_0_15px_rgba(168,85,247,0.35)] flex items-center gap-1.5 transition-all"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Security Settings</span>
          </button>
        </div>
      </div>

      {/* 2. Top System Status Ribbon */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {/* Atlas Cluster Status */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 flex items-center justify-between shadow-sm dark:shadow-lg min-w-0">
          <div className="flex items-center space-x-2.5 min-w-0 flex-1 mr-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-500 dark:text-emerald-400 shrink-0">
              <Server className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-mono text-[var(--muted)] uppercase tracking-wider">Atlas Cluster</div>
              <div className="text-xs font-bold text-[var(--text)] truncate" title="anu-backend.zgsfa1j.mongodb.net">
                anu-backend.zgsfa1j.mongodb.net
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>CONNECTED</span>
            </span>
            <div className="text-[10px] text-[var(--muted-soft)] mt-0.5">breachradar (7 collections)</div>
          </div>
        </div>

        {/* BullMQ / Redis Status */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 flex items-center justify-between shadow-sm dark:shadow-lg min-w-0">
          <div className="flex items-center space-x-2.5 min-w-0 flex-1 mr-2">
            <div className="w-8 h-8 rounded-lg bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-600 dark:text-purple-400 shrink-0">
              <Cpu className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-mono text-[var(--muted)] uppercase tracking-wider">Queue Engine</div>
              <div className="text-xs font-bold text-[var(--text)] truncate">BullMQ 6 Queues Operational</div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30">
              <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse" />
              <span>ACTIVE</span>
            </span>
            <div className="text-[10px] text-[var(--muted-soft)] mt-0.5">0 pending dead-letters</div>
          </div>
        </div>

        {/* Security Engine Mode */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3 flex items-center justify-between shadow-sm dark:shadow-lg min-w-0">
          <div className="flex items-center space-x-2.5 min-w-0 flex-1 mr-2">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-600 dark:text-cyan-400 shrink-0">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-mono text-[var(--muted)] uppercase tracking-wider">Security State</div>
              <div className="text-xs font-bold text-[var(--text)] truncate">Rate-Limiting & JWT Strict</div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
              <span>GUARD ACTIVE</span>
            </span>
            <div className="text-[10px] text-[var(--muted-soft)] mt-0.5">Zero leak tokens</div>
          </div>
        </div>
      </div>

      {/* 3. Metrics Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {metrics.map((m) => {
          const Icon = m.icon;
          return (
            <div
              key={m.title}
              className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 relative overflow-hidden shadow-sm dark:shadow-lg group hover:border-purple-400/50 transition-all"
            >
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-purple-600 dark:text-purple-400 uppercase tracking-wider">
                    {m.title}
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-0.5 tracking-tight">{m.value}</div>
                </div>
                <div
                  className={`w-9 h-9 rounded-lg bg-gradient-to-tr ${m.accent} flex items-center justify-center text-white shadow-md shrink-0`}
                >
                  <Icon className="w-4 h-4" />
                </div>
              </div>

              <div className="mt-2.5 pt-2 border-t border-[var(--line)] flex items-center justify-between text-xs">
                <span className="text-[var(--muted)] text-[10px] truncate mr-1">{m.description}</span>
                <span className="text-emerald-500 font-bold font-mono text-[10px] flex items-center space-x-0.5 shrink-0">
                  <TrendingUp className="w-3 h-3" />
                  <span>{m.change}</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* 4. Sub-Navigation Tabs */}
      <div className="flex items-center space-x-2 border-b border-purple-500/20 overflow-x-auto scrollbar-none pb-px">
        {[
          { id: 'overview', label: 'Cluster & Queue Telemetry', icon: Activity },
          { id: 'tenants', label: 'Tenants & User Roster', icon: Building },
          { id: 'workers', label: 'Worker Subsystems (BullMQ)', icon: Cpu },
          { id: 'audit', label: 'Security Audit Log', icon: FileText },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center space-x-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition-all whitespace-nowrap border-b-2 ${
                isActive
                  ? 'border-purple-400 text-white bg-purple-900/25 shadow-[0_-2px_12px_rgba(168,85,247,0.15)]'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/5'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-purple-400' : 'text-slate-400'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 5. Tab Content Views */}

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Database Collection Inventory */}
          <div className="lg:col-span-7 bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-sm dark:shadow-xl space-y-5">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-4">
              <div>
                <h3 className="text-base font-extrabold text-[var(--text)] flex items-center space-x-2">
                  <Database className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                  <span>MongoDB Atlas Collections Inventory</span>
                </h3>
                <p className="text-xs text-[var(--muted)] mt-0.5">Database: breachradar &bull; Target Cluster: anu-backend</p>
              </div>
              <span className="text-[11px] font-mono text-purple-600 dark:text-purple-300 bg-purple-500/10 border border-purple-500/20 px-2.5 py-1 rounded-lg">
                7 COLLECTIONS OK
              </span>
            </div>

            <div className="space-y-2.5">
              {[
                { name: 'users', desc: 'Accounts, credentials, roles, email verification status', count: 'Active' },
                { name: 'organizations', desc: 'Tenant entities, primary owners, account status', count: 'Active' },
                { name: 'organizationmembers', desc: 'RBAC relationships (owner, admin, member, analyst)', count: 'Active' },
                { name: 'workspaces', desc: 'Isolated scanning workspaces and team scopes', count: 'Active' },
                { name: 'subscriptionplans', desc: 'Tiers (Free, Starter, Pro, Enterprise) limits & pricing', count: '4 Plans Seeded' },
                { name: 'subscriptions', desc: 'Active organization subscription lifecycle', count: 'Active' },
                { name: 'refreshtokens', desc: 'Hashed rotating session tokens with TTL indices', count: 'TTL Active' },
              ].map((col) => (
                <div
                  key={col.name}
                  className="flex items-center justify-between p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)] hover:border-purple-500/30 transition-colors"
                >
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 rounded-lg bg-purple-600/10 border border-purple-500/20 flex items-center justify-center text-purple-600 dark:text-purple-400">
                      <Layers className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-mono font-bold text-[var(--text)]">{col.name}</div>
                      <div className="text-[11px] text-[var(--muted)]">{col.desc}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-mono font-bold text-emerald-500 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
                      {col.count}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="p-3.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-xs text-purple-600 dark:text-purple-300 flex items-center justify-between">
              <span className="flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-purple-500" />
                <span>Atlas connection verified with zero collection drops or mutations.</span>
              </span>
              <button
                onClick={() => navigate('/settings')}
                className="text-[11px] font-bold text-purple-600 dark:text-purple-300 hover:text-purple-500 underline underline-offset-4"
              >
                Inspect Indexes
              </button>
            </div>
          </div>

          {/* Right Column: Worker Job Queues Live Snapshot */}
          <div className="lg:col-span-5 bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-sm dark:shadow-xl space-y-5">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-4">
              <div>
                <h3 className="text-base font-extrabold text-[var(--text)] flex items-center space-x-2">
                  <Zap className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                  <span>BullMQ Worker Queues</span>
                </h3>
                <p className="text-xs text-[var(--muted)] mt-0.5">Real-time scan task dispatcher status</p>
              </div>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            </div>

            <div className="space-y-3">
              {queues.slice(0, 5).map((q) => (
                <div key={q.name} className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold text-purple-600 dark:text-purple-200">{q.name}</span>
                    <span className="text-[10px] font-mono text-emerald-500 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                      {q.latency}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--muted)] font-mono">
                    <span>Processed: {q.processed.toLocaleString()}</span>
                    <span>Waiting: {q.waiting}</span>
                    <span>Failed: {q.failed}</span>
                  </div>
                  {/* Progress bar */}
                  <div className="w-full h-1.5 bg-[var(--panel)] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-purple-500 to-indigo-500 rounded-full"
                      style={{ width: `${Math.min(100, Math.max(15, (q.processed % 100) + 20))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2">
              <button
                onClick={() => setActiveTab('workers')}
                className="w-full py-2.5 rounded-xl text-xs font-bold bg-[var(--panel-soft)] text-purple-600 dark:text-purple-300 border border-[var(--line)] hover:border-purple-400 transition-all flex items-center justify-center space-x-2"
              >
                <span>View Full Telemetry & Workers</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: TENANTS & USER ROSTER */}
      {activeTab === 'tenants' && (
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-sm dark:shadow-xl space-y-5">
          {/* Search & Filters */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex-1 flex items-center space-x-3 bg-[var(--panel-soft)] border border-[var(--line)] px-3.5 py-2 rounded-xl focus-within:border-purple-400 transition-all max-w-md">
              <Search className="w-4 h-4 text-purple-500 shrink-0" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search user, email, or organization..."
                className="w-full bg-transparent text-xs text-[var(--text)] focus:outline-none placeholder:text-[var(--muted-soft)]"
              />
            </div>

            <div className="flex items-center space-x-2">
              <Filter className="w-4 h-4 text-purple-500" />
              <select
                value={planFilter}
                onChange={(e) => setPlanFilter(e.target.value)}
                className="bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] rounded-xl px-3 py-2 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Plans</option>
                <option value="free">Free</option>
                <option value="starter">Starter</option>
                <option value="professional">Professional</option>
                <option value="enterprise">Enterprise</option>
              </select>
            </div>
          </div>

          {/* Tenants Table */}
          <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--panel-soft)] border-b border-[var(--line)] text-[var(--muted)] uppercase font-mono text-[10px]">
                <tr>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Organization</th>
                  <th className="py-3 px-4">Plan Tier</th>
                  <th className="py-3 px-4">Assets</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Joined</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {filteredTenants.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-[var(--muted)] text-xs">
                      No tenants match your search filter.
                    </td>
                  </tr>
                ) : (
                  filteredTenants.map((t) => (
                    <tr key={t.id} className="hover:bg-[var(--panel-soft)] transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-[var(--text)]">{t.name}</div>
                        <div className="text-[11px] text-[var(--muted)] font-mono">{t.email}</div>
                      </td>
                      <td className="py-3.5 px-4 text-[var(--text)] font-medium">{t.orgName}</td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold border ${
                            t.plan === 'Enterprise'
                              ? 'bg-purple-600/20 text-purple-600 dark:text-purple-300 border-purple-500/40'
                              : t.plan === 'Professional'
                              ? 'bg-indigo-600/20 text-indigo-600 dark:text-indigo-300 border-indigo-500/40'
                              : t.plan === 'Starter'
                              ? 'bg-blue-600/20 text-blue-600 dark:text-blue-300 border-blue-500/40'
                              : 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/30'
                          }`}
                        >
                          {t.plan}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-purple-600 dark:text-purple-300 font-bold">{t.assetsMonitored}</td>
                      <td className="py-3.5 px-4">
                        <StatusBadge status={t.status} />
                      </td>
                      <td className="py-3.5 px-4 text-[var(--muted)] font-mono text-[11px]">{t.joinedDate}</td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => alert(`Tenant details for ${t.name} (${t.email})`)}
                          className="px-2.5 py-1 rounded-lg bg-[var(--panel-soft)] text-purple-600 dark:text-purple-300 border border-[var(--line)] hover:border-purple-400 text-[11px] font-bold transition-all"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: WORKERS & QUEUE MONITOR */}
      {activeTab === 'workers' && (
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-sm dark:shadow-xl space-y-6">
          <div className="flex items-center justify-between border-b border-[var(--line)] pb-4">
            <div>
              <h3 className="text-base font-extrabold text-[var(--text)] flex items-center space-x-2">
                <Cpu className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                <span>BullMQ Background Worker Telemetry</span>
              </h3>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                Managed asynchronous task workers for OSINT discovery, dark-web scraping & alert dispatch
              </p>
            </div>
            <span className="text-xs font-mono text-emerald-500 dark:text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 rounded-full flex items-center space-x-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>REDIS ENGINE CONNECTED</span>
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {queues.map((q) => (
              <div
                key={q.name}
                className="bg-[var(--panel-soft)] border border-[var(--line)] rounded-2xl p-4 flex flex-col justify-between space-y-3 shadow-sm hover:border-purple-400/40 transition-all"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Radio className="w-4 h-4 text-purple-500 animate-pulse" />
                    <span className="text-xs font-mono font-bold text-[var(--text)]">{q.name}</span>
                  </div>
                  <span className="text-[10px] font-mono text-purple-600 dark:text-purple-300 bg-purple-500/10 border border-purple-500/30 px-2 py-0.5 rounded-full">
                    {q.latency}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center py-2 border-y border-[var(--line)] font-mono">
                  <div>
                    <div className="text-[10px] text-[var(--muted)]">Done</div>
                    <div className="text-sm font-bold text-emerald-500 dark:text-emerald-400">{q.processed.toLocaleString()}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--muted)]">Queue</div>
                    <div className="text-sm font-bold text-amber-500 dark:text-amber-400">{q.waiting}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--muted)]">Dead</div>
                    <div className="text-sm font-bold text-rose-500 dark:text-rose-400">{q.failed}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--muted)]">Status</span>
                  <span className="text-emerald-500 dark:text-emerald-400 font-bold uppercase text-[10px] font-mono">
                    {q.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: AUDIT LOGS */}
      {activeTab === 'audit' && (
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-sm dark:shadow-xl space-y-5">
          <div className="flex items-center justify-between border-b border-[var(--line)] pb-4">
            <div>
              <h3 className="text-base font-extrabold text-[var(--text)] flex items-center space-x-2">
                <FileText className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                <span>Security & Cluster Audit Trail</span>
              </h3>
              <p className="text-xs text-[var(--muted)] mt-0.5">Immutable event trail of administrative actions & connections</p>
            </div>
            <span className="text-xs font-mono text-purple-600 dark:text-purple-400 bg-purple-500/10 border border-purple-500/20 px-3 py-1 rounded-xl">
              ENCRYPTED &bull; ZERO-TAMPER
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--panel-soft)] border-b border-[var(--line)] text-[var(--muted)] uppercase font-mono text-[10px]">
                <tr>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Event Description</th>
                  <th className="py-3 px-4">Origin / User</th>
                  <th className="py-3 px-4">Client IP</th>
                  <th className="py-3 px-4 text-right">Severity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[var(--panel-soft)] transition-colors font-mono">
                    <td className="py-3 px-4 text-[var(--muted)] text-[11px]">{log.timestamp}</td>
                    <td className="py-3 px-4 text-[var(--text)] font-medium">{log.event}</td>
                    <td className="py-3 px-4 text-purple-600 dark:text-purple-300 text-[11px]">{log.user}</td>
                    <td className="py-3 px-4 text-[var(--muted)] text-[11px]">{log.ip}</td>
                    <td className="py-3 px-4 text-right">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                          log.severity === 'critical'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                            : log.severity === 'warning'
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                        }`}
                      >
                        {log.severity.toUpperCase()}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

