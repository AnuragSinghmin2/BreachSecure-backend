import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DollarSign,
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  BarChart3,
  TrendingUp,
  Search,
  Filter,
  Download,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Building,
  RefreshCw,
  SlidersHorizontal,
  ArrowUpRight,
  Plus,
  CreditCard,
  Layers,
  Calendar,
  Shield,
  Activity,
  UserCheck,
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
import { Drawer } from '../../components/Drawer';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { adminClient, fetchAdminList } from '../../api/adminClient';
import { useAuth } from '../../../context/AuthContext';

// ─── Interfaces ───────────────────────────────────────────────────────────────

interface OrganizationRef {
  id?: string;
  _id?: string;
  name: string;
  slug: string;
  status?: string;
  createdAt?: string;
}

interface PlanRef {
  id?: string;
  _id?: string;
  name: string;
  slug: string;
  monthlyPrice: number;
  yearlyPrice: number;
  currency: string;
  features?: string[];
  domainLimit?: number;
  seatLimit?: number;
  scanLimit?: number;
  searchLimit?: number;
}

interface SubscriptionRow {
  _id: string;
  id: string;
  organization?: OrganizationRef;
  plan?: PlanRef;
  status: 'active' | 'canceled' | 'past_due' | 'trialing' | 'expired' | string;
  billingCycle: 'monthly' | 'yearly';
  provider: string;
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  createdAt: string;
  updatedAt: string;
}

interface SubscriptionsSummary {
  totalSubscriptions: number;
  activeSubscriptions: number;
  trialSubscriptions: number;
  canceledSubscriptions: number;
  pastDueSubscriptions: number;
  mrr: number;
  planDistribution: Record<string, number>;
  availablePlans: PlanRef[];
}

interface SubscriptionDisplayItem {
  id: string;
  orgName: string;
  domain: string;
  avatarBg: string;
  avatarText: string;
  plan: 'Pro' | 'Business' | 'Enterprise' | 'Free';
  status: 'Active' | 'Trial' | 'Past Due' | 'Cancelled' | 'Expired';
  usersCurrent: number;
  usersLimit: number;
  billingCycle: 'Monthly' | 'Yearly';
  nextBillingDate: string;
  isOverdue?: boolean;
  overdueText?: string;
  amount: number;
  currency: string;
  realDoc?: SubscriptionRow;
}

// Subscription rows & distribution charts are computed from /api/admin/subscriptions and /api/admin/subscriptions/summary

