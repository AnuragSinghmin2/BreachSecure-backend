import React from 'react';
import { ShieldCheck } from 'lucide-react';

interface RiskGaugeProps {
  score?: number;
  level?: 'Clean' | 'Low' | 'Medium' | 'High' | 'Critical';
}

export const RiskGauge: React.FC<RiskGaugeProps> = ({ score = 12, level = 'Low' }) => {
  const getColor = () => {
    if (score < 25) return 'text-success bg-success';
    if (score < 50) return 'text-info bg-info';
    if (score < 75) return 'text-warning bg-warning';
    return 'text-danger bg-danger';
  };

  return (
    <div className="panel-card p-5 relative">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center space-x-2">
          <ShieldCheck className="w-5 h-5 text-accent-cyan" />
          <span className="text-xs font-mono font-bold text-foreground uppercase tracking-wider">
            Risk Score Index
          </span>
        </div>
        <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border border-current/30 ${getColor().split(' ')[0]}`}>
          {level.toUpperCase()} RISK
        </span>
      </div>

      <div className="flex items-baseline space-x-2 mb-2">
        <span className="text-3xl font-extrabold text-foreground">{score}</span>
        <span className="text-xs text-muted font-mono">/ 100 Exposure Index</span>
      </div>

      <div className="w-full bg-[#030714] rounded-full h-2 border border-border/40 overflow-hidden">
        <div
          className={`h-full transition-all duration-500 ${getColor().split(' ')[1]}`}
          style={{ width: `${Math.min(100, Math.max(5, score))}%` }}
        />
      </div>
      <p className="text-[11px] text-muted mt-2">
        Real-time risk scoring calculated from continuous domain, dark web, and leak monitoring.
      </p>
    </div>
  );
};
