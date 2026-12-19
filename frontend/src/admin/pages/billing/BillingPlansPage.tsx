import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Layers,
  FileCheck,
  TrendingUp,
  Coins,
  DollarSign,
  CheckCircle2,
  Plus,
  Edit2,
  Trash2,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ArrowUpRight,
  ExternalLink,
  Shield,
  Activity,
  CreditCard,
  Check,
  X,
  GripVertical,
  RotateCcw,
  Sparkles,
  Zap,
  Lock,
  Globe,
  Settings,
} from 'lucide-react';
import { adminClient } from '../../api/adminClient';
import { useAuth } from '../../../context/AuthContext';

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface ISubscriptionPlan {
  id: string;
  name: string;
  slug: string;
  description: string;
  price: number;
  priceLabel: string;
  billingCycle: 'Monthly' | 'Annual';
  subscribers: number;
  subscribersPercentage: string;
  status: 'Active' | 'Inactive';
  trialPeriodDays: number;
  isFreePlan: boolean;
  features: string[];
}

export interface IPaymentGateway {
  id: string;
  name: string;
  badge: string;
  badgeColor: string;
  subtitle: string;
  status: 'Active' | 'Inactive';
  mode: 'Live' | 'Test';
  lastTested: string;
}

export interface IPlanFeature {
  id: string;
  name: string;
  key: string;
  status: 'Active' | 'Inactive';
}

export interface IComparisonRow {
  feature: string;
  free: string;
  basic: string;
  pro: string;
  business: string;
  enterprise: string;
}

// ─── Empty Initial State ─────────────────────────────────────────────────────

const EMPTY_KPIS = {
  totalPlans: { value: 0, label: 'Active Plans', change: '0 total in DB', period: 'SubscriptionPlan' },
  activeSubscriptions: { value: '0', label: 'Active Subscriptions', change: '0 total', period: 'Live count' },
  monthlyRevenue: { value: '$0', label: 'Estimated MRR', change: 'From active plans', period: 'Subscription' },
  annualRevenue: { value: '$0', label: 'Annualized Run Rate', change: 'MRR × 12', period: 'Calculated' },
  freeTrials: { value: 0, label: 'Trialing Subscriptions', change: 'Status = trialing', period: 'Live count' },
  paymentSuccessRate: { value: 'N/A', label: 'Invoice Success Rate', change: 'No invoices yet', period: 'BillingInvoice' },
};

const AVAILABLE_PALETTE_FEATURES = [
  'Threats & Alerts',
  'Vulnerability Scanning',
  'Dark Web Monitoring',
  'API Access',
  'Email Reports',
  'Priority Support',
];

