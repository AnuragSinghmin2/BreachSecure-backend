import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Download,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  BillingCheckoutSessionResponse,
  BillingCycle,
  BillingSummaryDto,
  ISubscriptionPlan,
} from '@breachradar/shared';
import { planService } from '../services/planService';
import { billingService } from '../services/billingService';
import { useAuth } from '../context/AuthContext';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { PricingCard } from '../components/PricingCard';

export const UpgradePage: React.FC = () => {
  const { isAuthenticated, refreshAuth } = useAuth();
  const [plans, setPlans] = useState<ISubscriptionPlan[]>([]);
  const [summary, setSummary] = useState<BillingSummaryDto | null>(null);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionSlug, setActionSlug] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // Test-mode Stripe checkout modal state
  const [testCheckout, setTestCheckout] = useState<BillingCheckoutSessionResponse | null>(null);
  const [completingCheckout, setCompletingCheckout] = useState(false);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    setError(null);
    try {
      const [planRows, billingSummary] = await Promise.all([
        planService.getPlans(),
        isAuthenticated ? billingService.getSummary() : Promise.resolve(null),
      ]);
      setPlans(planRows);
      setSummary(billingSummary);
      if (billingSummary?.entitlements.billingCycle) {
        setBillingCycle(billingSummary.entitlements.billingCycle);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load subscription plans.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const currentPlan = useMemo(
    () => plans.find((p) => p.slug === summary?.entitlements.planSlug) || null,
    [plans, summary]
  );

  const handleSelectPlan = async (plan: ISubscriptionPlan) => {
    if (!isAuthenticated) return;
    setActionSlug(plan.slug);
    setBanner(null);

    try {
      if (plan.slug === 'free') {
        await billingService.changePlan('free', billingCycle);
        await Promise.all([refreshAuth(), loadData(true)]);
        setBanner({
          ok: true,
          text: `Subscription switched to ${plan.name}. Plan limits updated immediately.`,
        });
        return;
      }

      const session = await billingService.createCheckoutSession(
        plan.slug as 'starter' | 'professional' | 'enterprise',
        billingCycle
      );

      if (session.checkoutUrl) {
        window.location.assign(session.checkoutUrl);
        return;
      }

      // Open interactive Stripe Test-Mode Checkout dialog
      setTestCheckout(session);
    } catch (err: any) {
      setBanner({
        ok: false,
        text: err?.response?.data?.message || err?.message || 'Failed to initiate plan change.',
      });
    } finally {
      setActionSlug(null);
    }
  };

  const handleCompleteTestCheckout = async () => {
    if (!testCheckout) return;
    setCompletingCheckout(true);
    setBanner(null);
    try {
      await billingService.completeTestModeCheckout(testCheckout.sessionId);
      setTestCheckout(null);
      await Promise.all([refreshAuth(), loadData(true)]);
      setBanner({
        ok: true,
        text: `Test-mode payment verified and plan upgraded to ${testCheckout.planSlug}. New limits are active immediately.`,
      });
    } catch (err: any) {
      setBanner({
        ok: false,
        text: err?.response?.data?.message || err?.message || 'Test-mode payment completion failed.',
      });
    } finally {
      setCompletingCheckout(false);
    }
  };

  const handleCancelSubscription = async (immediate: boolean) => {
    setActionSlug('cancel');
    setBanner(null);
    try {
      await billingService.cancelSubscription(immediate);
      await Promise.all([refreshAuth(), loadData(true)]);
      setBanner({
        ok: true,
        text: immediate
          ? 'Subscription canceled immediately and reverted to Free tier.'
          : 'Subscription scheduled to cancel at the end of the current billing period.',
      });
    } catch (err: any) {
      setBanner({
        ok: false,
        text: err?.response?.data?.message || err?.message || 'Failed to cancel subscription.',
      });
    } finally {
      setActionSlug(null);
    }
  };

  const handleReactivate = async () => {
    setActionSlug('reactivate');
    setBanner(null);
    try {
      await billingService.reactivateSubscription();
      await Promise.all([refreshAuth(), loadData(true)]);
      setBanner({ ok: true, text: 'Subscription auto-renewal has been reactivated.' });
    } catch (err: any) {
      setBanner({
        ok: false,
        text: err?.response?.data?.message || err?.message || 'Failed to reactivate subscription.',
      });
    } finally {
      setActionSlug(null);
    }
  };

  const handleDownloadReceipt = async (invoiceId: string, invoiceNumber: string) => {
    try {
      const blob = await billingService.downloadReceipt(invoiceId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${invoiceNumber}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setBanner({
        ok: false,
        text: err?.response?.data?.message || 'Unable to download receipt.',
      });
    }
  };

  if (loading) return <LoadingSpinner />;

  if (error) {
    return (
      <div className="max-w-3xl mx-auto rounded-2xl border border-rose-500/30 bg-[var(--panel)] p-6 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
        <h2 className="text-base font-bold text-[var(--text)]">Failed to Load Plans</h2>
        <p className="text-xs text-[var(--muted)]">{error}</p>
        <button
          type="button"
          onClick={() => loadData(false)}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry
        </button>
      </div>
    );
  }

  const ent = summary?.entitlements;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header & Billing Cycle Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--primary)]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Subscription &amp; Plan Entitlements</span>
          </div>
          <h1 className="text-2xl font-extrabold text-[var(--text)] mt-1">
            Upgrade Subscription &amp; Limits
          </h1>
          <p className="text-xs text-[var(--muted)] mt-1">
            Plans, quotas, and invoices are backed directly by MongoDB SubscriptionPlan records and{' '}
            {summary?.gateway.provider === 'stripe' ? 'Stripe' : 'billing'} webhooks.
            {summary?.gateway.mode === 'test' && (
              <span className="ml-2 inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-500">
                Test Mode Active
              </span>
            )}
          </p>
        </div>

        <div className="inline-flex items-center rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-1 self-start sm:self-center">
          <button
            type="button"
            onClick={() => setBillingCycle('monthly')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              billingCycle === 'monthly'
                ? 'bg-[var(--primary)] text-white shadow-sm'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setBillingCycle('yearly')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              billingCycle === 'yearly'
                ? 'bg-[var(--primary)] text-white shadow-sm'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            Yearly (Save ~20%)
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold ${
            banner.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-500'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss notification">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active Subscription & Quota Telemetry Bar */}
      {ent && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-[var(--text)]">
                  Active Plan: {ent.planName}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase border ${
                    ent.subscriptionStatus === 'active'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                      : 'border-amber-500/30 bg-amber-500/10 text-amber-500'
                  }`}
                >
                  {ent.subscriptionStatus}
                </span>
                {ent.cancelAtPeriodEnd && (
                  <span className="rounded-full px-2.5 py-0.5 text-[10px] font-bold border border-rose-500/30 bg-rose-500/10 text-rose-500">
                    Cancels at period end
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--muted)] mt-0.5">
                Billing cycle: <span className="capitalize font-semibold">{ent.billingCycle}</span>
                {ent.currentPeriodEnd && (
                  <> • Period ends {new Date(ent.currentPeriodEnd).toLocaleDateString()}</>
                )}
              </p>
            </div>

            {ent.planSlug !== 'free' && (
              <div className="flex flex-wrap items-center gap-2">
                {ent.cancelAtPeriodEnd ? (
                  <button
                    type="button"
                    disabled={actionSlug !== null}
                    onClick={handleReactivate}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-500 hover:bg-emerald-500/20"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reactivate Renewal
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={actionSlug !== null}
                      onClick={() => handleCancelSubscription(false)}
                      className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-bold text-[var(--text)] hover:border-amber-500/50"
                    >
                      Cancel at Period End
                    </button>
                    <button
                      type="button"
                      disabled={actionSlug !== null}
                      onClick={() => handleCancelSubscription(true)}
                      className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-500 hover:bg-rose-500/20"
                    >
                      Cancel Now (Revert Free)
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-2 border-t border-[var(--line)]">
            {[
              { label: 'Searches (Month)', used: ent.usage.searchesThisMonth, max: ent.limits.searches },
              { label: 'Domains', used: ent.usage.domainsCount, max: ent.limits.domains },
              { label: 'Watchlist Targets', used: ent.usage.watchlistCount, max: ent.limits.watchlistSize },
              { label: 'Team Seats', used: ent.usage.teamSeatsUsed, max: ent.limits.teamSeats },
              { label: 'API Calls (Today)', used: ent.usage.apiRequestsToday, max: ent.limits.apiDailyLimit },
            ].map((item) => {
              const pct = item.max > 0 ? Math.min(100, Math.round((item.used / item.max) * 100)) : 0;
              return (
                <div
                  key={item.label}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3"
                >
                  <div className="text-[10px] font-semibold text-[var(--muted)]">{item.label}</div>
                  <div className="text-sm font-black text-[var(--text)] mt-0.5 font-mono">
                    {item.used.toLocaleString()} / {item.max.toLocaleString()}
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-[var(--panel)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--primary)] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Plans Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 pt-2">
        {plans.map((plan) => (
          <PricingCard
            key={plan.id || plan.slug}
            plan={plan}
            billingCycle={billingCycle}
            isPopular={plan.slug === 'professional'}
            isCurrent={Boolean(ent && ent.planSlug === plan.slug)}
            currentPlanOrder={currentPlan?.sortOrder}
            actionLoading={actionSlug === plan.slug}
            onSelectPlan={isAuthenticated ? handleSelectPlan : undefined}
          />
        ))}
      </div>

      {/* Invoice History */}
      {summary && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-[var(--text)]">Invoice History</h2>
            <p className="text-xs text-[var(--muted)]">
              Verified subscription charges and downloadable receipts for your organization.
            </p>
          </div>

          {summary.invoices.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--line)] p-6 text-center text-xs text-[var(--muted)]">
              No billing invoices recorded yet. Selecting or upgrading a plan creates a permanent invoice record.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[var(--muted)] text-[11px]">
                    <th className="py-2 pr-4 font-semibold">Invoice</th>
                    <th className="py-2 pr-4 font-semibold">Plan</th>
                    <th className="py-2 pr-4 font-semibold">Amount</th>
                    <th className="py-2 pr-4 font-semibold">Status</th>
                    <th className="py-2 pr-4 font-semibold">Date</th>
                    <th className="py-2 font-semibold text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {summary.invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-[var(--panel-soft)]/50">
                      <td className="py-2.5 pr-4 font-mono font-bold text-[var(--text)]">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-2.5 pr-4 text-[var(--text)]">
                        {inv.planName} <span className="text-[var(--muted)]">({inv.billingCycle})</span>
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-[var(--text)]">
                        ${(inv.amountCents / 100).toFixed(2)} {inv.currency}
                      </td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            inv.status === 'paid'
                              ? 'bg-emerald-500/10 text-emerald-500'
                              : inv.status === 'failed'
                              ? 'bg-rose-500/10 text-rose-500'
                              : 'bg-amber-500/10 text-amber-500'
                          }`}
                        >
                          {inv.status}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-[var(--muted)]">
                        {new Date(inv.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleDownloadReceipt(inv.id, inv.invoiceNumber)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text)] hover:border-[var(--primary)]"
                        >
                          <Download className="w-3 h-3" />
                          Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Test-Mode Stripe Checkout Modal */}
      {testCheckout && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stripe-test-checkout-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-[var(--primary)]" />
                <h3 id="stripe-test-checkout-title" className="text-base font-bold text-[var(--text)]">
                  Stripe Test-Mode Checkout
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTestCheckout(null)}
                className="text-[var(--muted)] hover:text-[var(--text)]"
                aria-label="Close checkout dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Plan</span>
                <span className="font-bold text-[var(--text)] capitalize">
                  {testCheckout.planSlug} ({testCheckout.billingCycle})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Checkout Session</span>
                <span className="font-mono text-[var(--muted)] truncate max-w-[200px]">
                  {testCheckout.sessionId}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[var(--line)] text-sm">
                <span className="font-semibold text-[var(--text)]">Total Due Today</span>
                <span className="font-black text-[var(--primary)]">
                  ${(testCheckout.amountCents / 100).toFixed(2)} {testCheckout.currency}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 flex items-start gap-2.5 text-xs text-[var(--text)]">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Simulated Card: •••• •••• •••• 4242</div>
                <div className="text-[11px] text-[var(--muted)] mt-0.5">
                  Completing test payment signs and dispatches a real Stripe{' '}
                  <code className="font-mono">checkout.session.completed</code> webhook with HMAC-SHA256 verification.
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
              <button
                type="button"
                disabled={completingCheckout}
                onClick={() => setTestCheckout(null)}
                className="rounded-xl border border-[var(--line)] px-4 py-2 text-xs font-semibold text-[var(--text)] hover:bg-[var(--panel-soft)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={completingCheckout}
                onClick={handleCompleteTestCheckout}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-5 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60"
              >
                {completingCheckout && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Complete Test Payment</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
