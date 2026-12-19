import React, { useState, useEffect, useCallback } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Eye,
  Globe,
  Mail,
  RefreshCw,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ChevronRight,
  ExternalLink,
  Info,
  X,
  Play,
} from 'lucide-react';
import { monitoringService } from '../services/monitoringService';
import { watchlistService } from '../services/watchlistService';
import {
  MonitoringOverviewDto,
  WatchlistItemDto,
  ScanDto,
  ScanState,
  WatchlistType,
} from '@breachradar/shared';

export const MonitoringPage: React.FC = () => {
  const [overview, setOverview] = useState<MonitoringOverviewDto>({
    totalTargets: 0,
    activeTargets: 0,
    clean: 0,
    exposed: 0,
    scanFailed: 0,
    notSupported: 0,
    neverScanned: 0,
    lastScanAt: null,
    activeScans: 0,
    queueStatus: 'online',
  });

  const [targets, setTargets] = useState<WatchlistItemDto[]>([]);
  const [totalTargetsCount, setTotalTargetsCount] = useState(0);
  const [scans, setScans] = useState<ScanDto[]>([]);
  const [filterType, setFilterType] = useState<'all' | 'email' | 'domain' | 'keyword' | 'ip'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(0);

  const pageSize = 10;

  // Load live monitoring data
  const loadMonitoringData = useCallback(async () => {
    try {
      setIsLoading(true);
      const [overviewData, watchlistData, scansData] = await Promise.all([
        monitoringService.getOverview(),
        watchlistService.getWatchlist({
          page: currentPage,
          limit: pageSize,
          type: filterType,
        }),
        monitoringService.getScans({ page: 1, limit: 5 }),
      ]);

      setOverview(overviewData);
      setTargets(watchlistData.items || []);
      setTotalTargetsCount(watchlistData.total || 0);
      setScans(scansData.scans || []);

      if (overviewData.cooldownRemainingSeconds && overviewData.cooldownRemainingSeconds > 0) {
        setCooldownSeconds(overviewData.cooldownRemainingSeconds);
      }
    } catch (err: any) {
      console.error('[Monitoring] Failed to load monitoring data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [currentPage, filterType]);

  useEffect(() => {
    loadMonitoringData();
  }, [loadMonitoringData]);

  // Cooldown countdown timer
  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  // Handle Manual "Scan Now"
  const handleTriggerScan = async () => {
    if (cooldownSeconds > 0 || isScanning) return;
    setIsScanning(true);
    setScanMessage(null);

    try {
      const res = await monitoringService.triggerScan();
      if (res.status === 'queue_unavailable') {
        setScanMessage({
          type: 'warning',
          text: res.message || 'Monitoring queue is temporarily offline. Scanning will resume once reconnected.',
        });
      } else if (res.success) {
        setScanMessage({
          type: 'success',
          text: res.message || 'Watchlist scan initiated successfully and added to queue.',
        });
        if (res.cooldownSeconds) {
          setCooldownSeconds(res.cooldownSeconds);
        }
        // Refresh overview and targets after brief delay
        setTimeout(() => {
          loadMonitoringData();
        }, 1500);
      } else {
        setScanMessage({
          type: 'error',
          text: res.message || 'Failed to trigger scan.',
        });
      }
    } catch (err: any) {
      const message =
        err.response?.data?.message || err.message || 'Failed to trigger scan. Please try again.';
      const errCooldown = err.response?.data?.meta?.cooldownSeconds;
      if (errCooldown) {
        setCooldownSeconds(errCooldown);
      }
      setScanMessage({ type: 'error', text: message });
    } finally {
      setIsScanning(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalTargetsCount / pageSize));

  const formatTimeAgo = (dateStr?: string | null) => {
    if (!dateStr) return 'Never';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return 'Never';
    const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return `${Math.floor(diffSec / 86400)}d ago`;
  };

  const formatCooldown = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  // Render Explicit State Badge for Target
  const renderScanStateBadge = (item: WatchlistItemDto) => {
    switch (item.scanState) {
      case 'clean':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-400">
            <CheckCircle2 className="h-3 w-3" />
            Clean {item.lastCheckedAt ? `• ${formatTimeAgo(item.lastCheckedAt)}` : ''}
          </span>
        );
      case 'exposed':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-bold text-rose-400">
            <AlertTriangle className="h-3 w-3" />
            Exposed • {item.lastResultCount} breach{item.lastResultCount === 1 ? '' : 'es'}
          </span>
        );
      case 'scan_failed':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-bold text-amber-400" title={item.scanError || 'Lookup failed'}>
            <AlertTriangle className="h-3 w-3" />
            Scan Failed
          </span>
        );
      case 'not_supported':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-500/30 bg-zinc-500/10 px-2.5 py-0.5 text-[11px] font-bold text-zinc-400" title={item.scanError || 'Not supported in free tier'}>
            <Info className="h-3 w-3" />
            Not Supported
          </span>
        );
      case 'never_scanned':
      default:
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-500/30 bg-slate-500/10 px-2.5 py-0.5 text-[11px] font-bold text-slate-400">
            <Clock className="h-3 w-3" />
            Never Scanned
          </span>
        );
    }
  };

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto pb-16 px-1 sm:px-2 text-[var(--text)] font-sans">
      {/* ─── QUEUE OFFLINE NOTICE BANNER ─────────────────────────────────── */}
      {overview.queueStatus === 'unavailable' && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-300 shadow-sm">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" />
            <div className="text-xs sm:text-sm font-medium">
              <span className="font-bold">Monitoring Queue Notice:</span> The background queue service is temporarily offline. Existing data remains visible. Background scanning will resume automatically once connection is restored.
            </div>
          </div>
        </div>
      )}

      {/* ─── SCAN ACTION NOTIFICATION BANNER ─────────────────────────────── */}
      {scanMessage && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border p-4 text-xs sm:text-sm font-medium shadow-sm ${
            scanMessage.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : scanMessage.type === 'warning'
              ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {scanMessage.type === 'success' ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-5 w-5 shrink-0" />
            )}
            <span>{scanMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setScanMessage(null)}
            className="p-1 rounded-lg hover:bg-black/20 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ─── SECTION 1: HEADER & LIVE TELEMETRY ACTIONS ──────────────────── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-[var(--line)]">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold text-[var(--text)] tracking-tight">
            Surveillance & Monitoring
          </h1>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Continuous threat surveillance and automated alert telemetry across watched assets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:shrink-0">
          {/* Manual "Scan Now" Button with Cooldown */}
          <button
            type="button"
            disabled={isScanning || cooldownSeconds > 0}
            onClick={handleTriggerScan}
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold shadow-sm transition-all ${
              cooldownSeconds > 0 || isScanning
                ? 'border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] cursor-not-allowed opacity-75'
                : 'bg-gradient-to-r from-[var(--primary)] to-[var(--primary-2)] text-white hover:brightness-110'
            }`}
          >
            {isScanning ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>Scanning...</span>
              </>
            ) : cooldownSeconds > 0 ? (
              <>
                <Clock className="h-4 w-4 text-amber-400" />
                <span>Cooldown ({formatCooldown(cooldownSeconds)})</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                <span>Scan Now</span>
              </>
            )}
          </button>

          {/* Manage Watchlist Link */}
          <NavLink
            to="/watchlist"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-2.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition-colors shadow-sm"
          >
            <span>Manage Watchlist</span>
            <ChevronRight className="h-4 w-4 text-[var(--muted)]" />
          </NavLink>
        </div>
      </div>

      {/* ─── SECTION 2: 5 REAL STATUS KPI CARDS ───────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        {/* Clean Targets */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--muted)]">Clean Targets</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <ShieldCheck className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-emerald-400 font-mono">{overview.clean}</div>
            <div className="text-[10px] text-[var(--muted)] mt-0.5">Zero exposures found</div>
          </div>
        </div>

        {/* Exposed Targets */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--muted)]">Exposed Targets</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/20">
              <ShieldAlert className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-rose-400 font-mono">{overview.exposed}</div>
            <div className="text-[10px] text-[var(--muted)] mt-0.5">Found in active breaches</div>
          </div>
        </div>

        {/* Scan Failed Targets */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--muted)]">Scan Failed</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <AlertTriangle className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-amber-400 font-mono">{overview.scanFailed}</div>
            <div className="text-[10px] text-[var(--muted)] mt-0.5">Never masked as clean</div>
          </div>
        </div>

        {/* Never Scanned */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--muted)]">Never Scanned</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-500/10 text-slate-400 border border-slate-500/20">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-[var(--text)] font-mono">{overview.neverScanned}</div>
            <div className="text-[10px] text-[var(--muted)] mt-0.5">Pending first background run</div>
          </div>
        </div>

        {/* Not Supported */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--muted)]">Not Supported</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-500/10 text-zinc-400 border border-zinc-500/20">
              <Info className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-zinc-400 font-mono">{overview.notSupported}</div>
            <div className="text-[10px] text-[var(--muted)] mt-0.5">Requires HIBP enterprise key</div>
          </div>
        </div>
      </div>

      {/* ─── SECTION 3: TARGETS TABLE & RECENT SCANS ─────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left Column: Monitored Assets Table (8 cols) */}
        <div className="lg:col-span-8 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--line)]">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[var(--text)]">Monitored Assets</h2>
                <p className="text-xs text-[var(--muted)]">Live status telemetry for all watchlist items</p>
              </div>
              <span className="text-xs font-mono text-[var(--muted-soft)]">
                {totalTargetsCount} target{totalTargetsCount === 1 ? '' : 's'} registered
              </span>
            </div>

            {/* Filter Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto py-3 no-scrollbar border-b border-[var(--line)]">
              {[
                { id: 'all', label: 'All' },
                { id: 'email', label: 'Email' },
                { id: 'domain', label: 'Domain' },
                { id: 'keyword', label: 'Keyword' },
                { id: 'ip', label: 'IP' },
              ].map((tab) => {
                const isActive = filterType === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setFilterType(tab.id as any);
                      setCurrentPage(1);
                    }}
                    className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      isActive
                        ? 'bg-[var(--primary)] text-white shadow-sm'
                        : 'bg-[var(--panel-soft)] text-[var(--muted)] border border-[var(--line)] hover:text-[var(--text)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Target List */}
            {isLoading ? (
              <div className="py-12 text-center text-xs text-[var(--muted)]">
                <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-[var(--primary-2)]" />
                Loading monitored assets...
              </div>
            ) : targets.length === 0 ? (
              <div className="py-12 text-center">
                <Shield className="h-8 w-8 text-[var(--muted-soft)] mx-auto mb-2" />
                <div className="text-sm font-bold text-[var(--text)]">No Monitored Targets Found</div>
                <p className="text-xs text-[var(--muted)] mt-1 max-w-sm mx-auto">
                  Add email addresses to your watchlist to enable 24-hour background breach surveillance.
                </p>
                <NavLink
                  to="/watchlist"
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary-2)] hover:underline"
                >
                  Go to Watchlist &rarr;
                </NavLink>
              </div>
            ) : (
              <div className="divide-y divide-[var(--line)] mt-1">
                {targets.map((item) => (
                  <div
                    key={item.id}
                    className="py-3 px-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-[var(--panel-soft)]/40 rounded-xl transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--primary-2)] shrink-0">
                        {item.type === 'email' ? (
                          <Mail className="h-4 w-4" />
                        ) : item.type === 'domain' ? (
                          <Globe className="h-4 w-4" />
                        ) : (
                          <Server className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-xs text-[var(--text)] truncate">
                          {item.value}
                        </div>
                        <div className="text-[10px] text-[var(--muted)] flex items-center gap-2 mt-0.5">
                          <span className="capitalize">{item.type}</span>
                          <span>•</span>
                          <span>Checked: {formatTimeAgo(item.lastCheckedAt)}</span>
                          {item.scanError && (
                            <>
                              <span>•</span>
                              <span className="text-amber-400 font-medium truncate max-w-[200px]" title={item.scanError}>
                                {item.scanError}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-center">
                      {renderScanStateBadge(item)}

                      {item.scanState === 'scan_failed' && (
                        <button
                          type="button"
                          onClick={handleTriggerScan}
                          disabled={cooldownSeconds > 0 || isScanning}
                          className="px-2 py-1 text-[10px] font-bold rounded-lg border border-amber-500/30 text-amber-400 hover:bg-amber-500/10 transition-colors"
                        >
                          Retry
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 border-t border-[var(--line)] mt-4 text-xs text-[var(--muted)]">
              <div>
                Page {currentPage} of {totalPages} ({totalTargetsCount} targets)
              </div>
              <div className="flex items-center gap-1.5 font-mono">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="h-7 w-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-40 transition-colors flex items-center justify-center"
                >
                  &lt;
                </button>
                <span className="px-2 text-xs font-bold text-[var(--text)]">{currentPage}</span>
                <button
                  type="button"
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="h-7 w-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-40 transition-colors flex items-center justify-center"
                >
                  &gt;
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Scan History & Cadence (4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Surveillance Cadence Card */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5 shadow-sm">
            <h3 className="text-sm font-bold text-[var(--text)] pb-2 border-b border-[var(--line)] mb-3 flex items-center justify-between">
              <span>Surveillance Cadence</span>
              <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20 font-mono">
                24h Cadence
              </span>
            </h3>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted)]">Scan Cadence</span>
                <span className="font-semibold text-[var(--text)]">Once daily per target</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted)]">Last Surveillance</span>
                <span className="font-semibold text-[var(--text)] font-mono">
                  {formatTimeAgo(overview.lastScanAt)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted)]">Active Scans</span>
                <span className="font-semibold text-[var(--text)] font-mono">
                  {overview.activeScans}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted)]">Queue Telemetry</span>
                <span
                  className={`font-semibold font-mono ${
                    overview.queueStatus === 'online' ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {overview.queueStatus === 'online' ? 'Connected' : 'Offline'}
                </span>
              </div>
            </div>
          </div>

          {/* Recent Scans History Card */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5 shadow-sm">
            <h3 className="text-sm font-bold text-[var(--text)] pb-2 border-b border-[var(--line)] mb-3">
              Recent Scan Activity
            </h3>

            {scans.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--muted)]">
                No recent scans recorded. Click "Scan Now" to run your first check.
              </div>
            ) : (
              <div className="space-y-2.5">
                {scans.map((scan) => (
                  <div
                    key={scan.id}
                    className="p-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[var(--text)] flex items-center gap-1.5">
                        <span className="capitalize">{scan.trigger} Scan</span>
                        <span
                          className={`rounded px-1.5 py-0.2 text-[9px] font-bold ${
                            scan.status === 'completed'
                              ? 'bg-emerald-500/10 text-emerald-400'
                              : scan.status === 'failed'
                              ? 'bg-rose-500/10 text-rose-400'
                              : scan.status === 'running'
                              ? 'bg-blue-500/10 text-blue-400'
                              : 'bg-zinc-500/10 text-zinc-400'
                          }`}
                        >
                          {scan.status}
                        </span>
                      </div>
                      <div className="text-[10px] text-[var(--muted)] mt-0.5 font-mono">
                        {formatTimeAgo(scan.startedAt)} • {scan.itemsScanned} target(s)
                      </div>
                    </div>

                    <div className="text-right">
                      <div
                        className={`font-mono font-bold text-xs ${
                          scan.newFindings > 0 ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        +{scan.newFindings} alerts
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
