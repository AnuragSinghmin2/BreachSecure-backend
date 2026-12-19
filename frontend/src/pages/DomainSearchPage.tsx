import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Plus,
  Lock,
  Globe,
  Database,
  RefreshCw,
  Copy,
  Check,
  Trash2,
  Clock,
  Loader2,
  Mail,
  KeyRound,
  FileCode,
  Info,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Award,
  Key,
  Calendar,
} from 'lucide-react';
import {
  DomainDto,
  DomainListResponse,
  DomainSearchResult,
  DomainSearchHistoryItem,
  VerifyDomainResponse,
  BreachItem,
  DomainBypassStatusResponse,
  DomainVerificationFailureType,
  EmailSecurityGradeResult,
} from '@breachradar/shared';
import { domainService } from '../services/domainService';
import { searchService } from '../services/searchService';

type TabMode = 'search' | 'managed' | 'history';
type CollapsibleSectionKey = 'catalog' | 'dns' | 'accounts';

const COLLAPSED_STORAGE_KEY = 'breachradar.domainSearch.collapsedSections';

const FAILURE_TYPE_LABELS: Record<DomainVerificationFailureType, string> = {
  record_not_found: 'Record Not Found',
  wrong_value: 'Wrong Value',
  dns_timeout: 'DNS Timeout',
  dns_error: 'DNS Lookup Error',
};

function readInitialCollapsedState(): Record<CollapsibleSectionKey, boolean> {
  try {
    const raw = sessionStorage.getItem(COLLAPSED_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        catalog: Boolean(parsed.catalog),
        dns: Boolean(parsed.dns),
        accounts: Boolean(parsed.accounts),
      };
    }
  } catch {
    // Fallback if sessionStorage unavailable
  }
  return { catalog: false, dns: false, accounts: false };
}

function getGradeBadgeStyles(grade?: EmailSecurityGradeResult['grade']): {
  bg: string;
  text: string;
  border: string;
} {
  switch (grade) {
    case 'A':
      return {
        bg: 'bg-[var(--success-soft)]',
        text: 'text-[var(--text-success)]',
        border: 'border-emerald-500/40',
      };
    case 'B':
      return {
        bg: 'bg-[var(--info-soft)]',
        text: 'text-[var(--text-info)]',
        border: 'border-sky-500/40',
      };
    case 'C':
      return {
        bg: 'bg-[var(--warning-soft)]',
        text: 'text-[var(--text-warning)]',
        border: 'border-amber-500/40',
      };
    case 'D':
    case 'F':
      return {
        bg: 'bg-[var(--danger-soft)]',
        text: 'text-[var(--text-danger)]',
        border: 'border-rose-500/40',
      };
    default:
      return {
        bg: 'bg-[var(--neutral-soft)]',
        text: 'text-[var(--text)]',
        border: 'border-[var(--line)]',
      };
  }
}

