import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { dashboardService } from '../services/dashboardService';
import { DashboardSummaryDto } from '@breachradar/shared';
import {
  ShieldCheck,
  ChevronRight,
  Lock,
  Flame,
  ArrowUpRight,
  Shield,
  Search,
  Activity,
  AlertTriangle,
  Eye,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [summary, setSummary] = useState<DashboardSummaryDto | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const userName = user?.name ? user.name.split(' ')[0] : 'Analyst';

  const loadDashboard = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const data = await dashboardService.getSummary(refresh);
      setSummary(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load dashboard summary metrics.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchTerm.trim()) return;
    const value = searchTerm.trim();
    if (value.includes('@')) {
      navigate(`/search/email?q=${encodeURIComponent(value)}`);
    } else {
      navigate(`/search/domain?q=${encodeURIComponent(value)}`);
    }
  };

  // Helper: Severity badge styles
  const getSeverityBadge = (severity: string) => {
    switch (severity?.toLowerCase()) {
      case 'critical':
        return 'bg-red-500/10 text-red-400 border-red-500/20';
      case 'high':
        return 'bg-rose-500/10 text-rose-400 border-rose-500/20';
      case 'medium':
        return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
      default:
        return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
    }
  };

  // Helper: Risk Score badge styles
  const getRiskLevelBadge = (level: string) => {
    switch (level) {
      case 'Critical Risk':
        return 'bg-red-500/10 text-red-400 border-red-500/20';
      case 'High Risk':
        return 'bg-rose-500/10 text-rose-400 border-rose-500/20';
      case 'Medium Risk':
        return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
      case 'Low Risk':
      case 'No known exposure found':
      case 'Zero Risk':
        return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
      default:
        return 'bg-blue-500/10 text-blue-400 border-blue-500/20';
    }
  };

  // Compute breakdown total and percentages for Donut chart
  const topDataClasses = summary?.exposureOverview?.topDataClasses || [];
  const totalDataClassCount = topDataClasses.reduce((sum, item) => sum + item.count, 0);

  const donutColors = ['#3b82f6', '#a855f7', '#eab308', '#f97316', '#ec4899'];
  const circumference = 2 * Math.PI * 38; // ~238.76

  // Loading Skeleton State
  if (loading && !summary) {
    return (
      <div className="space-y-4 max-w-[1600px] mx-auto pb-10 animate-pulse">
        <div className="h-12 bg-[var(--panel)] border border-[var(--line)] rounded-xl" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 h-64 bg-[var(--panel)] border border-[var(--line)] rounded-2xl" />
          <div className="lg:col-span-5 h-64 bg-[var(--panel)] border border-[var(--line)] rounded-2xl" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
          {[...Array(5)].map((_, i) => (
            <div
              key={i}
              className="h-32 bg-[var(--panel)] border border-[var(--line)] rounded-2xl"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 h-72 bg-[var(--panel)] border border-[var(--line)] rounded-2xl" />
          <div className="lg:col-span-5 h-72 bg-[var(--panel)] border border-[var(--line)] rounded-2xl" />
        </div>
      </div>
    );
  }

  // Error State
  if (error && !summary) {
    return (
      <div className="max-w-[1600px] mx-auto py-12 px-4 text-center">
        <div className="bg-[var(--panel)] border border-rose-500/30 rounded-2xl p-8 max-w-lg mx-auto shadow-sm">
          <AlertCircle className="w-12 h-12 text-rose-400 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-[var(--text)]">Failed to Load Dashboard</h2>
          <p className="text-xs text-[var(--muted)] mt-1.5">{error}</p>
          <button
            type="button"
            onClick={() => loadDashboard(true)}
            className="mt-5 inline-flex items-center gap-2 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-semibold px-4 py-2 rounded-xl transition-all shadow-sm"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>
        </div>
      </div>
    );
  }

  const activeAssetsCount = summary?.counts?.watchlist?.active || 0;
  const unreadAlerts = summary?.counts?.unreadAlerts || 0;
  const baselineAlerts = summary?.counts?.baselineAlerts || 0;
  const resolvedAlerts = summary?.counts?.resolvedAlerts || 0;
  const totalBreaches = summary?.exposureOverview?.totalBreaches || 0;
  const exposedTargets = summary?.counts?.watchlist?.exposed || 0;
  const cleanTargets = summary?.counts?.watchlist?.clean || 0;
  const totalTargets = summary?.counts?.watchlist?.total || 0;
  const riskScore = summary?.riskScore;

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto pb-10">
      {/* ─── 1. WELCOME HEADER ────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1 border-b border-[var(--line)]">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[var(--text)] tracking-tight flex items-center gap-2">
            <span>Welcome back, {userName}</span>
            <span className="inline-block animate-bounce">👋</span>
          </h1>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Here’s what’s happening with your digital footprint. Automated threat surveillance is active.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => loadDashboard(true)}
            disabled={refreshing}
            className="admin-icon-btn text-xs text-[var(--muted)] hover:text-[var(--text)] transition-colors"
            title="Refresh Dashboard Data"
            aria-label="Refresh Dashboard"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[var(--primary)]' : ''}`} />
          </button>

          {activeAssetsCount > 0 ? (
            <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[11px] font-semibold px-2.5 py-1 rounded-full flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
              <span>Surveillance Active ({activeAssetsCount} Monitored)</span>
            </span>
          ) : (
            <span className="bg-blue-500/10 text-blue-400 border border-blue-500/20 text-[11px] font-semibold px-2.5 py-1 rounded-full flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
              <span>Surveillance Idle (0 Targets)</span>
            </span>
          )}

          <button
            type="button"
            onClick={() => navigate('/alerts')}
            className="admin-icon-btn relative text-xs"
            title="View Security Alerts"
            aria-label="Security Alerts"
          >
            <Activity className="w-4 h-4" />
            {unreadAlerts > 0 && (
              <span className="absolute top-1 right-1 w-2 h-2 bg-rose-500 rounded-full" />
            )}
          </button>
        </div>
      </div>

      {/* ─── 2. TOP HERO ROW (SEARCH + LIVE SURVEILLANCE FEED) ──────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left Hero Card: Find Your Exposed Data */}
        <div className="lg:col-span-7 bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between hover:border-[var(--active-border)]/60 transition-all relative overflow-hidden">
          <div className="absolute top-0 right-0 w-72 h-72 bg-[var(--primary)]/5 rounded-full blur-3xl pointer-events-none" />

          <div>
            <div className="flex items-center justify-between">
              <span className="bg-[var(--primary)]/10 text-[var(--primary-2)] border border-[var(--primary)]/20 text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                EXPOSURE SCANNER
              </span>
              <span className="text-[11px] font-mono text-[var(--muted-soft)]">Automated DB query</span>
            </div>

            <h2 className="text-lg sm:text-xl font-extrabold text-[var(--text)] tracking-tight mt-2.5">
              Find Your Exposed Data
            </h2>
            <p className="text-xs text-[var(--muted)] mt-1 max-w-xl leading-relaxed">
              Search your email address or domain to scan for leaks, breaches and exposed credentials across known leak databases.
            </p>

            {/* Search Input & Button */}
            <form onSubmit={handleSearch} className="mt-4">
              <div className="flex flex-col sm:flex-row items-stretch gap-2 bg-[var(--panel-soft)] border border-[var(--line)] p-1.5 rounded-xl shadow-sm focus-within:border-[var(--active-border)] transition-all">
                <div className="flex-1 flex items-center space-x-2.5 px-2.5 py-1">
                  <Search className="w-4 h-4 text-[var(--primary-2)] shrink-0" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Enter email or domain name (e.g. name@company.com)..."
                    aria-label="Scan exposure input"
                    className="w-full bg-transparent text-xs sm:text-sm text-[var(--text)] focus:outline-none placeholder:text-[var(--muted-soft)] font-medium"
                  />
                </div>
                <button
                  type="submit"
                  className="bg-gradient-to-r from-[var(--primary)] to-[var(--primary-2)] hover:brightness-110 text-white text-xs font-semibold px-4 py-2 sm:py-2.5 rounded-lg shadow-sm transition-all flex items-center justify-center space-x-1.5 shrink-0 group"
                >
                  <span>Search Now</span>
                  <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </button>
              </div>
            </form>
          </div>

          <div className="mt-4 pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between text-[11px] text-[var(--muted)] gap-2">
            <span className="flex items-center space-x-1.5 text-[var(--text)] font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Searches are saved in your history with a masked email.</span>
            </span>
            <span className="text-[var(--muted-soft)] font-mono text-[10px]">
              Quota: {summary?.searches.thisMonth || 0} / {summary?.searches.quotaLimit || 25} searches used ({summary?.searches.quotaRemaining || 0} left)
            </span>
          </div>
        </div>

        {/* Right Hero Card: Live Surveillance & Recent Events */}
        <div className="lg:col-span-5 bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between hover:border-[var(--active-border)]/60 transition-all relative overflow-hidden">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-[var(--line)]">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[var(--text)] tracking-tight">
                  Surveillance Activity
                </h2>
                <span className="bg-emerald-500/10 text-emerald-400 text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border border-emerald-500/20 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  AUTOMATED
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/alerts')}
                className="text-xs font-semibold text-[var(--primary-2)] hover:underline flex items-center gap-0.5"
              >
                <span>View All</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="mt-3.5 flex flex-col sm:flex-row items-center gap-4">
              {/* Radar Sweeper Graphic */}
              <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                <div className="absolute inset-0 rounded-full border border-emerald-500/30 bg-emerald-500/5" />
                <div className="absolute inset-2.5 rounded-full border border-emerald-500/20" />
                <div className="absolute inset-5 rounded-full border border-emerald-500/20" />
                <div className="absolute w-full h-[1px] bg-emerald-500/20" />
                <div className="absolute h-full w-[1px] bg-emerald-500/20" />

                {/* Sweeping radar line */}
                <div className="absolute inset-0 rounded-full overflow-hidden animate-[spin_4s_linear_infinite]">
                  <div className="w-1/2 h-1/2 bg-gradient-to-br from-emerald-500/40 via-emerald-500/10 to-transparent origin-bottom-right transform rotate-45" />
                </div>

                {/* Radar Pings */}
                {unreadAlerts > 0 && (
                  <div className="absolute top-3 right-4 w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                )}
                {activeAssetsCount > 0 && (
                  <div className="absolute bottom-5 left-5 w-1.5 h-1.5 rounded-full bg-emerald-400" />
                )}
              </div>

              {/* Activity Feed List */}
              <div className="space-y-1.5 w-full text-xs">
                {summary?.recentAlerts && summary.recentAlerts.length > 0 ? (
                  summary.recentAlerts.slice(0, 4).map((alert) => (
                    <div
                      key={alert.id}
                      className="flex items-center justify-between p-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]"
                    >
                      <span className="flex items-center space-x-2 text-[var(--text)] font-medium truncate">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            alert.severity === 'Critical' || alert.severity === 'High'
                              ? 'bg-rose-500'
                              : 'bg-amber-400'
                          }`}
                        />
                        <span className="truncate">{alert.breachName}</span>
                      </span>
                      <span className="text-[10px] text-[var(--muted)] font-mono ml-2 shrink-0">
                        {alert.isBaseline ? 'Baseline' : 'New Alert'}
                      </span>
                    </div>
                  ))
                ) : summary?.recentScans && summary.recentScans.length > 0 ? (
                  summary.recentScans.slice(0, 4).map((scan) => (
                    <div
                      key={scan.id}
                      className="flex items-center justify-between p-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]"
                    >
                      <span className="flex items-center space-x-2 text-[var(--text)] font-medium truncate">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
                        <span className="truncate">Scan: {scan.trigger}</span>
                      </span>
                      <span className="text-[10px] text-[var(--muted)] font-mono ml-2 shrink-0 capitalize">
                        {scan.status}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="p-3 text-center text-xs text-[var(--muted)] bg-[var(--panel-soft)] border border-[var(--line)] rounded-lg">
                    <p className="font-medium">No surveillance events recorded yet.</p>
                    <button
                      type="button"
                      onClick={() => navigate('/watchlist')}
                      className="text-[11px] text-[var(--primary-2)] hover:underline mt-1 font-semibold"
                    >
                      Add targets to watchlist →
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-[var(--line)] flex items-center justify-between text-[11px] text-[var(--muted)]">
            <span className="flex items-center gap-1">
              <span
                className={`w-2 h-2 rounded-full ${
                  activeAssetsCount > 0 ? 'bg-emerald-400' : 'bg-zinc-500'
                }`}
              />
              <span>Surveillance: {activeAssetsCount} active asset(s)</span>
            </span>
            <span className="font-mono text-[10px]">
              {unreadAlerts > 0 ? `${unreadAlerts} unread alerts` : 'All clear'}
            </span>
          </div>
        </div>
      </div>

      {/* ─── 3. METRICS SECTION (5 METRIC CARDS GRID) ──────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {/* Card 1: Risk Score */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-4 shadow-sm flex flex-col justify-between hover:border-[var(--active-border)] transition-all">
          <div className="flex items-center justify-between text-xs text-[var(--muted)] font-medium">
            <span>Risk Score</span>
            <Shield className="w-3.5 h-3.5 text-[var(--muted-soft)]" />
          </div>

          <div className="mt-2 flex items-baseline justify-between">
            <div className="flex items-baseline space-x-1">
              {riskScore?.value !== null && riskScore?.value !== undefined ? (
                <>
                  <span className="text-2xl font-extrabold text-[var(--text)] font-mono">
                    {riskScore.value}
                  </span>
                  <span className="text-xs text-[var(--muted-soft)] font-mono">/100</span>
                </>
              ) : (
                <span className="text-xl font-bold text-[var(--muted-soft)] font-mono">—</span>
              )}
            </div>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getRiskLevelBadge(
                riskScore?.level || 'Not enough data yet'
              )}`}
            >
              {riskScore?.level || 'Not enough data yet'}
            </span>
          </div>

          {/* Real Percentage Bar */}
          <div className="my-2 h-2 w-full bg-[var(--panel-soft)] border border-[var(--line)] rounded-full overflow-hidden">
            {riskScore?.value !== null && riskScore?.value !== undefined ? (
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  riskScore.value >= 81
                    ? 'bg-red-500'
                    : riskScore.value >= 61
                    ? 'bg-rose-500'
                    : riskScore.value >= 26
                    ? 'bg-amber-400'
                    : 'bg-emerald-400'
                }`}
                style={{ width: `${riskScore.value}%` }}
              />
            ) : (
              <div className="h-full bg-zinc-700/50 w-full" />
            )}
          </div>

          <span className="text-[11px] text-[var(--muted)] truncate font-mono" title={riskScore?.explanation}>
            {riskScore?.value !== null ? riskScore?.level : 'Add & scan watchlist items'}
          </span>
          <p className="text-[10px] text-[var(--muted-soft)] mt-1 leading-tight">
            Free data sources have limited breach coverage.
          </p>
        </div>

        {/* Card 2: Breaches Found */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-4 shadow-sm flex flex-col justify-between hover:border-[var(--active-border)] transition-all">
          <div className="flex items-center justify-between text-xs text-[var(--muted)] font-medium">
            <span>Breaches Found</span>
            <AlertTriangle className="w-3.5 h-3.5 text-[var(--muted-soft)]" />
          </div>

          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-extrabold text-[var(--text)] font-mono">
              {totalBreaches}
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                unreadAlerts > 0
                  ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                  : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
              }`}
            >
              {unreadAlerts > 0 ? `${unreadAlerts} unread` : '0 new'}
            </span>
          </div>

          <div className="my-2 h-2 w-full bg-[var(--panel-soft)] border border-[var(--line)] rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-400 rounded-full"
              style={{ width: `${Math.min(100, totalBreaches * 10)}%` }}
            />
          </div>

          <span className="text-[11px] text-[var(--muted)] font-mono">
            {baselineAlerts} baseline breaches
          </span>
        </div>

        {/* Card 3: Exposed Targets */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-4 shadow-sm flex flex-col justify-between hover:border-[var(--active-border)] transition-all">
          <div className="flex items-center justify-between text-xs text-[var(--muted)] font-medium">
            <span>Exposed Targets</span>
            <Flame className="w-3.5 h-3.5 text-[var(--muted-soft)]" />
          </div>

          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-extrabold text-[var(--text)] font-mono">
              {exposedTargets}
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                exposedTargets > 0
                  ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                  : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
              }`}
            >
              {cleanTargets} clean
            </span>
          </div>

          <div className="my-2 h-2 w-full bg-[var(--panel-soft)] border border-[var(--line)] rounded-full overflow-hidden">
            <div
              className="h-full bg-rose-500 rounded-full"
              style={{
                width: `${totalTargets > 0 ? (exposedTargets / totalTargets) * 100 : 0}%`,
              }}
            />
          </div>

          <span className="text-[11px] text-[var(--muted)] font-mono">
            Total: {totalTargets} monitored items
          </span>
        </div>

        {/* Card 4: Monitored Assets */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-4 shadow-sm flex flex-col justify-between hover:border-[var(--active-border)] transition-all">
          <div className="flex items-center justify-between text-xs text-[var(--muted)] font-medium">
            <span>Monitored Assets</span>
            <Eye className="w-3.5 h-3.5 text-[var(--muted-soft)]" />
          </div>

          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-extrabold text-[var(--text)] font-mono">
              {activeAssetsCount}
            </span>
            <span className="bg-emerald-500/10 text-emerald-400 text-[10px] font-bold px-2 py-0.5 rounded-full border border-emerald-500/20">
              Active
            </span>
          </div>

          <div className="my-2 h-2 w-full bg-[var(--panel-soft)] border border-[var(--line)] rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-400 rounded-full"
              style={{
                width: `${totalTargets > 0 ? (activeAssetsCount / totalTargets) * 100 : 0}%`,
              }}
            />
          </div>

          <span className="text-[11px] text-[var(--muted)] font-mono">
            {totalTargets} total in watchlist
          </span>
        </div>

        {/* Card 5: Security Alerts */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-4 shadow-sm flex flex-col justify-between hover:border-[var(--active-border)] transition-all col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-xs text-[var(--muted)] font-medium">
            <span>Security Alerts</span>
            <Activity className="w-3.5 h-3.5 text-[var(--muted-soft)]" />
          </div>

          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-extrabold text-[var(--text)] font-mono">
              {unreadAlerts}
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                unreadAlerts > 0
                  ? 'bg-purple-500/10 text-purple-400 border-purple-500/20'
                  : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
              }`}
            >
              {unreadAlerts > 0 ? 'Needs attention' : 'All clear'}
            </span>
          </div>

          <div className="my-2 h-2 w-full bg-[var(--panel-soft)] border border-[var(--line)] rounded-full overflow-hidden">
            <div
              className="h-full bg-purple-400 rounded-full"
              style={{ width: `${Math.min(100, unreadAlerts * 20)}%` }}
            />
          </div>

          <span className="text-[11px] text-[var(--muted)] font-mono">
            {resolvedAlerts} resolved alerts
          </span>
        </div>
      </div>

      {/* ─── 4. ANALYTICS ROW (RECENT ALERTS + EXPOSURE BREAKDOWN) ─────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Recent Alerts Table */}
        <div className="lg:col-span-7 bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[var(--line)]">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[var(--text)]">Recent Alerts</h2>
                <span className="rounded-full bg-[var(--primary)]/15 border border-[var(--primary)]/25 px-2 py-0.5 text-[10px] font-bold text-[var(--primary-2)] font-mono">
                  {summary?.recentAlerts?.length || 0} alerts
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/alerts')}
                className="text-xs font-semibold text-[var(--primary-2)] hover:underline flex items-center space-x-1"
              >
                <span>View All</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="overflow-x-auto mt-2">
              {summary?.recentAlerts && summary.recentAlerts.length > 0 ? (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="text-[var(--muted-soft)] border-b border-[var(--line)] font-mono text-[10px] uppercase tracking-wider">
                      <th className="py-2.5 font-semibold">Source</th>
                      <th className="py-2.5 font-semibold">Target</th>
                      <th className="py-2.5 font-semibold">Type</th>
                      <th className="py-2.5 font-semibold">Date</th>
                      <th className="py-2.5 font-semibold text-right">Severity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {summary.recentAlerts.map((alert) => (
                      <tr key={alert.id} className="hover:bg-[var(--panel-soft)]/60 transition-colors">
                        <td className="py-2.5 font-semibold text-[var(--text)]">
                          {alert.breachName}
                        </td>
                        <td className="py-2.5 text-[var(--muted-soft)] font-mono">
                          {alert.watchlistItem?.maskedValue || 'Asset'}
                        </td>
                        <td className="py-2.5 text-[var(--muted)]">
                          {alert.isBaseline ? (
                            <span className="text-[10px] font-semibold text-zinc-400 bg-zinc-800 px-1.5 py-0.5 rounded">
                              Baseline
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold text-purple-400 bg-purple-500/10 px-1.5 py-0.5 rounded">
                              New
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-[var(--muted)] font-mono text-[11px]">
                          {alert.breachDetails?.date ||
                            new Date(alert.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 text-right">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getSeverityBadge(
                              alert.severity
                            )}`}
                          >
                            {alert.severity}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="py-10 text-center text-xs text-[var(--muted)]">
                  <ShieldCheck className="w-8 h-8 text-emerald-400/60 mx-auto mb-2" />
                  <p className="font-medium text-[var(--text)]">No security alerts recorded yet</p>
                  <p className="text-[11px] text-[var(--muted-soft)] mt-0.5 max-w-sm mx-auto">
                    New exposure alerts identified during automated watchlist scans will appear here.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-[var(--line)] flex items-center justify-between text-[11px] text-[var(--muted)]">
            <span>
              Showing {summary?.recentAlerts?.length || 0} most recent alert(s)
            </span>
            <span className="font-mono text-[10px]">
              {summary?.cachedAt
                ? `Synced ${new Date(summary.cachedAt).toLocaleTimeString()}`
                : 'Live'}
            </span>
          </div>
        </div>

        {/* Right: Exposure Breakdown (Donut + Progress bars) */}
        <div className="lg:col-span-5 bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[var(--line)]">
              <h2 className="text-sm font-bold text-[var(--text)]">Exposure Breakdown</h2>
              <button
                type="button"
                onClick={() => navigate('/alerts')}
                className="text-xs font-semibold text-[var(--primary-2)] hover:underline flex items-center space-x-1"
              >
                <span>View Details</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {totalDataClassCount > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center mt-3">
                {/* Donut SVG Chart */}
                <div className="sm:col-span-5 flex flex-col items-center justify-center relative">
                  <div className="relative w-36 h-36">
                    <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                      {/* Background track circle */}
                      <circle
                        cx="50"
                        cy="50"
                        r="38"
                        fill="none"
                        stroke="var(--line)"
                        strokeWidth="12"
                      />
                      {/* Dynamic Segments */}
                      {(() => {
                        let offsetAccumulator = 0;
                        return topDataClasses.map((item, index) => {
                          const percentage = item.count / totalDataClassCount;
                          const dashLength = percentage * circumference;
                          const currentOffset = -offsetAccumulator;
                          offsetAccumulator += dashLength;
                          const color = donutColors[index % donutColors.length];

                          return (
                            <circle
                              key={item.name}
                              cx="50"
                              cy="50"
                              r="38"
                              fill="none"
                              stroke={color}
                              strokeWidth="12"
                              strokeDasharray={`${dashLength} ${circumference - dashLength}`}
                              strokeDashoffset={currentOffset}
                            />
                          );
                        });
                      })()}
                    </svg>
                    {/* Donut Center Text */}
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                      <span className="text-lg font-extrabold text-[var(--text)] font-mono leading-none">
                        {totalDataClassCount}
                      </span>
                      <span className="text-[9px] text-[var(--muted-soft)] font-medium mt-0.5">
                        Exposures
                      </span>
                    </div>
                  </div>
                </div>

                {/* Progress Bars Breakdown */}
                <div className="sm:col-span-7 space-y-2.5 text-xs">
                  {topDataClasses.map((item, index) => {
                    const percentage = Math.round((item.count / totalDataClassCount) * 100);
                    const color = donutColors[index % donutColors.length];

                    return (
                      <div key={item.name}>
                        <div className="flex items-center justify-between text-[var(--text)] font-medium mb-1 text-[11px]">
                          <span className="flex items-center space-x-1.5 truncate max-w-[140px]">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: color }}
                            />
                            <span className="truncate">{item.name}</span>
                          </span>
                          <span className="font-mono text-[var(--muted)]">
                            <strong className="text-[var(--text)]">{item.count}</strong> ({percentage}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-[var(--panel-soft)] border border-[var(--line)] rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${percentage}%`, backgroundColor: color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-[var(--muted)]">
                <ShieldCheck className="w-8 h-8 text-emerald-400/60 mx-auto mb-2" />
                <p className="font-medium text-[var(--text)]">No compromised data classes detected</p>
                <p className="text-[11px] text-[var(--muted-soft)] mt-0.5 max-w-sm mx-auto">
                  Your monitored targets have no detected data breach exposures.
                </p>
              </div>
            )}
          </div>

          <div className="mt-3 pt-2.5 border-t border-[var(--line)] flex items-center justify-between text-[11px] text-[var(--muted)]">
            <span>Aggregated risk categorization</span>
            <span className="font-mono text-[10px]">
              {topDataClasses.length} top categories
            </span>
          </div>
        </div>
      </div>

      {/* ─── 5. MONITORING STATUS BANNER ───────────────────────────────────── */}
      <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-[var(--text)] flex items-center gap-2">
                <span>Monitoring Status</span>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.2 rounded-full border ${
                    activeAssetsCount > 0
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                      : 'bg-zinc-700/30 text-zinc-400 border-zinc-700/50'
                  }`}
                >
                  {activeAssetsCount > 0 ? 'Surveillance Active' : 'Standby'}
                </span>
              </h3>
              <p className="text-[11px] text-[var(--muted)] mt-0.5">
                {activeAssetsCount > 0
                  ? `Monitoring ${activeAssetsCount} active asset(s) with continuous exposure detection.`
                  : 'No active assets configured. Add email addresses or domains to start 24/7 scanning.'}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-3 bg-[var(--panel-soft)] border border-[var(--line)] px-3 py-1.5 rounded-xl text-xs font-medium">
            <span className="flex items-center space-x-2 text-[var(--text)] font-mono">
              <span>{activeAssetsCount} Active Targets</span>
              <span
                className={`w-2 h-2 rounded-full ${
                  activeAssetsCount > 0 ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-500'
                }`}
              />
            </span>
            <span className="text-[var(--muted-soft)]">|</span>
            <button
              type="button"
              onClick={() => navigate('/watchlist')}
              className="text-xs font-semibold text-[var(--primary-2)] hover:underline flex items-center gap-1"
            >
              <span>Manage Watchlist</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* ─── 6. BOTTOM CARDS ROW (2 CARDS) ─────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Card 1: Password Audit Summary */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-4 shadow-sm flex items-center justify-between hover:border-[var(--active-border)] transition-all">
          <div className="flex items-center space-x-3.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--primary)]/10 border border-[var(--primary)]/20 flex items-center justify-center text-[var(--primary-2)] shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-[var(--text)]">
                Password Security Audit
              </h3>
              <p className="text-[11px] text-[var(--muted)] mt-0.5">
                {summary?.passwordChecks && summary.passwordChecks.total > 0
                  ? `${summary.passwordChecks.pwned} of ${summary.passwordChecks.total} audited passwords were exposed in breaches.`
                  : 'Check your passwords safely with k-anonymity SHA-1 hash ranges.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/password-checker')}
            className="px-3.5 py-1.5 text-xs font-semibold text-[var(--text)] bg-[var(--panel-soft)] border border-[var(--line)] hover:border-[var(--active-border)] rounded-xl transition-all shrink-0 ml-3"
          >
            Check Passwords
          </button>
        </div>

        {/* Card 2: Watchlist Exposures & Alerts */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-4 shadow-sm flex items-center justify-between hover:border-[var(--active-border)] transition-all">
          <div className="flex items-center space-x-3.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                unreadAlerts > 0
                  ? 'bg-rose-500/10 border border-rose-500/20 text-rose-400'
                  : 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
              }`}
            >
              <Flame className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-[var(--text)]">
                Threat Surveillance
              </h3>
              <p className="text-[11px] text-[var(--muted)] mt-0.5">
                {unreadAlerts > 0
                  ? `${unreadAlerts} unread exposure alert(s) require remediation.`
                  : exposedTargets > 0
                  ? `${exposedTargets} target(s) exposed across ${totalBreaches} known breaches.`
                  : 'All monitored targets are currently clean with zero exposures.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate(unreadAlerts > 0 ? '/alerts' : '/watchlist')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all shrink-0 ml-3 ${
              unreadAlerts > 0
                ? 'text-rose-400 bg-rose-500/10 border border-rose-500/20 hover:bg-rose-500/20'
                : 'text-[var(--text)] bg-[var(--panel-soft)] border border-[var(--line)] hover:border-[var(--active-border)]'
            }`}
          >
            {unreadAlerts > 0 ? 'Review Alerts' : 'Manage Targets'}
          </button>
        </div>
      </div>
    </div>
  );
};