export const BillingPlansPage: React.FC = () => {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const [activeTab, setActiveTab] = useState<'plans' | 'gateways' | 'settings' | 'invoices' | 'coupons'>('plans');
  const [kpis, setKpis] = useState(EMPTY_KPIS);
  const [plans, setPlans] = useState<ISubscriptionPlan[]>([]);
  const [gateways, setGateways] = useState<IPaymentGateway[]>([]);
  const [features, setFeatures] = useState<IPlanFeature[]>([]);
  const [comparison, setComparison] = useState<IComparisonRow[]>([]);
  const [selectedPlanStatus, setSelectedPlanStatus] = useState<string>('all');
  const [toast, setToast] = useState<string | null>(null);
  const [testingGateways, setTestingGateways] = useState(false);

  // Form State for Create / Edit Plan
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    slug: '',
    description: '',
    billingCycle: 'Monthly' as 'Monthly' | 'Annual',
    price: 0,
    trialPeriodDays: 0,
    isFreePlan: false,
    status: 'Active' as 'Active' | 'Inactive',
    selectedFeatures: ['Threats & Alerts', 'Email Reports'] as string[],
  });
  const [newFeatureInput, setNewFeatureInput] = useState('');

  // Fetch summary from backend
  const fetchBillingSummary = useCallback(async () => {
    try {
      const res = await adminClient.get('/billing/summary');
      if (res.data) {
        if (res.data.kpis) setKpis(res.data.kpis);
        setPlans(Array.isArray(res.data.plans) ? res.data.plans : []);
        setGateways(Array.isArray(res.data.paymentGateways) ? res.data.paymentGateways : []);
        setFeatures(Array.isArray(res.data.planFeatures) ? res.data.planFeatures : []);
        setComparison(Array.isArray(res.data.planComparison) ? res.data.planComparison : []);
      }
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to load billing summary');
    }
  }, []);

  useEffect(() => {
    fetchBillingSummary();
  }, [fetchBillingSummary]);

  // Toast Timer
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Load a plan into the edit form
  const handleEditPlan = (plan: ISubscriptionPlan) => {
    setEditingPlanId(plan.id);
    setFormData({
      name: plan.name,
      slug: plan.slug,
      description: plan.description,
      billingCycle: plan.billingCycle,
      price: plan.price,
      trialPeriodDays: plan.trialPeriodDays,
      isFreePlan: plan.isFreePlan,
      status: plan.status,
      selectedFeatures: plan.features.length > 0 ? plan.features : AVAILABLE_PALETTE_FEATURES,
    });
    setToast(`Loaded "${plan.name}" plan for editing`);
  };

  // Reset form to blank create state
  const handleResetForm = () => {
    setEditingPlanId(null);
    setFormData({
      name: '',
      slug: '',
      description: '',
      billingCycle: 'Monthly',
      price: 0,
      trialPeriodDays: 0,
      isFreePlan: false,
      status: 'Active',
      selectedFeatures: ['Threats & Alerts', 'Vulnerability Scanning'],
    });
  };

  // Toggle feature selection in form
  const toggleFeatureInForm = (feat: string) => {
    setFormData((prev) => {
      const exists = prev.selectedFeatures.includes(feat);
      return {
        ...prev,
        selectedFeatures: exists
          ? prev.selectedFeatures.filter((f) => f !== feat)
          : [...prev.selectedFeatures, feat],
      };
    });
  };

  // Add custom feature into form
  const handleAddFeatureToForm = () => {
    const trimmed = newFeatureInput.trim();
    if (!trimmed) return;
    if (!formData.selectedFeatures.includes(trimmed)) {
      setFormData((prev) => ({
        ...prev,
        selectedFeatures: [...prev.selectedFeatures, trimmed],
      }));
    }
    setNewFeatureInput('');
  };

  // Save Plan Handler
  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setToast('Please enter a valid plan name');
      return;
    }

    try {
      const res = await adminClient.post('/billing/plans', {
        id: editingPlanId || undefined,
        name: formData.name.trim(),
        slug: formData.slug.trim() || formData.name.toLowerCase().replace(/\s+/g, '-'),
        price: formData.isFreePlan ? 0 : Number(formData.price),
        status: formData.status,
        features: formData.selectedFeatures,
      });
      setToast(res.data?.message || `Plan "${formData.name.trim()}" saved`);
      await fetchBillingSummary();
      handleResetForm();
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to save plan');
    }
  };

  // Test Gateways
  const handleTestGateways = async () => {
    setTestingGateways(true);
    try {
      const res = await adminClient.post('/billing/gateways/test');
      if (res.data?.paymentGateways) {
        setGateways(res.data.paymentGateways);
      }
      setToast(res.data?.message || 'Gateway configuration checked');
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to test payment gateways');
    } finally {
      setTestingGateways(false);
    }
  };

  // Filtered plans list
  const filteredPlans = useMemo(() => {
    if (selectedPlanStatus === 'all') return plans;
    return plans.filter((p) => p.status.toLowerCase() === selectedPlanStatus.toLowerCase());
  }, [plans, selectedPlanStatus]);

  return (
    <div className="space-y-4 font-sans text-[var(--text)] pb-12">
      {/* ─── 0. TOP KPI ROW: 6 CARDS ────────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* KPI 1: Total Plans */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-purple-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">Total Plans</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.totalPlans.value}
              </div>
              <div className="text-[10px] text-[var(--muted)]">{kpis.totalPlans.label}</div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400 shrink-0">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.totalPlans.change}</span>
            <span className="text-[var(--muted-soft)]">{kpis.totalPlans.period}</span>
          </div>
        </div>

        {/* KPI 2: Active Subscriptions */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-blue-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">Active Subscriptions</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.activeSubscriptions.value}
              </div>
              <div className="text-[10px] text-[var(--muted)]">{kpis.activeSubscriptions.label}</div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
              <FileCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.activeSubscriptions.change}</span>
            <span className="text-[var(--muted-soft)]">{kpis.activeSubscriptions.period}</span>
          </div>
        </div>

        {/* KPI 3: Monthly Recurring Revenue */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-emerald-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">Monthly Recurring Revenue</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.monthlyRevenue.value}
              </div>
              <div className="text-[10px] text-[var(--muted)]">{kpis.monthlyRevenue.label}</div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.monthlyRevenue.change}</span>
            <span className="text-[var(--muted-soft)]">{kpis.monthlyRevenue.period}</span>
          </div>
        </div>

        {/* KPI 4: Annual Recurring Revenue */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-amber-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">Annual Recurring Revenue</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.annualRevenue.value}
              </div>
              <div className="text-[10px] text-[var(--muted)]">{kpis.annualRevenue.label}</div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <Coins className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.annualRevenue.change}</span>
            <span className="text-[var(--muted-soft)]">{kpis.annualRevenue.period}</span>
          </div>
        </div>

        {/* KPI 5: Free Trials */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-fuchsia-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">Free Trials</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.freeTrials.value}
              </div>
              <div className="text-[10px] text-[var(--muted)]">{kpis.freeTrials.label}</div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-fuchsia-500/15 border border-fuchsia-500/30 flex items-center justify-center text-fuchsia-400 shrink-0">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.freeTrials.change}</span>
            <span className="text-[var(--muted-soft)]">{kpis.freeTrials.period}</span>
          </div>
        </div>

        {/* KPI 6: Payment Success Rate */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-emerald-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">Payment Success Rate</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.paymentSuccessRate.value}
              </div>
              <div className="text-[10px] text-[var(--muted)]">{kpis.paymentSuccessRate.label}</div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.paymentSuccessRate.change}</span>
            <span className="text-[var(--muted-soft)]">{kpis.paymentSuccessRate.period}</span>
          </div>
        </div>
      </div>

      {/* ─── 1. TABS HEADER ─────────────────────────────────────────────────── */}
      <div className="flex items-center gap-6 border-b border-[var(--line)] text-xs font-semibold overflow-x-auto scrollbar-none pb-2 pt-1">
        {[
          { id: 'plans', label: 'Plans & Packages' },
          { id: 'gateways', label: 'Payment Gateway Setup' },
          { id: 'settings', label: 'Billing Settings' },
          { id: 'invoices', label: 'Invoices' },
          { id: 'coupons', label: 'Coupons & Discounts' },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`pb-1 transition-colors relative whitespace-nowrap ${isActive
                ? 'text-purple-600 dark:text-purple-400 font-bold'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
            >
              {tab.label}
              {isActive && (
                <span className="absolute bottom-[-9px] left-0 right-0 h-0.5 bg-purple-600 dark:bg-purple-400 rounded-full" />
              )}
            </button>
          );
        })}
      </div>

      {/* ─── 2. MAIN ROW: SUBSCRIPTION PLANS & CREATE/EDIT PLAN ─────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT COLUMN: Subscription Plans Table (7 cols on lg) */}
        <div className="lg:col-span-6 xl:col-span-7 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between space-y-3">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[var(--line)] gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--text)] tracking-tight">Subscription Plans</h3>
                <p className="text-[11px] text-[var(--muted)]">Create and manage subscription plans & packages.</p>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={selectedPlanStatus}
                  onChange={(e) => setSelectedPlanStatus(e.target.value)}
                  className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-500 font-medium"
                >
                  <option value="all">All Status</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>

                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={handleResetForm}
                    className="h-8 px-3 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 hover:brightness-110 text-white font-bold text-xs shadow-sm flex items-center gap-1 transition-all"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create New Plan</span>
                  </button>
                )}
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto mt-2">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase font-mono text-[var(--muted)] border-b border-[var(--line)]">
                  <tr>
                    <th className="py-2.5 px-2 font-semibold">Plan Name</th>
                    <th className="py-2.5 px-2 font-semibold">Price</th>
                    <th className="py-2.5 px-2 font-semibold">Billing Cycle</th>
                    <th className="py-2.5 px-2 font-semibold">Subscribers</th>
                    <th className="py-2.5 px-2 font-semibold">Status</th>
                    <th className="py-2.5 px-2 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {filteredPlans.map((plan) => (
                    <tr
                      key={plan.id}
                      className="hover:bg-[var(--panel-soft)]/50 transition-colors group cursor-pointer"
                      onClick={() => handleEditPlan(plan)}
                    >
                      {/* Plan Name */}
                      <td className="py-3 px-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-lg bg-purple-500/10 border border-purple-500/25 flex items-center justify-center text-purple-400 font-bold shrink-0 text-xs">
                            {plan.name.charAt(0)}
                          </div>
                          <div>
                            <div className="font-semibold text-[var(--text)] group-hover:text-purple-400 transition-colors">
                              {plan.name}
                            </div>
                            <div className="text-[10px] text-[var(--muted-soft)] line-clamp-1">
                              {plan.description}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Price */}
                      <td className="py-3 px-2 font-mono text-[11px] text-[var(--text)]">
                        {plan.priceLabel}
                      </td>

                      {/* Billing Cycle */}
                      <td className="py-3 px-2 text-[var(--muted)] text-[11px]">
                        {plan.billingCycle}
                      </td>

                      {/* Subscribers */}
                      <td className="py-3 px-2">
                        <div className="font-mono text-[11px] text-[var(--text)] font-semibold">
                          {plan.subscribers}
                        </div>
                        <div className="text-[10px] text-[var(--muted-soft)] font-mono">
                          ({plan.subscribersPercentage})
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-2">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                          {plan.status}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-2 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => handleEditPlan(plan)}
                              className="p-1 rounded bg-[var(--panel-soft)] hover:bg-purple-500/10 text-[var(--muted)] hover:text-purple-400 border border-[var(--line)] transition-colors"
                              title="Edit Plan"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled
                            title="Not available yet"
                            className="p-1 rounded bg-[var(--panel-soft)] text-[var(--muted-soft)] opacity-50 cursor-not-allowed border border-[var(--line)]"
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination Footer */}
          <div className="flex items-center justify-between text-xs text-[var(--muted)] pt-3 border-t border-[var(--line)]">
            <span>Showing 1 to {filteredPlans.length} of {plans.length} plans</span>
            <div className="flex items-center gap-1.5 font-mono">
              <button
                type="button"
                className="w-6 h-6 rounded border border-[var(--line)] bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                className="w-6 h-6 rounded bg-purple-600 text-white font-bold flex items-center justify-center text-xs"
              >
                1
              </button>
              <button
                type="button"
                className="w-6 h-6 rounded border border-[var(--line)] bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)]"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Create / Edit Plan Form (5 cols on lg) */}
        {isSuperAdmin && (
          <div className="lg:col-span-6 xl:col-span-5 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between">
            <form onSubmit={handleSavePlan} className="space-y-3.5">
              <div className="flex items-center justify-between pb-2.5 border-b border-[var(--line)]">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text)]">
                    {editingPlanId ? 'Edit Plan' : 'Create / Edit Plan'}
                  </h3>
                  <p className="text-[11px] text-[var(--muted)]">
                    {editingPlanId ? `Modifying plan details for "${formData.name}"` : 'Add new subscription plan or modify existing plan details.'}
                  </p>
                </div>
                {editingPlanId && (
                  <button
                    type="button"
                    onClick={handleResetForm}
                    className="text-[11px] font-semibold text-purple-600 dark:text-purple-400 hover:underline"
                  >
                    + New Plan
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {/* Left Column: Form Details */}
                <div className="space-y-3">
                  {/* Plan Name */}
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text)] mb-1">
                      Plan Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., Premium Plan"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="w-full h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] focus:outline-none focus:border-purple-500 transition-colors"
                      required
                    />
                  </div>

                  {/* Plan Slug */}
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text)] mb-1">
                      Plan Slug <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., premium-plan"
                      value={formData.slug}
                      onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
                      className="w-full h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] font-mono focus:outline-none focus:border-purple-500 transition-colors"
                    />
                  </div>

                  {/* Description */}
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text)] mb-1">
                      Description
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Describe the plan and its benefits"
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      className="w-full p-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] focus:outline-none focus:border-purple-500 transition-colors resize-none"
                    />
                  </div>

                  {/* Billing Cycle & Price */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--text)] mb-1">
                        Billing Cycle
                      </label>
                      <select
                        value={formData.billingCycle}
                        onChange={(e) => setFormData({ ...formData, billingCycle: e.target.value as any })}
                        className="w-full h-8 px-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] focus:outline-none focus:border-purple-500"
                      >
                        <option value="Monthly">Monthly</option>
                        <option value="Annual">Annual</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[var(--text)] mb-1">
                        Price <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] font-mono">$</span>
                        <input
                          type="number"
                          min="0"
                          disabled={formData.isFreePlan}
                          value={formData.isFreePlan ? 0 : formData.price}
                          onChange={(e) => setFormData({ ...formData, price: Number(e.target.value) })}
                          className="w-full h-8 pl-6 pr-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] font-mono focus:outline-none focus:border-purple-500 disabled:opacity-50"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Trial Period */}
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text)] mb-1">
                      Trial Period (Days)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={formData.trialPeriodDays}
                      onChange={(e) => setFormData({ ...formData, trialPeriodDays: Number(e.target.value) })}
                      className="w-full h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] font-mono focus:outline-none focus:border-purple-500"
                    />
                  </div>

                  {/* Toggles: Is Free Plan & Plan Status */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-[var(--muted)]">Is Free Plan</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={formData.isFreePlan}
                        onClick={() => setFormData({ ...formData, isFreePlan: !formData.isFreePlan })}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${formData.isFreePlan
                          ? 'bg-purple-600 shadow-sm'
                          : 'bg-[var(--panel-soft)] border border-[var(--line)]'
                          }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white transition duration-150 ${formData.isFreePlan ? 'translate-x-4.5' : 'translate-x-0.5'
                            }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-[var(--muted)]">Plan Status</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={formData.status === 'Active'}
                        onClick={() =>
                          setFormData({
                            ...formData,
                            status: formData.status === 'Active' ? 'Inactive' : 'Active',
                          })
                        }
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${formData.status === 'Active'
                          ? 'bg-purple-600 shadow-sm'
                          : 'bg-[var(--panel-soft)] border border-[var(--line)]'
                          }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white transition duration-150 ${formData.status === 'Active' ? 'translate-x-4.5' : 'translate-x-0.5'
                            }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right Column: Plan Features Included */}
                <div className="space-y-2 flex flex-col justify-between">
                  <div>
                    <div className="mb-1.5">
                      <h4 className="text-[11px] font-bold text-[var(--text)]">Plan Features</h4>
                      <p className="text-[10px] text-[var(--muted-soft)]">Add features included in this plan.</p>
                    </div>

                    {/* Add New Feature Row */}
                    <div className="flex items-center gap-1.5 mb-2">
                      <input
                        type="text"
                        placeholder="Add new feature"
                        value={newFeatureInput}
                        onChange={(e) => setNewFeatureInput(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddFeatureToForm())}
                        className="flex-1 h-7 px-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[11px] text-[var(--text)] focus:outline-none focus:border-purple-500"
                      />
                      <button
                        type="button"
                        onClick={handleAddFeatureToForm}
                        className="w-7 h-7 rounded-lg bg-purple-600 text-white flex items-center justify-center hover:bg-purple-500 transition-colors shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Features Checklist */}
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {AVAILABLE_PALETTE_FEATURES.map((feat) => {
                        const isChecked = formData.selectedFeatures.includes(feat);
                        return (
                          <div
                            key={feat}
                            onClick={() => toggleFeatureInForm(feat)}
                            className="flex items-center justify-between p-1.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] hover:border-purple-500/40 cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-1.5 text-[11px]">
                              <GripVertical className="w-3 h-3 text-[var(--muted-soft)] shrink-0" />
                              <span className="text-[var(--text)]">{feat}</span>
                            </div>
                            <div
                              className={`w-3.5 h-3.5 rounded border flex items-center justify-center transition-colors ${isChecked
                                ? 'bg-purple-600 border-purple-600 text-white'
                                : 'border-[var(--line)] bg-[var(--panel)]'
                                }`}
                            >
                              {isChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Form Buttons */}
                  <div className="flex items-center gap-2 pt-2 border-t border-[var(--line)]">
                    <button
                      type="button"
                      onClick={handleResetForm}
                      className="flex-1 h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] hover:bg-[var(--line)] transition-colors font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="flex-1 h-8 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 hover:brightness-110 text-white font-bold text-xs shadow-sm transition-all"
                    >
                      Save Plan
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* ─── 3. ROW 3: PAYMENT GATEWAY SETUP & PLAN FEATURES MANAGEMENT ─────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* LEFT CARD: Payment Gateway Setup */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[var(--line)]">
              <div>
                <h3 className="text-sm font-bold text-[var(--text)]">Payment Gateway Setup</h3>
                <p className="text-[11px] text-[var(--muted)]">Configure and manage payment gateways.</p>
              </div>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="h-7 px-3 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-xs font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed"
              >
                Not available yet
              </button>
            </div>

            {/* Gateways Table */}
            <div className="overflow-x-auto mt-2">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase font-mono text-[var(--muted)] border-b border-[var(--line)]">
                  <tr>
                    <th className="py-2 px-2 font-semibold">Gateway</th>
                    <th className="py-2 px-2 font-semibold">Status</th>
                    <th className="py-2 px-2 font-semibold">Mode</th>
                    <th className="py-2 px-2 font-semibold">Last Tested</th>
                    <th className="py-2 px-2 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {gateways.map((gw) => (
                    <tr key={gw.id} className="hover:bg-[var(--panel-soft)]/50 transition-colors">
                      {/* Name & Badge */}
                      <td className="py-2.5 px-2">
                        <div className="flex items-center gap-2">
                          <div
                            className="w-6 h-6 rounded flex items-center justify-center font-bold text-white text-[11px] shrink-0"
                            style={{ backgroundColor: gw.badgeColor }}
                          >
                            {gw.badge}
                          </div>
                          <div>
                            <div className="font-semibold text-[var(--text)]">{gw.name}</div>
                            <div className="text-[10px] text-[var(--muted-soft)]">{gw.subtitle}</div>
                          </div>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-2.5 px-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${gw.status === 'Active'
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : 'bg-zinc-500/15 text-[var(--muted)] border-[var(--line)]'
                            }`}
                        >
                          {gw.status}
                        </span>
                      </td>

                      {/* Mode */}
                      <td className="py-2.5 px-2 font-mono text-[11px] text-[var(--text)]">
                        {gw.mode}
                      </td>

                      {/* Last Tested */}
                      <td className="py-2.5 px-2 font-mono text-[11px] text-[var(--muted)]">
                        {gw.lastTested}
                      </td>

                      {/* Actions */}
                      <td className="py-2.5 px-2 text-right">
                        <button
                          type="button"
                          disabled
                          title="Not available yet"
                          className="p-1 rounded bg-[var(--panel-soft)] text-[var(--muted-soft)] opacity-50 cursor-not-allowed border border-[var(--line)]"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Test Connections Banner */}
          <div className="p-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
            <span className="text-xs text-[var(--text)]">
              Test your payment gateway connections to ensure smooth transactions.
            </span>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={handleTestGateways}
                disabled={testingGateways}
                className="h-7 px-3 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 hover:brightness-110 text-white font-bold text-xs shadow-sm flex items-center gap-1.5 transition-all shrink-0"
              >
                {testingGateways ? (
                  <>
                    <RotateCcw className="w-3 h-3 animate-spin" />
                    <span>Testing...</span>
                  </>
                ) : (
                  <span>Test All Connections</span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* RIGHT CARD: Plan Features Management */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[var(--line)]">
              <div>
                <h3 className="text-sm font-bold text-[var(--text)]">Plan Features Management</h3>
                <p className="text-[11px] text-[var(--muted)]">Manage all available features that can be added to plans.</p>
              </div>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="h-7 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--muted-soft)] font-bold text-xs opacity-50 cursor-not-allowed flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Not available yet</span>
              </button>
            </div>

            {/* Features Table */}
            <div className="overflow-x-auto mt-2">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase font-mono text-[var(--muted)] border-b border-[var(--line)]">
                  <tr>
                    <th className="py-2 px-2 font-semibold">Feature Name</th>
                    <th className="py-2 px-2 font-semibold">Key</th>
                    <th className="py-2 px-2 font-semibold">Status</th>
                    <th className="py-2 px-2 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {features.map((feat) => (
                    <tr key={feat.id} className="hover:bg-[var(--panel-soft)]/50 transition-colors">
                      {/* Name */}
                      <td className="py-2.5 px-2 font-semibold text-[var(--text)]">
                        {feat.name}
                      </td>

                      {/* Key */}
                      <td className="py-2.5 px-2 font-mono text-[11px] text-[var(--muted)]">
                        {feat.key}
                      </td>

                      {/* Status */}
                      <td className="py-2.5 px-2">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                          {feat.status}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-2.5 px-2 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled
                            title="Not available yet"
                            className="p-1 rounded bg-[var(--panel-soft)] text-[var(--muted-soft)] opacity-50 cursor-not-allowed border border-[var(--line)]"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled
                            title="Not available yet"
                            className="p-1 rounded bg-[var(--panel-soft)] text-[var(--muted-soft)] opacity-50 cursor-not-allowed border border-[var(--line)]"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination Footer */}
          <div className="flex items-center justify-between text-xs text-[var(--muted)] pt-3 border-t border-[var(--line)]">
            <span>Showing 1 to {features.length} of 12 features</span>
            <div className="flex items-center gap-1.5 font-mono">
              <button
                type="button"
                className="w-6 h-6 rounded border border-[var(--line)] bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                className="w-6 h-6 rounded bg-purple-600 text-white font-bold flex items-center justify-center text-xs"
              >
                1
              </button>
              <button
                type="button"
                className="w-6 h-6 rounded border border-[var(--line)] bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)]"
              >
                2
              </button>
              <button
                type="button"
                className="w-6 h-6 rounded border border-[var(--line)] bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)]"
              >
                3
              </button>
              <button
                type="button"
                className="w-6 h-6 rounded border border-[var(--line)] bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)]"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ─── 4. ROW 4: PLAN COMPARISON MATRIX (FULL WIDTH) ─────────────────── */}
      <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-[var(--line)]">
          <div>
            <h3 className="text-sm font-bold text-[var(--text)]">Plan Comparison</h3>
            <p className="text-[11px] text-[var(--muted)]">Compare features across all plans.</p>
          </div>
          <button
            type="button"
            disabled
            title="Not available yet"
            className="text-xs font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1"
          >
            <span>Not available yet</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[10px] uppercase font-mono text-[var(--muted)] border-b border-[var(--line)]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Features</th>
                <th className="py-2.5 px-3 font-semibold text-center">Free</th>
                <th className="py-2.5 px-3 font-semibold text-center">Basic</th>
                <th className="py-2.5 px-3 font-semibold text-center">Pro</th>
                <th className="py-2.5 px-3 font-semibold text-center">Business</th>
                <th className="py-2.5 px-3 font-semibold text-center">Enterprise</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {comparison.map((row) => (
                <tr key={row.feature} className="hover:bg-[var(--panel-soft)]/50 transition-colors">
                  <td className="py-2.5 px-3 font-medium text-[var(--text)]">{row.feature}</td>
                  <td className="py-2.5 px-3 text-center font-mono text-[11px]">
                    {row.free === '✓' ? (
                      <span className="text-emerald-500 font-bold">✓</span>
                    ) : (
                      <span className="text-[var(--muted-soft)]">✕</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono text-[11px]">
                    {row.basic === '✓' ? (
                      <span className="text-emerald-500 font-bold">✓</span>
                    ) : row.basic === 'Limited' ? (
                      <span className="text-amber-500 font-semibold">Limited</span>
                    ) : (
                      <span className="text-[var(--muted-soft)]">✕</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono text-[11px]">
                    {row.pro === '✓' ? (
                      <span className="text-emerald-500 font-bold">✓</span>
                    ) : row.pro === 'Limited' ? (
                      <span className="text-amber-500 font-semibold">Limited</span>
                    ) : (
                      <span className="text-[var(--muted-soft)]">✕</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono text-[11px]">
                    {row.business === '✓' ? (
                      <span className="text-emerald-500 font-bold">✓</span>
                    ) : (
                      <span className="text-[var(--muted-soft)]">✕</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono text-[11px]">
                    {row.enterprise === '✓' ? (
                      <span className="text-emerald-500 font-bold">✓</span>
                    ) : row.enterprise === 'Dedicated' ? (
                      <span className="text-purple-400 font-bold">Dedicated</span>
                    ) : (
                      <span className="text-[var(--muted-soft)]">✕</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
