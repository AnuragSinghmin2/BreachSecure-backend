import React from 'react';
import { ShieldCheck, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

interface PlaceholderPublicPageProps {
  title: string;
  subtitle: string;
  category: string;
}

export const PlaceholderPublicPage: React.FC<PlaceholderPublicPageProps> = ({
  title,
  subtitle,
  category,
}) => {
  return (
    <div className="py-16 max-w-4xl mx-auto px-4 text-center space-y-8">
      <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-brand-500/10 border border-brand-500/30 text-brand-400 text-xs font-mono font-semibold uppercase">
        <ShieldCheck className="w-3.5 h-3.5" />
        <span>{category}</span>
      </div>

      <h1 className="text-3xl sm:text-5xl font-extrabold text-slate-100">{title}</h1>
      <p className="text-base text-slate-400 max-w-2xl mx-auto">{subtitle}</p>

      <div className="glass-panel p-8 sm:p-12 border-dark-border text-left space-y-4">
        <h3 className="text-lg font-bold text-slate-200">Enterprise Security Architecture</h3>
        <p className="text-sm text-slate-400 leading-relaxed">
          This portal section is managed as part of BreachRadar's exposure intelligence infrastructure. All security policies, compliance controls (SOC2 Type II, ISO 27001), and API documentation are integrated with our single source of truth database schemas.
        </p>

        <div className="pt-4 flex items-center space-x-4">
          <Link
            to="/register"
            className="inline-flex items-center space-x-2 px-4 py-2 rounded-lg bg-brand-500 hover:bg-brand-600 text-slate-950 font-bold text-xs"
          >
            <span>Get Started</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            to="/pricing"
            className="text-xs font-semibold text-slate-300 hover:text-slate-100"
          >
            View Pricing
          </Link>
        </div>
      </div>
    </div>
  );
};
