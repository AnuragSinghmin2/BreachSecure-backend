import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  ShieldCheck,
  Clock,
  CreditCard,
  Radar,
  Activity,
  CheckCircle,
  XCircle,
  Eye,
  ChevronDown,
  ArrowUpRight,
  UserCheck,
  Search,
  Settings,
  ScrollText,
  FileText,
  UserPlus,
  AlertTriangle,
  X,
  CheckCircle2,
  ExternalLink,
  Building,
  Mail,
  Shield,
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
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useAuth } from '../../../context/AuthContext';

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface IVerificationRequest {
  _id: string;
  name: string;
  email: string;
  organization: string;
  department?: string;
  designation?: string;
  idProofType?: string;
  idProofNumber?: string;
  status: 'pending' | 'approved' | 'rejected';
  avatarText: string;
  avatarBg: string;
  createdAt: string;
}

interface IOsintSummaryState {
  kpis: {
    totalUsers: number;
    totalUsersChange: string;
    lewVerifiedUsers: number;
    lewVerifiedUsersChange: string;
    pendingVerifications: number;
    activeSubscriptions: number;
    activeSubscriptionsChange: string;
    totalInvestigations: number;
    totalInvestigationsChange: string;
    systemHealth: string;
  };
  lewOverview: {
    total: number;
    breakdown: Array<{ name: string; value: number; percent: string; color: string }>;
  };
  usageTrend: Array<{ day: string; investigations: number }>;
  topIntel: Array<{ name: string; count: number; percent: string }>;
  subscriptionsOverview: Array<{ plan: string; active: number; change: string; color: string }>;
  recentActivities: Array<{ id: string; title: string; detail: string; time: string; type: string }>;
}

const EMPTY_OSINT_SUMMARY: IOsintSummaryState = {
  kpis: {
    totalUsers: 0,
    totalUsersChange: 'Registered accounts',
    lewVerifiedUsers: 0,
    lewVerifiedUsersChange: '0 total LEW users',
    pendingVerifications: 0,
    activeSubscriptions: 0,
    activeSubscriptionsChange: 'Active & trialing',
    totalInvestigations: 0,
    totalInvestigationsChange: '0 OSINT findings',
    systemHealth: 'Operational',
  },
  lewOverview: { total: 0, breakdown: [] },
  usageTrend: [],
  topIntel: [],
  subscriptionsOverview: [],
  recentActivities: [],
};

