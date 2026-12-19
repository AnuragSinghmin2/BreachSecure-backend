import React from 'react';
import { Check, Shield, Sparkles, ArrowRight, Loader2 } from 'lucide-react';
import { BillingCycle, ISubscriptionPlan } from '@breachradar/shared';
import { Link } from 'react-router-dom';

export interface PricingCardProps {
  plan: ISubscriptionPlan;
  billingCycle?: BillingCycle;
  isPopular?: boolean;
  isCurrent?: boolean;
  currentPlanOrder?: number;
  actionLoading?: boolean;
  onSelectPlan?: (plan: ISubscriptionPlan) => void;
}

export const PricingCard: React.FC<PricingCardProps> = ({
  plan,
  billingCycle = 'monthly',
  isPopular = false,
  isCurrent = false,
  currentPlanOrder,
  actionLoading = false,
  onSelectPlan,
}) => {
  const price = billingCycle === 'monthly' ? plan.monthlyPrice : Math.round(plan.yearlyPrice / 12);

  let ctaLabel = plan.monthlyPrice === 0 ? 'Switch to Free' : `Upgrade to ${plan.name}`;
  if (isCurrent) {
    ctaLabel = 'Current Plan';
  } else if (typeof currentPlanOrder === 'number') {
    if (plan.sortOrder < currentPlanOrder) {
      ctaLabel = `Downgrade to ${plan.name}`;
    } else if (plan.sortOrder > currentPlanOrder) {
      ctaLabel = `Upgrade to ${plan.name}`;
    }
  } else if (!onSelectPlan) {
    ctaLabel = plan.monthlyPrice === 0 ? 'Start Free Trial' : `Select ${plan.name}`;
  }

  return (
    <div
      className={`rounded-2xl border p-6 flex flex-col justify-between relative transition-all duration-200 bg-[var(--panel)] ${
        isCurrent
          ? 'border-emerald-500/60 ring-1 ring-emerald-500/30'
          : isPopular
          ? 'border-[var(--primary)] shadow-lg'
          : 'border-[var(--line)] hover:border-[var(--primary)]/50'
      }`}
    >
      {isPopular && !isCurrent && (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-[var(--primary)] text-white font-mono text-[10px] font-extrabold tracking-wider uppercase flex items-center gap-1 shadow-sm whitespace-nowrap">
          <Sparkles className="w-3 h-3" />
          <span>Most Popular</span>
        </div>
      )}

      {isCurrent && (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-emerald-600 text-white font-mono text-[10px] font-extrabold tracking-wider uppercase flex items-center gap-1 shadow-sm whitespace-nowrap">
          <Check className="w-3 h-3" />
          <span>Active Plan</span>
        </div>
      )}

      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xl font-bold text-[var(--text)]">{plan.name}</h3>
          <Shield className="w-5 h-5 text-[var(--primary)]" />
        </div>

        <div className="mb-5">
          <div className="flex items-baseline gap-1">
            <span className="text-3xl font-black text-[var(--text)]">${price}</span>
            <span className="text-xs text-[var(--muted)]">/month</span>
          </div>
          {billingCycle === 'yearly' && plan.yearlyPrice > 0 && (
            <span className="text-[11px] text-[var(--primary)] block mt-1 font-medium">
              Billed annually (${plan.yearlyPrice}/yr)
            </span>
          )}
        </div>

        <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)] mb-5 text-xs font-mono space-y-1.5">
          <div className="flex justify-between text-[var(--muted)]">
            <span>Searches / mo:</span>
            <span className="text-[var(--text)] font-bold">{plan.searchLimit.toLocaleString()}</span>
          </div>
          <div className="flex justify-between text-[var(--muted)]">
            <span>Domains:</span>
            <span className="text-[var(--text)] font-bold">{plan.domainLimit.toLocaleString()}</span>
          </div>
          <div className="flex justify-between text-[var(--muted)]">
            <span>Watchlist Targets:</span>
            <span className="text-[var(--text)] font-bold">{plan.monitoringLimit.toLocaleString()}</span>
          </div>
          <div className="flex justify-between text-[var(--muted)]">
            <span>Team Seats:</span>
            <span className="text-[var(--text)] font-bold">{plan.seatLimit.toLocaleString()}</span>
          </div>
          <div className="flex justify-between text-[var(--muted)]">
            <span>Reports / mo:</span>
            <span className="text-[var(--text)] font-bold">{plan.reportLimit.toLocaleString()}</span>
          </div>
        </div>

        <ul className="space-y-2 mb-6 text-xs text-[var(--muted)]">
          {plan.features.map((feature, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>{feature}</span>
            </li>
          ))}
        </ul>
      </div>

      {onSelectPlan ? (
        <button
          type="button"
          disabled={isCurrent || actionLoading}
          onClick={() => onSelectPlan(plan)}
          className={`w-full py-2.5 px-4 rounded-xl font-bold text-xs text-center transition-all flex items-center justify-center gap-2 ${
            isCurrent
              ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 cursor-default'
              : isPopular
              ? 'bg-[var(--primary)] text-white hover:brightness-110 shadow-sm disabled:opacity-60'
              : 'border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--text)] hover:border-[var(--primary)] disabled:opacity-60'
          }`}
        >
          {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          <span>{ctaLabel}</span>
          {!isCurrent && !actionLoading && <ArrowRight className="w-4 h-4" />}
        </button>
      ) : (
        <Link
          to="/register"
          className={`w-full py-2.5 px-4 rounded-xl font-bold text-xs text-center transition-all flex items-center justify-center gap-2 ${
            isPopular
              ? 'bg-[var(--primary)] text-white hover:brightness-110'
              : 'border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--text)] hover:border-[var(--primary)]'
          }`}
        >
          <span>{ctaLabel}</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      )}
    </div>
  );
};
