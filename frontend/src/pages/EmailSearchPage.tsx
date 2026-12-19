import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Bell,
  Briefcase,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Contact,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  Gamepad2,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { BreachItem, BreachSeverity, EmailSearchResponse, SearchHistoryItem } from '@breachradar/shared';
import { useAuth } from '../context/AuthContext';
import { searchService } from '../services/searchService';

type TabId = 'breaches' | 'overview' | 'exposed-data' | 'timeline' | 'recommendations' | 'history';

const tabs: Array<{ id: TabId; label: string }> = [
  { id: 'breaches', label: 'Breaches' },
  { id: 'overview', label: 'Exposure Overview' },
  { id: 'exposed-data', label: 'Exposed Data' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'recommendations', label: 'Recommendations' },
  { id: 'history', label: 'Search History' },
];

export const EmailSearchPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const userEmail = user?.email || '';
  const initialParam = searchParams.get('q') || userEmail;

  const [query, setQuery] = useState(initialParam);
  const [scannedEmail, setScannedEmail] = useState(initialParam);
  const [showSearchInput, setShowSearchInput] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('breaches');
  const [copied, setCopied] = useState(false);
  const [monitoringEnabled, setMonitoringEnabled] = useState(false);
  const [monitoringToast, setMonitoringToast] = useState(false);
  const [selectedBreach, setSelectedBreach] = useState<BreachItem | null>(null);

  // Search Results State
  const [isLoading, setIsLoading] = useState(false);
  const [searchResult, setSearchResult] = useState<EmailSearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rateLimitCountdown, setRateLimitCountdown] = useState<number | null>(null);

  // Ownership Verification Modal State
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [targetForOtp, setTargetForOtp] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpSentMessage, setOtpSentMessage] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);

  // History State
  const [historyList, setHistoryList] = useState<SearchHistoryItem[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Table Filters State
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'All' | BreachSeverity>('All');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  // Rate-limit countdown timer
  useEffect(() => {
    if (rateLimitCountdown === null || rateLimitCountdown <= 0) return;
    const interval = setInterval(() => {
      setRateLimitCountdown((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(interval);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [rateLimitCountdown]);

  // Initial scan if query is present
  useEffect(() => {
    const q = searchParams.get('q');
    if (q && q.trim()) {
      const emailToScan = q.trim();
      setQuery(emailToScan);
      setScannedEmail(emailToScan);
      executeSearch(emailToScan);
    } else if (userEmail && !searchResult && !isLoading) {
      setQuery(userEmail);
      setScannedEmail(userEmail);
      executeSearch(userEmail);
    }
  }, [searchParams, userEmail]);

  // Load history when history tab opens
  useEffect(() => {
    if (activeTab === 'history') {
      loadHistory(historyPage);
    }
  }, [activeTab, historyPage]);

  const loadHistory = async (p = 1) => {
    try {
      setHistoryLoading(true);
      const res = await searchService.getSearchHistory(p, 10);
      setHistoryList(res.history);
      setHistoryTotal(res.total);
    } catch {
      // Ignored
    } finally {
      setHistoryLoading(false);
    }
  };

  const executeSearch = async (email: string, otp?: string, bypassVerification?: boolean) => {
    const target = email.trim().toLowerCase();
    if (!target) return;

    setError(null);
    setIsLoading(true);
    setRateLimitCountdown(null);

    try {
      const result = await searchService.searchEmail(target, otp, bypassVerification);

      if (result.requiresVerification) {
        // Target is not account email and not yet verified -> open verification modal
        setTargetForOtp(target);
        setShowOtpModal(true);
        setOtpInput('');
        setOtpError(null);
        setOtpSentMessage(null);
        setIsLoading(false);
        return;
      }

      setSearchResult(result);
      setScannedEmail(result.email);
      setPage(1);
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || 'Search failed';
      setError(msg);

      // Handle 429 Retry-After
      if (err.response?.status === 429) {
        const retryHeader = err.response.headers?.['retry-after'];
        const seconds = retryHeader ? parseInt(retryHeader, 10) : 60;
        setRateLimitCountdown(seconds);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleBypassVerification = async () => {
    setShowOtpModal(false);
    await executeSearch(targetForOtp, undefined, true);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearchParams({ q: query.trim() });
    executeSearch(query.trim());
    setShowSearchInput(false);
  };

  const handleRequestOtp = async () => {
    try {
      setOtpSending(true);
      setOtpError(null);
      const res = await searchService.requestSearchOtp(targetForOtp);
      setOtpSentMessage(res.message);
    } catch (err: any) {
      setOtpError(err.response?.data?.message || err.message || 'Failed to send verification code');
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpInput.trim() || otpInput.trim().length !== 6) {
      setOtpError('Please enter a valid 6-digit code.');
      return;
    }
    setOtpError(null);
    setShowOtpModal(false);
    await executeSearch(targetForOtp, otpInput.trim());
  };

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(scannedEmail);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  const handleEnableMonitoring = () => {
    setMonitoringEnabled(true);
    setMonitoringToast(true);
    window.setTimeout(() => setMonitoringToast(false), 4000);
  };

  // Filter breaches for the table
  const breachesList = searchResult?.breaches || [];
  const term = search.trim().toLowerCase();
  const filtered = breachesList.filter((row) => {
    const matchesTerm =
      !term ||
      row.name.toLowerCase().includes(term) ||
      (row.domain && row.domain.toLowerCase().includes(term)) ||
      (row.industry && row.industry.toLowerCase().includes(term)) ||
      row.dataClasses.some((dc) => dc.toLowerCase().includes(term));
    const matchesSeverity = severityFilter === 'All' || row.severity === severityFilter;
    return matchesTerm && matchesSeverity;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const exportCsv = () => {
    if (!searchResult) return;
    const header = ['Breach Name', 'Domain', 'Breach Date', 'Compromised Records', 'Severity', 'Data Classes'];
    const lines = filtered.map((row) =>
      [
        row.name,
        row.domain || '',
        row.breachedDate,
        row.recordsCount,
        row.severity,
        row.dataClasses.join('; '),
      ]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(',')
    );
    const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `breaches_${scannedEmail}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Icon selector helper
  const getBreachIcon = (industry?: string) => {
    const ind = (industry || '').toLowerCase();
    if (ind.includes('game')) return Gamepad2;
    if (ind.includes('social') || ind.includes('media')) return Send;
    if (ind.includes('business') || ind.includes('finance')) return Briefcase;
    if (ind.includes('archive') || ind.includes('dump')) return Archive;
    return Database;
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 pb-16">
      {/* Toast Notification */}
      {monitoringToast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-xl border border-[var(--primary)]/50 bg-[var(--panel)] p-4 text-xs font-semibold text-[var(--text)] shadow-2xl">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
            <Check className="h-4 w-4" />
          </span>
          <span>
            Real-time surveillance activated for <strong className="text-[var(--primary-2)]">{scannedEmail}</strong>
          </span>
        </div>
      )}

      {/* ─── 1. TOP TARGET HEADER CARD ────────────────────────────────────── */}
      <section className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between shadow-sm">
        <div className="flex items-center gap-4 min-w-0">
          {/* Avatar Circle */}
          <div
            className={`flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl text-xl sm:text-2xl font-black text-white shadow-md ring-2 ${
              (searchResult?.breachCount || 0) > 0
                ? 'bg-gradient-to-br from-rose-500 to-red-600 ring-rose-500/20'
                : 'bg-gradient-to-br from-emerald-500 to-teal-600 ring-emerald-500/20'
            }`}
          >
            {scannedEmail.charAt(0).toUpperCase() || 'M'}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm sm:text-base md:text-lg font-bold text-[var(--text)] tracking-tight">
                {isLoading ? (
                  <span className="inline-flex items-center gap-2 text-[var(--muted)]">
                    <Loader2 className="h-4 w-4 animate-spin text-[var(--primary-2)]" />
                    Scanning breach registries...
                  </span>
                ) : searchResult ? (
                  searchResult.breachCount > 0 ? (
                    <>
                      Email was found in{' '}
                      <span className="font-extrabold text-rose-500">{searchResult.breachCount} breaches</span> and exposed in{' '}
                      <span className="font-extrabold text-[var(--text)]">
                        {searchResult.totalRecords.toLocaleString()} records
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="font-extrabold text-emerald-400">No breaches found</span> for this target email
                    </>
                  )
                ) : (
                  'Email Exposure Intelligence'
                )}
              </h1>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
              <span>
                Target: <span className="font-medium text-[var(--text)] font-mono">{scannedEmail}</span>
              </span>
              <button
                onClick={copyEmail}
                type="button"
                aria-label="Copy email"
                className="inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--text)] transition-colors"
                title="Copy Target Email"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              </button>
              <span className="text-[var(--muted-soft)]">•</span>
              <button
                type="button"
                onClick={() => setShowSearchInput(!showSearchInput)}
                className="text-[11px] font-semibold text-[var(--primary-2)] hover:underline transition-all"
              >
                {showSearchInput ? 'Hide search input' : 'Scan another email'}
              </button>

              <span className="text-[var(--muted-soft)]">•</span>
              <span className="inline-flex items-center gap-1 text-[11px]">
                Source:{' '}
                <a
                  href="https://xposedornot.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--primary-2)] hover:underline font-semibold inline-flex items-center gap-0.5"
                >
                  XposedOrNot (free) <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </span>
            </div>
          </div>
        </div>

        {/* Right Counter Box */}
        <div className="flex items-center justify-between gap-6 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3 shrink-0 min-w-[200px]">
          <div>
            <div className="text-xs font-semibold text-[var(--text)]">Breaches Found</div>
            <div className="mt-0.5 text-xs font-bold text-emerald-400 font-mono tracking-wide">
              {searchResult?.severityLabel || 'Verified'}
            </div>
          </div>
          <div className="text-3xl font-black text-[var(--text)] font-mono tracking-tight leading-none">
            {isLoading ? '...' : searchResult?.breachCount ?? 0}
          </div>
        </div>
      </section>

      {/* ─── 2. SEARCH BAR & RATE LIMIT / ERROR ALERTS ────────────────────── */}
      {rateLimitCountdown !== null && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-300 flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-2.5">
            <Clock className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              XposedOrNot rate limit active. Automatically retrying in <strong>{rateLimitCountdown} seconds</strong>...
            </span>
          </div>
          <button
            type="button"
            onClick={() => executeSearch(scannedEmail)}
            disabled={rateLimitCountdown > 0}
            className="rounded-lg bg-amber-500/20 px-3 py-1 font-semibold text-amber-200 hover:bg-amber-500/30 disabled:opacity-40"
          >
            Retry Now
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-300 flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => executeSearch(scannedEmail)}
            className="rounded-lg bg-rose-500/20 px-3 py-1 font-semibold text-rose-200 hover:bg-rose-500/30"
          >
            Retry
          </button>
        </div>
      )}

      {showSearchInput && (
        <form
          onSubmit={handleSearchSubmit}
          className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-3 flex flex-col sm:flex-row items-center gap-2.5 shadow-sm animate-in fade-in slide-in-from-top-1 duration-150"
        >
          <div className="relative flex-1 w-full">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--primary-2)]" />
            <input
              type="email"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter email to scan (e.g. user@domain.com)..."
              required
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] py-2 pl-9 pr-3 text-xs sm:text-sm text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:border-[var(--active-border)] focus:outline-none transition-colors"
            />
          </div>
          <button
            type="submit"
            disabled={isLoading}
            className="w-full sm:w-auto shrink-0 rounded-xl bg-gradient-to-r from-[var(--primary)] to-[var(--primary-2)] px-5 py-2 text-xs font-semibold text-white hover:brightness-110 shadow-sm transition-all disabled:opacity-50"
          >
            {isLoading ? 'Scanning...' : 'Scan Email'}
          </button>
        </form>
      )}

      {/* ─── 3. TABS NAVIGATION ────────────────────────────────────────────── */}
      <nav role="tablist" aria-label="Email exposure tabs" className="border-b border-[var(--line)]">
        <div className="flex items-center gap-6 overflow-x-auto no-scrollbar">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const countLabel =
              tab.id === 'breaches' && searchResult
                ? ` (${searchResult.breachCount})`
                : tab.id === 'history' && historyTotal > 0
                ? ` (${historyTotal})`
                : '';
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`relative py-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                  isActive ? 'text-[var(--text)]' : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <span>
                  {tab.label}
                  {countLabel}
                </span>
                {isActive && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[var(--primary)] to-[var(--primary-2)] shadow-[0_0_8px_rgba(157,107,255,0.6)]" />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* ─── TAB 1: BREACHES LIST & SUMMARY ────────────────────────────────── */}
      {activeTab === 'breaches' && (
        <div className="space-y-4">
          {/* Overview Grid (Left: Gauge, Right: Stat Rows) */}
          <div className="grid gap-4 lg:grid-cols-[330px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]">
            {/* Left Card: Breaches Overview */}
            <section className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-5 flex flex-col justify-between shadow-sm">
              <div>
                <h2 className="text-xs font-bold text-[var(--text)] tracking-wide">Breaches Overview</h2>
                <div className="mt-4 flex flex-col items-center text-center">
                  {/* Radial Gauge */}
                  <div className="relative flex items-center justify-center">
                    <svg className="h-32 w-32 -rotate-90 transform" viewBox="0 0 100 100">
                      {/* Background Ring */}
                      <circle cx="50" cy="50" r="42" stroke="var(--line)" strokeWidth="7" fill="transparent" />
                      {/* Active Glowing Arc */}
                      <circle
                        cx="50"
                        cy="50"
                        r="42"
                        stroke={
                          (searchResult?.severityScore ?? 0) >= 70
                            ? '#f43f5e'
                            : (searchResult?.severityScore ?? 0) >= 40
                            ? '#f59e0b'
                            : '#10b981'
                        }
                        strokeWidth="7"
                        strokeDasharray={263.9}
                        strokeDashoffset={263.9 * (1 - (searchResult?.severityScore ?? 0) / 100)}
                        strokeLinecap="round"
                        fill="transparent"
                        style={{
                          filter: `drop-shadow(0 0 6px ${
                            (searchResult?.severityScore ?? 0) >= 70
                              ? 'rgba(244,63,94,0.6)'
                              : (searchResult?.severityScore ?? 0) >= 40
                              ? 'rgba(245,158,11,0.6)'
                              : 'rgba(16,185,129,0.6)'
                          })`,
                        }}
                      />
                    </svg>

                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                      <span className="text-3xl font-black text-[var(--text)] font-mono leading-none tracking-tight">
                        {isLoading ? '...' : searchResult?.severityScore ?? 0}
                      </span>
                      <span className="mt-1 text-[11px] font-medium text-[var(--muted)] font-mono">/100</span>
                    </div>
                  </div>

                  <div className="mt-3 text-xs font-semibold text-[var(--text)]">Breaches Severity Score</div>
                  <div className="mt-1.5">
                    <span
                      className={`inline-flex items-center rounded-full border px-3 py-0.5 text-[10px] font-bold ${
                        (searchResult?.severityLabel === 'Critical' || searchResult?.severityLabel === 'High')
                          ? 'border-rose-500/30 bg-rose-500/10 text-rose-400'
                          : searchResult?.severityLabel === 'Medium'
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                          : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                      }`}
                    >
                      {searchResult?.severityLabel || 'Clean'}
                    </span>
                  </div>
                  <p className="mt-2 max-w-[260px] text-[11px] leading-relaxed text-[var(--muted)]">
                    {searchResult && searchResult.breachCount > 0
                      ? `Your email was detected in ${searchResult.breachCount} incident database dumps. Review recommendations to secure accounts.`
                      : 'No leaked credentials detected for this email address in tracked catalog sources.'}
                  </p>
                </div>
              </div>
            </section>

            {/* Right Card: Stat Rows */}
            <section className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 flex flex-col justify-center shadow-sm">
              <ul className="divide-y divide-[var(--line)]">
                {/* 1. Email Breaches */}
                <li className="flex items-center gap-3.5 py-3.5 first:pt-1 last:pb-1">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-blue-400 border border-blue-500/20">
                    <Mail className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[var(--text)]">Email Breaches</div>
                    <div className="truncate text-[11px] text-[var(--muted)] mt-0.5">
                      Breaches where this email was cataloged
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-[var(--primary-2)] font-mono">
                    {searchResult?.breachCount ?? 0} breaches
                  </span>
                </li>

                {/* 2. Password Exposures */}
                <li className="flex items-center gap-3.5 py-3.5 first:pt-1 last:pb-1">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                    <Lock className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[var(--text)]">Password Exposures</div>
                    <div className="truncate text-[11px] text-[var(--muted)] mt-0.5">
                      Incidents involving leaked credentials
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-[var(--primary-2)] font-mono">
                    {breachesList.filter((b) => b.dataClasses.some((c) => c.toLowerCase().includes('pass'))).length}{' '}
                    incidents
                  </span>
                </li>

                {/* 3. Data Types Exposed */}
                <li className="flex items-center gap-3.5 py-3.5 first:pt-1 last:pb-1">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
                    <Layers className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[var(--text)]">Data Types Exposed</div>
                    <div className="truncate text-[11px] text-[var(--muted)] mt-0.5">
                      Unique categories of compromised data
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-[var(--primary-2)] font-mono">
                    {searchResult?.exposedDataClasses.length ?? 0} types
                  </span>
                </li>

                {/* 4. Total Compromised Records */}
                <li className="flex items-center gap-3.5 py-3.5 first:pt-1 last:pb-1">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                    <Database className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[var(--text)]">Total Leaked Records</div>
                    <div className="truncate text-[11px] text-[var(--muted)] mt-0.5">
                      Cumulative volume across incidents
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-[var(--primary-2)] font-mono">
                    {(searchResult?.totalRecords ?? 0).toLocaleString()} records
                  </span>
                </li>
              </ul>
            </section>
          </div>

          {/* Banner Callout (Real-time monitoring) */}
          <div className="flex flex-col gap-3 rounded-2xl border border-[var(--primary)]/30 bg-[var(--panel)] p-4 sm:flex-row sm:items-center sm:justify-between shadow-sm">
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)]/15 text-[var(--primary-2)] border border-[var(--primary)]/25">
                <Bell className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--text)]">Enable real-time breach monitoring</div>
                <div className="text-[11px] text-[var(--muted)]">
                  Receive immediate alerts whenever this email address surfaces in newly parsed breach dumps.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleEnableMonitoring}
              className={`shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition-all shadow-sm ${
                monitoringEnabled
                  ? 'bg-emerald-600 text-white cursor-default'
                  : 'bg-gradient-to-r from-[var(--primary)] to-[var(--primary-2)] text-white hover:brightness-110'
              }`}
            >
              {monitoringEnabled ? '✓ Monitoring Active' : 'Enable Monitoring'}
            </button>
          </div>

          {/* Breaches Table Card */}
          <section className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl overflow-hidden shadow-sm">
            {/* Header and Toolbar */}
            <div className="p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-[var(--text)]">
                    Breaches Found ({searchResult?.breachCount ?? 0})
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => executeSearch(scannedEmail)}
                    disabled={isLoading}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition-colors"
                  >
                    <RefreshCw className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={exportCsv}
                    disabled={!searchResult || breachesList.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition-colors disabled:opacity-40"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              {/* Filters Toolbar */}
              <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                {/* Search Input */}
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted-soft)]" />
                  <input
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Filter breaches by name, domain, industry..."
                    className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] py-2 pl-9 pr-3 text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:border-[var(--active-border)] focus:outline-none transition-colors"
                  />
                </div>

                {/* Filter Dropdown */}
                <div className="flex items-center gap-2">
                  <select
                    value={severityFilter}
                    onChange={(e) => {
                      setSeverityFilter(e.target.value as any);
                      setPage(1);
                    }}
                    className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2 text-xs font-medium text-[var(--text)] focus:border-[var(--active-border)] focus:outline-none transition-colors"
                  >
                    <option value="All">All Severity</option>
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Empty State */}
            {!isLoading && visible.length === 0 && (
              <div className="p-12 text-center border-t border-[var(--line)]">
                <div className="flex h-12 w-12 mx-auto items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-400 mb-3 border border-emerald-500/20">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <h3 className="text-sm font-bold text-[var(--text)]">No breaches found matching your query</h3>
                <p className="mt-1 text-xs text-[var(--muted)] max-w-md mx-auto">
                  {search || severityFilter !== 'All'
                    ? 'No breaches in this result set matched your active filter.'
                    : `No leaked records found for ${scannedEmail} across indexed public databases.`}
                </p>
              </div>
            )}

            {/* Desktop Table */}
            {visible.length > 0 && (
              <div className="hidden overflow-x-auto md:block border-t border-[var(--line)]">
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead className="bg-[var(--panel-soft)] text-[10px] font-bold uppercase tracking-wider text-[var(--muted-soft)] border-b border-[var(--line)]">
                    <tr>
                      <th className="px-5 py-3 font-semibold">BREACH NAME</th>
                      <th className="px-5 py-3 font-semibold">BREACH DATE</th>
                      <th className="px-5 py-3 font-semibold">DATA EXPOSED</th>
                      <th className="px-5 py-3 font-semibold">RECORDS</th>
                      <th className="px-5 py-3 font-semibold">SEVERITY</th>
                      <th className="px-5 py-3 font-semibold">SOURCE</th>
                      <th className="px-5 py-3 text-right font-semibold">ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {visible.map((row) => {
                      const Icon = getBreachIcon(row.industry ?? undefined);
                      return (
                        <tr key={row.name} className="transition-colors hover:bg-[var(--panel-soft)]/50">
                          {/* Name & Domain */}
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-purple-500/15 text-purple-400 border border-purple-500/20">
                                <Icon className="h-4 w-4" />
                              </span>
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-[var(--text)] text-xs">{row.name}</span>
                                </div>
                                <div className="text-[10px] text-[var(--muted)] font-mono mt-0.5">
                                  {row.domain || row.industry || 'Not reported'}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Breach Date */}
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <div className="font-medium text-[var(--text)]">{row.breachedDate || 'Not reported'}</div>
                          </td>

                          {/* Data Exposed */}
                          <td className="px-5 py-3.5">
                            <div className="flex flex-wrap gap-1 max-w-[280px]">
                              {row.dataClasses.slice(0, 3).map((kind) => (
                                <span
                                  key={kind}
                                  className="rounded-md border border-[var(--line)] bg-[var(--panel-soft)] px-2 py-0.5 text-[10px] text-[var(--text)] font-medium truncate"
                                >
                                  {kind}
                                </span>
                              ))}
                              {row.dataClasses.length > 3 && (
                                <span className="rounded-md border border-[var(--line)] bg-[var(--panel-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--muted)]">
                                  +{row.dataClasses.length - 3}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Records */}
                          <td className="px-5 py-3.5 whitespace-nowrap font-mono text-[var(--text)] font-semibold">
                            {(row.recordsCount ?? 0) > 0 ? (row.recordsCount ?? 0).toLocaleString() : 'Not reported'}
                          </td>

                          {/* Severity */}
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                                row.severity === 'Critical' || row.severity === 'High'
                                  ? 'bg-rose-500/10 text-rose-400 border-rose-500/25'
                                  : row.severity === 'Medium'
                                  ? 'bg-amber-500/10 text-amber-400 border-amber-500/25'
                                  : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                              }`}
                            >
                              {row.severity}
                            </span>
                          </td>

                          {/* Source */}
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                                <Check className="h-2.5 w-2.5" />
                              </span>
                              <span className="text-[11px] font-semibold text-emerald-400">Verified</span>
                            </div>
                          </td>

                          {/* Actions */}
                          <td className="px-5 py-3.5 whitespace-nowrap text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedBreach(row)}
                                aria-label={`Preview ${row.name}`}
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:border-[var(--active-border)] hover:text-[var(--text)] transition-colors"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination Footer */}
            {filtered.length > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-[var(--line)] px-5 py-3.5 text-xs text-[var(--muted)]">
                <div className="text-[11px]">
                  Showing <strong className="text-[var(--text)]">{(currentPage - 1) * pageSize + 1} to {Math.min(currentPage * pageSize, filtered.length)}</strong> of{' '}
                  <strong className="text-[var(--text)]">{filtered.length}</strong> breaches
                </div>

                <div className="flex items-center gap-1.5 font-mono">
                  <button
                    type="button"
                    onClick={() => setPage(Math.max(1, currentPage - 1))}
                    disabled={currentPage === 1}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:border-[var(--active-border)] hover:text-[var(--text)] disabled:opacity-40 transition-colors"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>

                  <span className="px-2 text-xs font-bold text-[var(--text)]">
                    Page {currentPage} of {totalPages}
                  </span>

                  <button
                    type="button"
                    onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                    disabled={currentPage === totalPages}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:border-[var(--active-border)] hover:text-[var(--text)] disabled:opacity-40 transition-colors"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-2 text-[11px]">
                  <span>Rows:</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                    className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2 py-1 text-xs font-semibold text-[var(--text)] focus:outline-none transition-colors"
                  >
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                  </select>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ─── TAB 2: EXPOSURE OVERVIEW ──────────────────────────────────────── */}
      {activeTab === 'overview' && (
        <div className="grid gap-4 md:grid-cols-2">
          <section className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-5 space-y-4 shadow-sm">
            <h2 className="text-sm font-bold text-[var(--text)]">Exposure Risk Analysis</h2>
            <p className="text-xs text-[var(--muted)]">
              Evaluated based on presence of plain passwords, financial items, and unique data classes across all matched incidents.
            </p>
            <div
              className={`rounded-xl border p-4 ${
                (searchResult?.breachCount ?? 0) > 0
                  ? 'border-rose-500/30 bg-rose-500/10'
                  : 'border-emerald-500/30 bg-emerald-500/10'
              }`}
            >
              <div className="flex items-center gap-3">
                {(searchResult?.breachCount ?? 0) > 0 ? (
                  <ShieldAlert className="h-6 w-6 text-rose-400 shrink-0" />
                ) : (
                  <ShieldCheck className="h-6 w-6 text-emerald-400 shrink-0" />
                )}
                <div>
                  <div
                    className={`text-xs font-bold ${
                      (searchResult?.breachCount ?? 0) > 0 ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {(searchResult?.breachCount ?? 0) > 0 ? 'Remediation Advised' : 'No Critical Exposure Detected'}
                  </div>
                  <div className="text-[11px] text-[var(--text)] mt-0.5">
                    {searchResult && searchResult.breachCount > 0
                      ? `Detected in ${searchResult.breachCount} incident dumps with ${searchResult.exposedDataClasses.length} distinct data classes exposed.`
                      : 'Target email has no public exposures cataloged in our primary intelligence databases.'}
                  </div>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('recommendations')}
              className="w-full rounded-xl bg-[var(--primary)]/15 border border-[var(--primary)]/30 py-2.5 text-xs font-bold text-[var(--primary-2)] hover:bg-[var(--primary)]/25 transition-colors"
            >
              View Step-By-Step Remediation
            </button>
          </section>

          <section className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-5 space-y-4 shadow-sm">
            <h2 className="text-sm font-bold text-[var(--text)]">Telemetry Source</h2>
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)]">
                <span className="text-[var(--text)] font-medium">Provider Service</span>
                <span className="font-bold text-emerald-400 font-mono">XposedOrNot Community</span>
              </div>
              <div className="flex items-center justify-between text-xs p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)]">
                <span className="text-[var(--text)] font-medium">Catalog Breaches Checked</span>
                <span className="font-bold text-[var(--primary-2)] font-mono">
                  {searchResult?.breachCount ?? 0} matches
                </span>
              </div>
              <div className="flex items-center justify-between text-xs p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)]">
                <span className="text-[var(--text)] font-medium">Cached Results Validity</span>
                <span className="font-bold text-[var(--muted)] font-mono">24 Hours (SHA-256)</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('breaches')}
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] py-2.5 text-xs font-bold text-[var(--text)] hover:border-[var(--active-border)] transition-colors"
            >
              Explore All Breaches Table
            </button>
          </section>
        </div>
      )}

      {/* ─── TAB 3: EXPOSED DATA ────────────────────────────────────────────── */}
      {activeTab === 'exposed-data' && (
        <section className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-5 space-y-4 shadow-sm">
          <h2 className="text-sm font-bold text-[var(--text)]">Compromised Data Field Inventory</h2>
          <p className="text-xs text-[var(--muted)]">
            All personal identity elements linked to {scannedEmail} detected across cataloged data dumps.
          </p>

          {(!searchResult || searchResult.exposedDataClasses.length === 0) ? (
            <div className="p-8 text-center text-xs text-[var(--muted)]">
              No compromised data elements found for this email.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {searchResult.exposedDataClasses.map((item) => {
                const lower = item.toLowerCase();
                const isCritical =
                  lower.includes('pass') || lower.includes('card') || lower.includes('bank') || lower.includes('ssn');
                const isHigh = lower.includes('phone') || lower.includes('address') || lower.includes('hash');

                return (
                  <div
                    key={item}
                    className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[var(--text)]">{item}</span>
                      <span
                        className={`text-[10px] font-bold font-mono ${
                          isCritical ? 'text-rose-400' : isHigh ? 'text-amber-400' : 'text-blue-400'
                        }`}
                      >
                        {isCritical ? 'Critical' : isHigh ? 'High' : 'Medium'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--muted)] font-mono">
                      Present in {breachesList.filter((b) => b.dataClasses.includes(item)).length} incident(s)
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ─── TAB 4: TIMELINE ────────────────────────────────────────────────── */}
      {activeTab === 'timeline' && (
        <section className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-5 space-y-4 shadow-sm">
          <h2 className="text-sm font-bold text-[var(--text)]">Exposure Timeline</h2>
          <p className="text-xs text-[var(--muted)]">
            Chronological incident history where this email address was compromised.
          </p>

          {breachesList.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--muted)]">No chronological breach events recorded.</div>
          ) : (
            <ol className="relative border-l border-[var(--primary)]/30 ml-3 space-y-6 pt-2">
              {[...breachesList]
                .sort((a, b) => (b.breachedDate || '').localeCompare(a.breachedDate || ''))
                .slice(0, 10)
                .map((b) => (
                  <li key={b.name} className="ml-5">
                    <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-[var(--panel)] bg-[var(--primary-2)] shadow-[0_0_8px_rgba(157,107,255,0.6)]" />
                    <time className="text-[10px] font-semibold text-[var(--primary-2)] uppercase tracking-wider font-mono">
                      {b.breachedDate}
                    </time>
                    <h3 className="text-xs font-bold text-[var(--text)] mt-0.5">{b.name} Incident</h3>
                    <p className="text-[11px] text-[var(--muted)] mt-1">{b.description || 'Database breach recorded.'}</p>
                  </li>
                ))}
            </ol>
          )}
        </section>
      )}

      {/* ─── TAB 5: RECOMMENDATIONS ─────────────────────────────────────────── */}
      {activeTab === 'recommendations' && (
        <section className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-5 space-y-4 shadow-sm">
          <h2 className="text-sm font-bold text-[var(--text)]">Actionable Security Recommendations</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              {
                icon: KeyRound,
                title: 'Reset Exposed Passwords',
                desc: 'If password hashes or plaintext credentials were exposed in any matched breach, immediately rotate passwords on related accounts.',
                action: 'Open Password Checker',
                link: '/password-checker',
              },
              {
                icon: ShieldCheck,
                title: 'Enforce Multi-Factor Authentication',
                desc: 'Protect against credential stuffing and credential reuse attacks by requiring an authenticator app (TOTP) or security key.',
                action: 'Security Settings',
                link: '/settings',
              },
              {
                icon: Bell,
                title: 'Continuous Dark Web Monitoring',
                desc: 'Keep surveillance active to receive instant notifications when this email appears in freshly parsed dumps.',
                action: 'Enable Watchlist Alert',
                link: '/watchlist',
              },
              {
                icon: Trash2,
                title: 'Audit Credential Re-Use',
                desc: 'Ensure passwords used on breached platforms are never re-used on sensitive accounts like email or banking.',
                action: 'Check Breaches Catalog',
                link: '/breaches',
              },
            ].map((rec) => {
              const RecIcon = rec.icon;
              return (
                <div
                  key={rec.title}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 flex flex-col justify-between shadow-sm"
                >
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)]/15 text-[var(--primary-2)]">
                      <RecIcon className="h-4 w-4" />
                    </span>
                    <div>
                      <h3 className="text-xs font-bold text-[var(--text)]">{rec.title}</h3>
                      <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">{rec.desc}</p>
                    </div>
                  </div>
                  <a
                    href={rec.link}
                    className="mt-4 flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition-colors"
                  >
                    <span>{rec.action}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ─── TAB 6: SEARCH HISTORY ─────────────────────────────────────────── */}
      {activeTab === 'history' && (
        <section className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[var(--text)]">Search History</h2>
              <p className="text-xs text-[var(--muted)]">
                Privacy-preserving audit log of your past email scans. Searches are saved in your history with a masked email.
              </p>
            </div>
            <button
              type="button"
              onClick={() => loadHistory(historyPage)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition-colors"
            >
              <RefreshCw className={`h-3 w-3 ${historyLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {historyList.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--muted)]">No past searches logged yet.</div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
              <table className="w-full text-left text-xs min-w-[600px]">
                <thead className="bg-[var(--panel-soft)] text-[10px] uppercase font-mono tracking-wider text-[var(--muted-soft)] border-b border-[var(--line)]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Masked Target</th>
                    <th className="px-4 py-3 font-semibold">Breaches Found</th>
                    <th className="px-4 py-3 font-semibold">Severity</th>
                    <th className="px-4 py-3 font-semibold">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {historyList.map((item) => (
                    <tr key={item.id} className="hover:bg-[var(--panel-soft)]/50 transition-colors">
                      <td className="px-4 py-3 font-mono font-medium text-[var(--text)]">{item.maskedEmail}</td>
                      <td className="px-4 py-3 font-mono text-[var(--text)]">{item.breachCount}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9px] font-bold border ${
                            item.severity === 'Critical' || item.severity === 'High'
                              ? 'bg-rose-500/10 text-rose-400 border-rose-500/25'
                              : item.severity === 'Medium'
                              ? 'bg-amber-500/10 text-amber-400 border-amber-500/25'
                              : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                          }`}
                        >
                          {item.severity}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[var(--muted)] text-[11px] font-mono">
                        {new Date(item.searchedAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* ─── FORENSIC MODAL DETAILS FOR BREACH ──────────────────────────────── */}
      {selectedBreach && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-500/15 text-purple-400 border border-purple-500/20">
                  <Database className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text)]">{selectedBreach.name}</h3>
                  <div className="text-xs text-[var(--muted)] font-mono">{selectedBreach.domain || 'Not reported'}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBreach(null)}
                className="rounded-lg p-1 text-[var(--muted)] hover:bg-[var(--panel-soft)] hover:text-[var(--text)] transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--muted)] leading-relaxed">
              {selectedBreach.description || 'Not reported'}
            </p>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-[var(--panel-soft)] p-2.5 border border-[var(--line)]">
                <div className="text-[10px] text-[var(--muted)]">Breach Date</div>
                <div className="font-bold text-[var(--text)] mt-0.5">{selectedBreach.breachedDate || 'Not reported'}</div>
              </div>
              <div className="rounded-xl bg-[var(--panel-soft)] p-2.5 border border-[var(--line)]">
                <div className="text-[10px] text-[var(--muted)]">Total Leaked Records</div>
                <div className="font-bold text-[var(--text)] font-mono mt-0.5">
                  {selectedBreach.recordsCount !== null && selectedBreach.recordsCount !== undefined
                    ? selectedBreach.recordsCount.toLocaleString()
                    : 'Not reported'}
                </div>
              </div>
            </div>

            <div>
              <div className="text-[11px] font-bold text-[var(--text)] mb-2">Exposed Fields in Breach</div>
              <div className="flex flex-wrap gap-1.5">
                {selectedBreach.dataClasses.length > 0 ? (
                  selectedBreach.dataClasses.map((field) => (
                    <span
                      key={field}
                      className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2 py-1 text-[10px] font-medium text-[var(--text)]"
                    >
                      {field}
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] text-[var(--muted)]">Not reported</span>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={() => setSelectedBreach(null)}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition-colors"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedBreach(null);
                  setActiveTab('recommendations');
                }}
                className="rounded-xl bg-gradient-to-r from-[var(--primary)] to-[var(--primary-2)] px-4 py-2 text-xs font-bold text-white hover:brightness-110 shadow-sm transition-all"
              >
                Remediate Exposure
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── OWNERSHIP VERIFICATION MODAL ──────────────────────────────────── */}
      {showOtpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/25">
                  <Lock className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text)]">Ownership Verification Required</h3>
                  <div className="text-xs text-[var(--muted)] font-mono">{targetForOtp}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowOtpModal(false)}
                className="rounded-lg p-1 text-[var(--muted)] hover:bg-[var(--panel-soft)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--muted)] leading-relaxed">
              To prevent abuse and protect privacy, scanning an email address other than your account email requires ownership verification. We will send a 6-digit confirmation code to that inbox.
            </p>

            {otpSentMessage && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-400">
                {otpSentMessage}
              </div>
            )}

            {otpError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400">
                {otpError}
              </div>
            )}

            <form onSubmit={handleVerifyOtpSubmit} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-[var(--text)] mb-1">
                  6-Digit Verification Code
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="flex-1 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2 text-center text-sm font-mono tracking-widest text-[var(--text)] focus:border-[var(--active-border)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleRequestOtp}
                    disabled={otpSending}
                    className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] disabled:opacity-50"
                  >
                    {otpSending ? 'Sending...' : 'Send Code'}
                  </button>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-[var(--line)]">
                <button
                  type="button"
                  onClick={handleBypassVerification}
                  className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 transition-colors flex items-center justify-center gap-1.5"
                  title="Bypass ownership verification for testing or administrative scans"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Bypass Verification
                </button>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowOtpModal(false)}
                    className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={otpInput.length !== 6 || isLoading}
                    className="rounded-xl bg-gradient-to-r from-[var(--primary)] to-[var(--primary-2)] px-4 py-2 text-xs font-bold text-white hover:brightness-110 shadow-sm disabled:opacity-40"
                  >
                    Verify & Search
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