export const SubscriptionsPage: React.FC = () => {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const [tab, setTab] = useState<string>('all');
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<SubscriptionsSummary | null>(null);
  const [realSubscriptions, setRealSubscriptions] = useState<SubscriptionRow[]>([]);
  const [actionMenuOpenId, setActionMenuOpenId] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [planFilter, setPlanFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [cycleFilter, setCycleFilter] = useState('all');
  const [timeframe, setTimeframe] = useState('This Month');
  const [pageSize, setPageSize] = useState('10');
  const [currentPage, setCurrentPage] = useState(1);

  // Modals & Drawer
  const [detailSub, setDetailSub] = useState<SubscriptionRow | null>(null);
  const [changePlanSub, setChangePlanSub] = useState<SubscriptionRow | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [selectedCycle, setSelectedCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [confirm, setConfirm] = useState<{
    title: string;
    message: string;
    danger?: boolean;
    onConfirm: () => void;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  // ─── Fetch live data from backend ──────────────────────────────────────────

  const fetchSummary = useCallback(async () => {
    try {
      const { data } = await adminClient.get<{ data: SubscriptionsSummary }>('/subscriptions/summary');
      setSummary(data.data);
    } catch {
      // silent fallback
    }
  }, []);

  const fetchSubscriptions = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetchAdminList<SubscriptionRow>('/subscriptions', { limit: 50 });
      if (res.data) {
        setRealSubscriptions(res.data);
      }
    } catch {
      // silent fallback
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary();
    fetchSubscriptions();
  }, [fetchSummary, fetchSubscriptions]);

  // Build display list strictly from MongoDB subscriptions
  const allDisplayItems = useMemo<SubscriptionDisplayItem[]>(() => {
    return (realSubscriptions || []).map((sub) => {
      const orgName = sub.organization?.name || 'Customer Org';
      const rawPlanName = sub.plan?.name || 'Free';
      let normalizedPlan: 'Pro' | 'Business' | 'Enterprise' | 'Free' = 'Free';
      if (rawPlanName.toLowerCase().includes('enterprise')) normalizedPlan = 'Enterprise';
      else if (rawPlanName.toLowerCase().includes('business') || rawPlanName.toLowerCase().includes('starter')) normalizedPlan = 'Business';
      else if (rawPlanName.toLowerCase().includes('pro')) normalizedPlan = 'Pro';

      let normalizedStatus: 'Active' | 'Trial' | 'Past Due' | 'Cancelled' | 'Expired' = 'Active';
      if (sub.status === 'trialing') normalizedStatus = 'Trial';
      else if (sub.status === 'past_due') normalizedStatus = 'Past Due';
      else if (sub.status === 'canceled') normalizedStatus = 'Cancelled';
      else if (sub.status === 'expired') normalizedStatus = 'Expired';

      const price = sub.billingCycle === 'yearly' ? (sub.plan?.yearlyPrice || 0) : (sub.plan?.monthlyPrice || 0);

      return {
        id: sub.id || sub._id,
        orgName,
        domain: `${sub.organization?.slug || 'customer'}.breachradar.io`,
        avatarBg: 'bg-purple-600/20 text-purple-300 border border-purple-500/30',
        avatarText: orgName.charAt(0).toUpperCase(),
        plan: normalizedPlan,
        status: normalizedStatus,
        usersCurrent: 1,
        usersLimit: sub.plan?.seatLimit || 10,
        billingCycle: sub.billingCycle === 'yearly' ? 'Yearly' : 'Monthly',
        nextBillingDate: sub.currentPeriodEnd
          ? new Date(sub.currentPeriodEnd).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
          : '—',
        amount: price,
        currency: sub.plan?.currency || 'USD',
        realDoc: sub,
      };
    });
  }, [realSubscriptions]);

  const planDistributionChart = useMemo(() => {
    const entries = Object.entries(summary?.planDistribution || {});
    const total = entries.reduce((acc, [, v]) => acc + v, 0);
    const colors = ['#22c55e', '#38bdf8', '#eab308', '#a855f7', '#ec4899'];
    return entries.map(([name, value], i) => ({
      name,
      value,
      percent: total > 0 ? `${Math.round((value / total) * 1000) / 10}%` : '0%',
      color: colors[i % colors.length],
    }));
  }, [summary]);

  const billingCycleChart = useMemo(() => {
    const monthly = allDisplayItems.filter((i) => i.billingCycle === 'Monthly').length;
    const yearly = allDisplayItems.filter((i) => i.billingCycle === 'Yearly').length;
    const total = monthly + yearly;
    return [
      { name: 'Monthly', value: monthly, percent: total > 0 ? `${Math.round((monthly / total) * 1000) / 10}%` : '0%', color: '#a855f7' },
      { name: 'Yearly', value: yearly, percent: total > 0 ? `${Math.round((yearly / total) * 1000) / 10}%` : '0%', color: '#06b6d4' },
    ];
  }, [allDisplayItems]);

  // ─── Filtered Items ────────────────────────────────────────────────────────

  const filteredItems = useMemo(() => {
    return allDisplayItems.filter((item) => {
      // Tab filter
      if (tab !== 'all') {
        if (tab === 'active' && item.status !== 'Active') return false;
        if (tab === 'trial' && item.status !== 'Trial') return false;
        if (tab === 'past_due' && item.status !== 'Past Due') return false;
        if (tab === 'cancelled' && item.status !== 'Cancelled') return false;
        if (tab === 'expired' && item.status !== 'Expired') return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = item.orgName.toLowerCase().includes(q);
        const matchesDomain = item.domain.toLowerCase().includes(q);
        if (!matchesName && !matchesDomain) return false;
      }

      // Dropdown filters
      if (planFilter !== 'all' && item.plan.toLowerCase() !== planFilter.toLowerCase()) {
        return false;
      }

      if (statusFilter !== 'all' && item.status.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }

      if (cycleFilter !== 'all' && item.billingCycle.toLowerCase() !== cycleFilter.toLowerCase()) {
        return false;
      }

      return true;
    });
  }, [allDisplayItems, tab, searchQuery, planFilter, statusFilter, cycleFilter]);

  // ─── Action Handlers ───────────────────────────────────────────────────────

  const handleOpenDetails = (item: SubscriptionDisplayItem) => {
    setActionMenuOpenId(null);
    if (item.realDoc) {
      setDetailSub(item.realDoc);
    } else {
      setDetailSub({
        _id: item.id,
        id: item.id,
        organization: {
          name: item.orgName,
          slug: item.domain.split('.')[0],
          status: 'active',
        },
        plan: {
          name: item.plan,
          slug: item.plan.toLowerCase(),
          monthlyPrice: item.amount,
          yearlyPrice: item.amount * 10,
          currency: item.currency,
          domainLimit: item.plan === 'Enterprise' ? 100 : item.plan === 'Business' ? 25 : 5,
          seatLimit: item.usersLimit,
          scanLimit: 5000,
          searchLimit: 10000,
        },
        status: item.status.toLowerCase(),
        billingCycle: item.billingCycle.toLowerCase() as 'monthly' | 'yearly',
        provider: 'stripe_gateway',
        providerCustomerId: `cus_${item.id.replace('sub_', '')}`,
        currentPeriodStart: new Date().toISOString(),
        currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        createdAt: '2026-01-15T08:00:00.000Z',
        updatedAt: '2026-11-10T14:30:00.000Z',
      });
    }
  };

  const handleOpenChangePlan = (item: SubscriptionDisplayItem) => {
    setActionMenuOpenId(null);
    if (item.realDoc) {
      setChangePlanSub(item.realDoc);
      setSelectedPlanId(item.realDoc.plan?.id || item.realDoc.plan?._id || '');
      setSelectedCycle(item.realDoc.billingCycle);
    } else {
      setToast(`Plan management initiated for ${item.orgName}`);
    }
  };

  const handleCancelSub = (item: SubscriptionDisplayItem) => {
    setActionMenuOpenId(null);
    setConfirm({
      title: 'Cancel Subscription',
      message: `Cancel the active subscription for ${item.orgName}? Premium services will be downgraded.`,
      danger: true,
      onConfirm: async () => {
        if (item.realDoc) {
          try {
            await adminClient.post(`/subscriptions/${item.realDoc.id || item.realDoc._id}/cancel`);
            setToast('Subscription canceled.');
            fetchSubscriptions();
            fetchSummary();
          } catch (err: any) {
            setToast(err.message || 'Action failed.');
          }
        } else {
          setToast(`${item.orgName} marked for cancellation.`);
        }
        setConfirm(null);
      },
    });
  };

  const submitPlanChange = async () => {
    if (!changePlanSub || !selectedPlanId) return;
    setActionLoading(true);
    setActionError('');
    try {
      await adminClient.patch(`/subscriptions/${changePlanSub.id || changePlanSub._id}/plan`, {
        planId: selectedPlanId,
        billingCycle: selectedCycle,
      });
      setToast('Subscription plan updated.');
      setChangePlanSub(null);
      fetchSubscriptions();
      fetchSummary();
    } catch (err: any) {
      setActionError(err.message || 'Failed to update plan.');
    } finally {
      setActionLoading(false);
    }
  };

  // ─── KPI Cards Data ────────────────────────────────────────────────────────

  const kpis = [
    {
      title: 'Total Subscriptions',
      value: (summary?.totalSubscriptions ?? 0).toLocaleString(),
      change: 'Database records',
      changePositive: true,
      icon: DollarSign,
      iconGlow: 'bg-purple-600/15 text-purple-400 border border-purple-500/30',
    },
    {
      title: 'Active Subscriptions',
      value: (summary?.activeSubscriptions ?? 0).toLocaleString(),
      change: 'Active tenants',
      changePositive: true,
      icon: CheckCircle2,
      iconGlow: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
    },
    {
      title: 'Trial Subscriptions',
      value: (summary?.trialSubscriptions ?? 0).toLocaleString(),
      change: 'Trialing accounts',
      changePositive: true,
      icon: Clock,
      iconGlow: 'bg-amber-500/15 text-amber-400 border border-amber-500/30',
    },
    {
      title: 'Past Due Subscriptions',
      value: (summary?.pastDueSubscriptions ?? 0).toLocaleString(),
      change: 'Payment attention',
      changePositive: false,
      icon: AlertTriangle,
      iconGlow: 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
    },
    {
      title: 'Canceled Subscriptions',
      value: (summary?.canceledSubscriptions ?? 0).toLocaleString(),
      change: 'Canceled plans',
      changePositive: false,
      icon: XCircle,
      iconGlow: 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/30',
    },
    {
      title: 'MRR (Monthly Recurring)',
      value: `$${(summary?.mrr ?? 0).toLocaleString()}`,
      change: 'Active MRR',
      changePositive: true,
      icon: BarChart3,
      iconGlow: 'bg-fuchsia-500/15 text-fuchsia-400 border border-fuchsia-500/30',
    },
  ];

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto pb-12 font-sans">
      {/* ─── 1. TOP ROW: 6 KPI CARDS ────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        {kpis.map((kpi) => (
          <div
            key={kpi.title}
            className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 relative overflow-hidden shadow-sm dark:shadow-lg transition-all"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium text-[var(--muted)] truncate">{kpi.title}</span>
              <div className={`w-6 h-6 rounded-lg ${kpi.iconGlow} flex items-center justify-center shrink-0`}>
                <kpi.icon className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight">{kpi.value}</div>
            <div className="mt-1 flex items-center gap-1 text-[10px] font-mono">
              <span className={kpi.changePositive ? 'text-emerald-500 font-bold' : 'text-rose-500 font-bold'}>
                {kpi.change}
              </span>
              <span className="text-[var(--muted-soft)]">vs last month</span>
            </div>
          </div>
        ))}
      </div>

      {/* ─── 2. MIDDLE ROW: 3 ANALYTICAL CHARTS ─────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Revenue Overview (Left 6 cols = 50%) */}
        <div className="lg:col-span-6 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 border-b border-[var(--line)] pb-3">
            <div>
              <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">Revenue Overview</h3>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-xl font-extrabold text-[var(--text)]">${(summary?.mrr ?? 0).toLocaleString()}</span>
                <span className="text-[10px] text-[var(--muted-soft)]">Active MRR across MongoDB subscriptions</span>
              </div>
            </div>

            <div className="relative">
              <button
                type="button"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] hover:border-purple-400 transition-colors"
                onClick={() => setTimeframe(timeframe === 'This Month' ? 'Last 30 Days' : 'This Month')}
              >
                <span>{timeframe}</span>
                <ChevronDown className="w-3 h-3 text-[var(--muted)]" />
              </button>
            </div>
          </div>

          <div className="h-56 w-full pt-3 flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={planDistributionChart.map((p) => ({ date: p.name, revenue: p.value }))} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="revenueGlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#a855f7" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="#a855f7" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="date" stroke="var(--muted-soft)" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="var(--muted-soft)"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(val) => `$${val >= 1000 ? `${val / 1000}K` : val}`}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload;
                      return (
                        <div className="bg-[var(--panel)] border border-purple-500/50 rounded-lg px-2.5 py-1.5 text-xs shadow-xl">
                          <p className="text-[10px] text-purple-600 dark:text-purple-300 font-mono">{data.date}</p>
                          <p className="font-bold text-[var(--text)] text-sm">
                            {data.tooltipAmount || `$${payload[0].value?.toLocaleString()}`}
                          </p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#a855f7"
                  strokeWidth={2.5}
                  fill="url(#revenueGlow)"
                  activeDot={{ r: 5, fill: '#ffffff', stroke: '#a855f7', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Subscriptions by Plan (Middle 3 cols = 25%) */}
        <div className="lg:col-span-3 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <h3 className="text-xs font-bold text-[var(--text)] tracking-wide border-b border-[var(--line)] pb-2">
            Subscriptions by Plan
          </h3>

          <div className="flex items-center justify-between gap-2 my-auto py-2">
            {/* Donut Chart with Center Text */}
            <div className="relative w-32 h-32 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={planDistributionChart.length ? planDistributionChart : [{ name: 'None', value: 1, color: '#334155', percent: '0%' }]}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {(planDistributionChart.length ? planDistributionChart : [{ name: 'None', value: 1, color: '#334155', percent: '0%' }]).map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xs font-black text-[var(--text)] leading-tight">{summary?.totalSubscriptions ?? 0}</span>
                <span className="text-[9px] uppercase tracking-wider text-[var(--muted)]">Total</span>
              </div>
            </div>

            {/* Legend Breakdown */}
            <div className="space-y-1.5 text-xs flex-1 min-w-0">
              {planDistributionChart.length === 0 ? (
                <p className="text-[11px] text-[var(--muted)]">No subscriptions yet</p>
              ) : (
                planDistributionChart.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="text-[var(--text)] truncate">{item.name}</span>
                    </div>
                    <span className="text-[var(--muted)] font-mono text-[10px] shrink-0 ml-1">
                      {item.percent} <span className="text-[var(--muted-soft)]">({item.value})</span>
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="text-[10px] text-[var(--muted)] border-t border-[var(--line)] pt-2 flex items-center justify-between">
            <span>Database Plans</span>
            <span className="text-purple-600 dark:text-purple-400 font-semibold font-mono">{summary?.availablePlans?.length ?? 0} Plans Active</span>
          </div>
        </div>

        {/* Billing Cycle (Right 3 cols = 25%) */}
        <div className="lg:col-span-3 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <h3 className="text-xs font-bold text-[var(--text)] tracking-wide border-b border-[var(--line)] pb-2">
            Billing Cycle
          </h3>

          <div className="flex items-center justify-between gap-2 my-auto py-2">
            {/* Donut Chart with Center Text */}
            <div className="relative w-32 h-32 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={billingCycleChart.some((b) => b.value > 0) ? billingCycleChart : [{ name: 'None', value: 1, color: '#334155', percent: '0%' }]}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {(billingCycleChart.some((b) => b.value > 0) ? billingCycleChart : [{ name: 'None', value: 1, color: '#334155', percent: '0%' }]).map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xs font-black text-[var(--text)] leading-tight">{billingCycleChart[0]?.percent || '0%'}</span>
                <span className="text-[9px] uppercase tracking-wider text-[var(--muted)]">Monthly</span>
              </div>
            </div>

            {/* Legend Breakdown */}
            <div className="space-y-1.5 text-xs flex-1 min-w-0">
              {billingCycleChart.map((item) => (
                <div key={item.name} className="flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                    <span className="text-[var(--text)] truncate">{item.name}</span>
                  </div>
                  <span className="text-[var(--muted)] font-mono text-[10px] shrink-0 ml-1">
                    {item.percent} <span className="text-[var(--muted-soft)]">({item.value})</span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="text-[10px] text-[var(--muted)] border-t border-[var(--line)] pt-2 flex items-center justify-between">
            <span>Active MRR</span>
            <span className="text-emerald-500 font-bold font-mono">${(summary?.mrr ?? 0).toLocaleString()}</span>
          </div>
        </div>
      </div>

      {/* ─── 3. BOTTOM ROW: TWO COLUMNS (Table 78% + Widgets 22%) ───────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
        {/* Left Column: Main Table Container (9 cols = 75-78%) */}
        <div className="xl:col-span-9 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3.5">
          {/* Top Filter Tabs */}
          <div className="flex items-center gap-1.5 border-b border-[var(--line)] pb-2 overflow-x-auto scrollbar-none">
            {[
              { id: 'all', label: 'All Subscriptions' },
              { id: 'active', label: 'Active' },
              { id: 'trial', label: 'Trial' },
              { id: 'past_due', label: 'Past Due' },
              { id: 'cancelled', label: 'Cancelled' },
              { id: 'expired', label: 'Expired' },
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

          {/* Search & Select Controls Bar */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
            {/* Search Input */}
            <div className="flex-1 relative min-w-[240px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-soft)] pointer-events-none" />
              <input
                type="text"
                placeholder="Search by organization name, domain or email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400 transition-colors"
              />
            </div>

            {/* Dropdown Filters & Actions */}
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
                <option value="past due">Past Due</option>
                <option value="cancelled">Cancelled</option>
                <option value="expired">Expired</option>
              </select>

              <select
                value={cycleFilter}
                onChange={(e) => setCycleFilter(e.target.value)}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Billing Cycles</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>

              <button
                type="button"
                className="h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] hover:border-purple-400 flex items-center gap-1.5 transition-colors"
                onClick={() => {
                  setSearchQuery('');
                  setPlanFilter('all');
                  setStatusFilter('all');
                  setCycleFilter('all');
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

          {/* Subscriptions Data Table */}
          <div className="overflow-x-auto rounded-lg border border-[var(--line)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--panel-soft)] border-b border-[var(--line)] text-[var(--muted)] uppercase font-mono text-[10px]">
                <tr>
                  <th className="py-2.5 px-3">Organization</th>
                  <th className="py-2.5 px-3">Plan</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Users</th>
                  <th className="py-2.5 px-3">Billing Cycle</th>
                  <th className="py-2.5 px-3">Next Billing Date</th>
                  <th className="py-2.5 px-3">Amount</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)] font-sans">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-[var(--muted)] text-xs">
                      No subscriptions match the selected criteria.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => (
                    <tr key={item.id} className="hover:bg-[var(--panel-soft)] transition-colors">
                      {/* Organization */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${item.avatarBg}`}
                          >
                            {item.avatarText}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[var(--text)] truncate text-xs">{item.orgName}</p>
                            <p className="text-[11px] text-[var(--muted)] font-mono truncate">{item.domain}</p>
                          </div>
                        </div>
                      </td>

                      {/* Plan */}
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                            item.plan === 'Pro'
                              ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30'
                              : item.plan === 'Business'
                              ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30'
                              : item.plan === 'Enterprise'
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30'
                              : 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border border-slate-500/30'
                          }`}
                        >
                          {item.plan}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              item.status === 'Active'
                                ? 'bg-emerald-500 dark:bg-emerald-400'
                                : item.status === 'Trial'
                                ? 'bg-amber-500 dark:bg-amber-400'
                                : item.status === 'Past Due'
                                ? 'bg-rose-500 dark:bg-rose-400 animate-pulse'
                                : 'bg-slate-400'
                            }`}
                          />
                          <span
                            className={
                              item.status === 'Active'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : item.status === 'Trial'
                                ? 'text-amber-600 dark:text-amber-400'
                                : item.status === 'Past Due'
                                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                : 'text-[var(--muted)]'
                            }
                          >
                            {item.status}
                          </span>
                        </span>
                      </td>

                      {/* Users */}
                      <td className="py-3 px-3 font-mono text-[var(--text)] text-[11px]">
                        {item.usersCurrent} / {item.usersLimit}
                      </td>

                      {/* Billing Cycle */}
                      <td className="py-3 px-3 text-[var(--muted)] text-xs">{item.billingCycle}</td>

                      {/* Next Billing Date */}
                      <td className="py-3 px-3 text-xs">
                        <div className="flex flex-col">
                          <span className={item.isOverdue ? 'text-rose-500 font-semibold' : 'text-[var(--text)]'}>
                            {item.nextBillingDate}
                          </span>
                          {item.overdueText ? (
                            <span className="text-[10px] text-rose-500 font-mono font-medium">
                              {item.overdueText}
                            </span>
                          ) : null}
                        </div>
                      </td>

                      {/* Amount */}
                      <td className="py-3 px-3 font-mono font-semibold text-[var(--text)] text-xs">
                        ${item.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3 text-right relative">
                        <button
                          type="button"
                          onClick={() => setActionMenuOpenId(actionMenuOpenId === item.id ? null : item.id)}
                          className="px-2.5 py-1 rounded bg-[var(--panel-soft)] hover:bg-purple-600/10 text-purple-600 dark:text-purple-300 border border-[var(--line)] hover:border-purple-400 text-xs font-semibold inline-flex items-center gap-1 transition-all"
                        >
                          <span>View</span>
                          <ChevronDown className="w-3 h-3" />
                        </button>

                        {actionMenuOpenId === item.id && (
                          <div className="absolute right-3 top-10 z-30 w-44 rounded-xl border border-[var(--line)] bg-[var(--panel)] py-1 shadow-2xl text-left text-xs">
                            <button
                              type="button"
                              onClick={() => handleOpenDetails(item)}
                              className="w-full px-3 py-2 text-left text-[var(--text)] hover:bg-[var(--panel-soft)] flex items-center gap-2"
                            >
                              <Eye className="w-3.5 h-3.5 text-purple-500" />
                              <span>View Details</span>
                            </button>
                            {isSuperAdmin && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenChangePlan(item)}
                                  className="w-full px-3 py-2 text-left text-[var(--text)] hover:bg-[var(--panel-soft)] flex items-center gap-2"
                                >
                                  <Layers className="w-3.5 h-3.5 text-blue-500" />
                                  <span>Change Plan</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCancelSub(item)}
                                  className="w-full px-3 py-2 text-left text-rose-500 hover:bg-rose-500/10 flex items-center gap-2"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Cancel Plan</span>
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Table Footer / Pagination Controls */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--muted)] pt-1">
            <div>
              Showing <span className="font-semibold text-[var(--text)]">1</span> to{' '}
              <span className="font-semibold text-[var(--text)]">{filteredItems.length}</span> of{' '}
              <span className="font-semibold text-[var(--text)]">{summary?.totalSubscriptions ?? filteredItems.length}</span> subscriptions
            </div>

            <div className="flex items-center gap-2">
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
              <button
                type="button"
                className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center text-xs"
              >
                3
              </button>
              <span className="text-[var(--muted-soft)]">…</span>
              <button
                type="button"
                className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center text-xs"
              >
                27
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

        {/* Right Column: Widgets Container (3 cols = 22-25%) */}
        <div className="xl:col-span-3 space-y-3.5">
          {/* Widget 1: Plan Distribution */}
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3">
            <h4 className="text-xs font-bold text-[var(--text)] tracking-wide border-b border-[var(--line)] pb-2">
              Plan Distribution
            </h4>

            <div className="space-y-3">
              {planDistributionChart.length === 0 ? (
                <p className="text-xs text-[var(--muted)] py-4 text-center">No subscriptions yet.</p>
              ) : (
                planDistributionChart.map((p) => (
                  <div key={p.name} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text)] font-medium">{p.name}</span>
                      <span className="text-[var(--muted)] font-mono text-[10px]">
                        {p.value} <span className="text-[var(--muted-soft)]">({p.percent})</span>
                      </span>
                    </div>
                    {/* Progress bar */}
                    <div className="w-full h-1.5 rounded-full bg-[var(--panel-soft)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: p.percent, backgroundColor: p.color }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="border-t border-[var(--line)] pt-2 flex items-center justify-between text-xs">
              <span className="text-[var(--muted)]">Total</span>
              <span className="text-[var(--text)] font-mono font-bold">{summary?.totalSubscriptions ?? 0}</span>
            </div>
          </div>

          {/* Widget 2: Recent Subscriptions */}
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3">
            <h4 className="text-xs font-bold text-[var(--text)] tracking-wide border-b border-[var(--line)] pb-2">
              Recent Subscriptions
            </h4>

            <div className="space-y-2.5">
              {allDisplayItems.length === 0 ? (
                <p className="text-xs text-[var(--muted)] py-3 text-center">No subscription activity yet.</p>
              ) : (
                allDisplayItems.slice(0, 5).map((sub) => (
                  <div key={sub.id} className="flex items-start gap-2.5 text-xs">
                    <div className={`w-6 h-6 rounded-lg ${sub.avatarBg} flex items-center justify-center shrink-0 mt-0.5 font-bold text-[10px]`}>
                      {sub.avatarText}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[var(--text)] truncate text-[11px]">{sub.orgName}</p>
                      <p className="text-[10px] text-[var(--muted)] truncate">{sub.plan} · {sub.status}</p>
                    </div>
                    <span className="text-[9px] text-[var(--muted-soft)] shrink-0 font-mono">{sub.billingCycle}</span>
                  </div>
                ))
              )}
            </div>

            <div className="border-t border-[var(--line)] pt-2">
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-[11px] font-bold text-[var(--muted-soft)] opacity-60 cursor-not-allowed flex items-center gap-1"
              >
                <span>Not available yet</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ─── MODAL: CHANGE PLAN ────────────────────────────────────────────── */}
      <Modal
        open={Boolean(changePlanSub)}
        title="Change Subscription Plan"
        onClose={() => setChangePlanSub(null)}
      >
        <div className="space-y-4">
          <div>
            <p className="text-xs text-[var(--muted)]">Organization</p>
            <p className="text-sm font-semibold text-[var(--text)]">{changePlanSub?.organization?.name || '—'}</p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--muted)] mb-1">Target Plan</label>
            <select
              value={selectedPlanId}
              onChange={(e) => setSelectedPlanId(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 text-xs text-[var(--text)] focus:outline-none focus:border-purple-400"
            >
              <option value="">Select a plan</option>
              {summary?.availablePlans.map((p) => (
                <option key={p.id || p._id} value={p.id || p._id}>
                  {p.name} (${p.monthlyPrice}/mo or ${p.yearlyPrice}/yr)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--muted)] mb-1">Billing Cycle</label>
            <select
              value={selectedCycle}
              onChange={(e) => setSelectedCycle(e.target.value as 'monthly' | 'yearly')}
              className="h-9 w-full rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 text-xs text-[var(--text)] focus:outline-none focus:border-purple-400"
            >
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </select>
          </div>

          {actionError && <p className="text-xs text-rose-500">{actionError}</p>}
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setChangePlanSub(null)}
            className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submitPlanChange}
            disabled={actionLoading || !selectedPlanId}
            className="rounded-lg bg-purple-600 hover:bg-purple-500 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {actionLoading ? 'Updating…' : 'Update Plan'}
          </button>
        </div>
      </Modal>

      {/* ─── DRAWER: SUBSCRIPTION DETAILS ──────────────────────────────────── */}
      <Drawer
        open={Boolean(detailSub)}
        title="Subscription Details"
        onClose={() => setDetailSub(null)}
      >
        {detailSub ? (
          <div className="space-y-5 text-xs">
            {/* Organization Info */}
            <div className="space-y-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400 font-mono">
                Organization
              </h4>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3 space-y-1">
                <p className="font-bold text-sm text-[var(--text)]">{detailSub.organization?.name || '—'}</p>
                <p className="text-[11px] text-[var(--muted)] font-mono">Slug: /{detailSub.organization?.slug || '—'}</p>
                <p className="text-[11px] text-[var(--muted)]">Status: {detailSub.organization?.status || 'active'}</p>
              </div>
            </div>

            {/* Plan Info */}
            <div className="space-y-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400 font-mono">
                Plan & Pricing
              </h4>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-purple-600 dark:text-purple-300 text-sm">{detailSub.plan?.name || 'Unknown'}</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                    {detailSub.status.toUpperCase()}
                  </span>
                </div>
                <div className="space-y-1 text-[var(--muted)]">
                  <p>
                    Billing Cycle: <span className="capitalize text-[var(--text)] font-semibold">{detailSub.billingCycle}</span>
                  </p>
                  <p>
                    Rate: ${detailSub.billingCycle === 'yearly' ? detailSub.plan?.yearlyPrice : detailSub.plan?.monthlyPrice} / {detailSub.billingCycle === 'yearly' ? 'year' : 'month'}
                  </p>
                  <p>
                    Provider: <span className="text-[var(--text)] uppercase font-mono">{detailSub.provider || 'manual'}</span>
                  </p>
                  {detailSub.providerCustomerId ? (
                    <p>
                      Customer ID: <code className="text-[10px] bg-black/10 dark:bg-black/40 px-1 py-0.5 rounded text-purple-600 dark:text-purple-200">{detailSub.providerCustomerId}</code>
                    </p>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Quotas & Entitlements */}
            {detailSub.plan && (
              <div className="space-y-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400 font-mono">
                  Plan Entitlements
                </h4>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)]">
                    <p className="text-[var(--muted)] text-[10px]">Monitored Domains</p>
                    <p className="text-sm font-bold text-[var(--text)] mt-0.5">{detailSub.plan.domainLimit ?? 'Unlimited'}</p>
                  </div>
                  <div className="p-2.5 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)]">
                    <p className="text-[var(--muted)] text-[10px]">Team Seats</p>
                    <p className="text-sm font-bold text-[var(--text)] mt-0.5">{detailSub.plan.seatLimit ?? 'Unlimited'}</p>
                  </div>
                  <div className="p-2.5 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)]">
                    <p className="text-[var(--muted)] text-[10px]">Monthly Scans</p>
                    <p className="text-sm font-bold text-[var(--text)] mt-0.5">{detailSub.plan.scanLimit ?? 'Unlimited'}</p>
                  </div>
                  <div className="p-2.5 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)]">
                    <p className="text-[var(--muted)] text-[10px]">Search Queries</p>
                    <p className="text-sm font-bold text-[var(--text)] mt-0.5">{detailSub.plan.searchLimit ?? 'Unlimited'}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Timeline */}
            <div className="space-y-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400 font-mono">
                Period Timeline
              </h4>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3 space-y-1 text-[var(--muted)]">
                <p>Period Start: <span className="text-[var(--text)]">{new Date(detailSub.currentPeriodStart).toLocaleDateString()}</span></p>
                <p>Current Period End: <span className="text-[var(--text)]">{new Date(detailSub.currentPeriodEnd).toLocaleDateString()}</span></p>
              </div>
            </div>
          </div>
        ) : null}
      </Drawer>

      {/* ─── CONFIRM DIALOG ────────────────────────────────────────────────── */}
      {confirm && (
        <ConfirmDialog
          open
          title={confirm.title}
          message={confirm.message}
          danger={confirm.danger}
          onConfirm={confirm.onConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}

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
