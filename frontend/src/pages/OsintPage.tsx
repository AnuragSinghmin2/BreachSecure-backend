import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  ExternalLink,
  Eye,
  Globe,
  Info,
  Loader2,
  Lock,
  Radar,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  IntelFindingDto,
  IntelFindingsListResponse,
  IntelFindingStatus,
  OsintLookupResponse,
} from '@breachradar/shared';
import { exposureIntelService } from '../services/exposureIntelService';
import { watchlistService } from '../services/watchlistService';

export const OsintPage: React.FC = () => {
  const [findingsData, setFindingsData] = useState<IntelFindingsListResponse | null>(null);
  const [loadingFindings, setLoadingFindings] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchFilter, setSearchFilter] = useState<string>('');
  const [selectedFinding, setSelectedFinding] = useState<IntelFindingDto | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Live OSINT Workbench
  const [target, setTarget] = useState('');
  const [targetType, setTargetType] = useState<'domain' | 'ip' | 'keyword' | 'email'>('domain');
  const [investigating, setInvestigating] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<OsintLookupResponse | null>(null);

  // Watchlist quick monitor & scan state
  const [scanningWatchlist, setScanningWatchlist] = useState(false);
  const [actionBanner, setActionBanner] = useState<{ ok: boolean; text: string } | null>(null);

  const loadFindings = useCallback(async () => {
    setLoadingFindings(true);
    setError(null);
    try {
      const data = await exposureIntelService.listFindings({
        category: categoryFilter,
        severity: severityFilter,
        status: statusFilter,
        q: searchFilter,
        limit: 30,
      });
      setFindingsData(data);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load OSINT findings.');
    } finally {
      setLoadingFindings(false);
    }
  }, [categoryFilter, severityFilter, statusFilter, searchFilter]);

  useEffect(() => {
    loadFindings();
  }, [categoryFilter, severityFilter, statusFilter]);

  const handleInvestigate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target.trim()) return;
    setInvestigating(true);
    setLookupError(null);
    try {
      const res = await exposureIntelService.lookupOsint({
        target: target.trim(),
        targetType,
      });
      setLookupResult(res);
    } catch (err: any) {
      setLookupError(err?.response?.data?.message || err?.message || 'OSINT investigation failed.');
    } finally {
      setInvestigating(false);
    }
  };

  const handleAddToWatchlist = async () => {
    if (!target.trim()) return;
    setActionBanner(null);
    try {
      const res = await watchlistService.createWatchlistItem({
        type: targetType,
        value: target.trim(),
        notes: 'Added via OSINT Intelligence Workbench',
      });
      if (res.requiresVerification) {
        setActionBanner({
          ok: false,
          text: res.message || 'Email ownership verification required on the Watchlist page.',
        });
        return;
      }
      setActionBanner({
        ok: true,
        text: `Target "${target.trim()}" added to Watchlist for continuous monitoring.`,
      });
    } catch (err: any) {
      setActionBanner({
        ok: false,
        text: err?.response?.data?.message || err?.message || 'Unable to add target to watchlist.',
      });
    }
  };

  const handleScanWatchlist = async () => {
    setScanningWatchlist(true);
    setActionBanner(null);
    try {
      const res = await exposureIntelService.triggerIntelScan();
      await loadFindings();
      setActionBanner({
        ok: true,
        text: `Watchlist sweep finished via ${res.providerName}: ${res.findingsCreated} new finding(s), ${res.alertsCreated} new alert(s).`,
      });
    } catch (err: any) {
      setActionBanner({
        ok: false,
        text: err?.response?.data?.message || err?.message || 'Watchlist intel scan failed.',
      });
    } finally {
      setScanningWatchlist(false);
    }
  };

  const handleUpdateStatus = async (findingId: string, status: IntelFindingStatus) => {
    setUpdatingStatus(true);
    try {
      const updated = await exposureIntelService.updateFindingStatus(findingId, status);
      setSelectedFinding(updated);
      await loadFindings();
    } catch (err: any) {
      setActionBanner({
        ok: false,
        text: err?.response?.data?.message || err?.message || 'Status update failed.',
      });
    } finally {
      setUpdatingStatus(false);
    }
  };

  const provider = findingsData?.provider;

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16 px-1 sm:px-2 text-[var(--text)] font-sans">
      {/* Header */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-purple-500/10 text-purple-400">
              <Radar className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text)]">
                  OSINT &amp; Brand Intelligence
                </h1>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase border ${
                    provider?.status === 'active'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                      : 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                  }`}
                >
                  {provider?.status === 'active' ? provider.providerName : 'Provider Disabled'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Investigate domains, public IPs, and brand keywords using live DNS, RDAP, Certificate Transparency (crt.sh), paste indexes, and your BreachCatalog.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleScanWatchlist}
              disabled={scanningWatchlist}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
            >
              {scanningWatchlist ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>{scanningWatchlist ? 'Scanning Watchlist...' : 'Scan Watchlist Targets'}</span>
            </button>
            <Link
              to="/watchlist"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--primary)]"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Watchlist</span>
            </Link>
          </div>
        </div>

        {actionBanner && (
          <div
            className={`mt-4 flex items-center justify-between gap-2 rounded-xl border p-3 text-xs ${
              actionBanner.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-400'
            }`}
          >
            <span>{actionBanner.text}</span>
            <button type="button" onClick={() => setActionBanner(null)} aria-label="Dismiss banner">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Real KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--muted)]">
            <span>Total Findings</span>
            <ShieldAlert className="h-4 w-4 text-purple-400" />
          </div>
          <div className="mt-2 text-2xl font-black text-[var(--text)]">{findingsData?.total ?? 0}</div>
          <div className="text-[11px] text-[var(--muted)]">Deduplicated across watchlist</div>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--muted)]">
            <span>Unreviewed (New)</span>
            <AlertTriangle className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-black text-[var(--text)]">
            {findingsData?.counts.new ?? 0}
          </div>
          <div className="text-[11px] text-[var(--muted)]">
            {findingsData?.counts.reviewing ?? 0} reviewing • {findingsData?.counts.resolved ?? 0} resolved
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--muted)]">
            <span>Active Legitimate Feeds</span>
            <Database className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-2 text-2xl font-black text-[var(--text)]">
            {provider?.sourcesMonitored.length ?? 0}
          </div>
          <div className="text-[11px] text-[var(--muted)] truncate">
            {provider?.sourcesMonitored.join(', ') || 'None configured'}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--muted)]">
            <span>Credential Protection</span>
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-black text-emerald-400">Masked</div>
          <div className="text-[11px] text-[var(--muted)]">Plaintext secrets redacted at rest</div>
        </div>
      </div>

      {/* Live OSINT Investigation Workbench */}
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
              <Globe className="h-4 w-4 text-purple-400" />
              <span>OSINT Target Investigation</span>
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Query live DNS posture, RDAP registration, Certificate Transparency logs (crt.sh), and catalog correlations.
            </p>
          </div>
        </div>

        <form onSubmit={handleInvestigate} className="grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <select
              aria-label="OSINT target type"
              value={targetType}
              onChange={(e) => setTargetType(e.target.value as 'domain' | 'ip' | 'keyword' | 'email')}
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2.5 text-xs font-semibold text-[var(--text)]"
            >
              <option value="domain">Domain (DNS + RDAP + CT)</option>
              <option value="keyword">Brand / Keyword (CT + Catalog + Pastes)</option>
              <option value="ip">Public IP (RDAP)</option>
              <option value="email">Email Domain / Pastes</option>
            </select>
          </div>
          <div className="sm:col-span-6">
            <input
              type="text"
              required
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder={
                targetType === 'domain'
                  ? 'example.com'
                  : targetType === 'ip'
                  ? '1.1.1.1'
                  : targetType === 'email'
                  ? 'security@example.com'
                  : 'Brand or project keyword (e.g. acme)'
              }
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3.5 py-2.5 text-xs text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--primary)] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3 flex gap-2">
            <button
              type="submit"
              disabled={investigating}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
            >
              {investigating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              <span>{investigating ? 'Investigating...' : 'Run OSINT'}</span>
            </button>
            <button
              type="button"
              onClick={handleAddToWatchlist}
              disabled={!target.trim()}
              title="Monitor this target in Watchlist"
              className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2.5 text-xs font-bold text-[var(--text)] hover:border-[var(--primary)] disabled:opacity-40"
            >
              + Watch
            </button>
          </div>
        </form>

        {lookupError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400">
            {lookupError}
          </div>
        )}

        {lookupResult && (
          <div className="space-y-4 pt-3 border-t border-[var(--line)]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="text-[var(--muted)]">Target:</span>{' '}
                <strong className="font-mono text-[var(--text)]">{lookupResult.maskedTarget}</strong>{' '}
                <span className="uppercase text-[10px] rounded bg-[var(--panel-soft)] px-2 py-0.5 text-[var(--muted)] border border-[var(--line)]">
                  {lookupResult.targetType}
                </span>
              </div>
              <span className="text-[11px] text-[var(--muted)] font-mono">
                Queried {new Date(lookupResult.queriedAt).toLocaleTimeString()}
              </span>
            </div>

            {lookupResult.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-300 space-y-1">
                {lookupResult.warnings.map((w, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <Info className="h-3.5 w-3.5 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
              {/* DNS Posture */}
              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 space-y-2">
                <div className="font-bold text-[var(--text)] flex items-center gap-1.5">
                  <Server className="h-3.5 w-3.5 text-purple-400" />
                  <span>DNS Infrastructure</span>
                </div>
                {lookupResult.dns ? (
                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-[var(--muted)]">SPF Record</span>
                      <span className={lookupResult.dns.hasSpf ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                        {lookupResult.dns.hasSpf ? 'Present' : 'Missing'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--muted)]">DMARC Record</span>
                      <span className={lookupResult.dns.hasDmarc ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                        {lookupResult.dns.hasDmarc ? 'Present' : 'Missing'}
                      </span>
                    </div>
                    <div className="pt-1 border-t border-[var(--line)]">
                      <div className="text-[var(--muted)]">A Records:</div>
                      <div className="font-mono text-[var(--text)] break-all">
                        {lookupResult.dns.aRecords.join(', ') || 'None'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[var(--muted)]">MX Records:</div>
                      <div className="font-mono text-[var(--text)] break-all">
                        {lookupResult.dns.mxRecords.map((m) => m.exchange).join(', ') || 'None'}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--muted)]">Not applicable for this target type.</p>
                )}
              </div>

              {/* RDAP Registration */}
              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 space-y-2">
                <div className="font-bold text-[var(--text)] flex items-center gap-1.5">
                  <Globe className="h-3.5 w-3.5 text-indigo-400" />
                  <span>RDAP Registration</span>
                </div>
                {lookupResult.rdap ? (
                  <div className="space-y-1 text-[11px]">
                    <div><span className="text-[var(--muted)]">Name:</span> {lookupResult.rdap.name || 'Not reported'}</div>
                    <div><span className="text-[var(--muted)]">Registrar:</span> {lookupResult.rdap.registrar || 'Not reported'}</div>
                    <div><span className="text-[var(--muted)]">Organization:</span> {lookupResult.rdap.organization || 'Not reported'}</div>
                    {lookupResult.rdap.country && (
                      <div><span className="text-[var(--muted)]">Country:</span> {lookupResult.rdap.country}</div>
                    )}
                    {lookupResult.rdap.cidr && (
                      <div className="font-mono"><span className="text-[var(--muted)]">Range:</span> {lookupResult.rdap.cidr}</div>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--muted)]">No RDAP metadata returned for this query.</p>
                )}
              </div>

              {/* Certificate Transparency */}
              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 space-y-2">
                <div className="font-bold text-[var(--text)] flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Certificate Transparency ({lookupResult.certificates.length})</span>
                </div>
                {lookupResult.certificates.length > 0 ? (
                  <ul className="space-y-1 max-h-36 overflow-y-auto text-[11px]">
                    {lookupResult.certificates.map((cert, i) => (
                      <li key={i} className="truncate font-mono text-[var(--text)]">
                        {cert.commonName}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11px] text-[var(--muted)]">No CT certificates returned.</p>
                )}
              </div>
            </div>

            {/* Catalog & Paste Correlations */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 space-y-2">
                <div className="font-bold text-[var(--text)]">
                  BreachCatalog Correlations ({lookupResult.catalogMatches.length})
                </div>
                {lookupResult.catalogMatches.length > 0 ? (
                  <ul className="space-y-2">
                    {lookupResult.catalogMatches.map((m) => (
                      <li key={m.id} className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-1.5 last:border-0">
                        <div>
                          <div className="font-semibold text-[var(--text)]">{m.name}</div>
                          <div className="text-[10px] text-[var(--muted)]">
                            {m.domain || 'Domain unreported'} • {m.breachedDate ? new Date(m.breachedDate).getFullYear() : 'Date unreported'}
                          </div>
                        </div>
                        <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-purple-500/15 text-purple-300">
                          {m.severity}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11px] text-[var(--muted)]">No catalog breaches matched.</p>
                )}
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 space-y-2">
                <div className="font-bold text-[var(--text)]">
                  Paste &amp; Mention Search ({lookupResult.mentions.length})
                </div>
                {lookupResult.mentions.length > 0 ? (
                  <ul className="space-y-2">
                    {lookupResult.mentions.map((m) => (
                      <li key={m.id} className="border-b border-[var(--line)] pb-1.5 last:border-0">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[var(--text)]">{m.title}</span>
                          <span className="text-[10px] text-[var(--muted)]">{m.source}</span>
                        </div>
                        <p className="text-[11px] text-[var(--muted)]">{m.summary}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11px] text-[var(--muted)]">No public paste mentions matched.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Persisted OSINT & Brand Findings Registry */}
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--text)]">
              Tracked OSINT &amp; Watchlist Findings
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Findings produced by Watchlist monitoring sweeps across public sources, masked and synced with Alerts.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <select
              aria-label="OSINT category filter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs text-[var(--text)]"
            >
              <option value="all">All Categories</option>
              <option value="osint">OSINT</option>
              <option value="brand_keyword">Brand / Keyword</option>
              <option value="paste">Paste</option>
              <option value="dark_web">Dark Web</option>
            </select>
            <select
              aria-label="OSINT severity filter"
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
              aria-label="OSINT status filter"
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
                placeholder="Search findings..."
                className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs text-[var(--text)]"
              />
              <button
                type="submit"
                className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs font-semibold hover:border-[var(--primary)]"
              >
                Go
              </button>
            </form>
          </div>
        </div>

        {loadingFindings ? (
          <div className="py-10 text-center text-xs text-[var(--muted)]">
            <Loader2 className="h-6 w-6 animate-spin mx-auto text-[var(--primary)] mb-2" />
            Loading OSINT findings...
          </div>
        ) : error ? (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-center space-y-2 text-xs text-rose-400">
            <div>{error}</div>
            <button
              type="button"
              onClick={loadFindings}
              className="rounded-lg bg-[var(--primary)] px-3 py-1.5 font-bold text-white"
            >
              Retry
            </button>
          </div>
        ) : findingsData?.findings && findingsData.findings.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--muted)]">
                  <th className="py-2.5 px-3 font-semibold">Finding</th>
                  <th className="py-2.5 px-3 font-semibold">Matched Target</th>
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
                        className="rounded-lg border border-[var(--line)] px-2.5 py-1 text-[11px] font-semibold hover:border-[var(--primary)]"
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
            <div className="text-sm font-semibold text-[var(--text)]">No OSINT or brand findings yet</div>
            <p className="max-w-md mx-auto">
              Add a domain, email, or brand keyword to your Watchlist and run a scan above to track public exposures.
            </p>
          </div>
        )}
      </section>

      {/* Finding Detail Modal */}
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
                aria-label="Close detail dialog"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3.5 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-[var(--text)]">Masked Snippet</span>
                <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                  <Lock className="h-3 w-3" /> Credentials Masked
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
              <span>Detected: {new Date(selectedFinding.detectedAt).toLocaleString()}</span>
              {selectedFinding.referenceUrl && (
                <a
                  href={selectedFinding.referenceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-purple-400 hover:underline font-semibold"
                >
                  <span>Reference</span>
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
                    onClick={() => handleUpdateStatus(selectedFinding.id, st)}
                    className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-[11px] font-bold capitalize text-[var(--text)] hover:border-[var(--primary)] disabled:opacity-40"
                  >
                    {st.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
