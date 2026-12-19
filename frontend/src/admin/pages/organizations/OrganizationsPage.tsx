import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  CheckCircle2,
  Users,
  Radar,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Search,
  Filter,
  Download,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  SlidersHorizontal,
  ArrowUpRight,
  Shield,
  FileText,
  KeyRound,
  Layers,
  Sparkles,
  AlertTriangle,
  Globe,
  Clock,
  MoreVertical,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { adminClient, fetchAdminList } from '../../api/adminClient';

// ─── Interfaces ───────────────────────────────────────────────────────────────

interface OrganizationDisplayItem {
  id: string;
  name: string;
  domain: string;
  avatarBg: string;
  avatarText: string;
  plan: 'Pro' | 'Business' | 'Enterprise' | 'Free';
  usersCount: number;
  usersLimit: number;
  status: 'Active' | 'Trial' | 'Suspended' | 'Inactive';
  securityScore: number;
  scansThisMonth: number;
  createdOn: string;
  adminName: string;
  adminEmail: string;
  region: string;
  nextBillingDate: string;
}

// Real data is loaded dynamically from /api/admin/organizations and /api/admin/organizations/summary

const SECURITY_SCORE_TREND: Array<{ date: string; score: number }> = [];

const RISK_CATEGORIES = [
  { name: 'Data Breach', value: 88, percent: '35.5%', color: '#38bdf8' },
  { name: 'Credential Leak', value: 70, percent: '28.2%', color: '#22c55e' },
  { name: 'Malware', value: 45, percent: '18.1%', color: '#f59e0b' },
  { name: 'Phishing', value: 26, percent: '10.5%', color: '#ec4899' },
  { name: 'Other', value: 19, percent: '7.7%', color: '#8b5cf6' },
];