export const DomainSearchPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryParam = searchParams.get('q') || '';

  // Active top-level tab
  const [activeTab, setActiveTab] = useState<TabMode>('search');

  // Search state
  const [domainInput, setDomainInput] = useState(queryParam);
  const [lastSubmittedDomain, setLastSubmittedDomain] = useState(queryParam);
  const [searching, setSearching] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [scanningExposures, setScanningExposures] = useState(false);
  const [exposureScanError, setExposureScanError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<DomainSearchResult | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [rateLimitCountdown, setRateLimitCountdown] = useState<number | null>(null);
  const [bypassInfo, setBypassInfo] = useState<DomainBypassStatusResponse | null>(null);

  // Collapsible sections (keyboard-accessible, persisted per session)
  const [collapsed, setCollapsed] = useState<Record<CollapsibleSectionKey, boolean>>(
    readInitialCollapsedState
  );

  // Managed domains state
  const [managedData, setManagedData] = useState<DomainListResponse | null>(null);
  const [loadingDomains, setLoadingDomains] = useState(false);
  const [managedError, setManagedError] = useState<string | null>(null);
  const [selectedManagedDomain, setSelectedManagedDomain] = useState<string | null>(null);
  const [newDomainInput, setNewDomainInput] = useState('');
  const [addingDomain, setAddingDomain] = useState(false);
  const [addDomainError, setAddDomainError] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [verifyMessage, setVerifyMessage] = useState<{ id: string; text: string; success: boolean } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // History state
  const [historyItems, setHistoryItems] = useState<DomainSearchHistoryItem[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // UI feedback (copy buttons)
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Load bypass status on mount
  useEffect(() => {
    searchService
      .getDomainBypassStatus()
      .then((info) => {
        setBypassInfo(info);
      })
      .catch(() => {});
  }, []);

  // Persist collapsible state in sessionStorage
  const toggleSection = (key: CollapsibleSectionKey) => {
    setCollapsed((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        sessionStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Non-blocking
      }
      return next;
    });
  };

  // Countdown timer for rate limiting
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

  // Handle URL query parameter on initial load or change
  useEffect(() => {
    if (queryParam && queryParam.trim()) {
      setDomainInput(queryParam.trim());
      handleExecuteSearch(queryParam.trim());
    }
  }, [queryParam]);

  // Load managed domains or history when switching tabs
  useEffect(() => {
    if (activeTab === 'managed') {
      loadManagedDomains();
    } else if (activeTab === 'history') {
      loadHistory(historyPage);
    }
  }, [activeTab, historyPage]);

  const loadManagedDomains = async (preselectDomain?: string | null) => {
    try {
      setLoadingDomains(true);
      setManagedError(null);
      const data = await domainService.listDomains();
      setManagedData(data);

      const targetPreselect = preselectDomain ?? selectedManagedDomain;
      if (targetPreselect) {
        const exists = data.domains.some(
          (d) => d.domain.toLowerCase() === targetPreselect.toLowerCase()
        );
        if (!exists) {
          setNewDomainInput(targetPreselect);
        }
      }
    } catch (err: any) {
      setManagedError(
        err.response?.data?.message || err.message || 'Failed to load verified domains.'
      );
    } finally {
      setLoadingDomains(false);
    }
  };

  const loadHistory = async (page = 1) => {
    try {
      setHistoryLoading(true);
      setHistoryError(null);
      const res = await searchService.getDomainSearchHistory(page, 10);
      setHistoryItems(res.history);
      setHistoryTotal(res.total);
    } catch (err: any) {
      setHistoryError(
        err.response?.data?.message || err.message || 'Failed to load search history.'
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey(null);
    }, 2000);
  };

  const handleOpenVerifyDomainTab = (domainName: string) => {
    const normalized = domainName.trim().toLowerCase();
    setSelectedManagedDomain(normalized);
    setNewDomainInput(normalized);
    setActiveTab('managed');
  };

  const handleExecuteSearch = async (domainToSearch: string, forceRefresh = false) => {
    const raw = domainToSearch.trim().toLowerCase();
    if (!raw) return;

    setLastSubmittedDomain(raw);
    setSearching(true);
    setSearchError(null);
    setExposureScanError(null);
    setRateLimitCountdown(null);

    // Update query param in URL
    setSearchParams({ q: raw });

    try {
      const result = await searchService.searchDomain(raw, forceRefresh);
      setSearchResult(result);
      setActiveTab('search');
    } catch (err: any) {
      if (err.response?.status === 429) {
        const retryAfter = parseInt(err.response.headers?.['retry-after'] || '60', 10);
        setRateLimitCountdown(retryAfter > 0 ? retryAfter : 60);
        setSearchError('Domain search rate limit reached. Please wait before searching again.');
      } else {
        setSearchError(
          err.response?.data?.message || err.message || 'Failed to complete domain search.'
        );
      }
    } finally {
      setSearching(false);
    }
  };

  /**
   * Re-runs check strictly against our own MongoDB catalog & live DNS (never refreshes global catalog).
   */
  const handleRerunDbAndDnsCheck = async () => {
    if (!searchResult?.domain) return;
    setRechecking(true);
    setSearchError(null);

    try {
      const result = await searchService.recheckDomain(searchResult.domain);
      setSearchResult(result);
    } catch (err: any) {
      if (err.response?.status === 429) {
        const retryAfter = parseInt(err.response.headers?.['retry-after'] || '60', 10);
        setRateLimitCountdown(retryAfter > 0 ? retryAfter : 60);
        setSearchError('Rate limit reached. Please wait before re-running the check.');
      } else {
        setSearchError(
          err.response?.data?.message || err.message || 'Failed to re-run database & DNS check.'
        );
      }
    } finally {
      setRechecking(false);
    }
  };

  /**
   * Explicitly scans real exposed accounts for an authenticated user's verified domain.
   */
  const handleScanExposures = async () => {
    if (!searchResult?.domain || !searchResult.isVerifiedDomain) return;
    setScanningExposures(true);
    setExposureScanError(null);

    try {
      const updatedExposures = await searchService.scanDomainExposures(searchResult.domain);
      setSearchResult((prev) =>
        prev
          ? {
              ...prev,
              exposedAccounts: updatedExposures,
            }
          : prev
      );
    } catch (err: any) {
      setExposureScanError(
        err.response?.data?.message || err.message || 'Failed to scan domain exposures.'
      );
    } finally {
      setScanningExposures(false);
    }
  };

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    const d = newDomainInput.trim().toLowerCase();
    if (!d) return;

    setAddingDomain(true);
    setAddDomainError(null);

    try {
      const added = await domainService.addDomain(d);
      setSelectedManagedDomain(added.domain);
      setNewDomainInput('');
      await loadManagedDomains(added.domain);
    } catch (err: any) {
      setAddDomainError(
        err.response?.data?.message || err.message || 'Failed to add domain.'
      );
    } finally {
      setAddingDomain(false);
    }
  };

  const handleVerifyDomain = async (domainId: string) => {
    setVerifyingId(domainId);
    setVerifyMessage(null);

    try {
      const res: VerifyDomainResponse = await domainService.verifyDomain(domainId);
      setVerifyMessage({
        id: domainId,
        text: res.message,
        success: res.status === 'verified',
      });
      await loadManagedDomains();
      if (res.status === 'verified' && searchResult && searchResult.domain === res.domain?.domain) {
        handleExecuteSearch(searchResult.domain, true);
      }
    } catch (err: any) {
      setVerifyMessage({
        id: domainId,
        text: err.response?.data?.message || err.message || 'Verification attempt failed.',
        success: false,
      });
      // Always refresh managed domains so lastCheckedAt, failure reason, and recheckDueAt update immediately
      await loadManagedDomains();
    } finally {
      setVerifyingId(null);
    }
  };

  const handleDeleteDomain = async (domainId: string, domainName: string) => {
    if (!window.confirm(`Are you sure you want to remove ${domainName}? This will stop ownership monitoring.`)) {
      return;
    }

    setDeletingId(domainId);
    try {
      await domainService.deleteDomain(domainId);
      if (selectedManagedDomain === domainName) {
        setSelectedManagedDomain(null);
      }
      await loadManagedDomains();
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || 'Failed to delete domain.');
    } finally {
      setDeletingId(null);
    }
  };

  const catalogStatusBadge = (() => {
    const status = searchResult?.catalogBreaches.searchStatus;
    if (status === 'error') {
      return {
        label: 'Lookup Error',
        cls: 'bg-[var(--danger-soft)] text-[var(--text-danger)] border-rose-500/30',
      };
    }
    if (status === 'matches_found' || (searchResult?.catalogBreaches.total || 0) > 0) {
      return {
        label: `${searchResult?.catalogBreaches.total || 0} Match(es) Found`,
        cls: 'bg-[var(--warning-soft)] text-[var(--text-warning)] border-amber-500/30',
      };
    }
    if (status === 'catalog_empty_not_synced') {
      return {
        label: 'Catalog Not Synced',
        cls: 'bg-[var(--neutral-soft)] text-[var(--text)] border-[var(--line)]',
      };
    }
    return {
      label: 'No Catalog Matches',
      cls: 'bg-[var(--info-soft)] text-[var(--text-info)] border-sky-500/30',
    };
  })();

  const exposureStatusBadge = (() => {
    const st = searchResult?.exposedAccounts.status;
    switch (st) {
      case 'verified_available':
        return {
          label: 'Verified & Available',
          cls: 'bg-[var(--danger-soft)] text-[var(--text-danger)] border-rose-500/30',
        };
      case 'demo_data':
        return {
          label: 'DEMO DATA',
          cls: 'bg-[var(--warning-soft)] text-[var(--text-warning)] border-amber-500/40',
        };
      case 'needs_api_key':
        return {
          label: 'API Key Needed',
          cls: 'bg-[var(--info-soft)] text-[var(--text-info)] border-sky-500/30',
        };
      case 'not_available_for_domain':
        return {
          label: 'Not Available',
          cls: 'bg-[var(--info-soft)] text-[var(--text-info)] border-sky-500/30',
        };
      case 'rate_limited':
        return {
          label: 'Rate Limited',
          cls: 'bg-[var(--warning-soft)] text-[var(--text-warning)] border-amber-500/30',
        };
      case 'error':
        return {
          label: 'Lookup Error',
          cls: 'bg-[var(--danger-soft)] text-[var(--text-danger)] border-rose-500/30',
        };
      default:
        return {
          label: 'Locked (Unverified)',
          cls: 'bg-[var(--warning-soft)] text-[var(--text-warning)] border-amber-500/30',
        };
    }
  })();

  return (
    <div className="space-y-6 pb-12 max-w-full overflow-x-hidden">
      {/* Top Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] break-words">
            Domain Exposure Search & Verification
          </h1>
          <p className="text-xs sm:text-sm text-[var(--muted)] mt-1">
            Search catalog breaches, analyze live DNS email-security posture, and verify domain ownership. Searches are saved in your account history.
          </p>
        </div>

        {/* Global Navigation Tabs (responsive at 375px) */}
        <div
          role="tablist"
          aria-label="Domain Search Views"
          className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-1 text-xs w-full md:w-auto"
        >
          <button
            role="tab"
            aria-selected={activeTab === 'search'}
            onClick={() => setActiveTab('search')}
            className={`flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-lg px-3 py-2 font-medium transition ${
              activeTab === 'search'
                ? 'bg-[var(--panel)] text-[var(--text)] shadow-sm'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span className="whitespace-nowrap">Search & Posture</span>
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'managed'}
            onClick={() => setActiveTab('managed')}
            className={`flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-lg px-3 py-2 font-medium transition ${
              activeTab === 'managed'
                ? 'bg-[var(--panel)] text-[var(--text)] shadow-sm'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            <Globe className="h-3.5 w-3.5 shrink-0" />
            <span className="whitespace-nowrap">Verified Domains</span>
            {managedData && managedData.total > 0 && (
              <span className="ml-1 rounded-full bg-[var(--purple-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-purple)]">
                {managedData.verifiedCount}/{managedData.total}
              </span>
            )}
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'history'}
            onClick={() => setActiveTab('history')}
            className={`flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-lg px-3 py-2 font-medium transition ${
              activeTab === 'history'
                ? 'bg-[var(--panel)] text-[var(--text)] shadow-sm'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span className="whitespace-nowrap">Search History</span>
          </button>
        </div>
      </div>

      {/* Main Search Input Form (Always Visible on Search Tab) */}
      {activeTab === 'search' && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-6 shadow-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleExecuteSearch(domainInput);
            }}
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 sm:h-5 sm:w-5 -translate-y-1/2 text-[var(--muted)]" />
              <input
                type="text"
                aria-label="Domain name"
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                placeholder="Enter domain name (e.g. adobe.com or example.com)..."
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] py-3 pl-10 sm:pl-12 pr-4 text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
              />
            </div>
            <button
              type="submit"
              disabled={searching || !domainInput.trim()}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-purple-600 px-6 py-3 text-sm font-semibold text-white shadow transition hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-50 shrink-0"
            >
              {searching ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Analyzing Domain...</span>
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  <span>Analyze Domain</span>
                </>
              )}
            </button>
          </form>

          {/* Quick Example Chips */}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
            <span>Quick search examples:</span>
            {['example.com', 'test-company.com', 'adobe.com', 'dropbox.com', 'linkedin.com'].map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setDomainInput(item);
                  handleExecuteSearch(item);
                }}
                className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1 text-xs text-[var(--text)] hover:border-purple-500 transition"
              >
                {item}
              </button>
            ))}
          </div>

          {/* Rate-limit feedback */}
          {rateLimitCountdown !== null && (
            <div
              role="status"
              className="mt-4 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-[var(--warning-soft)] p-3 text-xs text-[var(--text-warning)]"
            >
              <Clock className="h-4 w-4 shrink-0" />
              <span>
                Rate limited: please wait <strong>{rateLimitCountdown} seconds</strong> before executing another lookup.
              </span>
            </div>
          )}

          {/* API Error Banner with Retry button */}
          {searchError && (
            <div
              role="alert"
              className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-[var(--danger-soft)] p-3.5 text-xs text-[var(--text-danger)]"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span className="break-words">{searchError}</span>
              </div>
              {lastSubmittedDomain && (
                <button
                  type="button"
                  onClick={() => handleExecuteSearch(lastSubmittedDomain, true)}
                  disabled={searching || rateLimitCountdown !== null}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-[var(--panel)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-rose-400 transition shrink-0 disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* LOADING SKELETONS */}
      {/* ========================================================================= */}
      {activeTab === 'search' && searching && (
        <div className="space-y-6" aria-busy="true" aria-label="Analyzing domain">
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 animate-pulse">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-xl bg-[var(--panel-soft)]" />
              <div className="space-y-2 flex-1">
                <div className="h-5 w-48 rounded bg-[var(--panel-soft)]" />
                <div className="h-3 w-36 rounded bg-[var(--panel-soft)]" />
              </div>
            </div>
          </div>
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 space-y-4 animate-pulse"
            >
              <div className="h-5 w-56 rounded bg-[var(--panel-soft)]" />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="h-28 rounded-xl bg-[var(--panel-soft)]" />
                <div className="h-28 rounded-xl bg-[var(--panel-soft)]" />
                <div className="h-28 rounded-xl bg-[var(--panel-soft)]" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: SEARCH & POSTURE RESULTS */}
      {/* ========================================================================= */}
      {activeTab === 'search' && !searching && searchResult && (
        <div className="space-y-6">
          {/* Domain Summary Ribbon */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--purple-soft)] text-[var(--text-purple)]">
                <Globe className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-lg font-bold text-[var(--text)] break-all">
                    {searchResult.domain}
                  </h2>
                  {searchResult.isVerifiedDomain ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-[var(--success-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-success)]">
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                      Verified Domain
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-[var(--warning-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-warning)]">
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                      UNVERIFIED
                    </span>
                  )}
                  {searchResult.bypassActive && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-purple-500/40 bg-[var(--purple-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-purple)]">
                      <Sparkles className="h-3 w-3 shrink-0" />
                      TEST BYPASS ACTIVE
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--muted)] mt-1">
                  <strong className="text-[var(--text)] font-medium">Last scanned:</strong>{' '}
                  {new Date(searchResult.searchedAt).toLocaleString()}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => handleExecuteSearch(searchResult.domain, true)}
                disabled={searching || rechecking}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:border-purple-500 transition disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${searching ? 'animate-spin' : ''}`} />
                <span>Scan again</span>
              </button>

              {/* Non-blocking Verify action whenever domain is unverified (including bypass mode) */}
              {!searchResult.isVerifiedDomain && (
                <button
                  type="button"
                  onClick={() => handleOpenVerifyDomainTab(searchResult.domain)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/40 bg-[var(--purple-soft)] px-4 py-2 text-xs font-semibold text-[var(--text-purple)] hover:opacity-90 transition"
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>Verify this domain</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </button>
              )}
            </div>
          </div>

          {/* Development Bypass Disclosure Banner */}
          {searchResult.bypassActive && (
            <div className="flex items-start gap-3 rounded-2xl border border-purple-500/40 bg-[var(--purple-soft)] p-4 text-xs text-[var(--text)]">
              <Info className="h-4 w-4 shrink-0 text-[var(--text-purple)] mt-0.5" />
              <div className="space-y-1 min-w-0">
                <div className="font-semibold flex flex-wrap items-center gap-2">
                  <span>Development Testing Mode Active</span>
                  <span className="rounded bg-[var(--panel)] border border-purple-500/40 px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-purple)] uppercase tracking-wider">
                    BYPASS
                  </span>
                </div>
                <p className="leading-relaxed text-[var(--text)]">
                  Development testing mode is active. Public catalog & live DNS posture checks are unlocked without prior verification, and synthetic DEMO DATA is available only for test domains. Real third-party account exposures remain locked until genuine DNS TXT ownership is verified.
                </p>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* SECTION 1: CATALOG BREACHES */}
          {/* ================================================================= */}
          <section
            aria-labelledby="section-catalog-heading"
            className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-6 shadow-sm"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--line)]">
              <button
                type="button"
                id="section-catalog-heading"
                aria-expanded={!collapsed.catalog}
                aria-controls="section-catalog-body"
                onClick={() => toggleSection('catalog')}
                className="flex items-start sm:items-center gap-2.5 text-left group min-w-0"
              >
                <span className="mt-0.5 sm:mt-0 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-1 text-[var(--text)]">
                  {collapsed.catalog ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronUp className="h-4 w-4" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[var(--text)]">Breach Catalog Exposures</h3>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${catalogStatusBadge.cls}`}
                    >
                      {catalogStatusBadge.label}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--muted)] mt-0.5">
                    Historical breach incidents in our catalog attributing compromise to {searchResult.domain}.
                  </p>
                </div>
              </button>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleRerunDbAndDnsCheck}
                  disabled={rechecking || searching}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-purple-500 transition disabled:opacity-50"
                  title="Re-queries only our internal database catalog and live DNS records"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${rechecking ? 'animate-spin' : ''}`} />
                  <span>{rechecking ? 'Re-running...' : 'Re-run check'}</span>
                </button>
              </div>
            </div>

            {!collapsed.catalog && (
              <div id="section-catalog-body" className="mt-4 space-y-4">
                {/* Catalog Transparency Metadata Bar */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3">
                    <span className="text-[11px] font-medium text-[var(--muted)] block">
                      Data Source
                    </span>
                    <span className="font-semibold text-[var(--text)] mt-0.5 block break-words">
                      {searchResult.catalogBreaches.source}
                    </span>
                  </div>
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3">
                    <span className="text-[11px] font-medium text-[var(--muted)] block">
                      Last Catalog Sync
                    </span>
                    <span className="font-semibold text-[var(--text)] mt-0.5 block">
                      {searchResult.catalogBreaches.lastSyncedAt
                        ? new Date(searchResult.catalogBreaches.lastSyncedAt).toLocaleString()
                        : 'Not synced yet'}
                    </span>
                  </div>
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3">
                    <span className="text-[11px] font-medium text-[var(--muted)] block">
                      Total Records Checked
                    </span>
                    <span className="font-mono font-semibold text-[var(--text)] mt-0.5 block">
                      {typeof searchResult.catalogBreaches.totalRecordsChecked === 'number'
                        ? searchResult.catalogBreaches.totalRecordsChecked.toLocaleString()
                        : '0'}
                    </span>
                  </div>
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3">
                    <span className="text-[11px] font-medium text-[var(--muted)] block">
                      Search Status
                    </span>
                    <span className="font-semibold text-[var(--text)] mt-0.5 block">
                      {catalogStatusBadge.label}
                    </span>
                  </div>
                </div>

                {/* Mandatory Honest Catalog Coverage Note */}
                <div className="flex items-start gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3.5 text-xs text-[var(--text)]">
                  <Info className="h-4 w-4 shrink-0 text-[var(--text-info)] mt-0.5" />
                  <p className="leading-relaxed">
                    {searchResult.catalogBreaches.note ||
                      'No catalog breaches found only means no matching record exists in the currently synced catalog. It does not mean the domain was never breached.'}
                  </p>
                </div>

                {searchResult.catalogBreaches.searchStatus === 'error' ? (
                  <div className="rounded-xl border border-rose-500/40 bg-[var(--danger-soft)] p-5 text-center space-y-2">
                    <AlertTriangle className="mx-auto h-7 w-7 text-[var(--text-danger)]" />
                    <h4 className="text-sm font-semibold text-[var(--text)]">
                      Catalog lookup failed
                    </h4>
                    <p className="text-xs text-[var(--text)]">
                      Could not query the local breach catalog database. Use Re-run check to retry.
                    </p>
                  </div>
                ) : searchResult.catalogBreaches.total === 0 ? (
                  <div className="py-6 text-center rounded-xl border border-[var(--line)] bg-[var(--panel-soft)]">
                    <Database className="mx-auto h-8 w-8 text-[var(--text-info)] mb-2" />
                    <h4 className="text-sm font-semibold text-[var(--text)]">
                      No catalog breaches found for this domain
                    </h4>
                    <p className="text-xs text-[var(--muted)] max-w-md mx-auto mt-1 px-4">
                      No matching incident exists for {searchResult.domain} across the{' '}
                      {searchResult.catalogBreaches.totalRecordsChecked?.toLocaleString() || '0'} currently synced catalog records.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {/* Breach Timeline */}
                    <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text)] mb-3 flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-[var(--text-purple)]" />
                        Breach Timeline ({searchResult.catalogBreaches.items.length})
                      </h4>
                      <ol className="relative border-l border-[var(--line)] ml-2 space-y-4">
                        {searchResult.catalogBreaches.items.map((b: BreachItem) => (
                          <li key={`tl-${b.name}`} className="ml-5 relative">
                            <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-purple-500 ring-4 ring-[var(--panel-soft)]" />
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-xs font-bold text-[var(--text)] break-words">
                                  {b.name}
                                </span>
                                <span className="text-[11px] font-mono text-[var(--muted)]">
                                  {b.breachedDate ? new Date(b.breachedDate).toLocaleDateString() : 'Not reported'}
                                </span>
                              </div>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  b.severity === 'Critical' || b.severity === 'High'
                                    ? 'bg-[var(--danger-soft)] text-[var(--text-danger)]'
                                    : b.severity === 'Medium'
                                    ? 'bg-[var(--warning-soft)] text-[var(--text-warning)]'
                                    : 'bg-[var(--success-soft)] text-[var(--text-success)]'
                                }`}
                              >
                                {b.severity || 'Medium'}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--muted)]">
                              {(b.recordsCount ?? 0) > 0 && (
                                <span className="font-mono text-[var(--text)]">
                                  {(b.recordsCount ?? 0).toLocaleString()} records
                                </span>
                              )}
                              {b.industry && <span>• {b.industry}</span>}
                              {b.dataClasses && b.dataClasses.length > 0 && (
                                <span>• {b.dataClasses.slice(0, 4).join(', ')}</span>
                              )}
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>

                    {/* Full Catalog Matches Table */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[var(--line)] text-[var(--text)]">
                            <th className="py-2.5 px-3 font-semibold">Incident / Breach Name</th>
                            <th className="py-2.5 px-3 font-semibold">Breach Date</th>
                            <th className="py-2.5 px-3 font-semibold">Exposed Records</th>
                            <th className="py-2.5 px-3 font-semibold">Compromised Data Classes</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Severity</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--line)]">
                          {searchResult.catalogBreaches.items.map((b: BreachItem) => (
                            <tr key={b.name} className="hover:bg-[var(--panel-soft)] transition">
                              <td className="py-3 px-3">
                                <div className="flex items-center gap-2.5">
                                  <div>
                                    <div className="font-semibold text-[var(--text)]">{b.name}</div>
                                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                      {b.domain && <span className="text-[11px] text-[var(--muted)]">{b.domain}</span>}
                                      {b.industry && (
                                        <span className="text-[10px] text-[var(--text-purple)] bg-[var(--purple-soft)] border border-purple-500/30 px-1.5 rounded">
                                          {b.industry}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-3 text-[var(--text)]">
                                {b.breachedDate ? new Date(b.breachedDate).toLocaleDateString() : 'Unknown'}
                              </td>
                              <td className="py-3 px-3 font-mono text-[var(--text)]">
                                {b.recordsCount ? b.recordsCount.toLocaleString() : 'Not provided'}
                              </td>
                              <td className="py-3 px-3">
                                <div className="flex flex-wrap gap-1 max-w-xs">
                                  {b.dataClasses && b.dataClasses.length > 0 ? (
                                    b.dataClasses.slice(0, 3).map((dc) => (
                                      <span
                                        key={dc}
                                        className="rounded bg-[var(--panel-soft)] px-1.5 py-0.5 text-[10px] text-[var(--text)] border border-[var(--line)]"
                                      >
                                        {dc}
                                      </span>
                                    ))
                                  ) : (
                                    <span className="text-[var(--muted)]">Not specified</span>
                                  )}
                                  {b.dataClasses && b.dataClasses.length > 3 && (
                                    <span className="text-[10px] text-[var(--muted)]">
                                      +{b.dataClasses.length - 3} more
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                    b.severity === 'Critical' || b.severity === 'High'
                                      ? 'bg-[var(--danger-soft)] text-[var(--text-danger)]'
                                      : b.severity === 'Medium'
                                      ? 'bg-[var(--warning-soft)] text-[var(--text-warning)]'
                                      : 'bg-[var(--success-soft)] text-[var(--text-success)]'
                                  }`}
                                >
                                  {b.severity || 'Medium'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* ================================================================= */}
          {/* SECTION 2: DNS EMAIL-SECURITY POSTURE */}
          {/* ================================================================= */}
          <section
            aria-labelledby="section-dns-heading"
            className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-6 shadow-sm"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--line)]">
              <button
                type="button"
                id="section-dns-heading"
                aria-expanded={!collapsed.dns}
                aria-controls="section-dns-body"
                onClick={() => toggleSection('dns')}
                className="flex items-start sm:items-center gap-2.5 text-left min-w-0"
              >
                <span className="mt-0.5 sm:mt-0 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-1 text-[var(--text)]">
                  {collapsed.dns ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronUp className="h-4 w-4" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[var(--text)]">DNS Email-Security Posture</h3>
                    {searchResult.dnsPosture.securityGrade && (
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                          getGradeBadgeStyles(searchResult.dnsPosture.securityGrade.grade).bg
                        } ${getGradeBadgeStyles(searchResult.dnsPosture.securityGrade.grade).text} ${
                          getGradeBadgeStyles(searchResult.dnsPosture.securityGrade.grade).border
                        }`}
                      >
                        {searchResult.dnsPosture.securityGrade.grade === 'Could not be determined'
                          ? 'Could not be determined'
                          : `Grade ${searchResult.dnsPosture.securityGrade.grade}`}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--muted)] mt-0.5">
                    DNS-only audit of MX, SPF, DMARC, and common DKIM selectors for {searchResult.domain}.
                  </p>
                </div>
              </button>

              <div className="flex flex-wrap items-center gap-2 shrink-0 text-[11px]">
                {searchResult.dnsPosture.lastCheckedAt && (
                  <span className="font-mono text-[var(--text)] rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1">
                    Last checked: {new Date(searchResult.dnsPosture.lastCheckedAt).toLocaleString()}
                  </span>
                )}
                <span className="font-mono text-[var(--text)] rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1">
                  {searchResult.dnsPosture.cached ? `${searchResult.dnsPosture.source} (Cached)` : searchResult.dnsPosture.source}
                </span>
              </div>
            </div>

            {!collapsed.dns && (
              <div id="section-dns-body" className="mt-4 space-y-4">
                {/* Clear Plain Note / Disclaimer (WCAG AA Contrast) */}
                <div className="flex items-start gap-2.5 rounded-xl border border-sky-500/35 bg-[var(--info-soft)] p-3.5 text-xs text-[var(--text)]">
                  <Info className="h-4 w-4 shrink-0 text-[var(--text-info)] mt-0.5" />
                  <div>
                    <strong className="font-semibold text-[var(--text)]">Notice: </strong>
                    <span>{searchResult.dnsPosture.disclaimer}</span>
                  </div>
                </div>

                {/* Overall Email-Security Grade Breakdown Card */}
                {searchResult.dnsPosture.securityGrade && (
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 sm:p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div
                          className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border text-2xl font-extrabold ${
                            getGradeBadgeStyles(searchResult.dnsPosture.securityGrade.grade).bg
                          } ${getGradeBadgeStyles(searchResult.dnsPosture.securityGrade.grade).text} ${
                            getGradeBadgeStyles(searchResult.dnsPosture.securityGrade.grade).border
                          }`}
                        >
                          {searchResult.dnsPosture.securityGrade.grade === 'Could not be determined'
                            ? '?'
                            : searchResult.dnsPosture.securityGrade.grade}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-bold text-[var(--text)] flex items-center gap-1.5">
                              <Award className="h-4 w-4 text-[var(--text-purple)]" />
                              <span>
                                Overall Email-Security Grade:{' '}
                                {searchResult.dnsPosture.securityGrade.grade}
                              </span>
                            </h4>
                            {searchResult.dnsPosture.securityGrade.score !== null && (
                              <span className="rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 py-0.5 text-xs font-mono font-semibold text-[var(--text)]">
                                {searchResult.dnsPosture.securityGrade.score} /{' '}
                                {searchResult.dnsPosture.securityGrade.maxScore}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
                            {searchResult.dnsPosture.securityGrade.summary}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Transparent Contributing Factors */}
                    {searchResult.dnsPosture.securityGrade.factors.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[var(--line)]">
                        {searchResult.dnsPosture.securityGrade.factors.map((factor, idx) => (
                          <div
                            key={idx}
                            className="flex items-start justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="rounded bg-[var(--panel-soft)] border border-[var(--line)] px-1.5 py-0.5 text-[10px] font-mono font-bold text-[var(--text)]">
                                  {factor.category}
                                </span>
                                <span className="font-semibold text-[var(--text)]">
                                  {factor.label}
                                </span>
                              </div>
                              <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
                                {factor.detail}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                                factor.impact > 0
                                  ? 'bg-[var(--success-soft)] text-[var(--text-success)]'
                                  : factor.impact < 0
                                  ? 'bg-[var(--danger-soft)] text-[var(--text-danger)]'
                                  : 'bg-[var(--neutral-soft)] text-[var(--text)]'
                              }`}
                            >
                              {factor.impact > 0 ? `+${factor.impact}` : factor.impact}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Posture Cards Grid (MX, SPF, DMARC, DKIM) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* 1. MX Record Card */}
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 flex flex-col justify-between min-w-0">
                    <div>
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
                        <span className="text-xs font-bold text-[var(--text)] flex items-center gap-1.5">
                          <Mail className="h-4 w-4 text-[var(--text-purple)] shrink-0" />
                          MX Records
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            searchResult.dnsPosture.mx.lookupFailed
                              ? 'bg-[var(--danger-soft)] text-[var(--text-danger)] border-rose-500/30'
                              : searchResult.dnsPosture.mx.present
                              ? 'bg-[var(--success-soft)] text-[var(--text-success)] border-emerald-500/30'
                              : 'bg-[var(--warning-soft)] text-[var(--text-warning)] border-amber-500/30'
                          }`}
                        >
                          {searchResult.dnsPosture.mx.lookupFailed
                            ? 'Lookup Failed'
                            : searchResult.dnsPosture.mx.present
                            ? 'Configured'
                            : 'Missing'}
                        </span>
                      </div>

                      <p className="mt-2.5 text-xs text-[var(--text)] leading-relaxed">
                        {searchResult.dnsPosture.mx.details}
                      </p>

                      {((searchResult.dnsPosture.mx.servers && searchResult.dnsPosture.mx.servers.length > 0) ||
                        (searchResult.dnsPosture.mx.records && searchResult.dnsPosture.mx.records.length > 0)) && (
                        <div className="mt-3 space-y-1.5">
                          <span className="text-[11px] font-semibold text-[var(--muted)] uppercase tracking-wider block">
                            Mail Exchange Servers (Priority & Host)
                          </span>
                          <div className="max-h-36 overflow-y-auto space-y-1">
                            {searchResult.dnsPosture.mx.servers && searchResult.dnsPosture.mx.servers.length > 0
                              ? searchResult.dnsPosture.mx.servers.map((srv, i) => (
                                  <div
                                    key={i}
                                    className="flex items-center justify-between gap-2 rounded bg-[var(--panel)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text)] border border-[var(--line)]"
                                  >
                                    <span className="break-all">{srv.exchange}</span>
                                    <span className="shrink-0 rounded bg-[var(--panel-soft)] border border-[var(--line)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-purple)]">
                                      Priority {srv.priority}
                                    </span>
                                  </div>
                                ))
                              : searchResult.dnsPosture.mx.records.map((r, i) => (
                                  <div
                                    key={i}
                                    className="rounded bg-[var(--panel)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text)] break-all border border-[var(--line)]"
                                  >
                                    {r}
                                  </div>
                                ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 2. SPF Record Card */}
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 flex flex-col justify-between min-w-0">
                    <div>
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
                        <span className="text-xs font-bold text-[var(--text)] flex items-center gap-1.5">
                          <Shield className="h-4 w-4 text-[var(--text-purple)] shrink-0" />
                          SPF Record
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            searchResult.dnsPosture.spf.lookupFailed ||
                            searchResult.dnsPosture.spf.multipleRecords ||
                            searchResult.dnsPosture.spf.policyMechanism === '+all'
                              ? 'bg-[var(--danger-soft)] text-[var(--text-danger)] border-rose-500/30'
                              : searchResult.dnsPosture.spf.status === 'valid'
                              ? 'bg-[var(--success-soft)] text-[var(--text-success)] border-emerald-500/30'
                              : searchResult.dnsPosture.spf.present
                              ? 'bg-[var(--warning-soft)] text-[var(--text-warning)] border-amber-500/30'
                              : 'bg-[var(--danger-soft)] text-[var(--text-danger)] border-rose-500/30'
                          }`}
                        >
                          {searchResult.dnsPosture.spf.strength ||
                            (searchResult.dnsPosture.spf.present ? 'Detected' : 'Missing')}
                        </span>
                      </div>

                      {/* Multiple SPF Records Error Alert */}
                      {searchResult.dnsPosture.spf.multipleRecords && (
                        <div className="mt-2.5 rounded-lg border border-rose-500/40 bg-[var(--danger-soft)] p-2.5 text-xs text-[var(--text-danger)] font-medium">
                          Multiple SPF records ({searchResult.dnsPosture.spf.recordsFoundCount}) detected. Domains must only publish a single v=spf1 record.
                        </div>
                      )}

                      <p className="mt-2.5 text-xs text-[var(--text)] leading-relaxed">
                        {searchResult.dnsPosture.spf.details}
                      </p>

                      {/* SPF Lookup Counter Badge */}
                      {searchResult.dnsPosture.spf.present &&
                        typeof searchResult.dnsPosture.spf.lookupCount === 'number' && (
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-mono font-semibold ${
                                searchResult.dnsPosture.spf.exceedsLookupLimit ||
                                searchResult.dnsPosture.spf.loopDetected
                                  ? 'bg-[var(--danger-soft)] text-[var(--text-danger)] border-rose-500/40'
                                  : 'bg-[var(--panel)] text-[var(--text)] border-[var(--line)]'
                              }`}
                            >
                              DNS Lookups: {searchResult.dnsPosture.spf.lookupCount} / 10
                            </span>
                            {searchResult.dnsPosture.spf.loopDetected && (
                              <span className="rounded-lg bg-[var(--danger-soft)] text-[var(--text-danger)] border border-rose-500/40 px-2 py-1 text-[11px] font-semibold">
                                Include Loop Detected
                              </span>
                            )}
                          </div>
                        )}

                      {searchResult.dnsPosture.spf.record && (
                        <div className="mt-3">
                          <span className="text-[11px] font-semibold text-[var(--muted)] uppercase tracking-wider block">
                            Published SPF TXT Value
                          </span>
                          <div className="mt-1 rounded bg-[var(--panel)] p-2.5 font-mono text-[11px] text-[var(--text)] break-all border border-[var(--line)]">
                            {searchResult.dnsPosture.spf.record}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 3. DMARC Record Card */}
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 flex flex-col justify-between min-w-0">
                    <div>
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
                        <span className="text-xs font-bold text-[var(--text)] flex items-center gap-1.5">
                          <ShieldCheck className="h-4 w-4 text-[var(--text-purple)] shrink-0" />
                          DMARC Policy
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            searchResult.dnsPosture.dmarc.lookupFailed
                              ? 'bg-[var(--danger-soft)] text-[var(--text-danger)] border-rose-500/30'
                              : searchResult.dnsPosture.dmarc.policy === 'reject'
                              ? 'bg-[var(--success-soft)] text-[var(--text-success)] border-emerald-500/30'
                              : searchResult.dnsPosture.dmarc.policy === 'quarantine'
                              ? 'bg-[var(--info-soft)] text-[var(--text-info)] border-sky-500/30'
                              : searchResult.dnsPosture.dmarc.policy === 'none'
                              ? 'bg-[var(--warning-soft)] text-[var(--text-warning)] border-amber-500/30'
                              : 'bg-[var(--danger-soft)] text-[var(--text-danger)] border-rose-500/30'
                          }`}
                        >
                          {searchResult.dnsPosture.dmarc.lookupFailed
                            ? 'Lookup Failed'
                            : searchResult.dnsPosture.dmarc.present && searchResult.dnsPosture.dmarc.policy
                            ? `p=${searchResult.dnsPosture.dmarc.policy}`
                            : 'Missing'}
                        </span>
                      </div>

                      <p className="mt-2.5 text-xs text-[var(--text)] leading-relaxed">
                        {searchResult.dnsPosture.dmarc.details}
                      </p>

                      {/* Detailed DMARC Tag Explanations (p, sp, pct, rua, ruf, adkim, aspf) */}
                      {searchResult.dnsPosture.dmarc.parsedTags &&
                        searchResult.dnsPosture.dmarc.parsedTags.length > 0 && (
                          <div className="mt-3 space-y-1.5">
                            <span className="text-[11px] font-semibold text-[var(--muted)] uppercase tracking-wider block">
                              DMARC Tag Breakdown
                            </span>
                            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                              {searchResult.dnsPosture.dmarc.parsedTags.map((t) => (
                                <div
                                  key={t.tag}
                                  className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2 text-[11px]"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-1">
                                    <span className="font-semibold text-[var(--text)]">
                                      {t.label}
                                    </span>
                                    <span className="font-mono font-semibold text-[var(--text-purple)] break-all">
                                      {t.value}
                                    </span>
                                  </div>
                                  <p className="text-[var(--muted)] mt-0.5 leading-relaxed">
                                    {t.explanation}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                      {searchResult.dnsPosture.dmarc.record && (
                        <div className="mt-3">
                          <span className="text-[11px] font-semibold text-[var(--muted)] uppercase tracking-wider block">
                            _dmarc TXT Record
                          </span>
                          <div className="mt-1 rounded bg-[var(--panel)] p-2.5 font-mono text-[11px] text-[var(--text)] break-all border border-[var(--line)]">
                            {searchResult.dnsPosture.dmarc.record}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 4. DKIM Common Selectors Card */}
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 flex flex-col justify-between min-w-0">
                    <div>
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
                        <span className="text-xs font-bold text-[var(--text)] flex items-center gap-1.5">
                          <Key className="h-4 w-4 text-[var(--text-purple)] shrink-0" />
                          DKIM Common Selectors
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            searchResult.dnsPosture.dkim?.status === 'found'
                              ? 'bg-[var(--success-soft)] text-[var(--text-success)] border-emerald-500/30'
                              : searchResult.dnsPosture.dkim?.status === 'lookup_failed'
                              ? 'bg-[var(--danger-soft)] text-[var(--text-danger)] border-rose-500/30'
                              : 'bg-[var(--neutral-soft)] text-[var(--text)] border-[var(--line)]'
                          }`}
                        >
                          {searchResult.dnsPosture.dkim?.status === 'found'
                            ? `${searchResult.dnsPosture.dkim.foundSelectors.length} Found`
                            : searchResult.dnsPosture.dkim?.status === 'lookup_failed'
                            ? 'Lookup Failed'
                            : 'None of Checked Found'}
                        </span>
                      </div>

                      <p className="mt-2.5 text-xs text-[var(--text)] leading-relaxed">
                        {searchResult.dnsPosture.dkim?.details ||
                          'Not finding a selector does not mean DKIM is absent.'}
                      </p>

                      {searchResult.dnsPosture.dkim?.checkedSelectors && (
                        <div className="mt-3">
                          <span className="text-[11px] font-semibold text-[var(--muted)] uppercase tracking-wider block">
                            Common Selectors Queried
                          </span>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {searchResult.dnsPosture.dkim.checkedSelectors.map((sel) => {
                              const matched = searchResult.dnsPosture.dkim?.foundSelectors.find(
                                (f) => f.selector === sel
                              );
                              return (
                                <span
                                  key={sel}
                                  className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${
                                    matched
                                      ? matched.revoked
                                        ? 'bg-[var(--warning-soft)] text-[var(--text-warning)] border-amber-500/40'
                                        : 'bg-[var(--success-soft)] text-[var(--text-success)] border-emerald-500/40'
                                      : 'bg-[var(--panel)] text-[var(--muted)] border-[var(--line)]'
                                  }`}
                                >
                                  {sel}
                                  {matched ? (matched.revoked ? ' (revoked)' : ' ✓') : ''}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {searchResult.dnsPosture.dkim &&
                        searchResult.dnsPosture.dkim.foundSelectors.length > 0 && (
                          <div className="mt-3 space-y-1.5">
                            <span className="text-[11px] font-semibold text-[var(--muted)] uppercase tracking-wider block">
                              Discovered DKIM Keys
                            </span>
                            {searchResult.dnsPosture.dkim.foundSelectors.map((match) => (
                              <div
                                key={match.selector}
                                className="rounded bg-[var(--panel)] p-2 font-mono text-[10px] text-[var(--text)] border border-[var(--line)] break-all"
                              >
                                <span className="font-bold text-[var(--text-purple)]">
                                  {match.selector}._domainkey.{searchResult.domain}:{' '}
                                </span>
                                {match.record.slice(0, 140)}
                                {match.record.length > 140 ? '…' : ''}
                              </div>
                            ))}
                          </div>
                        )}
                    </div>

                    <div className="mt-3 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2.5 text-[11px] text-[var(--muted)] leading-relaxed">
                      {searchResult.dnsPosture.dkim?.note ||
                        'Not finding a selector does not mean DKIM is absent; custom selectors may be configured.'}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* ================================================================= */}
          {/* SECTION 3: EXPOSED ACCOUNTS */}
          {/* ================================================================= */}
          <section
            aria-labelledby="section-accounts-heading"
            className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-6 shadow-sm"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--line)]">
              <button
                type="button"
                id="section-accounts-heading"
                aria-expanded={!collapsed.accounts}
                aria-controls="section-accounts-body"
                onClick={() => toggleSection('accounts')}
                className="flex items-start sm:items-center gap-2.5 text-left min-w-0"
              >
                <span className="mt-0.5 sm:mt-0 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-1 text-[var(--text)]">
                  {collapsed.accounts ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronUp className="h-4 w-4" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[var(--text)]">Exposed Employee Accounts</h3>
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${exposureStatusBadge.cls}`}>
                      {exposureStatusBadge.label}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--muted)] mt-0.5">
                    Verified-only account-level breach lookups for mailboxes under @{searchResult.domain}.
                  </p>
                </div>
              </button>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {searchResult.isVerifiedDomain && (
                  <button
                    type="button"
                    onClick={handleScanExposures}
                    disabled={scanningExposures}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-3.5 py-2 text-xs font-semibold text-white shadow hover:bg-purple-500 transition disabled:opacity-50"
                  >
                    {scanningExposures ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Scanning exposures...</span>
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="h-3.5 w-3.5" />
                        <span>Scan exposures</span>
                      </>
                    )}
                  </button>
                )}
                <span className="text-[11px] font-mono text-[var(--text)] rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1">
                  {searchResult.exposedAccounts.source}
                </span>
              </div>
            </div>

            {!collapsed.accounts && (
              <div id="section-accounts-body" className="mt-4 space-y-4">
                {/* Explicit exposure scan error with retry */}
                {exposureScanError && (
                  <div
                    role="alert"
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-[var(--danger-soft)] p-3.5 text-xs text-[var(--text-danger)]"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{exposureScanError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleScanExposures}
                      disabled={scanningExposures}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-[var(--panel)] px-3 py-1 text-xs font-semibold text-[var(--text)] shrink-0"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Retry</span>
                    </button>
                  </div>
                )}

                {/* Condition 1: Domain is unverified by this user */}
                {searchResult.exposedAccounts.status === 'unverified' && (
                  <div className="rounded-2xl border border-amber-500/35 bg-[var(--warning-soft)] p-6 text-center">
                    <Lock className="mx-auto h-9 w-9 text-[var(--text-warning)] mb-3" />
                    <h4 className="text-base font-bold text-[var(--text)]">
                      {searchResult.bypassActive
                        ? 'Account Exposure: Real Third-Party Domains Require Genuine Ownership'
                        : 'Domain Ownership Verification Required'}
                    </h4>
                    <p className="text-xs text-[var(--text)] max-w-lg mx-auto mt-2 leading-relaxed">
                      {searchResult.bypassActive
                        ? 'Development testing mode is active, but real employee account disclosures remain strictly locked without DNS TXT ownership verification. To preview the account table safely, analyze a test domain (e.g. example.com, test.com, test-company.com).'
                        : 'To view exposed employee credentials for this domain, verify domain ownership via DNS TXT record. This prevents unauthorized corporate reconnaissance.'}
                    </p>
                    <div className="mt-5 flex flex-col sm:flex-row items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleOpenVerifyDomainTab(searchResult.domain)}
                        className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-5 py-2.5 text-xs font-semibold text-white shadow hover:bg-purple-500 transition"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        <span>Verify this domain</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                    {searchResult.bypassActive && (
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                        <span className="text-xs text-[var(--muted)]">
                          Quick test domains with DEMO DATA:
                        </span>
                        {['example.com', 'test.com', 'test-company.com'].map((td) => (
                          <button
                            key={td}
                            type="button"
                            onClick={() => {
                              setDomainInput(td);
                              handleExecuteSearch(td);
                            }}
                            className="rounded-lg border border-purple-500/40 bg-[var(--panel)] px-2.5 py-1 text-xs font-semibold text-[var(--text-purple)] hover:border-purple-400 transition"
                          >
                            {td}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Condition 1.5: Synthetic Demo Data in Development Bypass Mode */}
                {searchResult.exposedAccounts.status === 'demo_data' && (
                  <div className="space-y-4">
                    <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-[var(--warning-soft)] p-4 text-xs text-[var(--text)]">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--text-warning)] mt-0.5" />
                      <div className="space-y-1 min-w-0">
                        <div className="font-semibold flex flex-wrap items-center gap-2">
                          <span>DEMO DATA: Synthetic Test Exposures</span>
                          <span className="rounded border border-amber-500/40 bg-[var(--panel)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-warning)] uppercase tracking-wider">
                            DEMO ONLY
                          </span>
                        </div>
                        <p className="leading-relaxed">
                          {searchResult.exposedAccounts.disclosure ||
                            'Development testing mode is active. Displaying synthetic test records for test domain. These records are not real breach discoveries.'}
                        </p>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[var(--line)] text-[var(--text)]">
                            <th className="py-2.5 px-3 font-semibold">Masked Email</th>
                            <th className="py-2.5 px-3 font-semibold">Breach Source</th>
                            <th className="py-2.5 px-3 font-semibold">Incident Date</th>
                            <th className="py-2.5 px-3 font-semibold">Compromised Data Types</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Label</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--line)]">
                          {searchResult.exposedAccounts.accounts.map((acc, idx) => (
                            <tr key={idx} className="hover:bg-[var(--panel-soft)] transition">
                              <td className="py-3 px-3 font-mono font-medium text-[var(--text)]">
                                {acc.maskedEmail}
                              </td>
                              <td className="py-3 px-3 font-semibold text-[var(--text)]">
                                {acc.breachName}
                              </td>
                              <td className="py-3 px-3 text-[var(--text)]">
                                {acc.breachedDate ? new Date(acc.breachedDate).toLocaleDateString() : 'Not provided'}
                              </td>
                              <td className="py-3 px-3">
                                <div className="flex flex-wrap gap-1 max-w-xs">
                                  {acc.xposedData && acc.xposedData.length > 0 ? (
                                    acc.xposedData.map((d) => (
                                      <span
                                        key={d}
                                        className="rounded bg-[var(--panel-soft)] px-1.5 py-0.5 text-[10px] text-[var(--text)] border border-[var(--line)]"
                                      >
                                        {d}
                                      </span>
                                    ))
                                  ) : (
                                    <span className="text-[var(--muted)]">Not specified</span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right">
                                <span className="rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-warning)] border border-amber-500/40">
                                  DEMO DATA
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Condition 2: Domain verified but API Key is missing on backend */}
                {searchResult.exposedAccounts.status === 'needs_api_key' && (
                  <div className="rounded-2xl border border-sky-500/35 bg-[var(--info-soft)] p-6 text-center">
                    <KeyRound className="mx-auto h-9 w-9 text-[var(--text-info)] mb-3" />
                    <h4 className="text-base font-bold text-[var(--text)]">
                      API Key Configuration Required
                    </h4>
                    <p className="text-xs text-[var(--text)] max-w-lg mx-auto mt-2 leading-relaxed">
                      {searchResult.exposedAccounts.message}
                    </p>
                  </div>
                )}

                {/* Condition 3: Rate Limited */}
                {searchResult.exposedAccounts.status === 'rate_limited' && (
                  <div className="rounded-2xl border border-amber-500/40 bg-[var(--warning-soft)] p-6 text-center">
                    <Clock className="mx-auto h-9 w-9 text-[var(--text-warning)] mb-3" />
                    <h4 className="text-base font-bold text-[var(--text)]">Rate Limit Reached</h4>
                    <p className="text-xs text-[var(--text)] max-w-md mx-auto mt-2">
                      {searchResult.exposedAccounts.message}
                    </p>
                  </div>
                )}

                {/* Condition 3.5: Provider Error */}
                {searchResult.exposedAccounts.status === 'error' && (
                  <div className="rounded-2xl border border-rose-500/40 bg-[var(--danger-soft)] p-6 text-center space-y-3">
                    <AlertTriangle className="mx-auto h-9 w-9 text-[var(--text-danger)]" />
                    <h4 className="text-base font-bold text-[var(--text)]">Exposure Lookup Failed</h4>
                    <p className="text-xs text-[var(--text)] max-w-md mx-auto">
                      {searchResult.exposedAccounts.message}
                    </p>
                    {searchResult.isVerifiedDomain && (
                      <button
                        type="button"
                        onClick={handleScanExposures}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-[var(--panel)] px-4 py-2 text-xs font-semibold text-[var(--text)]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Retry Scan</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Condition 4: Not available for domain in upstream provider account */}
                {searchResult.exposedAccounts.status === 'not_available_for_domain' && (
                  <div className="rounded-2xl border border-sky-500/35 bg-[var(--info-soft)] p-6 text-center">
                    <Info className="mx-auto h-9 w-9 text-[var(--text-info)] mb-3" />
                    <h4 className="text-base font-bold text-[var(--text)]">
                      Data Not Available For This Domain
                    </h4>
                    <p className="text-xs font-semibold text-[var(--text)] max-w-lg mx-auto mt-2 leading-relaxed">
                      We could not check exposed accounts for this domain with the current data source.
                    </p>
                    <p className="text-xs text-[var(--muted)] max-w-lg mx-auto mt-1 leading-relaxed">
                      {searchResult.exposedAccounts.message}
                    </p>
                  </div>
                )}

                {/* Condition 5: Verified and real provider data available */}
                {searchResult.exposedAccounts.status === 'verified_available' &&
                  searchResult.exposedAccounts.accounts.length > 0 && (
                    <div className="space-y-4">
                      {/* Render ONLY metrics genuinely returned by provider */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {typeof searchResult.exposedAccounts.totalExposed === 'number' && (
                          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3">
                            <span className="text-[11px] font-medium text-[var(--muted)] block">
                              Total Exposed Accounts
                            </span>
                            <span className="text-lg font-bold font-mono text-[var(--text-danger)] mt-0.5 block">
                              {searchResult.exposedAccounts.totalExposed.toLocaleString()}
                            </span>
                          </div>
                        )}
                        {typeof searchResult.exposedAccounts.uniqueBreachCount === 'number' && (
                          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3">
                            <span className="text-[11px] font-medium text-[var(--muted)] block">
                              Unique Breaches
                            </span>
                            <span className="text-lg font-bold font-mono text-[var(--text)] mt-0.5 block">
                              {searchResult.exposedAccounts.uniqueBreachCount.toLocaleString()}
                            </span>
                          </div>
                        )}
                        {searchResult.exposedAccounts.dataCategories &&
                          searchResult.exposedAccounts.dataCategories.length > 0 && (
                            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3">
                              <span className="text-[11px] font-medium text-[var(--muted)] block mb-1">
                                Data Categories
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {searchResult.exposedAccounts.dataCategories.map((cat) => (
                                  <span
                                    key={cat}
                                    className="rounded bg-[var(--panel)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text)] border border-[var(--line)]"
                                  >
                                    {cat}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[var(--line)] text-[var(--text)]">
                              <th className="py-2.5 px-3 font-semibold">Masked Email</th>
                              <th className="py-2.5 px-3 font-semibold">Breach Name</th>
                              <th className="py-2.5 px-3 font-semibold">Breach Date</th>
                              <th className="py-2.5 px-3 font-semibold">Data Categories</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--line)]">
                            {searchResult.exposedAccounts.accounts.map((acc, idx) => (
                              <tr key={idx} className="hover:bg-[var(--panel-soft)] transition">
                                <td className="py-3 px-3 font-mono font-medium text-[var(--text)]">
                                  {acc.maskedEmail}
                                </td>
                                <td className="py-3 px-3 font-semibold text-[var(--text)]">
                                  {acc.breachName}
                                </td>
                                <td className="py-3 px-3 text-[var(--text)]">
                                  {acc.breachedDate
                                    ? new Date(acc.breachedDate).toLocaleDateString()
                                    : 'Not provided by provider'}
                                </td>
                                <td className="py-3 px-3">
                                  <div className="flex flex-wrap gap-1 max-w-xs">
                                    {acc.xposedData && acc.xposedData.length > 0 ? (
                                      acc.xposedData.map((d) => (
                                        <span
                                          key={d}
                                          className="rounded bg-[var(--panel-soft)] px-1.5 py-0.5 text-[10px] text-[var(--text)] border border-[var(--line)]"
                                        >
                                          {d}
                                        </span>
                                      ))
                                    ) : (
                                      <span className="text-[var(--muted)]">Not provided</span>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: MANAGED & VERIFIED DOMAINS */}
      {/* ========================================================================= */}
      {activeTab === 'managed' && (
        <div className="space-y-6">
          {/* Preselected domain prompt from result card */}
          {selectedManagedDomain && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-purple-500/40 bg-[var(--purple-soft)] p-4 text-xs text-[var(--text)]">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="h-4 w-4 text-[var(--text-purple)] shrink-0" />
                <span className="break-words">
                  Verification selected for <strong>{selectedManagedDomain}</strong>.{' '}
                  {managedData?.domains.some((d) => d.domain === selectedManagedDomain)
                    ? 'Follow the DNS TXT instructions on the highlighted domain card below.'
                    : 'Submit the form below to generate your DNS TXT verification token.'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedManagedDomain(null)}
                className="text-xs font-semibold text-[var(--text-purple)] hover:underline shrink-0 self-end sm:self-center"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Managed Domains Overview Ribbon */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
              <span className="text-xs text-[var(--muted)]">Total Domains</span>
              <div className="text-xl font-bold text-[var(--text)] mt-1">
                {managedData?.total || 0}{' '}
                <span className="text-xs font-normal text-[var(--muted)]">
                  / {managedData?.maxLimit || 1} allowed
                </span>
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
              <span className="text-xs text-[var(--muted)]">Verified Domains</span>
              <div className="text-xl font-bold text-[var(--text-success)] mt-1">
                {managedData?.verifiedCount || 0}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
              <span className="text-xs text-[var(--muted)]">Unverified Domains</span>
              <div className="text-xl font-bold text-[var(--text-warning)] mt-1">
                {managedData?.unverifiedCount || 0}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
              <span className="text-xs text-[var(--muted)]">Verification Method</span>
              <div className="text-sm font-semibold text-[var(--text)] mt-1 flex items-center gap-1.5">
                <FileCode className="h-4 w-4 text-[var(--text-purple)] shrink-0" />
                DNS TXT Record
              </div>
            </div>
          </div>

          {/* Add Domain Form Card */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-6 shadow-sm">
            <h3 className="text-base font-bold text-[var(--text)]">Add Domain for Ownership Verification</h3>
            <p className="text-xs text-[var(--muted)] mt-1">
              Add your organizational domain to generate a unique DNS TXT verification token and unlock account-level exposure monitoring.
            </p>

            <form onSubmit={handleAddDomain} className="mt-4 flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                aria-label="Add domain for verification"
                value={newDomainInput}
                onChange={(e) => setNewDomainInput(e.target.value)}
                placeholder="domain.com (e.g. acmecorp.com)"
                className="flex-1 min-w-0 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:border-purple-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={addingDomain || !newDomainInput.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-purple-600 px-5 py-2.5 text-xs font-semibold text-white shadow hover:bg-purple-500 transition disabled:opacity-50 shrink-0"
              >
                {addingDomain ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Adding...</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    <span>Add Domain</span>
                  </>
                )}
              </button>
            </form>

            {addDomainError && (
              <div
                role="alert"
                className="mt-3 flex items-center gap-2 rounded-xl border border-rose-500/40 bg-[var(--danger-soft)] p-3 text-xs text-[var(--text-danger)]"
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{addDomainError}</span>
              </div>
            )}
          </div>

          {/* Managed Domains Error Banner with Retry */}
          {managedError && (
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-[var(--danger-soft)] p-4 text-xs text-[var(--text-danger)]"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{managedError}</span>
              </div>
              <button
                type="button"
                onClick={() => loadManagedDomains()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-[var(--panel)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* Managed Domains List */}
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-[var(--text)] uppercase tracking-wider">
              Configured Domains
            </h3>

            {loadingDomains && !managedData ? (
              <div className="space-y-3" aria-busy="true">
                {[1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-36 rounded-2xl border border-[var(--line)] bg-[var(--panel)] animate-pulse"
                  />
                ))}
              </div>
            ) : managedData?.domains.length === 0 ? (
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-8 text-center">
                <Globe className="mx-auto h-8 w-8 text-[var(--muted)] mb-2" />
                <h4 className="text-sm font-semibold text-[var(--text)]">No domains added yet</h4>
                <p className="text-xs text-[var(--muted)] max-w-sm mx-auto mt-1">
                  Add your primary domain above to verify ownership and monitor DNS TXT verification status.
                </p>
              </div>
            ) : (
              managedData?.domains.map((domain: DomainDto) => {
                const isPreselected =
                  selectedManagedDomain &&
                  domain.domain.toLowerCase() === selectedManagedDomain.toLowerCase();
                const hasFailedCheck =
                  domain.status === 'unverified' &&
                  Boolean(domain.lastCheckedAt && domain.lastVerificationReason);

                return (
                  <div
                    key={domain.id}
                    className={`rounded-2xl border bg-[var(--panel)] p-4 sm:p-6 shadow-sm space-y-4 transition ${
                      isPreselected
                        ? 'border-purple-500 ring-1 ring-purple-500/50'
                        : 'border-[var(--line)]'
                    }`}
                  >
                    {/* Domain Top Bar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start sm:items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--purple-soft)] text-[var(--text-purple)]">
                          <Globe className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-base font-bold text-[var(--text)] break-all">
                              {domain.domain}
                            </h4>
                            {domain.status === 'verified' ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-[var(--success-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-success)]">
                                <CheckCircle2 className="h-3 w-3 shrink-0" />
                                Verified
                              </span>
                            ) : hasFailedCheck ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-[var(--danger-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-danger)]">
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                                Verification Failed
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-[var(--warning-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-warning)]">
                                <Clock className="h-3 w-3 shrink-0" />
                                Pending DNS Verification
                              </span>
                            )}
                            {isPreselected && (
                              <span className="rounded-full border border-purple-500/40 bg-[var(--purple-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-purple)]">
                                Preselected
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[var(--muted)] mt-1 flex flex-wrap gap-x-3 gap-y-1">
                            <span>Added: {new Date(domain.createdAt).toLocaleDateString()}</span>
                            <span>
                              Last verification check:{' '}
                              <strong className="text-[var(--text)] font-medium">
                                {domain.lastCheckedAt
                                  ? new Date(domain.lastCheckedAt).toLocaleString()
                                  : 'Not checked yet'}
                              </strong>
                            </span>
                            {domain.verifiedAt && (
                              <span>
                                Verified: {new Date(domain.verifiedAt).toLocaleDateString()}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setDomainInput(domain.domain);
                            handleExecuteSearch(domain.domain);
                          }}
                          className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-purple-500 transition"
                        >
                          Analyze Posture
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${domain.domain}`}
                          onClick={() => handleDeleteDomain(domain.id, domain.domain)}
                          disabled={deletingId === domain.id}
                          className="rounded-xl border border-rose-500/35 bg-[var(--danger-soft)] px-3 py-1.5 text-xs font-medium text-[var(--text-danger)] hover:opacity-90 transition disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Stored Failure Reason & Re-check Schedule for Failed / Pending Unverified States */}
                    {domain.status === 'unverified' && (
                      <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3.5 text-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[var(--text)]">
                              Verification Status Detail:
                            </span>
                            {domain.lastVerificationFailureType && (
                              <span className="rounded-full border border-rose-500/35 bg-[var(--danger-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-danger)]">
                                {FAILURE_TYPE_LABELS[domain.lastVerificationFailureType] ||
                                  domain.lastVerificationFailureType}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-[var(--muted)]">
                            Next re-check due:{' '}
                            <strong className="text-[var(--text)] font-medium">
                              {domain.recheckDueAt
                                ? new Date(domain.recheckDueAt).toLocaleString()
                                : 'Manual check pending DNS TXT setup'}
                            </strong>
                          </span>
                        </div>
                        <p className="text-[var(--text)] leading-relaxed break-words">
                          {domain.lastVerificationReason
                            ? domain.lastVerificationReason
                            : 'Pending initial DNS verification. Publish the TXT record below and click "Verify DNS Record Now".'}
                        </p>
                      </div>
                    )}

                    {/* Verification Notice Banner if just clicked verify */}
                    {verifyMessage && verifyMessage.id === domain.id && (
                      <div
                        role="status"
                        className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                          verifyMessage.success
                            ? 'border-emerald-500/40 bg-[var(--success-soft)] text-[var(--text-success)]'
                            : 'border-amber-500/40 bg-[var(--warning-soft)] text-[var(--text-warning)]'
                        }`}
                      >
                        {verifyMessage.success ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                        )}
                        <span className="break-words">{verifyMessage.text}</span>
                      </div>
                    )}

                    {/* TXT Verification Instructions Card (shown if unverified) */}
                    {domain.status === 'unverified' && (
                      <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 space-y-3">
                        <div>
                          <h5 className="text-xs font-bold text-[var(--text)]">DNS TXT Record Setup</h5>
                          <p className="text-[11px] text-[var(--muted)] mt-0.5">
                            Add this TXT record to your DNS management console (Cloudflare, Route53, GoDaddy, etc.) to prove ownership:
                          </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                          {/* Host/Name */}
                          <div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3">
                            <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                              <span>Host / Name</span>
                              <button
                                type="button"
                                onClick={() => copyToClipboard(domain.txtRecordName, `name-${domain.id}`)}
                                className="inline-flex items-center gap-1 text-[var(--text-purple)] font-semibold hover:underline"
                              >
                                {copiedKey === `name-${domain.id}` ? (
                                  <>
                                    <Check className="h-3 w-3 text-[var(--text-success)]" />
                                    <span className="text-[var(--text-success)]">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                            </div>
                            <div className="mt-1 font-mono text-[11px] text-[var(--text)] select-all break-all">
                              {domain.txtRecordName}
                            </div>
                          </div>

                          {/* Value */}
                          <div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3">
                            <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                              <span>Record Value (TXT)</span>
                              <button
                                type="button"
                                onClick={() => copyToClipboard(domain.txtRecordValue, `val-${domain.id}`)}
                                className="inline-flex items-center gap-1 text-[var(--text-purple)] font-semibold hover:underline"
                              >
                                {copiedKey === `val-${domain.id}` ? (
                                  <>
                                    <Check className="h-3 w-3 text-[var(--text-success)]" />
                                    <span className="text-[var(--text-success)]">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                            </div>
                            <div className="mt-1 font-mono text-[11px] text-[var(--text)] select-all break-all">
                              {domain.txtRecordValue}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                          <span className="text-[11px] text-[var(--muted)]">
                            Note: DNS propagation can take 1 to 5 minutes depending on your DNS TTL.
                          </span>
                          <button
                            type="button"
                            onClick={() => handleVerifyDomain(domain.id)}
                            disabled={verifyingId === domain.id}
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-purple-600 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-purple-500 transition disabled:opacity-50 shrink-0"
                          >
                            {verifyingId === domain.id ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Checking DNS TXT...</span>
                              </>
                            ) : (
                              <>
                                <RefreshCw className="h-3.5 w-3.5" />
                                <span>Verify DNS Record Now</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Verified Details Note */}
                    {domain.status === 'verified' && (
                      <div className="text-[11px] text-[var(--muted)] flex flex-col sm:flex-row sm:items-center justify-between gap-1 pt-2 border-t border-[var(--line)]">
                        <span>
                          Verified ownership enables account-level exposure scanning for @{domain.domain}.
                        </span>
                        <span>
                          Next 30-day re-check due:{' '}
                          <strong className="text-[var(--text)]">
                            {domain.recheckDueAt
                              ? new Date(domain.recheckDueAt).toLocaleDateString()
                              : 'Scheduled'}
                          </strong>
                        </span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: SEARCH HISTORY */}
      {/* ========================================================================= */}
      {activeTab === 'history' && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[var(--line)]">
            <div>
              <h3 className="text-base font-bold text-[var(--text)]">Domain Search History</h3>
              <p className="text-xs text-[var(--muted)]">
                Past domain exposure audits and DNS posture evaluations performed by your account.
              </p>
            </div>
            <span className="text-xs text-[var(--muted)]">{historyTotal} searches recorded</span>
          </div>

          {historyError ? (
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-[var(--danger-soft)] p-4 text-xs text-[var(--text-danger)]"
            >
              <span>{historyError}</span>
              <button
                type="button"
                onClick={() => loadHistory(historyPage)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-[var(--panel)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            </div>
          ) : historyLoading ? (
            <div className="space-y-2 py-4" aria-busy="true">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 rounded-xl bg-[var(--panel-soft)] animate-pulse" />
              ))}
            </div>
          ) : historyItems.length === 0 ? (
            <div className="py-12 text-center">
              <Clock className="mx-auto h-8 w-8 text-[var(--muted)] mb-2" />
              <h4 className="text-sm font-semibold text-[var(--text)]">No domain searches yet</h4>
              <p className="text-xs text-[var(--muted)] mt-1">
                Searches performed via the Domain Search tab will automatically be cataloged here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[var(--text)]">
                    <th className="py-2.5 px-3 font-semibold">Searched Domain</th>
                    <th className="py-2.5 px-3 font-semibold">Date & Time</th>
                    <th className="py-2.5 px-3 font-semibold">Catalog Breaches</th>
                    <th className="py-2.5 px-3 font-semibold">DMARC</th>
                    <th className="py-2.5 px-3 font-semibold">SPF</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {historyItems.map((item) => (
                    <tr key={item.id} className="hover:bg-[var(--panel-soft)] transition">
                      <td className="py-3 px-3 font-semibold text-[var(--text)]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>{item.domain}</span>
                          {item.isVerifiedDomain && (
                            <span className="rounded-full bg-[var(--success-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-success)]">
                              Verified
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-[var(--text)]">
                        {new Date(item.searchedAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-3 font-mono text-[var(--text)]">
                        {item.catalogBreachesCount}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            item.hasDmarc
                              ? 'bg-[var(--success-soft)] text-[var(--text-success)]'
                              : 'bg-[var(--danger-soft)] text-[var(--text-danger)]'
                          }`}
                        >
                          {item.hasDmarc ? 'Configured' : 'Missing'}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            item.hasSpf
                              ? 'bg-[var(--success-soft)] text-[var(--text-success)]'
                              : 'bg-[var(--danger-soft)] text-[var(--text-danger)]'
                          }`}
                        >
                          {item.hasSpf ? 'Configured' : 'Missing'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setDomainInput(item.domain);
                            handleExecuteSearch(item.domain);
                          }}
                          className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:border-purple-500 transition"
                        >
                          Scan again
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
