import React, { useEffect, useState } from 'react';
import { planService } from '../services/planService';
import { ISubscriptionPlan } from '@breachradar/shared';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { PricingCard } from '../components/PricingCard';

export const PricingPage: React.FC = () => {
  const [plans, setPlans] = useState<ISubscriptionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');

  useEffect(() => {
    planService
      .getPlans()
      .then((data) => {
        setPlans(data);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || 'Failed to load pricing plans');
        setLoading(false);
      });
  }, []);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="py-12 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
      {/* Header */}
      <div className="text-center max-w-3xl mx-auto space-y-4">
        <p className="text-xs font-mono font-bold text-accent-purple uppercase tracking-widest">
          MONITORING PLANS
        </p>
        <h1 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
          Choose the Right Plan.<br />
          <span className="bg-gradient-to-r from-accent-purple via-secondary to-accent-cyan bg-clip-text text-transparent">
            Stay Protected
          </span>, Always.
        </h1>
        <p className="text-muted text-sm">
          All limits and features are dynamically synchronized from MongoDB SubscriptionPlan single source of truth.
        </p>

        {/* Monthly / Yearly Toggle */}
        <div className="inline-flex items-center bg-[#040813] border border-border p-1 rounded-xl">
          <button
            onClick={() => setBillingCycle('monthly')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
              billingCycle === 'monthly'
                ? 'btn-primary-reference'
                : 'text-muted hover:text-white'
            }`}
          >
            Billed Monthly
          </button>
          <button
            onClick={() => setBillingCycle('yearly')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all flex items-center space-x-1.5 ${
              billingCycle === 'yearly'
                ? 'btn-primary-reference'
                : 'text-muted hover:text-white'
            }`}
          >
            <span>Billed Annually</span>
            <span className="bg-success/20 text-success text-[10px] px-1.5 py-0.5 rounded font-mono">
              Save 20%
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-danger/10 border border-danger/30 text-danger text-center text-sm">
          {error}
        </div>
      )}

      {/* Pricing Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {plans.map((plan) => (
          <PricingCard
            key={plan.id || plan.slug}
            plan={plan}
            billingCycle={billingCycle}
            isPopular={plan.slug === 'professional'}
          />
        ))}
      </div>
    </div>
  );
};
