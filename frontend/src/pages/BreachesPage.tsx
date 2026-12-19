import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownUp,
  BarChart3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  Download,
  ExternalLink,
  Eye,
  Filter,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BREACH_SOURCE_ATTRIBUTIONS,
  BreachCatalogSource,
  BreachItem,
  BreachSourceRecord,
  BreachStats,
  CatalogSyncStatusDto,
  stripHtmlToPlainText,
} from '@breachradar/shared';
import { breachService } from '../services/breachService';

function formatRecordCount(num: number | null | undefined): string {
  if (num === null || num === undefined) return 'Not reported';
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(0)}K`;
  return num.toLocaleString();
}

function formatDateDisplay(value: string | null | undefined): string {
  if (!value) return 'Not reported';
  return value.length >= 10 ? value.slice(0, 10) : value;
}

function formatTimestampDisplay(value: string | null | undefined): string {
  if (!value) return 'Not synced yet';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Not reported';
  return d.toLocaleString();
}

function getSourceDisplayLabel(source: BreachCatalogSource): string {
  return BREACH_SOURCE_ATTRIBUTIONS[source]?.label || source;
}

function getSourceDisplayUrl(source: BreachCatalogSource): string {
  return BREACH_SOURCE_ATTRIBUTIONS[source]?.url || 'https://haveibeenpwned.com';
}

function hasRecordCountConflict(sources?: BreachSourceRecord[]): boolean {
  if (!sources || sources.length < 2) return false;
  const distinct = new Set(
    sources
      .map((s) => s.recordsCount)
      .filter((v): v is number => typeof v === 'number' && !Number.isNaN(v))
  );
  return distinct.size > 1;
}

export const BreachesPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  // Read initial filter state from shareable URL query params
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('search') || '');
  const [sourceFilter, setSourceFilter] = useState<'All' | BreachCatalogSource>(() => {
    const s = searchParams.get('source');
    return s === 'xposedornot' || s === 'haveibeenpwned' ? s : 'All';
  });
  const [severityFilter, setSeverityFilter] = useState(() => searchParams.get('severity') || 'All');
  const [industryFilter, setIndustryFilter] = useState(() => searchParams.get('industry') || 'All');
  const [dataClassFilter, setDataClassFilter] = useState(() => searchParams.get('dataClass') || '');
  const [yearFrom, setYearFrom] = useState(() => searchParams.get('yearFrom') || '');
  const [yearTo, setYearTo] = useState(() => searchParams.get('yearTo') || '');
  const [minRecords, setMinRecords] = useState(() => searchParams.get('minRecords') || '');
  const [maxRecords, setMaxRecords] = useState(() => searchParams.get('maxRecords') || '');
  const [verifiedFilter, setVerifiedFilter] = useState<'all' | 'verified' | 'unverified'>(() => {
    const v = searchParams.get('verified');
    return v === 'verified' || v === 'unverified' ? v : 'all';
  });
  const [sensitiveFilter, setSensitiveFilter] = useState<'all' | 'sensitive' | 'standard'>(() => {
    const s = searchParams.get('sensitive');
    return s === 'sensitive' || s === 'standard' ? s : 'all';
  });
  const [includeNoiseInStats, setIncludeNoiseInStats] = useState(
    () => searchParams.get('includeNoise') === 'true'
  );
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  const [sortBy, setSortBy] = useState<'date' | 'records' | 'name'>(() => {
    const sb = searchParams.get('sortBy');
    return sb === 'records' || sb === 'name' ? sb : 'date';
  });
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>(() =>
    searchParams.get('sortOrder') === 'asc' ? 'asc' : 'desc'
  );
  const [page, setPage] = useState(() => Math.max(1, Number(searchParams.get('page')) || 1));
  const [pageSize, setPageSize] = useState(() => {
    const l = Number(searchParams.get('limit')) || 10;
    return [5, 10, 20, 50].includes(l) ? l : 10;
  });

  // Details view modal state
  const [selectedBreach, setSelectedBreach] = useState<BreachItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Breaches list state
  const [isLoading, setIsLoading] = useState(true);
  const [breachesError, setBreachesError] = useState<string | null>(null);
  const [breaches, setBreaches] = useState<BreachItem[]>([]);
  const [totalBreaches, setTotalBreaches] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Stats state (with explicit loading & error state — never swallowed silently)
  const [stats, setStats] = useState<BreachStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  // Sync status state (read-only from DB)
  const [syncStatus, setSyncStatus] = useState<CatalogSyncStatusDto | null>(null);
  const [syncLoading, setSyncLoading] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Keep URL search params synchronized for shareable views
  useEffect(() => {
    const next = new URLSearchParams();
    if (searchQuery.trim()) next.set('search', searchQuery.trim());
    if (sourceFilter !== 'All') next.set('source', sourceFilter);
    if (severityFilter !== 'All') next.set('severity', severityFilter);
    if (industryFilter !== 'All') next.set('industry', industryFilter);
    if (dataClassFilter.trim()) next.set('dataClass', dataClassFilter.trim());
    if (yearFrom.trim()) next.set('yearFrom', yearFrom.trim());
    if (yearTo.trim()) next.set('yearTo', yearTo.trim());
    if (minRecords.trim()) next.set('minRecords', minRecords.trim());
    if (maxRecords.trim()) next.set('maxRecords', maxRecords.trim());
    if (verifiedFilter !== 'all') next.set('verified', verifiedFilter);
    if (sensitiveFilter !== 'all') next.set('sensitive', sensitiveFilter);
    if (includeNoiseInStats) next.set('includeNoise', 'true');
    if (sortBy !== 'date') next.set('sortBy', sortBy);
    if (sortOrder !== 'desc') next.set('sortOrder', sortOrder);
    if (page > 1) next.set('page', String(page));
    if (pageSize !== 10) next.set('limit', String(pageSize));
    if (selectedBreach?.id) next.set('breach', selectedBreach.id);
    setSearchParams(next, { replace: true });
  }, [
    searchQuery,
    sourceFilter,
    severityFilter,
    industryFilter,
    dataClassFilter,
    yearFrom,
    yearTo,
    minRecords,
    maxRecords,
    verifiedFilter,
    sensitiveFilter,
    includeNoiseInStats,
    sortBy,
    sortOrder,
    page,
    pageSize,
    selectedBreach?.id,
    setSearchParams,
  ]);

  const fetchStats = useCallback(async () => {
    setStatsLoading(true);
    setStatsError(null);
    try {
      const s = await breachService.getBreachStats({
        includeNoise: includeNoiseInStats,
      });
      setStats(s);
    } catch (err: any) {
      setStatsError(err?.message || 'Failed to load catalog statistics.');
    } finally {
      setStatsLoading(false);
    }
  }, [includeNoiseInStats]);

  const fetchSyncStatus = useCallback(async () => {
    setSyncLoading(true);
    setSyncError(null);
    try {
      const st = await breachService.getSyncStatus();
      setSyncStatus(st);
    } catch (err: any) {
      setSyncError(err?.message || 'Failed to load catalog sync status.');
    } finally {
      setSyncLoading(false);
    }
  }, []);

  const fetchBreaches = useCallback(async () => {
    setIsLoading(true);
    setBreachesError(null);
    try {
      const parsedMin = minRecords.trim() ? Number(minRecords.trim()) : undefined;
      const parsedMax = maxRecords.trim() ? Number(maxRecords.trim()) : undefined;

      const res = await breachService.getBreaches({
        search: searchQuery.trim() || undefined,
        source: sourceFilter !== 'All' ? sourceFilter : undefined,
        severity: severityFilter !== 'All' ? severityFilter : undefined,
        industry: industryFilter !== 'All' ? industryFilter : undefined,
        dataClass: dataClassFilter.trim() || undefined,
        yearFrom: /^\d{4}$/.test(yearFrom.trim()) ? yearFrom.trim() : undefined,
        yearTo: /^\d{4}$/.test(yearTo.trim()) ? yearTo.trim() : undefined,
        minRecords:
          parsedMin !== undefined && Number.isFinite(parsedMin) ? parsedMin : undefined,
        maxRecords:
          parsedMax !== undefined && Number.isFinite(parsedMax) ? parsedMax : undefined,
        verified: verifiedFilter !== 'all' ? verifiedFilter : undefined,
        sensitive: sensitiveFilter !== 'all' ? sensitiveFilter : undefined,
        includeFabricated: includeNoiseInStats ? true : undefined,
        includeSpamList: includeNoiseInStats ? true : undefined,
        sortBy,
        sortOrder,
        page,
        limit: pageSize,
      });

      setBreaches(res.breaches);
      setTotalBreaches(res.total);
      setTotalPages(res.totalPages);
    } catch (err: any) {
      setBreachesError(err?.message || 'Failed to load breach catalog.');
    } finally {
      setIsLoading(false);
    }
  }, [
    searchQuery,
    sourceFilter,
    severityFilter,
    industryFilter,
    dataClassFilter,
    yearFrom,
    yearTo,
    minRecords,
    maxRecords,
    verifiedFilter,
    sensitiveFilter,
    includeNoiseInStats,
    sortBy,
    sortOrder,
    page,
    pageSize,
  ]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    fetchSyncStatus();
  }, [fetchSyncStatus]);

  useEffect(() => {
    fetchBreaches();
  }, [fetchBreaches]);

  // Open deep-linked breach detail if ?breach=<idOrName> is present on initial load
  useEffect(() => {
    const initialBreachId = searchParams.get('breach');
    if (initialBreachId && !selectedBreach) {
      setDetailLoading(true);
      setDetailError(null);
      breachService
        .getBreachByName(initialBreachId)
        .then((b) => setSelectedBreach(b))
        .catch((err: any) =>
          setDetailError(err?.message || 'Could not load requested breach details.')
        )
        .finally(() => setDetailLoading(false));
    }
    // Run once on initial mount for deep link
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard Escape handler to close breach details modal
  useEffect(() => {
    if (!selectedBreach) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedBreach(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedBreach]);

  const openBreachDetails = async (item: BreachItem) => {
    setSelectedBreach(item);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const fresh = await breachService.getBreachByName(item.id || item.name);
      setSelectedBreach(fresh);
    } catch (err: any) {
      setDetailError(err?.message || 'Failed to refresh full breach details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setSourceFilter('All');
    setSeverityFilter('All');
    setIndustryFilter('All');
    setDataClassFilter('');
    setYearFrom('');
    setYearTo('');
    setMinRecords('');
    setMaxRecords('');
    setVerifiedFilter('all');
    setSensitiveFilter('all');
    setSortBy('date');
    setSortOrder('desc');
    setPage(1);
  };

  const exportCsv = () => {
    const header = [
      'Breach Name',
      'Domain',
      'Records Count',
      'Per-Source Breakdown',
      'Data Classes',
      'Breach Date',
      'Industry',
      'Severity',
      'Verified',
      'Sensitive',
      'Sources',
    ];
    const lines = breaches.map((r) => {
      const sourceBreakdown = (r.sources || [])
        .map(
          (s) =>
            `${getSourceDisplayLabel(s.source)}: ${
              s.recordsCount !== null && s.recordsCount !== undefined
                ? s.recordsCount
                : 'Not reported'
            }`
        )
        .join(' | ');
      const sourcesList = (r.sources || []).map((s) => getSourceDisplayLabel(s.source)).join('; ');

      return [
        r.name,
        r.domain || 'Not reported',
        r.recordsCount !== null && r.recordsCount !== undefined ? r.recordsCount : 'Not reported',
        sourceBreakdown || 'Not reported',
        r.dataClasses.length > 0 ? r.dataClasses.join('; ') : 'Not reported',
        r.breachedDate || 'Not reported',
        r.industry || 'Not reported',
        r.severity,
        r.isVerified ? 'Verified' : 'Unverified',
        r.isSensitive ? 'Sensitive' : 'Standard',
        sourcesList || 'Not reported',
      ]
        .map((cell) => {
          const s = String(cell);
          const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
          return `"${safe.replace(/"/g, '""')}"`;
        })
        .join(',');
    });

    const footerLines = [
      '',
      `"Attribution: Source: Have I Been Pwned (https://haveibeenpwned.com, CC BY 4.0) & Source: XposedOrNot (https://xposedornot.com)"`,
    ];

    const blob = new Blob([[header.join(','), ...lines, ...footerLines].join('\n')], {
      type: 'text/csv',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `data_breaches_export_${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const lastSyncedTimestamp =
    syncStatus?.lastSuccessAt || stats?.lastSyncedAt || breaches[0]?.sources?.[0]?.lastSyncedAt || null;

  const activeDataClassesChart = useMemo(() => stats?.topDataClasses || [], [stats]);
  const activeIndustriesChart = useMemo(() => stats?.topIndustries || [], [stats]);
  const activeTimelineChart = useMemo(() => stats?.breachesByYear || [], [stats]);

  const renderSourceStatusChip = (
    label: string,
    state: CatalogSyncStatusDto['sources']['haveibeenpwned'] | undefined
  ) => {
    const status = state?.status || 'never_synced';
    const badgeClass =
      status === 'succeeded'
        ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
        : status === 'failed'
        ? 'border-rose-500/25 bg-rose-500/10 text-rose-400'
        : status === 'not_configured' || status === 'partial'
        ? 'border-amber-500/25 bg-amber-500/10 text-amber-300'
        : 'border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)]';

    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[var(--text)]">{label}</span>
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-mono font-bold uppercase ${badgeClass}`}>
            {status.replace('_', ' ')}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--muted)]">
          <span>Ingested: {(state?.ingestedCount || 0).toLocaleString()}</span>
          {typeof state?.retiredExcludedCount === 'number' && state.retiredExcludedCount > 0 && (
            <span>Retired excluded: {state.retiredExcludedCount}</span>
          )}
          <span>Last ok: {formatTimestampDisplay(state?.lastSuccessAt)}</span>
          {state?.lastError && (
            <span className="text-rose-400 font-medium" title={state.lastError}>
              Error: {state.lastError}
            </span>
          )}
        </div>
      </div>
    );
  };

  const renderFlagsAndSourcesBadges = (row: BreachItem) => (
    <div className="flex flex-wrap items-center gap-1 mt-1">
      {row.isVerified ? (
        <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
          Verified
        </span>
      ) : (
        <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)]">
          Unverified
        </span>
      )}
      {row.isSensitive && (
        <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold border border-amber-500/30 bg-amber-500/10 text-amber-300">
          Sensitive
        </span>
      )}
      {row.isFabricated && (
        <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold border border-rose-500/30 bg-rose-500/10 text-rose-400">
          Fabricated
        </span>
      )}
      {row.isSpamList && (
        <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold border border-purple-500/30 bg-purple-500/10 text-purple-300">
          Spam List
        </span>
      )}
      {(row.sources || []).map((s) => (
        <a
          key={`${row.id}-${s.source}`}
          href={getSourceDisplayUrl(s.source)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-mono border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--primary-2)] hover:underline"
          title={`Source: ${getSourceDisplayLabel(s.source)}`}
        >
          {s.source === 'haveibeenpwned' ? 'HIBP' : 'XON'}
          <ExternalLink className="h-2.5 w-2.5" />
        </a>
      ))}
    </div>
  );

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 pb-16 px-2 sm:px-3 text-[var(--text)] font-sans">
      {/* ─── 1. TOP HEADER & MANDATORY SOURCE ATTRIBUTION ─────────────────── */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--primary-2)] shadow-sm">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text)]">
                Data Breaches Index
              </h1>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Merged catalog of disclosed data breaches curated strictly from reported public intelligence fields.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-medium text-[var(--text)]">
              <Clock className="h-3.5 w-3.5 text-[var(--primary-2)]" />
              <span>
                Last synced: {syncLoading && !lastSyncedTimestamp ? 'Checking...' : formatTimestampDisplay(lastSyncedTimestamp)}
              </span>
            </span>

            <button
              type="button"
              onClick={exportCsv}
              disabled={breaches.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition-colors shadow-sm disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Mandatory CC BY 4.0 & Dual Source Attribution Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--line)] text-xs text-[var(--muted)]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              <a
                href="https://haveibeenpwned.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--primary-2)] hover:underline font-semibold inline-flex items-center gap-1"
              >
                Source: Have I Been Pwned <ExternalLink className="h-3 w-3" />
              </a>{' '}
              <span className="text-[11px]">(CC BY 4.0)</span>
            </span>
            <span>
              <a
                href="https://xposedornot.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--primary-2)] hover:underline font-semibold inline-flex items-center gap-1"
              >
                Source: XposedOrNot <ExternalLink className="h-3 w-3" />
              </a>
            </span>
          </div>
          {stats?.excludedCounts && (stats.excludedCounts.fabricated > 0 || stats.excludedCounts.spamList > 0) && (
            <label className="inline-flex items-center gap-2 cursor-pointer select-none text-[11px]">
              <input
                type="checkbox"
                checked={includeNoiseInStats}
                onChange={(e) => {
                  setIncludeNoiseInStats(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-[var(--line)] bg-[var(--panel-soft)]"
              />
              <span>
                Include Fabricated ({stats.excludedCounts.fabricated}) & Spam Lists ({stats.excludedCounts.spamList}) in stats & charts
              </span>
            </label>
          )}
        </div>
      </div>

      {/* ─── 2. PER-SOURCE SYNC STATUS PANEL ──────────────────────────────── */}
      {syncError ? (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-300 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>Sync status error: {syncError}</span>
          </div>
          <button
            type="button"
            onClick={fetchSyncStatus}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-3 py-1 font-semibold text-rose-200 hover:bg-rose-500/30"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      ) : syncLoading ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="h-11 rounded-xl border border-[var(--line)] bg-[var(--panel)] animate-pulse" />
          <div className="h-11 rounded-xl border border-[var(--line)] bg-[var(--panel)] animate-pulse" />
        </div>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {renderSourceStatusChip('Source: Have I Been Pwned', syncStatus?.sources?.haveibeenpwned)}
          {renderSourceStatusChip('Source: XposedOrNot', syncStatus?.sources?.xposedornot)}
        </div>
      )}

      {/* ─── 3. TOP KPI STAT CARDS (REAL DB VALUES OR SKELETONS) ───────────── */}
      {statsError ? (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-300 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
            <span>Failed to load database catalog statistics: {statsError}</span>
          </div>
          <button
            type="button"
            onClick={fetchStats}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-3 py-1.5 font-semibold text-rose-200 hover:bg-rose-500/30"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      ) : statsLoading ? (
        <div className="grid gap-3.5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 h-28 animate-pulse space-y-3"
              aria-label="Loading metric"
            >
              <div className="h-3 w-24 rounded bg-[var(--panel-soft)]" />
              <div className="h-7 w-28 rounded bg-[var(--panel-soft)]" />
              <div className="h-3 w-20 rounded bg-[var(--panel-soft)]" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-3.5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--muted)]">Total Breaches</span>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-2 text-[var(--primary-2)]">
                <Database className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="mt-3 text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text)] font-mono truncate">
              {(stats?.totalBreaches ?? 0).toLocaleString()}
            </div>
            <div className="mt-2 text-[11px] text-[var(--muted)]">
              HIBP: {(stats?.sourceCounts?.haveibeenpwned ?? 0).toLocaleString()} • XON:{' '}
              {(stats?.sourceCounts?.xposedornot ?? 0).toLocaleString()} • Merged:{' '}
              {(stats?.sourceCounts?.merged ?? 0).toLocaleString()}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--muted)]">Compromised Records</span>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-2 text-rose-400">
                <ShieldAlert className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="mt-3 text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text)] font-mono truncate">
              {(stats?.totalBreaches ?? 0) > 0 ? formatRecordCount(stats?.totalRecords ?? 0) : '0'}
            </div>
            <div className="mt-2 text-[11px] text-[var(--muted)]">
              Exact DB Sum ({(stats?.totalRecords ?? 0).toLocaleString()})
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--muted)]">Unique Data Categories</span>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-2 text-blue-400">
                <Filter className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="mt-3 text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text)] font-mono truncate">
              {(stats?.totalDataClasses ?? 0).toLocaleString()}
            </div>
            <div className="mt-2 text-[11px] text-[var(--muted)]">
              Distinct reported asset classes
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--muted)]">Most Exposed Data Class</span>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-2 text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="mt-3 text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text)] truncate">
              {stats?.topDataClasses?.[0]?.label || 'Not reported'}
            </div>
            <div className="mt-2 text-[11px] text-[var(--muted)]">
              {stats?.topDataClasses?.[0]
                ? `${stats.topDataClasses[0].percentage} of indexed breaches (${stats.topDataClasses[0].count.toLocaleString()})`
                : 'No breach categories indexed yet'}
            </div>
          </div>
        </div>
      )}

      {/* ─── 4. ANALYTICS CHARTS (TIMELINE & TOP INDUSTRIES FROM DB STATS) ─ */}
      {!statsError && (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Breaches Timeline Chart */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[var(--primary-2)]" />
                <h2 className="text-sm font-bold text-[var(--text)]">Breaches Timeline by Year</h2>
              </div>
              <span className="text-[11px] text-[var(--muted)]">Catalog DB</span>
            </div>

            {statsLoading ? (
              <div className="h-52 rounded-xl bg-[var(--panel-soft)] animate-pulse" />
            ) : activeTimelineChart.length === 0 ? (
              <div className="h-52 flex items-center justify-center text-xs text-[var(--muted)] border border-dashed border-[var(--line)] rounded-xl">
                No dated breach records available for timeline chart.
              </div>
            ) : (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={activeTimelineChart} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                    <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid rgba(148,163,184,0.2)',
                        borderRadius: '0.75rem',
                        fontSize: '12px',
                        color: '#e2e8f0',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="count"
                      name="Breaches"
                      stroke="#8b5cf6"
                      fill="#8b5cf6"
                      fillOpacity={0.22}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Top Reported Industries & Asset Types */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[var(--primary-2)]" />
                <h2 className="text-sm font-bold text-[var(--text)]">Top Reported Industries</h2>
              </div>
              <span className="text-[11px] text-[var(--muted)]">Excludes unreported</span>
            </div>

            {statsLoading ? (
              <div className="h-52 rounded-xl bg-[var(--panel-soft)] animate-pulse" />
            ) : activeIndustriesChart.length === 0 ? (
              <div className="h-52 flex items-center justify-center text-xs text-[var(--muted)] border border-dashed border-[var(--line)] rounded-xl">
                No reported industry labels available in indexed records.
              </div>
            ) : (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={activeIndustriesChart}
                    layout="vertical"
                    margin={{ top: 4, right: 12, left: 20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#94a3b8' }} allowDecimals={false} />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={110}
                      tick={{ fontSize: 11, fill: '#cbd5e1' }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid rgba(148,163,184,0.2)',
                        borderRadius: '0.75rem',
                        fontSize: '12px',
                        color: '#e2e8f0',
                      }}
                    />
                    <Bar dataKey="count" name="Breaches" fill="#38bdf8" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── 5. FILTER TOOLBAR & BREACHES TABLE CARD ───────────────────────── */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm space-y-3">
        {/* Primary Search & Controls */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between pb-3 border-b border-[var(--line)]">
          <div className="relative w-full md:max-w-md">
            <label htmlFor="breach-search-input" className="sr-only">
              Search breaches
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
            <input
              id="breach-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search breach by name, domain, industry, keyword..."
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] py-2 pl-9 pr-3 text-xs text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--active-border)] focus:outline-none transition-colors"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Source Filter */}
            <select
              aria-label="Filter by source"
              value={sourceFilter}
              onChange={(e) => {
                setSourceFilter(e.target.value as any);
                setPage(1);
              }}
              className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] focus:border-[var(--active-border)] focus:outline-none"
            >
              <option value="All">All Sources</option>
              <option value="haveibeenpwned">Have I Been Pwned</option>
              <option value="xposedornot">XposedOrNot</option>
            </select>

            {/* Severity Filter */}
            <select
              aria-label="Filter by severity"
              value={severityFilter}
              onChange={(e) => {
                setSeverityFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] focus:border-[var(--active-border)] focus:outline-none"
            >
              <option value="All">All Severity</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>

            {/* Sort */}
            <select
              aria-label="Sort breaches by"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as any);
                setPage(1);
              }}
              className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] focus:border-[var(--active-border)] focus:outline-none"
            >
              <option value="date">Sort by Date</option>
              <option value="records">Sort by Records</option>
              <option value="name">Sort by Name</option>
            </select>

            <button
              type="button"
              onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
              aria-label={`Sort order ${sortOrder}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--active-border)]"
            >
              <ArrowDownUp className="h-3.5 w-3.5" />
              <span className="uppercase">{sortOrder}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAdvancedFilters((prev) => !prev)}
              aria-expanded={showAdvancedFilters}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--primary-2)]" />
              <span>Filters</span>
            </button>

            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--active-border)]"
            >
              Reset
            </button>
          </div>
        </div>

        {/* Advanced Server-Side Filters */}
        {showAdvancedFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pb-3 border-b border-[var(--line)] text-xs">
            <div>
              <label htmlFor="filter-industry" className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
                Industry
              </label>
              <select
                id="filter-industry"
                value={industryFilter}
                onChange={(e) => {
                  setIndustryFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs text-[var(--text)] focus:outline-none"
              >
                <option value="All">All Industries</option>
                {(stats?.topIndustries || []).map((ind) => (
                  <option key={ind.label} value={ind.label}>
                    {ind.label} ({ind.count})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="filter-dataclass" className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
                Exposed Data Class
              </label>
              <input
                id="filter-dataclass"
                type="text"
                list="breach-dataclass-options"
                value={dataClassFilter}
                onChange={(e) => {
                  setDataClassFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="e.g. Passwords, Phone numbers"
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs text-[var(--text)] focus:outline-none"
              />
              <datalist id="breach-dataclass-options">
                {activeDataClassesChart.map((dc) => (
                  <option key={dc.label} value={dc.label} />
                ))}
              </datalist>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="filter-year-from" className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
                  Year From
                </label>
                <input
                  id="filter-year-from"
                  type="text"
                  maxLength={4}
                  value={yearFrom}
                  onChange={(e) => {
                    setYearFrom(e.target.value);
                    setPage(1);
                  }}
                  placeholder="2012"
                  className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs text-[var(--text)] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="filter-year-to" className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
                  Year To
                </label>
                <input
                  id="filter-year-to"
                  type="text"
                  maxLength={4}
                  value={yearTo}
                  onChange={(e) => {
                    setYearTo(e.target.value);
                    setPage(1);
                  }}
                  placeholder="2026"
                  className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs text-[var(--text)] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="filter-min-records" className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
                  Min Records
                </label>
                <input
                  id="filter-min-records"
                  type="number"
                  min={0}
                  value={minRecords}
                  onChange={(e) => {
                    setMinRecords(e.target.value);
                    setPage(1);
                  }}
                  placeholder="0"
                  className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs text-[var(--text)] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="filter-max-records" className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
                  Max Records
                </label>
                <input
                  id="filter-max-records"
                  type="number"
                  min={0}
                  value={maxRecords}
                  onChange={(e) => {
                    setMaxRecords(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Any"
                  className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs text-[var(--text)] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="filter-verified" className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
                Verification Status
              </label>
              <select
                id="filter-verified"
                value={verifiedFilter}
                onChange={(e) => {
                  setVerifiedFilter(e.target.value as any);
                  setPage(1);
                }}
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs text-[var(--text)] focus:outline-none"
              >
                <option value="all">All Verification States</option>
                <option value="verified">Verified Only</option>
                <option value="unverified">Unverified Only</option>
              </select>
            </div>

            <div>
              <label htmlFor="filter-sensitive" className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
                Sensitivity
              </label>
              <select
                id="filter-sensitive"
                value={sensitiveFilter}
                onChange={(e) => {
                  setSensitiveFilter(e.target.value as any);
                  setPage(1);
                }}
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs text-[var(--text)] focus:outline-none"
              >
                <option value="all">All Sensitivity Levels</option>
                <option value="sensitive">Sensitive Only</option>
                <option value="standard">Non-Sensitive Only</option>
              </select>
            </div>
          </div>
        )}

        {/* List Error State with Retry */}
        {breachesError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-300 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{breachesError}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={fetchBreaches}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-3 py-1 font-semibold text-rose-200 hover:bg-rose-500/30"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-lg border border-rose-500/30 px-3 py-1 font-semibold text-rose-200 hover:bg-rose-500/20"
              >
                Reset Filters
              </button>
            </div>
          </div>
        )}

        {/* Skeleton Loading Table */}
        {isLoading ? (
          <div className="space-y-2.5 py-2" aria-label="Loading breach records">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="h-14 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] animate-pulse"
              />
            ))}
          </div>
        ) : breaches.length === 0 && !breachesError ? (
          /* Honest Empty State */
          <div className="p-10 text-center space-y-2">
            <div className="flex h-12 w-12 mx-auto items-center justify-center rounded-2xl bg-[var(--panel-soft)] text-[var(--muted)] border border-[var(--line)]">
              <Database className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-bold text-[var(--text)]">No breach records found</h3>
            <p className="text-xs text-[var(--muted)] max-w-md mx-auto">
              {(stats?.totalBreaches ?? 0) === 0
                ? 'The breach catalog has not been populated yet. Scheduled worker sync runs every 24 hours, or an administrator can trigger a manual sync.'
                : 'No breach records matched your active search or filter criteria.'}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile-first 375px Card List */}
            <div className="grid gap-3 md:hidden">
              {breaches.map((row) => (
                <article
                  key={row.id || row.name}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm text-[var(--text)] break-words">
                        {row.title || row.name}
                      </h3>
                      <p className="text-[11px] font-mono text-[var(--muted)] break-all">
                        {row.domain || 'Not reported'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openBreachDetails(row)}
                      className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2 text-[var(--muted)] hover:text-[var(--text)] shrink-0"
                      aria-label={`View details for ${row.name}`}
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                  </div>

                  {renderFlagsAndSourcesBadges(row)}

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-[var(--muted)] block">Records</span>
                      <span className="font-mono font-semibold text-[var(--text)]">
                        {row.recordsCount !== null && row.recordsCount !== undefined
                          ? row.recordsCount.toLocaleString()
                          : 'Not reported'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--muted)] block">Breach Date</span>
                      <span className="text-[var(--text)]">{formatDateDisplay(row.breachedDate)}</span>
                    </div>
                    <div>
                      <span className="text-[var(--muted)] block">Industry</span>
                      <span className="text-[var(--text)]">{row.industry || 'Not reported'}</span>
                    </div>
                    <div>
                      <span className="text-[var(--muted)] block">Severity</span>
                      <span className="font-semibold text-[var(--text)]">{row.severity}</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop Data Table */}
            <div className="hidden md:block overflow-x-auto rounded-xl border border-[var(--line)]">
              <table className="w-full text-left text-xs min-w-[820px]">
                <thead className="bg-[var(--panel-soft)] text-[10px] uppercase font-mono tracking-wider text-[var(--muted)] border-b border-[var(--line)]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Breach & Sources</th>
                    <th className="px-4 py-3 font-semibold">Industry</th>
                    <th className="px-4 py-3 font-semibold">Compromised Records</th>
                    <th className="px-4 py-3 font-semibold">Data Classes</th>
                    <th className="px-4 py-3 font-semibold">Breach Date</th>
                    <th className="px-4 py-3 font-semibold">Severity</th>
                    <th className="px-4 py-3 font-semibold text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {breaches.map((row) => {
                    const countConflict = hasRecordCountConflict(row.sources);
                    return (
                      <tr key={row.id || row.name} className="hover:bg-[var(--panel-soft)]/50 transition-colors">
                        <td className="px-4 py-3.5 align-top">
                          <div className="font-semibold text-[var(--text)] text-xs">
                            {row.title || row.name}
                          </div>
                          <div className="text-[11px] text-[var(--muted)] font-mono mt-0.5">
                            {row.domain || 'Not reported'}
                          </div>
                          {renderFlagsAndSourcesBadges(row)}
                        </td>

                        <td className="px-4 py-3.5 text-[var(--muted)] align-top">
                          {row.industry || 'Not reported'}
                        </td>

                        <td className="px-4 py-3.5 font-mono text-[var(--text)] font-semibold align-top">
                          {countConflict ? (
                            <div className="space-y-0.5">
                              {row.sources!.map((s) => (
                                <div key={`${row.id}-cnt-${s.source}`} className="text-[11px]">
                                  <span className="text-[var(--muted)] font-sans">
                                    {s.source === 'haveibeenpwned' ? 'HIBP' : 'XON'}:{' '}
                                  </span>
                                  <span>
                                    {s.recordsCount !== null && s.recordsCount !== undefined
                                      ? s.recordsCount.toLocaleString()
                                      : 'Not reported'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : row.recordsCount !== null && row.recordsCount !== undefined ? (
                            row.recordsCount.toLocaleString()
                          ) : (
                            'Not reported'
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          {row.dataClasses.length === 0 ? (
                            <span className="text-[11px] text-[var(--muted)]">Not reported</span>
                          ) : (
                            <div className="flex flex-wrap gap-1 max-w-[260px]">
                              {row.dataClasses.slice(0, 3).map((dc) => (
                                <span
                                  key={dc}
                                  className="rounded-md border border-[var(--line)] bg-[var(--panel-soft)] px-2 py-0.5 text-[10px] text-[var(--text)] font-medium truncate"
                                >
                                  {dc}
                                </span>
                              ))}
                              {row.dataClasses.length > 3 && (
                                <span className="rounded-md border border-[var(--line)] bg-[var(--panel-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--muted)]">
                                  +{row.dataClasses.length - 3}
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-[var(--muted)] whitespace-nowrap align-top">
                          {formatDateDisplay(row.breachedDate)}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                              row.severity === 'Critical' || row.severity === 'High'
                                ? 'border-rose-500/25 bg-rose-500/10 text-rose-400'
                                : row.severity === 'Medium'
                                ? 'border-amber-500/25 bg-amber-500/10 text-amber-400'
                                : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
                            }`}
                          >
                            {row.severity}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap align-top">
                          <button
                            type="button"
                            onClick={() => openBreachDetails(row)}
                            aria-label={`View details for ${row.name}`}
                            className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-1.5 text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--active-border)] transition-colors"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Pagination Footer */}
        {breaches.length > 0 && (
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs text-[var(--muted)] pt-3 border-t border-[var(--line)]">
            <div>
              Showing {Math.min((page - 1) * pageSize + 1, totalBreaches)} to{' '}
              {Math.min(page * pageSize, totalBreaches)} of {totalBreaches.toLocaleString()} breaches
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="rows-per-page">Rows:</label>
                <select
                  id="rows-per-page"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2 py-1 text-xs text-[var(--text)] focus:outline-none"
                >
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 font-mono">
                <button
                  type="button"
                  disabled={page <= 1}
                  aria-label="Previous page"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-7 w-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-40 flex items-center justify-center"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>

                <span className="px-2 font-bold text-[var(--text)]">
                  Page {page} of {totalPages}
                </span>

                <button
                  type="button"
                  disabled={page >= totalPages}
                  aria-label="Next page"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-7 w-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-40 flex items-center justify-center"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ─── 6. BREACH DETAILS MODAL (PLAIN-TEXT DESCRIPTION & SOURCE DIFFS) ─ */}
      {selectedBreach && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="breach-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedBreach(null);
          }}
        >
          <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between border-b border-[var(--line)] pb-3 gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="h-10 w-10 shrink-0 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)] flex items-center justify-center text-[var(--primary-2)]">
                  <Database className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 id="breach-modal-title" className="text-base font-bold text-[var(--text)] break-words">
                    {selectedBreach.title || selectedBreach.name}
                  </h3>
                  <div className="text-xs text-[var(--muted)] font-mono break-all">
                    Domain: {selectedBreach.domain || 'Not reported'} • Industry:{' '}
                    {selectedBreach.industry || 'Not reported'}
                  </div>
                  {renderFlagsAndSourcesBadges(selectedBreach)}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close breach details"
                onClick={() => setSelectedBreach(null)}
                className="text-[var(--muted)] hover:text-[var(--text)] p-1.5 rounded-lg border border-transparent hover:border-[var(--line)] shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {detailError && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                {detailError}
              </div>
            )}

            {/* Description strictly rendered as sanitized plain text */}
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-[var(--text)] block">Description</span>
              <p className="text-xs text-[var(--muted)] leading-relaxed whitespace-pre-line">
                {detailLoading
                  ? 'Loading details...'
                  : selectedBreach.description
                  ? stripHtmlToPlainText(selectedBreach.description)
                  : 'Not reported'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-xl bg-[var(--panel-soft)] p-3 border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Breach Date</span>
                <span className="text-sm font-bold text-[var(--text)]">
                  {formatDateDisplay(selectedBreach.breachedDate)}
                </span>
              </div>
              <div className="rounded-xl bg-[var(--panel-soft)] p-3 border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Added Date</span>
                <span className="text-sm font-bold text-[var(--text)]">
                  {formatDateDisplay(selectedBreach.addedDate)}
                </span>
              </div>
              <div className="rounded-xl bg-[var(--panel-soft)] p-3 border border-[var(--line)]">
                <span className="text-[10px] text-[var(--muted)] block">Reported Records</span>
                <span className="text-sm font-bold text-[var(--text)] font-mono">
                  {selectedBreach.recordsCount !== null && selectedBreach.recordsCount !== undefined
                    ? selectedBreach.recordsCount.toLocaleString()
                    : 'Not reported'}
                </span>
              </div>
            </div>

            {/* Per-Source Comparison & Mandatory Attribution */}
            <div className="space-y-2">
              <span className="text-[11px] font-bold text-[var(--text)] block">
                Intelligence Sources & Attribution
              </span>
              {!selectedBreach.sources || selectedBreach.sources.length === 0 ? (
                <div className="rounded-xl bg-[var(--panel-soft)] p-3 border border-[var(--line)] text-xs text-[var(--muted)]">
                  Source metadata not reported.
                </div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {selectedBreach.sources.map((src) => (
                    <div
                      key={`${selectedBreach.id}-detail-${src.source}`}
                      className="rounded-xl bg-[var(--panel-soft)] p-3 border border-[var(--line)] space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <a
                          href={getSourceDisplayUrl(src.source)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-bold text-[var(--primary-2)] hover:underline inline-flex items-center gap-1"
                        >
                          Source: {getSourceDisplayLabel(src.source)}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        {src.source === 'haveibeenpwned' && (
                          <span className="text-[10px] text-[var(--muted)] font-mono">CC BY 4.0</span>
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--muted)] space-y-0.5">
                        <div>
                          Records:{' '}
                          <span className="font-mono text-[var(--text)]">
                            {src.recordsCount !== null && src.recordsCount !== undefined
                              ? src.recordsCount.toLocaleString()
                              : 'Not reported'}
                          </span>
                        </div>
                        <div>
                          Breach date:{' '}
                          <span className="text-[var(--text)]">{formatDateDisplay(src.breachedDate)}</span>
                        </div>
                        <div>
                          Domain: <span className="font-mono text-[var(--text)]">{src.domain || 'Not reported'}</span>
                        </div>
                        <div>First seen: {formatTimestampDisplay(src.firstSeenAt)}</div>
                        <div>Last synced: {formatTimestampDisplay(src.lastSyncedAt)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <span className="text-[11px] font-bold text-[var(--text)] block mb-1.5">
                Compromised Data Categories
              </span>
              {selectedBreach.dataClasses.length === 0 ? (
                <span className="text-xs text-[var(--muted)]">Not reported</span>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {selectedBreach.dataClasses.map((dc) => (
                    <span
                      key={dc}
                      className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--text)]"
                    >
                      {dc}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-2 flex flex-wrap justify-between items-center gap-2 border-t border-[var(--line)]">
              <div className="text-[10px] text-[var(--muted)] flex flex-wrap items-center gap-3">
                {(selectedBreach.attributions || []).length > 0 ? (
                  selectedBreach.attributions!.map((attr) => (
                    <a
                      key={attr.source}
                      href={attr.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--primary-2)] hover:underline inline-flex items-center gap-0.5"
                    >
                      Source: {attr.label}
                      {attr.license ? ` (${attr.license})` : ''}
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  ))
                ) : (
                  <span>Source: Not reported</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedBreach(null)}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
