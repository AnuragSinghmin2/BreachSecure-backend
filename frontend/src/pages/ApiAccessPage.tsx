import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Check,
  CheckCircle2,
  Code,
  Copy,
  Key,
  Loader2,
  Plus,
  RefreshCw,
  RotateCw,
  Shield,
  ShieldAlert,
  Terminal,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ApiKeyDto,
  ApiKeyListResponse,
  ApiKeyScope,
  ApiKeyUsageResponse,
} from '@breachradar/shared';
import { apiKeyService } from '../services/apiKeyService';

const ALL_SCOPES: Array<{ value: ApiKeyScope; label: string; desc: string }> = [
  {
    value: 'breaches:read',
    label: 'breaches:read',
    desc: 'Read public breach catalog listings, details, and aggregate stats',
  },
  {
    value: 'email:search',
    label: 'email:search',
    desc: 'Query email exposure lookups (account-owned or OTP-verified)',
  },
  {
    value: 'domain:lookup',
    label: 'domain:lookup',
    desc: 'Analyze domain DNS posture and public catalog exposures',
  },
  {
    value: 'passwords:check',
    label: 'passwords:check',
    desc: 'Perform k-Anonymity 5-char SHA-1 prefix password checks',
  },
];

interface PublicEndpointDoc {
  id: string;
  method: 'GET' | 'POST';
  path: string;
  scope: string;
  summary: string;
  body?: string;
}

const PUBLIC_ENDPOINTS: PublicEndpointDoc[] = [
  {
    id: 'breaches-list',
    method: 'GET',
    path: '/api/v1/public/breaches?limit=5&sortBy=date',
    scope: 'breaches:read',
    summary: 'List merged catalog breaches with optional filters (search, source, severity, yearFrom, yearTo).',
  },
  {
    id: 'breaches-stats',
    method: 'GET',
    path: '/api/v1/public/breaches/stats',
    scope: 'breaches:read',
    summary: 'Fetch catalog aggregate statistics (total breaches, records, top categories, timeline).',
  },
  {
    id: 'breaches-detail',
    method: 'GET',
    path: '/api/v1/public/breaches/Adobe',
    scope: 'breaches:read',
    summary: 'Fetch single breach record by ID, mergeKey, or case-insensitive name.',
  },
  {
    id: 'email-lookup',
    method: 'POST',
    path: '/api/v1/public/email/lookup',
    scope: 'email:search',
    summary: 'Check breach exposures for an email owned by your account or previously OTP-verified.',
    body: '{"email":"you@yourdomain.com"}',
  },
  {
    id: 'domain-lookup',
    method: 'POST',
    path: '/api/v1/public/domain/lookup',
    scope: 'domain:lookup',
    summary: 'Inspect domain DNS email-security posture (MX/SPF/DMARC) and public catalog disclosures.',
    body: '{"domain":"example.com"}',
  },
  {
    id: 'password-range',
    method: 'POST',
    path: '/api/v1/public/passwords/range',
    scope: 'passwords:check',
    summary: 'k-Anonymity SHA-1 5-hex-char prefix lookup against Pwned Passwords.',
    body: '{"prefix":"5BAA6"}',
  },
  {
    id: 'key-usage',
    method: 'GET',
    path: '/api/v1/public/usage',
    scope: 'Any valid key',
    summary: 'Return this key’s scopes, plan limits, today’s usage, and 30-day total.',
  },
];

function formatDateTime(val: string | null | undefined, emptyText = 'Never'): string {
  if (!val) return emptyText;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return emptyText;
  return d.toLocaleString();
}