export const OsintDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const navigate = useNavigate();
  const [summary, setSummary] = useState<IOsintSummaryState>(EMPTY_OSINT_SUMMARY);
  const [requests, setRequests] = useState<IVerificationRequest[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedRequest, setSelectedRequest] = useState<IVerificationRequest | null>(null);
  const [revealedPii, setRevealedPii] = useState<{ email?: string; idProofNumber?: string } | null>(null);
  const [revealingPii, setRevealingPii] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    type: 'approve' | 'reject';
    reqItem: IVerificationRequest;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [timeframe, setTimeframe] = useState<string>('This Month');

  // Auto-dismiss toast
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  // Fetch summary & requests from backend
  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await adminClient.get('/osint/summary');
      const d = res.data?.data;
      if (d) {
        setSummary({
          kpis: d.kpis || EMPTY_OSINT_SUMMARY.kpis,
          lewOverview: d.lewOverview || EMPTY_OSINT_SUMMARY.lewOverview,
          usageTrend: Array.isArray(d.usageTrend) ? d.usageTrend : [],
          topIntel: Array.isArray(d.topIntel) ? d.topIntel : [],
          subscriptionsOverview: Array.isArray(d.subscriptionsOverview) ? d.subscriptionsOverview : [],
          recentActivities: Array.isArray(d.recentActivities) ? d.recentActivities : [],
        });
        setRequests(Array.isArray(d.pendingRequests) ? d.pendingRequests : []);
      }
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to load OSINT summary');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const executeApprove = async (reqItem: IVerificationRequest) => {
    try {
      await adminClient.post(`/osint/verification-requests/${reqItem._id}/approve`);
      setToast(`Approved verification for ${reqItem.name} (${reqItem.organization})`);
      if (selectedRequest?._id === reqItem._id) {
        setSelectedRequest(null);
        setRevealedPii(null);
      }
      await fetchData();
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to approve request');
    }
  };

  const executeReject = async (reqItem: IVerificationRequest) => {
    try {
      await adminClient.post(`/osint/verification-requests/${reqItem._id}/reject`, {
        notes: 'Credentials could not be verified with government directory',
      });
      setToast(`Rejected verification for ${reqItem.name}`);
      if (selectedRequest?._id === reqItem._id) {
        setSelectedRequest(null);
        setRevealedPii(null);
      }
      await fetchData();
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to reject request');
    }
  };

  const handleApprove = (reqItem: IVerificationRequest) => {
    setConfirmAction({ type: 'approve', reqItem });
  };

  const handleReject = (reqItem: IVerificationRequest) => {
    setConfirmAction({ type: 'reject', reqItem });
  };

  // KPI Array
  const kpis = [
    {
      title: 'Total Users',
      value: summary.kpis.totalUsers.toLocaleString('en-US'),
      change: summary.kpis.totalUsersChange,
      changePositive: true,
      subtitle: 'in database',
      icon: Users,
      glow: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20',
    },
    {
      title: 'LEW Verified Users',
      value: summary.kpis.lewVerifiedUsers.toLocaleString('en-US'),
      change: summary.kpis.lewVerifiedUsersChange,
      changePositive: true,
      subtitle: 'verified',
      icon: ShieldCheck,
      glow: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20',
    },
    {
      title: 'Pending Verifications',
      value: summary.kpis.pendingVerifications.toLocaleString('en-US'),
      change: `${requests.length} shown`,
      changePositive: true,
      subtitle: 'pending review',
      icon: Clock,
      glow: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
    },
    {
      title: 'Active Subscriptions',
      value: summary.kpis.activeSubscriptions.toLocaleString('en-US'),
      change: summary.kpis.activeSubscriptionsChange,
      changePositive: true,
      subtitle: 'organizations',
      icon: CreditCard,
      glow: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20',
    },
    {
      title: 'Total Investigations',
      value: summary.kpis.totalInvestigations.toLocaleString('en-US'),
      change: summary.kpis.totalInvestigationsChange,
      changePositive: true,
      subtitle: 'lookups & findings',
      icon: Radar,
      glow: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20',
    },
    {
      title: 'System Health',
      value: summary.kpis.systemHealth,
      change: 'Live status',
      changePositive: true,
      subtitle: 'OSINT service',
      icon: Activity,
      glow: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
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
              <span className="text-[var(--muted-soft)]">{kpi.subtitle}</span>
            </div>
          </div>
        ))}
      </div>

      {/* ─── 2. PENDING VERIFICATION REQUESTS TABLE ───────────────────────────── */}
      <div className="w-full bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3.5">
        <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
          <div className="flex items-center gap-2">
            <h3 className="text-xs sm:text-sm font-bold text-[var(--text)] tracking-wide">
              Pending Verification Requests
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 border border-amber-500/30 text-[10px] font-mono font-bold">
              {requests.length} Pending
            </span>
          </div>
          <button
            type="button"
            disabled
            title="Not available yet"
            className="text-xs font-bold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1"
          >
            <span>Not available yet</span>
          </button>
        </div>

        <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--panel-soft)] text-[var(--muted)] font-mono text-[11px] border-b border-[var(--line)]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Applicant / User</th>
                <th className="py-2.5 px-3 font-semibold">Email</th>
                <th className="py-2.5 px-3 font-semibold">Organization</th>
                <th className="py-2.5 px-3 font-semibold">Requested On</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {requests.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[var(--muted)] text-xs">
                    No pending verification requests in queue.
                  </td>
                </tr>
              ) : (
                requests.map((item) => (
                  <tr
                    key={item._id}
                    onClick={() => {
                      setRevealedPii(null);
                      setSelectedRequest(item);
                    }}
                    className="hover:bg-[var(--panel-soft)]/60 cursor-pointer transition-colors"
                  >
                    {/* Applicant */}
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-7 h-7 rounded-lg ${item.avatarBg} flex items-center justify-center font-bold text-xs shrink-0 font-mono`}
                        >
                          {item.avatarText}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-xs text-[var(--text)] truncate hover:text-purple-600 dark:hover:text-purple-400">
                            {item.name}
                          </p>
                          <p className="text-[10px] text-[var(--muted)] truncate">
                            {item.designation || 'Law Enforcement Officer'}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* Email */}
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-[var(--text)]">
                      {item.email}
                    </td>

                    {/* Organization */}
                    <td className="py-2.5 px-3 whitespace-nowrap text-xs text-[var(--text)] font-medium">
                      {item.organization}
                    </td>

                    {/* Requested On */}
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-[var(--muted)]">
                      {item.createdAt}
                    </td>

                    {/* Status */}
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-500 border border-amber-500/30 inline-flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                        <span>Pending</span>
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          title="Approve Verification"
                          onClick={() => handleApprove(item)}
                          className="w-7 h-7 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center justify-center transition-all"
                        >
                          <CheckCircle className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Reject Verification"
                          onClick={() => handleReject(item)}
                          className="w-7 h-7 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-600 dark:text-rose-400 border border-rose-500/30 flex items-center justify-center transition-all"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Inspect Credentials"
                          onClick={() => {
                            setRevealedPii(null);
                            setSelectedRequest(item);
                          }}
                          className="w-7 h-7 rounded-lg bg-[var(--panel-soft)] hover:bg-purple-600/10 text-purple-600 dark:text-purple-300 border border-[var(--line)] hover:border-purple-400 flex items-center justify-center transition-all"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="text-center pt-1">
          <button
            type="button"
            disabled
            title="Not available yet"
            className="px-4 py-1.5 rounded-lg bg-[var(--panel-soft)] text-[var(--muted-soft)] border border-[var(--line)] text-xs font-semibold inline-flex items-center gap-1.5 opacity-50 cursor-not-allowed"
          >
            <span>Not available yet</span>
          </button>
        </div>
      </div>

      {/* ─── 3. ANALYTICAL ROW: LEW OVERVIEW & OSINT USAGE (SINGLE ROW) ───────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* Left: LEW Verification Overview */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[var(--text)] tracking-wide">
                  LEW Verification Overview
                </h4>
                <p className="text-[11px] text-[var(--muted)] mt-0.5">
                  Official law enforcement credential validation status
                </p>
              </div>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-xs font-bold text-[var(--muted-soft)] opacity-50 cursor-not-allowed"
              >
                Not available yet
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center py-3">
            {/* Donut Chart */}
            <div className="sm:col-span-5 relative w-36 h-36 mx-auto">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={summary.lewOverview.breakdown}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {summary.lewOverview.breakdown.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-sm font-black text-[var(--text)] leading-tight">{summary.lewOverview.total}</span>
                <span className="text-[8px] uppercase tracking-wider text-[var(--muted)] font-semibold">Total</span>
              </div>
            </div>

            {/* Legend & Breakdown */}
            <div className="sm:col-span-7 space-y-2">
              {summary.lewOverview.breakdown.map((item) => (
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

        {/* Right: OSINT Usage Overview AreaChart */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[var(--text)] tracking-wide">
                  OSINT Usage Overview
                </h4>
                <p className="text-[11px] text-[var(--muted)] mt-0.5">
                  Daily threat queries & breach radar lookups
                </p>
              </div>
              <div className="flex items-center gap-1 text-[11px] text-[var(--text)] bg-[var(--panel-soft)] border border-[var(--line)] px-2.5 py-1 rounded-lg">
                <span>{timeframe}</span>
                <ChevronDown className="w-3 h-3 text-[var(--muted)]" />
              </div>
            </div>
          </div>

          <div className="h-52 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={summary.usageTrend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="osintGlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="day" stroke="var(--muted)" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis stroke="var(--muted)" fontSize={10} tickLine={false} axisLine={false} />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      return (
                        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-lg px-2.5 py-1.5 text-xs shadow-xl">
                          <p className="font-bold text-[var(--text)]">
                            {payload[0].value?.toLocaleString()} investigations
                          </p>
                          <p className="text-[10px] text-[var(--muted)] font-mono">{payload[0].payload.day}</p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="investigations"
                  stroke="#8b5cf6"
                  strokeWidth={2.5}
                  fill="url(#osintGlow)"
                  dot={{ r: 3, fill: '#8b5cf6', strokeWidth: 1, stroke: '#ffffff' }}
                  activeDot={{ r: 5, fill: '#ffffff', stroke: '#8b5cf6', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* ─── 4. INTEL & SUBSCRIPTIONS ROW (SINGLE ROW) ────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* Left: Top OSINT Threat Intel Categories */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[var(--text)] tracking-wide">
                  Top OSINT Threat Intel
                </h4>
                <p className="text-[11px] text-[var(--muted)] mt-0.5">
                  High-velocity query categories across government and enterprise
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-[var(--panel-soft)] border border-[var(--line)] text-[10px] font-mono text-[var(--text)] font-bold">
                This Month
              </span>
            </div>

            <div className="space-y-2.5 pt-2">
              {summary.topIntel.map((item) => (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text)] truncate">{item.name}</span>
                    <span className="font-mono font-bold text-[var(--text)] text-[11px] shrink-0">
                      {item.count.toLocaleString()} queries
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[var(--panel-soft)] rounded-full overflow-hidden border border-[var(--line)]">
                    <div
                      className="h-full bg-gradient-to-r from-purple-600 to-indigo-500 rounded-full transition-all"
                      style={{ width: item.percent }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-[var(--line)] pt-2.5 flex items-center justify-between">
            <span className="text-[11px] text-[var(--muted)]">
              Aggregated from {summary.kpis.totalInvestigations.toLocaleString()} live investigations &amp; findings
            </span>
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

        {/* Right: Subscription Plans Overview */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[var(--text)] tracking-wide">
                  Subscription Plans Overview
                </h4>
                <p className="text-[11px] text-[var(--muted)] mt-0.5">
                  LEW dedicated intelligence tiers & MRR metrics
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/admin/subscriptions')}
                className="text-xs font-bold text-purple-600 dark:text-purple-400 hover:underline"
              >
                Details
              </button>
            </div>

            <div className="space-y-3 pt-2">
              {summary.subscriptionsOverview.length === 0 ? (
                <p className="text-xs text-[var(--muted)] py-4 text-center">No active LEW subscriptions recorded.</p>
              ) : (
                summary.subscriptionsOverview.map((tier) => (
                  <div
                    key={tier.plan}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${tier.color}`} />
                      <span className="font-semibold text-[var(--text)]">{tier.plan}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono">
                      <span className="font-bold text-[var(--text)]">{tier.active} active</span>
                      <span className="text-emerald-500 font-bold text-[11px]">{tier.change}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="border-t border-[var(--line)] pt-2.5 flex items-center justify-between text-xs">
            <span className="text-[11px] text-[var(--muted)]">
              {summary.kpis.activeSubscriptions} active platform subscriptions
            </span>
            <button
              type="button"
              onClick={() => navigate('/admin/subscriptions')}
              className="text-xs font-bold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1"
            >
              <span>Manage Plans</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* ─── 5. QUICK ACTIONS (6 BUTTONS) ─────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {[
          { label: 'Not available yet', title: 'Not available yet', icon: UserCheck, disabled: true, onClick: undefined },
          { label: 'Manage Users', title: 'Manage Users', icon: Users, disabled: false, onClick: () => navigate('/admin/users') },
          { label: 'Not available yet', title: 'Not available yet', icon: Radar, disabled: true, onClick: undefined },
          { label: 'Manage Subscriptions', title: 'Manage Subscriptions', icon: CreditCard, disabled: false, onClick: () => navigate('/admin/subscriptions') },
          { label: 'Not available yet', title: 'Not available yet', icon: Settings, disabled: true, onClick: undefined },
          { label: 'Audit Logs', title: 'Audit Logs', icon: ScrollText, disabled: false, onClick: () => navigate('/admin/audit-logs') },
        ].map((action, idx) => (
          <button
            key={`${action.label}-${idx}`}
            type="button"
            disabled={action.disabled}
            title={action.title}
            onClick={action.onClick}
            className={`p-3 rounded-xl bg-[var(--panel)] border border-[var(--line)] shadow-sm text-center transition-all flex flex-col items-center justify-center gap-1.5 group ${
              action.disabled
                ? 'opacity-50 cursor-not-allowed'
                : 'hover:border-purple-500/50 hover:bg-purple-500/5'
            }`}
          >
            <div className="w-7 h-7 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 flex items-center justify-center">
              <action.icon className="w-3.5 h-3.5" />
            </div>
            <span className="text-xs font-semibold text-[var(--text)] leading-tight">{action.label}</span>
          </button>
        ))}
      </div>

      {/* ─── 6. RECENT SYSTEM ACTIVITIES ──────────────────────────────────────── */}
      <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3">
        <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
          <h4 className="text-xs sm:text-sm font-bold text-[var(--text)] tracking-wide">
            Recent System Activities
          </h4>
          <button
            type="button"
            onClick={() => navigate('/admin/audit-logs')}
            className="text-xs font-bold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1"
          >
            <span>View All</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-2.5">
          {summary.recentActivities.length === 0 ? (
            <p className="text-xs text-[var(--muted)] py-4 text-center">No recent OSINT audit events recorded.</p>
          ) : (
            summary.recentActivities.map((act) => (
              <div
                key={act.id}
                className="flex items-center justify-between p-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-6 h-6 rounded-md text-purple-500 bg-purple-500/10 border border-purple-500/20 flex items-center justify-center shrink-0">
                    <Activity className="w-3 h-3" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--text)] text-xs truncate">{act.title}</p>
                    <p className="text-[10px] text-[var(--muted)] truncate">{act.detail}</p>
                  </div>
                </div>
                <span className="font-mono text-[10px] text-[var(--muted-soft)] shrink-0 ml-2">{act.time}</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* ─── MODAL: CREDENTIAL INSPECTION ────────────────────────────────────── */}
      {selectedRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-lg w-full space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-9 h-9 rounded-xl ${selectedRequest.avatarBg} flex items-center justify-center font-bold text-sm shrink-0 font-mono`}
                >
                  {selectedRequest.avatarText}
                </div>
                <div>
                  <h3 className="font-bold text-base text-[var(--text)] leading-tight">
                    {selectedRequest.name}
                  </h3>
                  <p className="text-xs text-[var(--muted)] mt-0.5">{selectedRequest.organization}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedRequest(null);
                  setRevealedPii(null);
                }}
                className="w-7 h-7 rounded-lg bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] text-[var(--muted)] block uppercase font-mono">Official Email</span>
                  <p className="font-semibold text-[var(--text)] mt-1 font-mono text-xs truncate">
                    {revealedPii?.email ?? selectedRequest.email}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] text-[var(--muted)] block uppercase font-mono">Department</span>
                  <p className="font-semibold text-[var(--text)] mt-1 text-xs truncate">
                    {selectedRequest.department || 'Cyber Crime Investigation'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] text-[var(--muted)] block uppercase font-mono">Designation</span>
                  <p className="font-semibold text-[var(--text)] mt-1 text-xs truncate">
                    {selectedRequest.designation || 'Investigating Officer'}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] text-[var(--muted)] block uppercase font-mono">ID Proof Type</span>
                  <p className="font-semibold text-[var(--text)] mt-1 text-xs truncate">
                    {selectedRequest.idProofType || 'Gov Officer ID'}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)] flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] text-[var(--muted)] block uppercase font-mono">
                    Credential Verification Number
                  </span>
                  <p className="font-bold text-[var(--text)] mt-1 font-mono text-sm tracking-wide">
                    {revealedPii?.idProofNumber ?? (selectedRequest.idProofNumber || '****')}
                  </p>
                </div>
                {isSuperAdmin && !revealedPii && (
                  <button
                    type="button"
                    disabled={revealingPii}
                    onClick={async () => {
                      setRevealingPii(true);
                      try {
                        const data = await revealAdminPii('verification_request', selectedRequest._id);
                        setRevealedPii(data);
                      } catch {
                        setToast('Failed to reveal sensitive details.');
                      } finally {
                        setRevealingPii(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-purple-400 hover:bg-purple-500/20 disabled:opacity-50 shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {revealingPii ? 'Revealing…' : 'Reveal'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[var(--line)] pt-3.5 text-xs">
              <span className="text-[11px] text-[var(--muted)]">Status: Pending Verification</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleReject(selectedRequest)}
                  className="px-3 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 font-bold transition-colors"
                >
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => handleApprove(selectedRequest)}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition-colors"
                >
                  Approve Verification
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {confirmAction && (
        <ConfirmDialog
          open
          title={confirmAction.type === 'approve' ? 'Approve Verification Request' : 'Reject Verification Request'}
          message={
            confirmAction.type === 'approve'
              ? `Approve law enforcement verification for ${confirmAction.reqItem.name} (${confirmAction.reqItem.organization})?`
              : `Reject law enforcement verification for ${confirmAction.reqItem.name} (${confirmAction.reqItem.organization})?`
          }
          confirmLabel={confirmAction.type === 'approve' ? 'Approve' : 'Reject'}
          danger={confirmAction.type === 'reject'}
          onConfirm={async () => {
            const target = confirmAction;
            setConfirmAction(null);
            if (target.type === 'approve') await executeApprove(target.reqItem);
            else await executeReject(target.reqItem);
          }}
          onCancel={() => setConfirmAction(null)}
        />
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

