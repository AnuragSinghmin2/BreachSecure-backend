import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Bell,
  CheckCircle2,
  Check,
  Eye,
  AlertTriangle,
  Info,
  Search,
  Filter,
  RefreshCw,
  Mail,
  ShieldAlert,
  ShieldCheck,
  ChevronRight,
  ExternalLink,
  Layers,
  Sparkles,
} from 'lucide-react';
import { alertService } from '../services/alertService';
import {
  AlertDto,
  AlertSeverityLevel,
  AlertStatusState,
  AlertsQueryFilter,
} from '@breachradar/shared';

export const AlertsPage: React.FC = () => {
  const [alerts, setAlerts] = useState<AlertDto[]>([]);
  const [totalAlerts, setTotalAlerts] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [activeTab, setActiveTab] = useState<'all' | 'new' | 'read' | 'resolved'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSeverity, setSelectedSeverity] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage] = useState(10);
  const [isLoading, setIsLoading] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [bulkLoading, setBulkLoading] = useState(false);

  // Fetch alerts from backend
  const loadAlerts = useCallback(async () => {
    try {
      setIsLoading(true);
      const filter: AlertsQueryFilter = {
        page: currentPage,
        limit: rowsPerPage,
        status: activeTab === 'all' ? undefined : (activeTab as AlertStatusState),
        severity: selectedSeverity === 'all' ? undefined : (selectedSeverity as AlertSeverityLevel),
        search: searchQuery.trim() || undefined,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      };

      const res = await alertService.getAlerts(filter);
      setAlerts(res.alerts || []);
      setTotalAlerts(res.total || 0);
      setUnreadCount(res.unreadCount || 0);
    } catch (err) {
      console.error('[Alerts] Failed to load alerts:', err);
    } finally {
      setIsLoading(false);
    }
  }, [activeTab, selectedSeverity, searchQuery, currentPage, rowsPerPage]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  // Handle Mark Single Alert as Read or Resolved
  const handleUpdateStatus = async (alertId: string, status: AlertStatusState) => {
    try {
      setActionLoadingId(alertId);
      await alertService.updateAlertStatus(alertId, status);
      // Update local state smoothly
      setAlerts((prev) =>
        prev.map((a) => (a.id === alertId ? { ...a, status } : a))
      );
      if (status === 'read' || status === 'resolved') {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
    } catch (err) {
      console.error('[Alerts] Failed to update alert status:', err);
    } finally {
      setActionLoadingId(null);
    }
  };

  // Handle Bulk Mark All as Read
  const handleMarkAllRead = async () => {
    try {
      setBulkLoading(true);
      await alertService.bulkMarkRead(undefined, true);
      setAlerts((prev) =>
        prev.map((a) => (a.status === 'new' ? { ...a, status: 'read' } : a))
      );
      setUnreadCount(0);
    } catch (err) {
      console.error('[Alerts] Failed to mark all as read:', err);
    } finally {
      setBulkLoading(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalAlerts / rowsPerPage));

  // Compute live severity distribution across loaded alerts
  const severityCounts = useMemo(() => {
    const counts = { Critical: 0, High: 0, Medium: 0, Low: 0 };
    alerts.forEach((a) => {
      if (counts[a.severity] !== undefined) {
        counts[a.severity] += 1;
      }
    });
    return counts;
  }, [alerts]);

  const formatDate = (dateStr: string) => {
    if (!dateStr) return 'Recently';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 pb-16 px-1 sm:px-2 text-[var(--text)] font-sans">
      {/* ─── 1. TOP HEADER SECTION ────────────────────────────────────────── */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] text-amber-400 shadow-sm relative">
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[9px] font-black text-white ring-2 ring-[var(--panel)]">
                  {unreadCount}
                </span>
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text)]">
                  Threat Alerts &amp; Notifications
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live Monitored
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Real-time security telemetry and credential exposure notifications for watched assets.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {unreadCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-400 shadow-sm">
                <span>{unreadCount} Unread</span>
              </span>
            )}

            <button
              type="button"
              disabled={bulkLoading || unreadCount === 0}
              onClick={handleMarkAllRead}
              className={`inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] px-3.5 py-1.5 text-xs font-semibold shadow-sm transition ${
                unreadCount === 0
                  ? 'bg-[var(--panel-soft)] text-[var(--muted)] opacity-50 cursor-not-allowed'
                  : 'bg-[var(--panel-soft)] text-[var(--text)] hover:border-[var(--active-border)]'
              }`}
            >
              {bulkLoading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              <span>Mark All as Read</span>
            </button>
          </div>
        </div>
      </div>

      {/* ─── 2. REAL TOP KPI METRICS STRIP ─────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        {/* Total Alerts */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] text-purple-400">
              <Bell className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--muted)]">Total Alerts</div>
              <div className="text-2xl font-black text-[var(--text)] font-mono">{totalAlerts}</div>
            </div>
          </div>
        </div>

        {/* Critical Alerts */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-400">
              <ShieldAlert className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--muted)]">Critical Risk</div>
              <div className="text-2xl font-black text-rose-400 font-mono">{severityCounts.Critical}</div>
            </div>
          </div>
        </div>

        {/* High Alerts */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-orange-500/20 bg-orange-500/10 text-orange-400">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--muted)]">High Risk</div>
              <div className="text-2xl font-black text-orange-400 font-mono">{severityCounts.High}</div>
            </div>
          </div>
        </div>

        {/* Medium Alerts */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/20 bg-amber-500/10 text-amber-400">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--muted)]">Medium Risk</div>
              <div className="text-2xl font-black text-amber-400 font-mono">{severityCounts.Medium}</div>
            </div>
          </div>
        </div>

        {/* Low Alerts */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-500/20 bg-blue-500/10 text-blue-400">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--muted)]">Low Risk</div>
              <div className="text-2xl font-black text-blue-400 font-mono">{severityCounts.Low}</div>
            </div>
          </div>
        </div>
      </div>

      {/* ─── 3. FILTER TABS & SEARCH CONTROLS ─────────────────────────────── */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Status Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            {[
              { id: 'all', label: 'All Alerts' },
              { id: 'new', label: 'Unread' },
              { id: 'read', label: 'Read' },
              { id: 'resolved', label: 'Resolved' },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id as any);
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

          {/* Severity & Search Filters */}
          <div className="flex items-center gap-2">
            <select
              value={selectedSeverity}
              onChange={(e) => {
                setSelectedSeverity(e.target.value);
                setCurrentPage(1);
              }}
              className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] focus:outline-none focus:border-[var(--active-border)]"
            >
              <option value="all">All Severities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>

            <div className="relative min-w-[160px] sm:min-w-[220px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--muted)]" />
              <input
                type="text"
                placeholder="Search by breach name..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--text)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--active-border)]"
              />
            </div>
          </div>
        </div>
      </div>

      {/* ─── 4. ALERTS LIST & EMPTY STATES ─────────────────────────────────── */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5 shadow-sm">
        {isLoading ? (
          <div className="py-16 text-center text-xs text-[var(--muted)]">
            <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-[var(--primary-2)]" />
            Loading security alerts...
          </div>
        ) : alerts.length === 0 ? (
          <div className="py-16 text-center">
            <ShieldCheck className="h-10 w-10 text-emerald-400 mx-auto mb-3" />
            <h3 className="text-base font-bold text-[var(--text)]">No Alerts Found</h3>
            <p className="text-xs text-[var(--muted)] mt-1 max-w-sm mx-auto">
              No exposure alerts match your current filter. Your monitored assets have no pending exposures.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {alerts.map((alert) => (
              <div
                key={alert.id}
                className={`p-4 rounded-xl border transition-all ${
                  alert.status === 'new'
                    ? 'border-amber-500/30 bg-amber-500/5 shadow-sm'
                    : 'border-[var(--line)] bg-[var(--panel-soft)]/50'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                        alert.severity === 'Critical'
                          ? 'border-rose-500/30 bg-rose-500/10 text-rose-400'
                          : alert.severity === 'High'
                          ? 'border-orange-500/30 bg-orange-500/10 text-orange-400'
                          : alert.severity === 'Medium'
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                          : 'border-blue-500/30 bg-blue-500/10 text-blue-400'
                      }`}
                    >
                      <ShieldAlert className="h-4 w-4" />
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-[var(--text)]">
                          {alert.breachName}
                        </span>

                        {/* Severity Badge */}
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                            alert.severity === 'Critical'
                              ? 'border-rose-500/30 bg-rose-500/10 text-rose-400'
                              : alert.severity === 'High'
                              ? 'border-orange-500/30 bg-orange-500/10 text-orange-400'
                              : alert.severity === 'Medium'
                              ? 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                              : 'border-blue-500/30 bg-blue-500/10 text-blue-400'
                          }`}
                        >
                          {alert.severity}
                        </span>

                        {/* Status Badge */}
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold capitalize ${
                            alert.status === 'new'
                              ? 'bg-amber-500/20 text-amber-300 font-extrabold animate-pulse'
                              : alert.status === 'resolved'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-zinc-500/15 text-zinc-400'
                          }`}
                        >
                          {alert.status === 'new' ? 'Unread' : alert.status}
                        </span>
                      </div>

                      <div className="text-xs text-[var(--muted)] mt-1 flex flex-wrap items-center gap-2">
                        <span>Target: <strong className="text-[var(--text)] font-mono">{alert.watchlistItem?.maskedValue || alert.watchlistItem?.value}</strong></span>
                        <span>•</span>
                        <span>Detected: {formatDate(alert.createdAt)}</span>
                        {alert.breachDetails?.recordsCount ? (
                          <>
                            <span>•</span>
                            <span>{alert.breachDetails.recordsCount.toLocaleString()} records</span>
                          </>
                        ) : null}
                      </div>

                      {alert.breachDetails?.description && (
                        <p
                          className="mt-2 text-xs text-[var(--muted)] line-clamp-2 max-w-3xl"
                          dangerouslySetInnerHTML={{
                            __html: alert.breachDetails.description.replace(/<[^>]*>?/gm, ''),
                          }}
                        />
                      )}

                      {alert.breachDetails?.dataClasses && alert.breachDetails.dataClasses.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {alert.breachDetails.dataClasses.slice(0, 8).map((dc) => (
                            <span
                              key={dc}
                              className="rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 py-0.5 text-[10px] font-mono text-[var(--muted-soft)]"
                            >
                              {dc}
                            </span>
                          ))}
                          {alert.breachDetails.dataClasses.length > 8 && (
                            <span className="text-[10px] text-[var(--muted)] self-center">
                              +{alert.breachDetails.dataClasses.length - 8} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    {alert.status === 'new' && (
                      <button
                        type="button"
                        disabled={actionLoadingId === alert.id}
                        onClick={() => handleUpdateStatus(alert.id, 'read')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition"
                      >
                        <Check className="h-3 w-3" />
                        <span>Mark Read</span>
                      </button>
                    )}

                    {alert.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={actionLoadingId === alert.id}
                        onClick={() => handleUpdateStatus(alert.id, 'resolved')}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/20 transition"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Resolve</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-4 border-t border-[var(--line)] mt-4 text-xs text-[var(--muted)]">
            <div>
              Page {currentPage} of {totalPages} ({totalAlerts} alerts)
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
    </div>
  );
};
