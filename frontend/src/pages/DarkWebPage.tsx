import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Flame,
  Search,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  Globe,
  Radio,
  FileText,
  Lock,
  Eye,
  RefreshCw,
  ExternalLink,
  Clock,
  Layers,
  Activity,
  Info,
  Loader2,
  CheckCircle2,
  Database,
  BarChart2,
  ArrowRight,
  X,
} from 'lucide-react';
import {
  ExposureIntelSummaryResponse,
  ExposureIntelFeedResponse,
  ExposureIntelRecentAlert,
  LatestBreachFeedItem,
  IntelFindingDto,
  IntelFindingsListResponse,
  IntelFindingStatus,
  DarkWebMention,
} from '@breachradar/shared';
import { exposureIntelService } from '../services/exposureIntelService';

export const DarkWebPage: React.FC = () => {
  const [summary, setSummary] = useState<ExposureIntelSummaryResponse | null>(null);
  const [feedData, setFeedData] = useState<ExposureIntelFeedResponse | null>(null);
  const [findingsData, setFindingsData] = useState<IntelFindingsListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [scanningIntel, setScanningIntel] = useState(false);
  const [scanBanner, setScanBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Active sub-tab
  const [activeTab, setActiveTab] = useState<'overview' | 'findings' | 'alerts' | 'catalog' | 'feed'>('overview');

  // Findings filters & detail modal
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchFilter, setSearchFilter] = useState<string>('');
  const [selectedFinding, setSelectedFinding] = useState<IntelFindingDto | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Quick live mention lookup
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionSearching, setMentionSearching] = useState(false);
  const [mentionResults, setMentionResults] = useState<DarkWebMention[] | null>(null);
  const [mentionMessage, setMentionMessage] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadFindings = async (overrides?: {
    category?: string;
    severity?: string;
    status?: string;
    q?: string;
  }) => {
    const fRes = await exposureIntelService.listFindings({
      category: overrides?.category ?? categoryFilter,
      severity: overrides?.severity ?? severityFilter,
      status: overrides?.status ?? statusFilter,
      q: overrides?.q ?? searchFilter,
      limit: 30,
    });
    setFindingsData(fRes);
    return fRes;
  };

  useEffect(() => {
    if (!summary) return;
    loadFindings().catch(() => {});
  }, [categoryFilter, severityFilter, statusFilter]);

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [sumRes, feedRes, fRes] = await Promise.all([
        exposureIntelService.getSummary(),
        exposureIntelService.getLatestFeed(),
        exposureIntelService.listFindings({ limit: 30 }).catch(() => null),
      ]);
      setSummary(sumRes);
      setFeedData(feedRes);
      if (fRes) setFindingsData(fRes);
    } catch (err: any) {
      setError(
        err.response?.data?.message || err.message || 'Failed to load exposure intelligence data.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    try {
      setRefreshing(true);
      setError(null);
      const [sumRes, feedRes, fRes] = await Promise.all([
        exposureIntelService.getSummary(),
        exposureIntelService.getLatestFeed(),
        loadFindings().catch(() => null),
      ]);
      setSummary(sumRes);
      setFeedData(feedRes);
      if (fRes) setFindingsData(fRes);
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Failed to refresh feed.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleScanWatchlistIntel = async () => {
    try {
      setScanningIntel(true);
      setScanBanner(null);
      const res = await exposureIntelService.triggerIntelScan();
      await Promise.all([loadFindings(), exposureIntelService.getSummary().then(setSummary)]);
      setActiveTab('findings');
      setScanBanner({
        ok: true,
        text: `Scanned ${res.scannedTargets} watchlist target(s) via ${res.providerName}: ${res.findingsCreated} new finding(s), ${res.alertsCreated} new alert(s).`,
      });
    } catch (err: any) {
      setScanBanner({
        ok: false,
        text: err.response?.data?.message || err.message || 'Threat-intel scan failed.',
      });
    } finally {
      setScanningIntel(false);
    }
  };

  const handleUpdateFindingStatus = async (findingId: string, status: IntelFindingStatus) => {
    try {
      setUpdatingStatus(true);
      const updated = await exposureIntelService.updateFindingStatus(findingId, status);
      setSelectedFinding(updated);
      await Promise.all([loadFindings(), exposureIntelService.getSummary().then(setSummary)]);
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Failed to update finding status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleMentionSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mentionQuery.trim()) return;
    try {
      setMentionSearching(true);
      setMentionMessage(null);
      const res = await exposureIntelService.searchMentions(mentionQuery.trim());
      setMentionResults(res.mentions);
      setMentionMessage(res.message);
    } catch (err: any) {
      setMentionMessage(err.response?.data?.message || err.message || 'Search failed.');
      setMentionResults([]);
    } finally {
      setMentionSearching(false);
    }
  };

  if (loading && !summary) {
    return (
      <div className="flex h-96 flex-col items-center justify-center gap-3 text-sm text-[var(--muted)]">
        <Loader2 className="h-8 w-8 animate-spin text-purple-500" />
        <span>Loading Leak and Exposure Intelligence...</span>
      </div>
    );
  }

  const userExposures = summary?.userExposures;
  const catalogStats = summary?.catalogStats;
  const darkWebStatus = summary?.darkWebStatus;

  return (
    <div className="mx-auto max-w-[1600px] space-y-6 pb-16 px-1 sm:px-2 text-[var(--text)] font-sans">
      {/* ─── 1. TOP HEADER & INTEL OVERVIEW ───────────────────────────────── */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-purple-500/10 text-purple-400 shadow-sm">
              <Flame className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text)]">
                  Leak and Exposure Intelligence
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-purple-500/30 bg-purple-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-purple-300">
                  <Activity className="h-3 w-3" />
                  Verified Telemetry
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Real-time breach exposure tracking, catalog incident telemetry, and intelligence feeds based on verified sources.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleScanWatchlistIntel}
              disabled={scanningIntel}
              className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-500/15 px-3.5 py-2 text-xs font-semibold text-purple-300 hover:bg-purple-500/25 transition shadow-sm disabled:opacity-50"
            >
              {scanningIntel ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
              <span>{scanningIntel ? 'Scanning Watchlist...' : 'Scan Watchlist Intel'}</span>
            </button>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:text-purple-400 hover:border-purple-500 transition shadow-sm disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Refreshing...' : 'Refresh Telemetry'}</span>
            </button>
            <Link
              to="/watchlist"
              className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-purple-500 transition"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Manage Watchlist</span>
            </Link>
          </div>
        </div>

        {scanBanner && (
          <div
            className={`mt-4 flex items-center justify-between gap-2 rounded-xl border p-3 text-xs ${
              scanBanner.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
            }`}
          >
            <span>{scanBanner.text}</span>
            <button type="button" onClick={() => setScanBanner(null)} aria-label="Dismiss banner">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={loadData}
              className="rounded-lg border border-rose-400/40 px-2.5 py-1 text-[11px] font-bold hover:bg-rose-500/20"
            >
              Retry
            </button>
          </div>
        )}
      </div>

      {/* ─── 2. HONEST THREAT INTELLIGENCE PROVIDER CARD ───────────────────── */}
      <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-5 shadow-sm">
        <div className="flex items-start gap-3.5">
          <Info className="h-5 w-5 text-indigo-400 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-[var(--text)]">
                Threat Intelligence &amp; Paste Monitoring Status
              </h3>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  darkWebStatus?.status === 'active'
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                }`}
              >
                {darkWebStatus?.status === 'active'
                  ? `Active: ${findingsData?.provider?.providerName || 'Public OSINT & Paste Monitor'}`
                  : 'Commercial Partner Not Configured'}
              </span>
            </div>
            <p className="text-xs text-[var(--text)] leading-relaxed font-medium">
              {darkWebStatus?.notice ||
                'Dark web monitoring is not available with the current data source. A threat-intelligence provider is required.'}
            </p>
            <p className="text-[11px] text-[var(--muted)] leading-relaxed">
              Sensitive credentials or tokens discovered in paste or catalog snippets are automatically redacted before persistence and display. Scraped Tor marketplaces or private chat feeds require a commercial provider and are never simulated.
            </p>
          </div>
        </div>
      </div>

      {/* ─── 3. REAL KPI METRICS RIBBON ────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        {/* KPI 1: Risk Score / Status */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--muted)]">
            <span className="flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-purple-400" />
              <span>Exposure Risk</span>
            </span>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                !userExposures?.hasData
                  ? 'bg-slate-500/20 text-slate-400 border border-slate-500/30'
                  : userExposures.riskScore === 0
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : userExposures.riskScore && userExposures.riskScore >= 50
                  ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                  : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
              }`}
            >
              {userExposures?.riskLabel || 'Not enough data yet'}
            </span>
          </div>

          <div className="my-2 flex items-baseline gap-1">
            <span className="text-3xl font-black text-[var(--text)]">
              {userExposures?.hasData && userExposures.riskScore !== null
                ? userExposures.riskScore
                : '--'}
            </span>
            <span className="text-xs text-[var(--muted)] font-semibold">/100</span>
          </div>

          <div className="text-[11px] text-[var(--muted)] truncate">
            {!userExposures?.hasData
              ? 'Add targets & run scans to calculate'
              : userExposures.riskScore === 0
              ? 'No exposure detected in verified sources'
              : `${userExposures.newAlertsCount} unread new exposure alert(s)`}
          </div>
        </div>

        {/* KPI 2: Monitored Targets */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--muted)]">
            <span className="flex items-center gap-1.5">
              <Eye className="h-4 w-4 text-purple-400" />
              <span>Monitored Items</span>
            </span>
            <span className="rounded-md bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold text-purple-300">
              Watchlist
            </span>
          </div>
          <div className="my-2 text-3xl font-black text-[var(--text)]">
            {userExposures?.watchedItemsCount ?? 0}
          </div>
          <div className="text-[11px] text-[var(--muted)]">
            {userExposures?.scannedItemsCount ?? 0} active item(s) scanned
          </div>
        </div>

        {/* KPI 3: Exposure Alerts Breakdown */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--muted)]">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-purple-400" />
              <span>Alert Findings</span>
            </span>
            {userExposures && userExposures.newAlertsCount > 0 && (
              <span className="rounded-md bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-400">
                +{userExposures.newAlertsCount} new
              </span>
            )}
          </div>
          <div className="my-2 text-3xl font-black text-[var(--text)]">
            {userExposures?.totalAlerts ?? 0}
          </div>
          <div className="text-[11px] text-[var(--muted)] flex items-center gap-2">
            <span>{userExposures?.baselineAlertsCount ?? 0} baseline</span>
            <span>&bull;</span>
            <span>{userExposures?.resolvedAlertsCount ?? 0} resolved</span>
          </div>
        </div>

        {/* KPI 4: Catalog Scope */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--muted)]">
            <span className="flex items-center gap-1.5">
              <Database className="h-4 w-4 text-purple-400" />
              <span>Catalog Scope</span>
            </span>
            <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
              Synced
            </span>
          </div>
          <div className="my-2 text-3xl font-black text-[var(--text)]">
            {catalogStats?.totalBreaches ?? 0}
          </div>
          <div className="text-[11px] text-[var(--muted)]">
            {(catalogStats?.totalRecords ?? 0).toLocaleString()} leaked credentials tracked
          </div>
        </div>
      </div>

      {/* ─── 4. TABS NAVIGATION ───────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] pb-2 text-xs font-semibold">
        <button
          onClick={() => setActiveTab('overview')}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
            activeTab === 'overview'
              ? 'bg-purple-600 text-white shadow-sm'
              : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)]'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          <span>Intelligence Overview</span>
        </button>
        <button
          onClick={() => setActiveTab('findings')}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
            activeTab === 'findings'
              ? 'bg-purple-600 text-white shadow-sm'
              : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)]'
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          <span>Paste &amp; Brand Findings ({findingsData?.total ?? 0})</span>
        </button>
        <button
          onClick={() => setActiveTab('alerts')}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
            activeTab === 'alerts'
              ? 'bg-purple-600 text-white shadow-sm'
              : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)]'
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          <span>Your Exposure Alerts ({userExposures?.totalAlerts ?? 0})</span>
        </button>
        <button
          onClick={() => setActiveTab('catalog')}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
            activeTab === 'catalog'
              ? 'bg-purple-600 text-white shadow-sm'
              : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)]'
          }`}
        >
          <BarChart2 className="h-3.5 w-3.5" />
          <span>Catalog Statistics</span>
        </button>
        <button
          onClick={() => setActiveTab('feed')}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
            activeTab === 'feed'
              ? 'bg-purple-600 text-white shadow-sm'
              : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)]'
          }`}
        >
          <Radio className="h-3.5 w-3.5" />
          <span>Latest Breaches Feed ({feedData?.total ?? 0})</span>
        </button>
      </div>

      {/* ─── 5. TAB CONTENT: OVERVIEW ─────────────────────────────────────── */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Top Exposed Data Types Card */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[var(--text)]">
                  Top Exposed Data Classes in Your Organization
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  Information categories most frequently compromised in leaks affecting your monitored targets.
                </p>
              </div>
            </div>

            {userExposures?.topExposedDataClasses && userExposures.topExposedDataClasses.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                {userExposures.topExposedDataClasses.map((item) => (
                  <div
                    key={item.name}
                    className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3 flex flex-col justify-between"
                  >
                    <span className="text-xs font-semibold text-[var(--text)] truncate">{item.name}</span>
                    <div className="mt-2 flex items-baseline justify-between text-xs text-[var(--muted)]">
                      <span>Affected incidents</span>
                      <strong className="font-mono text-purple-400 text-sm">{item.count}</strong>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-[var(--muted)]">
                No compromised data classes detected for your account targets yet.
              </div>
            )}
          </div>

          {/* Recent Alerts Preview */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[var(--text)]">Recent Leak Incidents</h3>
                <p className="text-xs text-[var(--muted)]">
                  Most recent alerts detected by automated watchlist scans.
                </p>
              </div>
              <button
                onClick={() => setActiveTab('alerts')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-purple-400 hover:underline"
              >
                <span>View all</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            {userExposures?.recentAlerts && userExposures.recentAlerts.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--line)] text-[var(--muted)]">
                      <th className="py-2.5 px-3 font-semibold">Target Value</th>
                      <th className="py-2.5 px-3 font-semibold">Incident / Breach</th>
                      <th className="py-2.5 px-3 font-semibold">Alert Type</th>
                      <th className="py-2.5 px-3 font-semibold">Detected At</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Severity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {userExposures.recentAlerts.slice(0, 5).map((a: ExposureIntelRecentAlert) => (
                      <tr key={a.id} className="hover:bg-[var(--panel-soft)] transition">
                        <td className="py-3 px-3 font-mono font-medium text-[var(--text)]">
                          {a.maskedTarget}
                        </td>
                        <td className="py-3 px-3 font-semibold text-[var(--text)]">
                          {a.breachName}
                        </td>
                        <td className="py-3 px-3">
                          {a.isBaseline ? (
                            <span className="rounded-full bg-slate-500/20 px-2 py-0.5 text-[10px] font-semibold text-slate-300 border border-slate-500/30">
                              Historical Baseline
                            </span>
                          ) : (
                            <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold text-rose-400 border border-rose-500/30">
                              New Exposure
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-[var(--muted)]">
                          {new Date(a.detectedAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              a.severity === 'Critical'
                                ? 'bg-rose-500/20 text-rose-400'
                                : a.severity === 'High'
                                ? 'bg-amber-500/20 text-amber-400'
                                : 'bg-emerald-500/20 text-emerald-400'
                            }`}
                          >
                            {a.severity}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-[var(--muted)]">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400 mb-2" />
                No exposure alerts recorded for your account.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── 6. TAB CONTENT: ALERTS ───────────────────────────────────────── */}
      {activeTab === 'alerts' && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
            <div>
              <h3 className="text-base font-bold text-[var(--text)]">Your Monitored Exposure Alerts</h3>
              <p className="text-xs text-[var(--muted)]">
                Real incident detections for your configured email and domain targets. Baseline breaches are separated from newly detected leaks.
              </p>
            </div>
          </div>

          {userExposures?.recentAlerts && userExposures.recentAlerts.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[var(--muted)]">
                    <th className="py-2.5 px-3 font-semibold">Masked Target</th>
                    <th className="py-2.5 px-3 font-semibold">Breach Source</th>
                    <th className="py-2.5 px-3 font-semibold">Incident Type</th>
                    <th className="py-2.5 px-3 font-semibold">Data Classes</th>
                    <th className="py-2.5 px-3 font-semibold">Detected On</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Severity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {userExposures.recentAlerts.map((a: ExposureIntelRecentAlert) => (
                    <tr key={a.id} className="hover:bg-[var(--panel-soft)] transition">
                      <td className="py-3 px-3 font-mono font-medium text-[var(--text)]">
                        {a.maskedTarget}
                      </td>
                      <td className="py-3 px-3 font-semibold text-[var(--text)]">
                        {a.breachName}
                      </td>
                      <td className="py-3 px-3">
                        {a.isBaseline ? (
                          <span className="rounded-full bg-slate-500/20 px-2 py-0.5 text-[10px] font-semibold text-slate-300 border border-slate-500/30">
                            Baseline Leak
                          </span>
                        ) : (
                          <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold text-rose-400 border border-rose-500/30">
                            New Breach
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {a.dataClasses && a.dataClasses.length > 0 ? (
                            a.dataClasses.slice(0, 3).map((dc) => (
                              <span
                                key={dc}
                                className="rounded bg-[var(--panel-soft)] px-1.5 py-0.5 text-[10px] text-[var(--muted)] border border-[var(--line)]"
                              >
                                {dc}
                              </span>
                            ))
                          ) : (
                            <span className="text-[var(--muted)]">Credentials</span>
                          )}
                          {a.dataClasses && a.dataClasses.length > 3 && (
                            <span className="text-[10px] text-[var(--muted)]">
                              +{a.dataClasses.length - 3} more
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-[var(--muted)]">
                        {new Date(a.detectedAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            a.severity === 'Critical'
                              ? 'bg-rose-500/20 text-rose-400'
                              : a.severity === 'High'
                              ? 'bg-amber-500/20 text-amber-400'
                              : 'bg-emerald-500/20 text-emerald-400'
                          }`}
                        >
                          {a.severity}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-[var(--muted)]">
              <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400 mb-2" />
              <h4 className="text-sm font-semibold text-[var(--text)]">No exposure alerts found</h4>
              <p className="mt-1 max-w-md mx-auto">
                No active threats or credential leaks detected across your watchlist targets.
              </p>
            </div>
          )}
        </div>
      )}

      {/* ─── 7. TAB CONTENT: CATALOG STATS ────────────────────────────────── */}
      {activeTab === 'catalog' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Top Industries */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
              <BarChart2 className="h-4 w-4 text-purple-400" />
              <span>Top Compromised Industries</span>
            </h3>
            <p className="text-xs text-[var(--muted)]">
              Sectors with the highest concentration of cataloged data breaches.
            </p>

            <div className="space-y-2 pt-2">
              {catalogStats?.topIndustries && catalogStats.topIndustries.length > 0 ? (
                catalogStats.topIndustries.map((ind) => (
                  <div
                    key={ind.industry}
                    className="flex items-center justify-between rounded-xl bg-[var(--panel-soft)] p-2.5 text-xs border border-[var(--line)]"
                  >
                    <span className="font-semibold text-[var(--text)]">{ind.industry}</span>
                    <span className="font-mono text-purple-400">{ind.count} breaches</span>
                  </div>
                ))
              ) : (
                <div className="text-xs text-[var(--muted)] py-4 text-center">No industry data yet.</div>
              )}
            </div>
          </div>

          {/* Top Data Classes */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
              <Layers className="h-4 w-4 text-purple-400" />
              <span>Global Compromised Data Types</span>
            </h3>
            <p className="text-xs text-[var(--muted)]">
              Most frequently exposed data categories across the global breach catalog.
            </p>

            <div className="space-y-2 pt-2">
              {catalogStats?.topDataClasses && catalogStats.topDataClasses.length > 0 ? (
                catalogStats.topDataClasses.map((dc) => (
                  <div
                    key={dc.dataClass}
                    className="flex items-center justify-between rounded-xl bg-[var(--panel-soft)] p-2.5 text-xs border border-[var(--line)]"
                  >
                    <span className="font-semibold text-[var(--text)]">{dc.dataClass}</span>
                    <span className="font-mono text-indigo-400">{dc.count} incidents</span>
                  </div>
                ))
              ) : (
                <div className="text-xs text-[var(--muted)] py-4 text-center">No data class records yet.</div>
              )}
            </div>
          </div>

          {/* Breaches per Year */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
              <Clock className="h-4 w-4 text-purple-400" />
              <span>Breaches By Year</span>
            </h3>
            <p className="text-xs text-[var(--muted)]">
              Historical distribution of catalog breaches by year of occurrence.
            </p>

            <div className="space-y-2 pt-2">
              {catalogStats?.breachesByYear && catalogStats.breachesByYear.length > 0 ? (
                catalogStats.breachesByYear.slice(-8).map((yr) => (
                  <div
                    key={yr.year}
                    className="flex items-center justify-between rounded-xl bg-[var(--panel-soft)] p-2.5 text-xs border border-[var(--line)]"
                  >
                    <span className="font-semibold text-[var(--text)]">{yr.year}</span>
                    <span className="font-mono text-emerald-400">{yr.count} breaches</span>
                  </div>
                ))
              ) : (
                <div className="text-xs text-[var(--muted)] py-4 text-center">No timeline data yet.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── 5B. TAB CONTENT: PASTE & BRAND FINDINGS ─────────────────────── */}
      {activeTab === 'findings' && (
        <div className="space-y-4">
          <form
            onSubmit={handleMentionSearch}
            className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center"
          >
            <input
              type="text"
              value={mentionQuery}
              onChange={(e) => setMentionQuery(e.target.value)}
              placeholder="Quick lookup domain, brand keyword, or email across public paste & CT logs..."
              className="flex-1 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3.5 py-2 text-xs text-[var(--text)] placeholder:text-[var(--muted)] focus:border-purple-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={mentionSearching}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-500 disabled:opacity-50"
            >
              {mentionSearching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              <span>Search Mentions</span>
            </button>
          </form>

          {mentionResults !== null && (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[var(--text)]">Live Provider Query Results ({mentionResults.length})</span>
                <button
                  type="button"
                  onClick={() => setMentionResults(null)}
                  className="text-[var(--muted)] hover:text-[var(--text)]"
                >
                  Clear
                </button>
              </div>
              {mentionMessage && <p className="text-[11px] text-[var(--muted)]">{mentionMessage}</p>}
              {mentionResults.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {mentionResults.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[var(--text)] truncate">{m.title}</span>
                        <span className="text-[10px] font-mono text-purple-400">{m.source}</span>
                      </div>
                      <p className="text-[11px] text-[var(--muted)] leading-relaxed">{m.summary}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
              <div>
                <h3 className="text-base font-bold text-[var(--text)]">
                  Monitored Threat-Intel &amp; Paste Findings
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  Deduplicated findings matched against your watchlist items and linked directly to Alerts. Sensitive credentials are masked.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <select
                  aria-label="Filter findings by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs text-[var(--text)]"
                >
                  <option value="all">All Categories</option>
                  <option value="paste">Paste</option>
                  <option value="brand_keyword">Brand / Keyword</option>
                  <option value="osint">OSINT</option>
                  <option value="dark_web">Dark Web</option>
                </select>
                <select
                  aria-label="Filter findings by severity"
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs text-[var(--text)]"
                >
                  <option value="all">All Severities</option>
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
                <select
                  aria-label="Filter findings by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs text-[var(--text)]"
                >
                  <option value="all">All Statuses</option>
                  <option value="new">New</option>
                  <option value="reviewing">Reviewing</option>
                  <option value="resolved">Resolved</option>
                  <option value="false_positive">False Positive</option>
                </select>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    loadFindings();
                  }}
                  className="flex gap-1"
                >
                  <input
                    type="text"
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    placeholder="Filter findings..."
                    className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs text-[var(--text)]"
                  />
                  <button
                    type="submit"
                    className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs font-semibold hover:border-purple-500"
                  >
                    Go
                  </button>
                </form>
              </div>
            </div>

            {findingsData?.findings && findingsData.findings.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--line)] text-[var(--muted)]">
                      <th className="py-2.5 px-3 font-semibold">Finding</th>
                      <th className="py-2.5 px-3 font-semibold">Target</th>
                      <th className="py-2.5 px-3 font-semibold">Source</th>
                      <th className="py-2.5 px-3 font-semibold">Severity</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {findingsData.findings.map((finding) => (
                      <tr key={finding.id} className="hover:bg-[var(--panel-soft)] transition">
                        <td className="py-3 px-3">
                          <div className="font-semibold text-[var(--text)]">{finding.title}</div>
                          <div className="text-[11px] text-[var(--muted)] line-clamp-1 max-w-md">
                            {finding.snippet}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-[var(--text)]">
                          {finding.matchedWatchTargetMasked}
                        </td>
                        <td className="py-3 px-3 text-[var(--muted)]">{finding.sourceLabel}</td>
                        <td className="py-3 px-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              finding.severity === 'Critical'
                                ? 'bg-rose-500/20 text-rose-400'
                                : finding.severity === 'High'
                                ? 'bg-amber-500/20 text-amber-400'
                                : 'bg-indigo-500/20 text-indigo-300'
                            }`}
                          >
                            {finding.severity}
                          </span>
                        </td>
                        <td className="py-3 px-3 uppercase text-[10px] font-bold text-[var(--muted)]">
                          {finding.status}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedFinding(finding)}
                            className="rounded-lg border border-[var(--line)] px-2.5 py-1 text-[11px] font-semibold hover:border-purple-500"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-[var(--muted)] space-y-2">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400" />
                <div className="text-sm font-semibold text-[var(--text)]">No threat-intel findings recorded</div>
                <p className="max-w-md mx-auto">
                  Add email, domain, or brand keyword targets to your Watchlist and click &ldquo;Scan Watchlist Intel&rdquo; to scan configured public sources.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {selectedFinding && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] pb-3">
              <div>
                <h3 className="text-base font-bold text-[var(--text)]">{selectedFinding.title}</h3>
                <p className="text-[11px] text-[var(--muted)] mt-0.5">
                  Source: {selectedFinding.sourceLabel} • Target:{' '}
                  <span className="font-mono">{selectedFinding.matchedWatchTargetMasked}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFinding(null)}
                className="text-[var(--muted)] hover:text-[var(--text)]"
                aria-label="Close finding detail"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3.5 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-[var(--text)]">Masked Exposure Snippet</span>
                <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                  <Lock className="h-3 w-3" /> Sensitive Data Masked
                </span>
              </div>
              <p className="text-xs text-[var(--text)] leading-relaxed break-words">
                {selectedFinding.snippet}
              </p>
              {selectedFinding.redactedFields.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {selectedFinding.redactedFields.map((rf) => (
                    <span
                      key={rf}
                      className="rounded bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-mono text-amber-400"
                    >
                      redacted:{rf}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
              <div>
                Detected: {new Date(selectedFinding.detectedAt).toLocaleString()}
                {selectedFinding.alertId && (
                  <span className="ml-2 inline-flex items-center rounded-full bg-purple-500/15 border border-purple-500/30 px-2 py-0.5 text-[10px] font-bold text-purple-300">
                    Linked to Alert
                  </span>
                )}
              </div>
              {selectedFinding.referenceUrl && (
                <a
                  href={selectedFinding.referenceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-purple-400 hover:underline font-semibold"
                >
                  <span>Source Reference</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 pt-3 border-t border-[var(--line)]">
              <span className="text-xs font-semibold text-[var(--muted)]">
                Status: <strong className="uppercase text-[var(--text)]">{selectedFinding.status}</strong>
              </span>
              <div className="flex flex-wrap gap-2">
                {(['reviewing', 'resolved', 'false_positive'] as IntelFindingStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={updatingStatus || selectedFinding.status === st}
                    onClick={() => handleUpdateFindingStatus(selectedFinding.id, st)}
                    className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-[11px] font-bold capitalize text-[var(--text)] hover:border-purple-500 disabled:opacity-40"
                  >
                    {st.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── 8. TAB CONTENT: LATEST BREACHES FEED ─────────────────────────── */}
      {activeTab === 'feed' && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
            <div>
              <h3 className="text-base font-bold text-[var(--text)]">Latest Breaches Activity Feed</h3>
              <p className="text-xs text-[var(--muted)]">
                Recent breach incident disclosures from the verified threat intelligence feed (cached for 6 hours).
              </p>
            </div>
            <span className="text-[11px] font-mono text-[var(--muted)] rounded-lg bg-[var(--panel-soft)] px-2.5 py-1">
              Source: {feedData?.source || 'Unavailable'}
            </span>
          </div>

          {feedData?.feed && feedData.feed.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {feedData.feed.map((item: LatestBreachFeedItem) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 flex flex-col justify-between hover:border-purple-500/40 transition"
                >
                  <div>
                    <div className="flex items-center justify-between pb-1.5 border-b border-[var(--line)]">
                      <h4 className="text-sm font-bold text-[var(--text)]">{item.title}</h4>
                      <span className="text-[11px] text-[var(--muted)] font-mono">{item.date}</span>
                    </div>
                    <p className="mt-2 text-xs text-[var(--muted)] leading-relaxed">
                      {item.summary}
                    </p>
                  </div>
                  {item.url && (
                    <div className="mt-3 pt-2 flex justify-end">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-purple-400 hover:underline"
                      >
                        <span>Details</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-[var(--muted)]">
              <Radio className="mx-auto h-8 w-8 text-[var(--muted)] mb-2" />
              <h4 className="text-sm font-semibold text-[var(--text)]">
                No recent breach pulse items available at this time
              </h4>
              <p className="mt-1 max-w-sm mx-auto">
                The intelligence feed endpoint did not return active items. Catalog stats and your account alerts remain accessible above.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