export const ApiAccessPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'keys' | 'usage' | 'docs'>('keys');
  const [usageDays, setUsageDays] = useState<number>(30);

  // Keys & usage state
  const [keysData, setKeysData] = useState<ApiKeyListResponse | null>(null);
  const [usageData, setUsageData] = useState<ApiKeyUsageResponse | null>(null);
  const [loadingKeys, setLoadingKeys] = useState(true);
  const [loadingUsage, setLoadingUsage] = useState(true);
  const [keysError, setKeysError] = useState<string | null>(null);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // One-time revealed key (after Create or Rotate)
  const [revealedKey, setRevealedKey] = useState<{
    name: string;
    plainTextKey: string;
    action: 'created' | 'rotated';
  } | null>(null);
  const [copiedBannerKey, setCopiedBannerKey] = useState(false);

  // Create key modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newScopes, setNewScopes] = useState<ApiKeyScope[]>(['breaches:read']);
  const [newExpiresDays, setNewExpiresDays] = useState('');
  const [submittingCreate, setSubmittingCreate] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Per-key confirmations & busy tracking
  const [busyKeyId, setBusyKeyId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    id: string;
    type: 'revoke' | 'rotate';
  } | null>(null);

  // Docs viewer state
  const [selectedEndpointId, setSelectedEndpointId] = useState<string>(PUBLIC_ENDPOINTS[0].id);
  const [docLang, setDocLang] = useState<'curl' | 'javascript' | 'python'>('curl');
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const apiBaseOrigin = useMemo(() => {
    const envBase = ((import.meta as any).env?.VITE_API_BASE_URL ||
      (import.meta as any).env?.VITE_API_URL) as string | undefined;
    if (envBase && /^https?:\/\//i.test(envBase)) {
      return envBase.replace(/\/api\/v1\/?$/, '').replace(/\/+$/, '');
    }
    return typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5000';
  }, []);

  const fetchKeys = useCallback(async () => {
    setLoadingKeys(true);
    setKeysError(null);
    try {
      const res = await apiKeyService.listKeys();
      setKeysData(res);
    } catch (err: any) {
      setKeysError(err?.message || 'Failed to load API keys.');
    } finally {
      setLoadingKeys(false);
    }
  }, []);

  const fetchUsage = useCallback(async () => {
    setLoadingUsage(true);
    setUsageError(null);
    try {
      const res = await apiKeyService.getUsageStats(usageDays);
      setUsageData(res);
    } catch (err: any) {
      setUsageError(err?.message || 'Failed to load API usage statistics.');
    } finally {
      setLoadingUsage(false);
    }
  }, [usageDays]);

  useEffect(() => {
    fetchKeys();
  }, [fetchKeys]);

  useEffect(() => {
    fetchUsage();
  }, [fetchUsage]);

  const toggleScope = (scope: ApiKeyScope) => {
    setNewScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newScopes.length === 0) {
      setCreateError('Select at least one scope.');
      return;
    }
    setSubmittingCreate(true);
    setCreateError(null);
    setActionError(null);

    try {
      const expiresNum = newExpiresDays.trim() ? Number(newExpiresDays.trim()) : null;
      const res = await apiKeyService.createKey({
        name: newName.trim(),
        scopes: newScopes,
        expiresInDays: expiresNum && Number.isFinite(expiresNum) ? expiresNum : null,
      });
      setRevealedKey({
        name: res.apiKey.name,
        plainTextKey: res.plainTextKey,
        action: 'created',
      });
      setCopiedBannerKey(false);
      setCreateOpen(false);
      setNewName('');
      setNewScopes(['breaches:read']);
      setNewExpiresDays('');
      await Promise.all([fetchKeys(), fetchUsage()]);
    } catch (err: any) {
      setCreateError(err?.message || 'Failed to create API key.');
    } finally {
      setSubmittingCreate(false);
    }
  };

  const handleRotateKey = async (item: ApiKeyDto) => {
    setBusyKeyId(item.id);
    setActionError(null);
    try {
      const res = await apiKeyService.rotateKey(item.id);
      setRevealedKey({
        name: res.apiKey.name,
        plainTextKey: res.plainTextKey,
        action: 'rotated',
      });
      setCopiedBannerKey(false);
      setConfirmAction(null);
      await Promise.all([fetchKeys(), fetchUsage()]);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to rotate API key.');
    } finally {
      setBusyKeyId(null);
    }
  };

  const handleRevokeKey = async (item: ApiKeyDto) => {
    setBusyKeyId(item.id);
    setActionError(null);
    try {
      await apiKeyService.revokeKey(item.id);
      setConfirmAction(null);
      await Promise.all([fetchKeys(), fetchUsage()]);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to revoke API key.');
    } finally {
      setBusyKeyId(null);
    }
  };

  const selectedEndpoint =
    PUBLIC_ENDPOINTS.find((e) => e.id === selectedEndpointId) || PUBLIC_ENDPOINTS[0];

  const generatedSnippet = useMemo(() => {
    const fullUrl = `${apiBaseOrigin}${selectedEndpoint.path}`;
    const keyPlaceholder = revealedKey?.plainTextKey || 'br_live_your_api_key_here';

    if (docLang === 'curl') {
      if (selectedEndpoint.method === 'GET') {
        return `curl -X GET "${fullUrl}" \\\n  -H "X-API-Key: ${keyPlaceholder}"`;
      }
      return `curl -X POST "${fullUrl}" \\\n  -H "X-API-Key: ${keyPlaceholder}" \\\n  -H "Content-Type: application/json" \\\n  -d '${selectedEndpoint.body || '{}'}'`;
    }

    if (docLang === 'javascript') {
      if (selectedEndpoint.method === 'GET') {
        return `const res = await fetch("${fullUrl}", {\n  headers: { "X-API-Key": "${keyPlaceholder}" }\n});\nconst data = await res.json();\nconsole.log(data);`;
      }
      return `const res = await fetch("${fullUrl}", {\n  method: "POST",\n  headers: {\n    "X-API-Key": "${keyPlaceholder}",\n    "Content-Type": "application/json"\n  },\n  body: JSON.stringify(${selectedEndpoint.body || '{}'})\n});\nconst data = await res.json();\nconsole.log(data);`;
    }

    if (selectedEndpoint.method === 'GET') {
      return `import requests\n\nres = requests.get(\n    "${fullUrl}",\n    headers={"X-API-Key": "${keyPlaceholder}"}\n)\nprint(res.json())`;
    }
    return `import requests\n\nres = requests.post(\n    "${fullUrl}",\n    headers={"X-API-Key": "${keyPlaceholder}"},\n    json=${selectedEndpoint.body || '{}'}\n)\nprint(res.json())`;
  }, [apiBaseOrigin, selectedEndpoint, docLang, revealedKey?.plainTextKey]);

  const copyText = async (text: string, onSuccess: () => void) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        onSuccess();
        return;
      }
    } catch {
      // Fallback to temporary textarea copy below
    }

    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (copied) {
        onSuccess();
      }
    } catch {
      // Clipboard unsupported
    }
  };

  const atKeyLimit =
    keysData !== null && keysData.activeCount >= (keysData.limits?.maxKeys ?? 0);

  return (
    <div className="space-y-6 pb-12 max-w-[1500px] mx-auto">
      {/* ─── 1. HEADER & TABS ────────────────────────────────────────────── */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[var(--primary)]">
              <Code className="h-3.5 w-3.5" /> Developer Platform • Public REST API
            </div>
            <h1 className="text-2xl font-black tracking-tight text-[var(--text)] sm:text-3xl">
              API Access &amp; Usage Metering
            </h1>
            <p className="mt-1 max-w-2xl text-xs sm:text-sm text-[var(--muted)] leading-relaxed">
              Manage scoped API keys for programmatic access to <code className="text-[var(--text)]">/api/v1/public</code>.
              Keys are hashed with SHA-256 at rest and shown only once at creation or rotation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:self-start">
            {keysData?.limits && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-mono text-[var(--text)]">
                <Shield className="h-3.5 w-3.5 text-[var(--primary)]" />
                {keysData.limits.planSlug.toUpperCase()} • {keysData.limits.rpmLimit} req/min
              </span>
            )}

            <button
              type="button"
              disabled={atKeyLimit}
              onClick={() => {
                setCreateError(null);
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>{atKeyLimit ? 'Active Key Limit Reached' : 'Create API Key'}</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-6 flex overflow-x-auto border-t border-[var(--line)] pt-3 no-scrollbar gap-1.5">
          {[
            { id: 'keys' as const, label: 'API Keys' },
            { id: 'usage' as const, label: 'Usage Analytics' },
            { id: 'docs' as const, label: 'API Docs & curl Examples' },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${isActive
                    ? 'bg-[var(--primary)] text-white shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)]'
                  }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ─── ONE-TIME PLAIN KEY REVEAL BANNER ────────────────────────────── */}
      {revealedKey && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 sm:p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-[var(--text-success)] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-[var(--text-success)]">
                  API Key {revealedKey.action === 'created' ? 'Created' : 'Rotated'}: &ldquo;{revealedKey.name}&rdquo;
                </h2>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Copy this full API key now. BreachRadar stores only a one-way SHA-256 hash and will never show
                  the full key again.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRevealedKey(null)}
              aria-label="Dismiss new API key banner"
              className="text-[var(--muted)] hover:text-[var(--text)] p-1"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-[var(--panel)] px-3 py-2.5">
            <code className="text-xs font-mono text-[var(--text-success)] break-all">{revealedKey.plainTextKey}</code>
            <button
              type="button"
              onClick={() =>
                copyText(revealedKey.plainTextKey, () => {
                  setCopiedBannerKey(true);
                  setTimeout(() => setCopiedBannerKey(false), 2500);
                })
              }
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] shrink-0"
            >
              {copiedBannerKey ? <Check className="h-3.5 w-3.5 text-[var(--text-success)]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedBannerKey ? 'Copied' : 'Copy Key'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ─── 2. REAL KPI STAT CARDS ──────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {loadingKeys || loadingUsage ? (
          [0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-24 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4 animate-pulse"
            />
          ))
        ) : (
          <>
            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
              <span className="text-xs text-[var(--muted)]">Active API Keys</span>
              <div className="mt-2 text-2xl font-extrabold font-mono text-[var(--text)]">
                {keysData?.activeCount ?? 0} / {keysData?.limits?.maxKeys ?? 0}
              </div>
              <span className="text-[11px] text-[var(--muted)]">
                {keysData?.total ?? 0} total keys created
              </span>
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
              <span className="text-xs text-[var(--muted)]">Requests Today (UTC)</span>
              <div className="mt-2 text-2xl font-extrabold font-mono text-[var(--text)]">
                {(usageData?.todayRequests ?? 0).toLocaleString()}
              </div>
              <span className="text-[11px] text-[var(--muted)]">
                Daily limit: {(keysData?.limits?.dailyLimit ?? 0).toLocaleString()} / day
              </span>
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
              <span className="text-xs text-[var(--muted)]">Requests ({usageDays}D Window)</span>
              <div className="mt-2 text-2xl font-extrabold font-mono text-[var(--text)]">
                {(usageData?.totalRequests ?? 0).toLocaleString()}
              </div>
              <span className="text-[11px] text-[var(--muted)]">
                {(usageData?.successRequests ?? 0).toLocaleString()} succeeded
              </span>
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
              <span className="text-xs text-[var(--muted)]">Errors / Rate Limited ({usageDays}D)</span>
              <div className="mt-2 text-2xl font-extrabold font-mono text-[var(--text)]">
                {(usageData?.errorRequests ?? 0).toLocaleString()} / {(usageData?.rateLimitedRequests ?? 0).toLocaleString()}
              </div>
              <span className="text-[11px] text-[var(--muted)]">
                Rate ceiling: {keysData?.limits?.rpmLimit ?? 0} req/min
              </span>
            </div>
          </>
        )}
      </div>

      {/* Errors */}
      {(keysError || usageError || actionError) && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-[var(--text-danger)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--text-danger)]" />
            <span>{actionError || keysError || usageError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              fetchKeys();
              fetchUsage();
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-3 py-1 font-semibold text-[var(--text-danger)] hover:bg-rose-500/30"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}

      {/* ─── TAB 1: API KEYS ─────────────────────────────────────────────── */}
      {activeTab === 'keys' && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[var(--text)]">Configured API Keys</h2>
            <button
              type="button"
              onClick={() => {
                fetchKeys();
                fetchUsage();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingKeys ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {loadingKeys ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 rounded-lg bg-[var(--panel-soft)] animate-pulse" />
              ))}
            </div>
          ) : !keysData || keysData.keys.length === 0 ? (
            <div className="p-8 text-center space-y-3 border border-dashed border-[var(--line)] rounded-xl">
              <div className="w-10 h-10 rounded-full bg-[var(--panel-soft)] border border-[var(--line)] flex items-center justify-center mx-auto text-[var(--primary)]">
                <Key className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-sm font-bold text-[var(--text)]">No API keys created yet</h3>
                <p className="text-xs text-[var(--muted)]">
                  Create a scoped API key to query breach intelligence programmatically via <code className="text-[var(--text)]">/api/v1/public</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCreateError(null);
                  setCreateOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create First API Key</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="bg-[var(--panel-soft)] text-[10px] uppercase font-mono tracking-wider text-[var(--muted)] border-b border-[var(--line)]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Key Name &amp; Last Used</th>
                    <th className="px-4 py-3 font-semibold">Masked Key</th>
                    <th className="px-4 py-3 font-semibold">Scopes</th>
                    <th className="px-4 py-3 font-semibold">Usage (Today / 30D)</th>
                    <th className="px-4 py-3 font-semibold">Status &amp; Expiry</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {keysData.keys.map((item) => {
                    const isBusy = busyKeyId === item.id;
                    const confirming = confirmAction?.id === item.id ? confirmAction.type : null;

                    return (
                      <tr key={item.id} className="hover:bg-[var(--panel-soft)]/50 transition-colors">
                        <td className="px-4 py-3.5 align-top">
                          <div className="font-bold text-[var(--text)]">{item.name}</div>
                          <div className="text-[11px] text-[var(--muted)] mt-0.5">
                            Last used: {formatDateTime(item.lastUsedAt, 'Never')}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 font-mono text-[11px] text-[var(--text)] align-top">
                          {item.maskedKey}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <div className="flex flex-wrap gap-1 max-w-[240px]">
                            {item.scopes.map((sc) => (
                              <span
                                key={sc}
                                className="rounded border border-[var(--line)] bg-[var(--panel-soft)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--text)]"
                              >
                                {sc}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 font-mono text-[var(--text)] align-top">
                          <span className="font-bold">{item.requestsToday.toLocaleString()}</span>
                          <span className="text-[var(--muted)]"> / {item.requests30d.toLocaleString()}</span>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          {item.status === 'active' ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-[var(--text-success)]">
                              Active
                            </span>
                          ) : item.status === 'revoked' ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-[var(--text-danger)]">
                              Revoked
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-[var(--text-warning)]">
                              Expired
                            </span>
                          )}
                          <div className="text-[10px] text-[var(--muted)] mt-1">
                            {item.revokedAt
                              ? `Revoked ${formatDateTime(item.revokedAt)}`
                              : item.expiresAt
                                ? `Expires ${formatDateTime(item.expiresAt)}`
                                : 'No expiration'}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-right align-top">
                          {confirming ? (
                            <div className="inline-flex items-center gap-1.5 bg-[var(--panel-soft)] border border-[var(--line)] rounded-lg p-1.5">
                              <span className="text-[11px] text-[var(--text)] px-1">
                                {confirming === 'rotate' ? 'Rotate secret?' : 'Revoke key?'}
                              </span>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  confirming === 'rotate'
                                    ? handleRotateKey(item)
                                    : handleRevokeKey(item)
                                }
                                className={`px-2 py-1 rounded text-[11px] font-semibold text-white ${confirming === 'revoke' ? 'bg-rose-600' : 'bg-[var(--primary)]'
                                  }`}
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmAction(null)}
                                className="px-2 py-1 rounded bg-[var(--panel)] border border-[var(--line)] text-[11px] text-[var(--muted)]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              {item.status !== 'revoked' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setConfirmAction({ id: item.id, type: 'rotate' })}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text)] hover:border-[var(--active-border)] disabled:opacity-50"
                                  >
                                    {isBusy ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <RotateCw className="h-3 w-3 text-[var(--primary)]" />
                                    )}
                                    <span>Rotate</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setConfirmAction({ id: item.id, type: 'revoke' })}
                                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-danger)] hover:bg-rose-500/20 disabled:opacity-50"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    <span>Revoke</span>
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ─── TAB 2: USAGE ANALYTICS ──────────────────────────────────────── */}
      {activeTab === 'usage' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[var(--primary)]" />
                <h2 className="text-sm font-bold text-[var(--text)]">
                  Daily Public API Requests ({usageDays} Days UTC)
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Usage timeframe days"
                  value={usageDays}
                  onChange={(e) => setUsageDays(Number(e.target.value))}
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs text-[var(--text)] focus:outline-none"
                >
                  <option value={7}>Last 7 Days</option>
                  <option value={14}>Last 14 Days</option>
                  <option value={30}>Last 30 Days</option>
                  <option value={90}>Last 90 Days</option>
                </select>
                <button
                  type="button"
                  onClick={fetchUsage}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs text-[var(--text)]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingUsage ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {loadingUsage ? (
              <div className="h-64 rounded-xl bg-[var(--panel-soft)] animate-pulse" />
            ) : !usageData || usageData.totalRequests === 0 ? (
              <div className="h-52 rounded-xl border border-dashed border-[var(--line)] flex flex-col items-center justify-center text-center p-6 space-y-1">
                <Activity className="h-6 w-6 text-[var(--muted)]" />
                <p className="text-xs font-semibold text-[var(--text)]">No API requests recorded in this period</p>
                <p className="text-[11px] text-[var(--muted)]">
                  Call any endpoint under <code className="text-[var(--text)]">/api/v1/public</code> with an active key to see metered traffic here.
                </p>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={usageData.timeline} margin={{ top: 12, right: 16, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                    <XAxis
                      dataKey="date"
                      padding={{ left: 10, right: 14 }}
                      tickFormatter={(v) => String(v).slice(5)}
                      tick={{ fontSize: 11, fill: 'var(--muted)' }}
                    />
                    <YAxis tick={{ fontSize: 11, fill: 'var(--muted)' }} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--panel)',
                        border: '1px solid var(--line)',
                        borderRadius: '0.75rem',
                        fontSize: '12px',
                        color: 'var(--text)',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="requestsCount"
                      name="Total Requests"
                      stroke="#8b5cf6"
                      strokeWidth={2}
                      fill="#8b5cf6"
                      fillOpacity={0.24}
                      dot={{ r: 2.5, fill: '#8b5cf6', strokeWidth: 0 }}
                      activeDot={{ r: 5 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="errorCount"
                      name="Errors"
                      stroke="#f43f5e"
                      strokeWidth={2}
                      fill="#f43f5e"
                      fillOpacity={0.16}
                      dot={{ r: 2, fill: '#f43f5e', strokeWidth: 0 }}
                      activeDot={{ r: 4 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Per-Key Usage Summary */}
          {usageData && usageData.perKey.length > 0 && (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-bold text-[var(--text)]">Per-Key Usage Breakdown</h3>
              <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--panel-soft)] text-[10px] uppercase font-mono text-[var(--muted)] border-b border-[var(--line)]">
                    <tr>
                      <th className="px-4 py-2.5">Key</th>
                      <th className="px-4 py-2.5">Prefix</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Today</th>
                      <th className="px-4 py-2.5">{usageDays}D Total</th>
                      <th className="px-4 py-2.5">Last Used</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {usageData.perKey.map((k) => (
                      <tr key={k.keyId}>
                        <td className="px-4 py-2.5 font-semibold text-[var(--text)]">{k.name}</td>
                        <td className="px-4 py-2.5 font-mono text-[var(--muted)]">{k.prefix}</td>
                        <td className="px-4 py-2.5 uppercase font-mono text-[10px]">{k.status}</td>
                        <td className="px-4 py-2.5 font-mono">{k.todayRequests.toLocaleString()}</td>
                        <td className="px-4 py-2.5 font-mono font-bold">{k.totalRequests.toLocaleString()}</td>
                        <td className="px-4 py-2.5 text-[var(--muted)]">{formatDateTime(k.lastUsedAt, 'Never')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── TAB 3: API DOCS & CURL EXAMPLES ─────────────────────────────── */}
      {activeTab === 'docs' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--text)]">Public API Endpoints</h2>
              <p className="text-[11px] text-[var(--muted)] mt-0.5">
                Authenticate every call using <code className="text-[var(--text)]">X-API-Key: br_live_...</code> or{' '}
                <code className="text-[var(--text)]">Authorization: Bearer br_live_...</code>.
              </p>
            </div>

            <div className="space-y-2">
              {PUBLIC_ENDPOINTS.map((ep) => {
                const selected = ep.id === selectedEndpoint.id;
                return (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => setSelectedEndpointId(ep.id)}
                    className={`w-full text-left rounded-xl border p-3 transition ${selected
                        ? 'border-[var(--primary)] bg-[var(--primary)]/10'
                        : 'border-[var(--line)] bg-[var(--panel-soft)] hover:border-[var(--active-border)]'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${ep.method === 'GET'
                            ? 'bg-emerald-500/15 text-[var(--text-success)]'
                            : 'bg-blue-500/15 text-[var(--text-info)]'
                          }`}
                      >
                        {ep.method}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--muted)]">
                        scope: {ep.scope}
                      </span>
                    </div>
                    <div className="mt-1.5 font-mono text-xs font-semibold text-[var(--text)] break-all">
                      {ep.path}
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--muted)]">{ep.summary}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-[var(--primary)]" />
                <h2 className="text-sm font-bold text-[var(--text)]">Code Example</h2>
              </div>

              <div className="flex items-center gap-1.5">
                {(['curl', 'javascript', 'python'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setDocLang(lang)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold uppercase ${docLang === lang
                        ? 'bg-[var(--primary)] text-white'
                        : 'bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)]'
                      }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative rounded-xl border border-[var(--line)] bg-slate-950 p-4">
              <button
                type="button"
                onClick={() =>
                  copyText(generatedSnippet, () => {
                    setCopiedSnippet(true);
                    setTimeout(() => setCopiedSnippet(false), 2000);
                  })
                }
                className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1 text-[11px] text-slate-200"
              >
                {copiedSnippet ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                <span>{copiedSnippet ? 'Copied' : 'Copy'}</span>
              </button>
              <pre className="text-xs font-mono text-slate-200 overflow-x-auto pr-16 whitespace-pre-wrap break-all">
                {generatedSnippet}
              </pre>
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 space-y-2 text-xs text-[var(--muted)]">
              <h3 className="font-bold text-[var(--text)]">Response Headers &amp; Status Codes</h3>
              <ul className="space-y-1 list-disc list-inside text-[11px]">
                <li>
                  <code className="text-[var(--text)]">X-RateLimit-Limit</code> /{' '}
                  <code className="text-[var(--text)]">X-RateLimit-Remaining</code>: Per-minute plan quota.
                </li>
                <li>
                  <code className="text-[var(--text)]">X-RateLimit-Daily-Limit</code> /{' '}
                  <code className="text-[var(--text)]">X-RateLimit-Daily-Remaining</code>: Per-key UTC daily quota.
                </li>
                <li>
                  <code className="text-[var(--text-danger)] font-semibold">401 Unauthorized</code>: Missing, invalid, expired, or revoked API key.
                </li>
                <li>
                  <code className="text-[var(--text-warning)] font-semibold">403 Forbidden</code>: Key lacks the required endpoint scope.
                </li>
                <li>
                  <code className="text-[var(--text-warning)] font-semibold">429 Too Many Requests</code>: Per-minute rate limit or daily quota exceeded (includes <code className="text-[var(--text)]">Retry-After</code>).
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* ─── CREATE API KEY MODAL ────────────────────────────────────────── */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[var(--text)]">Create API Key</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-[var(--muted)] hover:text-[var(--text)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateKey} className="space-y-4">
              <div>
                <label htmlFor="api-key-name" className="block text-xs font-semibold text-[var(--text)] mb-1">
                  Key Name
                </label>
                <input
                  id="api-key-name"
                  type="text"
                  required
                  maxLength={100}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. CI/CD Security Check"
                  className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2 text-xs text-[var(--text)] focus:outline-none focus:border-[var(--primary)]"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                  Allowed Scopes
                </span>
                <div className="space-y-2">
                  {ALL_SCOPES.map((s) => (
                    <label
                      key={s.value}
                      className="flex items-start gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-2.5 cursor-pointer text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={newScopes.includes(s.value)}
                        onChange={() => toggleScope(s.value)}
                        className="mt-0.5 rounded border-[var(--line)]"
                      />
                      <div>
                        <div className="font-mono font-bold text-[var(--text)]">{s.label}</div>
                        <div className="text-[11px] text-[var(--muted)]">{s.desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="api-key-expiry" className="block text-xs font-semibold text-[var(--text)] mb-1">
                  Expiration in Days (Optional)
                </label>
                <input
                  id="api-key-expiry"
                  type="number"
                  min={1}
                  max={3650}
                  value={newExpiresDays}
                  onChange={(e) => setNewExpiresDays(e.target.value)}
                  placeholder="Leave blank for non-expiring key"
                  className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2 text-xs text-[var(--text)] focus:outline-none focus:border-[var(--primary)]"
                />
              </div>

              {createError && (
                <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-[var(--text-danger)] flex items-center gap-2">
                  <XCircle className="h-4 w-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submittingCreate}
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--muted)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingCreate}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {submittingCreate && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Generate Key</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