export const OrganizationsPage: React.FC = () => {
  const navigate = useNavigate();
  const [tab, setTab] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [planFilter, setPlanFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [regionFilter, setRegionFilter] = useState('all');
  const [pageSize, setPageSize] = useState('10');
  const [currentPage, setCurrentPage] = useState(1);
  const [toast, setToast] = useState<string | null>(null);

  // Selected organization for overview card
  const [selectedOrg, setSelectedOrg] = useState<OrganizationDisplayItem | null>(null);

  // Real backend organizations
  const [realOrgs, setRealOrgs] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  // Fetch from backend
  useEffect(() => {
    adminClient
      .get('/organizations/summary')
      .then((res) => setSummary(res.data.data))
      .catch(() => {});

    fetchAdminList<any>('/organizations')
      .then((res) => {
        if (res.data) {
          setRealOrgs(res.data);
        }
      })
      .catch(() => {});
  }, []);

  // Build list strictly from real MongoDB organizations
  const allOrganizations = useMemo<OrganizationDisplayItem[]>(() => {
    return (realOrgs || []).map((org) => ({
      id: org._id || org.id,
      name: org.name,
      domain: `${org.slug || 'org'}.breachradar.io`,
      avatarBg: 'bg-purple-500/20 text-purple-600 dark:text-purple-400 border border-purple-500/30',
      avatarText: (org.name || 'O').charAt(0).toUpperCase(),
      plan: (org.plan || 'Free') as any,
      usersCount: org.usersCount ?? 1,
      usersLimit: org.usersLimit ?? 10,
      status: org.status === 'suspended' ? 'Suspended' : 'Active',
      securityScore: typeof org.securityScore === 'number' ? org.securityScore : 100,
      scansThisMonth: org.scansThisMonth ?? 0,
      createdOn: org.createdAt
        ? new Date(org.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
        : '—',
      adminName: org.owner?.name || 'Organization Owner',
      adminEmail: org.owner?.email || `${org.slug || 'org'}@workspace.local`,
      region: 'Global',
      nextBillingDate: '—',
    }));
  }, [realOrgs]);

  useEffect(() => {
    if (!selectedOrg && allOrganizations.length > 0) {
      setSelectedOrg(allOrganizations[0]);
    }
  }, [allOrganizations, selectedOrg]);

  // Filtered organizations
  const filteredOrganizations = useMemo(() => {
    return allOrganizations.filter((org) => {
      // Tab
      if (tab !== 'all') {
        if (tab === 'active' && org.status !== 'Active') return false;
        if (tab === 'trial' && org.status !== 'Trial') return false;
        if (tab === 'suspended' && org.status !== 'Suspended') return false;
        if (tab === 'inactive' && org.status !== 'Inactive') return false;
      }

      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = org.name.toLowerCase().includes(q);
        const matchesDomain = org.domain.toLowerCase().includes(q);
        const matchesAdmin = org.adminEmail.toLowerCase().includes(q);
        if (!matchesName && !matchesDomain && !matchesAdmin) return false;
      }

      // Plan
      if (planFilter !== 'all' && org.plan.toLowerCase() !== planFilter.toLowerCase()) {
        return false;
      }

      // Status
      if (statusFilter !== 'all' && org.status.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }

      // Region
      if (regionFilter !== 'all' && org.region.toLowerCase() !== regionFilter.toLowerCase()) {
        return false;
      }

      return true;
    });
  }, [allOrganizations, tab, searchQuery, planFilter, statusFilter, regionFilter]);

  // KPI cards
  const kpis = [
    {
      title: 'Total Organizations',
      value: (summary?.totalOrganizations ?? 0).toLocaleString(),
      change: 'Database',
      changePositive: true,
      icon: Building2,
      glow: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20',
    },
    {
      title: 'Active Organizations',
      value: (summary?.activeOrganizations ?? 0).toLocaleString(),
      change: 'Active workspaces',
      changePositive: true,
      icon: CheckCircle2,
      glow: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
    },
    {
      title: 'Total Users',
      value: (summary?.totalUsers ?? 0).toLocaleString(),
      change: 'Registered accounts',
      changePositive: true,
      icon: Users,
      glow: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20',
    },
    {
      title: 'Total Scans (This Month)',
      value: (summary?.totalScansMonth ?? 0).toLocaleString(),
      change: '30d scans',
      changePositive: true,
      icon: Radar,
      glow: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20',
    },
    {
      title: 'Open Threats',
      value: (summary?.openThreats ?? 0).toLocaleString(),
      change: 'Unresolved alerts',
      changePositive: false,
      icon: ShieldAlert,
      glow: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20',
    },
    {
      title: 'Avg. Security Score',
      value: summary ? `${summary.avgSecurityScore}%` : '100%',
      change: 'Posture metric',
      changePositive: true,
      icon: ShieldCheck,
      glow: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
    },
  ];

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

      {/* ─── 2. MAIN ORGANIZATIONS TABLE CONTAINER ──────────────────────────── */}
      <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3.5">
        {/* Tabs Row */}
        <div className="flex items-center gap-1.5 border-b border-[var(--line)] pb-2 overflow-x-auto scrollbar-none">
          {[
            { id: 'all', label: 'All Organizations' },
            { id: 'active', label: 'Active' },
            { id: 'trial', label: 'Trial' },
            { id: 'suspended', label: 'Suspended' },
            { id: 'inactive', label: 'Inactive' },
          ].map((t) => {
            const isActive = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  isActive
                    ? 'bg-purple-600/15 text-purple-600 dark:text-purple-300 border border-purple-500/40 shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
          {/* Search Input */}
          <div className="flex-1 relative min-w-[240px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-soft)] pointer-events-none" />
            <input
              type="text"
              placeholder="Search by organization name, domain, email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400 transition-colors"
            />
          </div>

          {/* Dropdown Filters */}
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Plans</option>
              <option value="free">Free</option>
              <option value="pro">Pro</option>
              <option value="business">Business</option>
              <option value="enterprise">Enterprise</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="trial">Trial</option>
              <option value="suspended">Suspended</option>
              <option value="inactive">Inactive</option>
            </select>

            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Regions</option>
              <option value="united states">United States</option>
              <option value="north america">North America</option>
              <option value="europe">Europe</option>
              <option value="global">Global</option>
            </select>

            <button
              type="button"
              className="h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] hover:border-purple-400 flex items-center gap-1.5 transition-colors"
              onClick={() => {
                setSearchQuery('');
                setPlanFilter('all');
                setStatusFilter('all');
                setRegionFilter('all');
                setTab('all');
              }}
              title="Reset Filters"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Filters</span>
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

        {/* Organizations Table */}
        <div className="overflow-x-auto rounded-lg border border-[var(--line)]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--panel-soft)] border-b border-[var(--line)] text-[var(--muted)] uppercase font-mono text-[10px]">
              <tr>
                <th className="py-2.5 px-3">Organization</th>
                <th className="py-2.5 px-3">Plan</th>
                <th className="py-2.5 px-3">Users</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Security Score</th>
                <th className="py-2.5 px-3">Scans (This Month)</th>
                <th className="py-2.5 px-3">Created On</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] font-sans">
              {filteredOrganizations.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-[var(--muted)] text-xs">
                    No organizations match the filter criteria.
                  </td>
                </tr>
              ) : (
                filteredOrganizations.map((org) => {
                  const isSelected = selectedOrg?.id === org.id;
                  return (
                    <tr
                      key={org.id}
                      onClick={() => setSelectedOrg(org)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-purple-600/10 dark:bg-purple-950/30'
                          : 'hover:bg-[var(--panel-soft)]'
                      }`}
                    >
                      {/* Organization */}
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${org.avatarBg}`}
                          >
                            {org.avatarText}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[var(--text)] truncate text-xs">{org.name}</p>
                            <p className="text-[11px] text-[var(--muted)] font-mono truncate">{org.domain}</p>
                          </div>
                        </div>
                      </td>

                      {/* Plan */}
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                            org.plan === 'Pro'
                              ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30'
                              : org.plan === 'Business'
                              ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30'
                              : org.plan === 'Enterprise'
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30'
                              : 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border border-slate-500/30'
                          }`}
                        >
                          {org.plan}
                        </span>
                      </td>

                      {/* Users */}
                      <td className="py-2.5 px-3 font-mono text-[var(--text)] text-[11px] font-medium">
                        {org.usersCount}
                      </td>

                      {/* Status */}
                      <td className="py-2.5 px-3">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              org.status === 'Active'
                                ? 'bg-emerald-500 dark:bg-emerald-400'
                                : org.status === 'Trial'
                                ? 'bg-amber-500 dark:bg-amber-400'
                                : org.status === 'Suspended'
                                ? 'bg-rose-500 dark:bg-rose-400'
                                : 'bg-slate-400'
                            }`}
                          />
                          <span
                            className={
                              org.status === 'Active'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : org.status === 'Trial'
                                ? 'text-amber-600 dark:text-amber-400'
                                : org.status === 'Suspended'
                                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                : 'text-[var(--muted)]'
                            }
                          >
                            {org.status}
                          </span>
                        </span>
                      </td>

                      {/* Security Score */}
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--text)] w-8">
                            {org.securityScore}%
                          </span>
                          <div className="w-16 h-1.5 rounded-full bg-[var(--panel-soft)] overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${org.securityScore}%`,
                                backgroundColor:
                                  org.securityScore >= 80 ? '#22c55e' : org.securityScore >= 60 ? '#f59e0b' : '#f43f5e',
                              }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Scans */}
                      <td className="py-2.5 px-3 font-mono text-[var(--text)] text-xs">
                        {org.scansThisMonth.toLocaleString()}
                      </td>

                      {/* Created On */}
                      <td className="py-2.5 px-3 text-[var(--muted)] text-xs">{org.createdOn}</td>

                      {/* Actions */}
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedOrg(org);
                          }}
                          className="px-2 py-1 rounded bg-[var(--panel-soft)] hover:bg-purple-600/10 text-purple-600 dark:text-purple-300 border border-[var(--line)] hover:border-purple-400 text-xs font-semibold inline-flex items-center gap-1 transition-all"
                        >
                          <Eye className="w-3 h-3" />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer / Pagination */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--muted)] pt-1">
          <div>
            Showing <span className="font-semibold text-[var(--text)]">1</span> to{' '}
            <span className="font-semibold text-[var(--text)]">{filteredOrganizations.length}</span> of{' '}
            <span className="font-semibold text-[var(--text)]">2,118</span> organizations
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
            <span className="text-[var(--muted-soft)]">…</span>
            <button
              type="button"
              className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center text-xs"
            >
              212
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

      {/* ─── 3. MIDDLE ROW: OVERVIEW & SECURITY TREND ───────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Organization Overview (6 cols = 50%) */}
        <div className="lg:col-span-6 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
            <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">Organization Overview</h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
              VERIFIED
            </span>
          </div>

          <div className="py-3">
            {selectedOrg ? (
              <>
                <div className="flex items-center gap-3">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center font-black text-sm shrink-0 ${selectedOrg.avatarBg}`}
                  >
                    {selectedOrg.avatarText}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-bold text-base text-[var(--text)]">{selectedOrg.name}</h4>
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                        {selectedOrg.status}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--muted)] font-mono">{selectedOrg.domain}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-4 text-xs">
                  <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                    <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Plan</span>
                    <p className="font-bold text-[var(--text)] mt-0.5">{selectedOrg.plan} Plan</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                    <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Users</span>
                    <p className="font-bold text-[var(--text)] font-mono mt-0.5">
                      {selectedOrg.usersCount} / {selectedOrg.usersLimit}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                    <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Region</span>
                    <p className="font-bold text-[var(--text)] mt-0.5">{selectedOrg.region}</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                    <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Admin</span>
                    <p className="font-bold text-[var(--text)] truncate mt-0.5">{selectedOrg.adminName}</p>
                    <p className="text-[10px] text-[var(--muted)] font-mono truncate">{selectedOrg.adminEmail}</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                    <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Created On</span>
                    <p className="font-bold text-[var(--text)] mt-0.5">{selectedOrg.createdOn}</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                    <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Scans (30d)</span>
                    <p className="font-bold text-[var(--text)] mt-0.5">{selectedOrg.scansThisMonth}</p>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-xs text-[var(--muted)] py-8 text-center">No organization selected.</p>
            )}
          </div>

          <div className="border-t border-[var(--line)] pt-2.5 flex items-center justify-between text-xs">
            <span className="text-[var(--muted)]">Security Posture Status</span>
            <span className="font-bold text-emerald-600 dark:text-emerald-400 font-mono">
              Score: {selectedOrg ? `${selectedOrg.securityScore}/100` : '—'}
            </span>
          </div>
        </div>

        {/* Security Score Trend (6 cols = 50%) */}
        <div className="lg:col-span-6 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
            <div>
              <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">Security Score Trend</h3>
              <p className="text-[11px] text-[var(--muted)] mt-0.5">Continuous automated risk telemetry</p>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)]">
              <span>Last 30 Days</span>
              <ChevronDown className="w-3 h-3 text-[var(--muted)]" />
            </div>
          </div>

          <div className="h-48 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={SECURITY_SCORE_TREND} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                <defs>
                  <linearGradient id="scoreGlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="date" stroke="var(--muted-soft)" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis
                  domain={[50, 100]}
                  stroke="var(--muted-soft)"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(val) => `${val}%`}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      return (
                        <div className="bg-[var(--panel)] border border-purple-500/50 rounded-lg px-2.5 py-1.5 text-xs shadow-xl">
                          <p className="text-[10px] text-purple-600 dark:text-purple-300 font-mono">
                            {payload[0].payload.date}
                          </p>
                          <p className="font-bold text-[var(--text)] text-sm">Score: {payload[0].value}%</p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="score"
                  stroke="#8b5cf6"
                  strokeWidth={2.5}
                  fill="url(#scoreGlow)"
                  activeDot={{ r: 5, fill: '#ffffff', stroke: '#8b5cf6', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="border-t border-[var(--line)] pt-2 flex items-center justify-between text-xs">
            <span className="text-[var(--muted)]">Month-over-month Delta</span>
            <span className="font-bold text-emerald-500 font-mono">+14.2% Health Improvement</span>
          </div>
        </div>
      </div>

      {/* ─── 4. TOP RISK CATEGORIES ─────────────────────────────────────────── */}
      <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg">
        <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
          <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">Top Risk Categories</h3>
          <button
            type="button"
            disabled
            title="Not available yet"
            className="text-[11px] font-bold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1"
          >
            <span>Not available yet</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-6 py-3">
          {/* Donut Chart */}
          <div className="relative w-36 h-36 shrink-0 mx-auto sm:mx-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={RISK_CATEGORIES}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="65%"
                  outerRadius="90%"
                  paddingAngle={3}
                  stroke="none"
                >
                  {RISK_CATEGORIES.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-xs font-black text-[var(--text)] leading-tight">248</span>
              <span className="text-[9px] uppercase tracking-wider text-[var(--muted)]">Total Risks</span>
            </div>
          </div>

          {/* Legend Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 flex-1 text-xs w-full">
            {RISK_CATEGORIES.map((cat) => (
              <div key={cat.name} className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                  <span className="text-[var(--text)] font-semibold truncate">{cat.name}</span>
                </div>
                <div className="flex items-baseline justify-between mt-1 text-[11px]">
                  <span className="font-mono font-bold text-[var(--text)]">{cat.value} incidents</span>
                  <span className="text-[var(--muted)] font-mono text-[10px]">{cat.percent}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ─── 5. BOTTOM ROW: 5 QUICK ACTION / FEATURE CARDS ─────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        {/* Banner 1 */}
        <div className="sm:col-span-2 lg:col-span-1 bg-gradient-to-br from-purple-500/10 via-indigo-500/5 to-[var(--panel)] dark:from-purple-900/30 dark:via-indigo-900/20 border border-purple-500/30 rounded-xl p-3.5 flex flex-col justify-between shadow-sm">
          <div>
            <div className="w-7 h-7 rounded-lg bg-purple-600/20 text-purple-600 dark:text-purple-300 border border-purple-500/30 flex items-center justify-center mb-2">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">Organization Management Made Easy</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1">
              Powerful tools to manage organizations, monitor their security posture, and ensure compliance.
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

        {/* Card 2: Bulk Actions */}
        <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
          <div>
            <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center mb-2">
              <Layers className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">Bulk Actions</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1">
              Update status, plans, or set tags for multiple organizations.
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

        {/* Card 3: Reports */}
        <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
          <div>
            <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center mb-2">
              <FileText className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">Reports</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1">
              Download detailed security posture and breach reports for organizations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/admin/monitoring/reports')}
            className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 mt-3"
          >
            <span>Open</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>

        {/* Card 4: Security Benchmark */}
        <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
          <div>
            <div className="w-7 h-7 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 flex items-center justify-center mb-2">
              <Shield className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">Security Benchmark</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1">
              Compare security scores across tenant organizations and industry peers.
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

        {/* Card 5: API Access */}
        <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
          <div>
            <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center mb-2">
              <KeyRound className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">API Access</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1">
              Manage developer API keys and rate limits for customer organizations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/admin/api-access')}
            className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 mt-3"
          >
            <span>Open</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>
      </div>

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
