import React, { useCallback, useEffect, useState } from 'react';
import {
  KeyRound,
  CheckCircle2,
  Activity,
  AlertTriangle,
  ShieldAlert,
  Clock,
  Search,
  Download,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  Plus,
  Copy,
  Trash2,
  RefreshCw,
  MoreVertical,
  BookOpen,
  Lock,
  Code2,
  Server,
  TrendingUp,
  TrendingDown,
  X,
  Shield,
  Users,
  ArrowUpRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from 'recharts';
import { adminClient } from '../../api/adminClient';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useAuth } from '../../../context/AuthContext';

// ─── Interfaces ───────────────────────────────────────────────────────────────

export type ApiScope = 'breaches:read' | 'email:search' | 'domain:lookup' | 'passwords:check';

export interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  maskedKey?: string;
  clientName: string;
  ownerEmail?: string;
  ownerRole?: string;
  planSlug?: string;
  environment: 'production' | 'staging' | 'development';
  status: 'active' | 'inactive' | 'expired' | 'revoked';
  requests24h: number;
  requests30d?: number;
  errors30d?: number;
  rateLimited30d?: number;
  lastEndpoint?: string | null;
  lastStatusCode?: number | null;
  rpmLimit?: number;
  dailyLimit?: number;
  rpmLimitOverride?: number | null;
  dailyLimitOverride?: number | null;
  rateLimit: string;
  lastUsed: string;
  expiresAt?: string | null;
  revokedAt?: string | null;
  createdOn: string;
  scopes: ApiScope[];
}

interface TimelinePoint {
  date: string;
  label: string;
  requests: number;
  success: number;
  errors: number;
  rateLimited: number;
}

interface KeyBreakdownItem {
  id: string;
  name: string;
  keyPrefix: string;
  requests: number;
  errors: number;
  rateLimited: number;
}

interface OwnerBreakdownItem {
  ownerId: string;
  name: string;
  email: string;
  role: string;
  status: string;
  planSlug: string;
  maxKeys: number;
  rpmLimit: number;
  dailyLimit: number;
  totalKeys: number;
  activeKeys: number;
  requests: number;
  errors: number;
  rateLimited: number;
}

interface RecentActivityItem {
  id: string;
  action: string;
  targetKey: string;
  actorEmail: string;
  ip: string;
  riskLevel: string;
  time: string;
}

interface PlanTierItem {
  slug: string;
  name: string;
  maxKeys: number;
  rpmLimit: number;
  dailyLimit: number;
  monthlyPrice: number | null;
  isActive: boolean;
}

interface ApiSummaryData {
  days: number;
  totalKeys: number;
  activeKeys: number;
  revokedKeys: number;
  expiredKeys: number;
  requestsCount: number;
  requestsThisMonth: string;
  rateLimitHits: string;
  rateLimitHitsCount: number;
  errorsThisMonth: number;
  successRate: number | null;
  deltaPercent: number | null;
  avgResponseTime: string;
  timeline: TimelinePoint[];
  keyBreakdown: KeyBreakdownItem[];
  ownerBreakdown: OwnerBreakdownItem[];
  recentActivity: RecentActivityItem[];
  planTiers: PlanTierItem[];
  policy: {
    apiAccessEnabled: boolean;
    apiRateLimitMode: string;
    apiKeyExpiryPolicy: string;
    ipAllowlistEnabled: boolean;
  };
  deltas: {
    totalKeys: string;
    activeKeys: string;
    requestsThisMonth: string;
    rateLimitHits: string;
    errorsThisMonth: string;
    avgResponseTime: string;
  };
}

const ALL_SCOPES: { id: ApiScope; label: string; description: string }[] = [
  { id: 'breaches:read', label: 'breaches:read', description: 'Read breach catalog, stats & details' },
  { id: 'email:search', label: 'email:search', description: 'Run public email exposure lookup' },
  { id: 'domain:lookup', label: 'domain:lookup', description: 'Query domain breach & posture intelligence' },
  { id: 'passwords:check', label: 'passwords:check', description: 'k-Anonymity SHA-1 prefix range checks' },
];

const CHART_COLORS = ['#8b5cf6', '#06b6d4', '#10b981', '#6366f1', '#f59e0b'];

const EMPTY_API_SUMMARY: ApiSummaryData = {
  days: 30,
  totalKeys: 0,
  activeKeys: 0,
  revokedKeys: 0,
  expiredKeys: 0,
  requestsCount: 0,
  requestsThisMonth: '0',
  rateLimitHits: '0',
  rateLimitHitsCount: 0,
  errorsThisMonth: 0,
  successRate: null,
  deltaPercent: null,
  avgResponseTime: 'No traffic',
  timeline: [],
  keyBreakdown: [],
  ownerBreakdown: [],
  recentActivity: [],
  planTiers: [],
  policy: {
    apiAccessEnabled: true,
    apiRateLimitMode: 'Plan-based',
    apiKeyExpiryPolicy: '365 Days',
    ipAllowlistEnabled: false,
  },
  deltas: {
    totalKeys: '0 revoked · 0 expired',
    activeKeys: '0% active',
    requestsThisMonth: 'Last 30 UTC days',
    rateLimitHits: 'HTTP 429 responses',
    errorsThisMonth: 'HTTP 4xx/5xx responses',
    avgResponseTime: 'No API calls yet',
  },
};

const PUBLIC_API_ENDPOINTS: Array<{
  method: 'GET' | 'POST';
  path: string;
  scope: string;
  description: string;
  curl: string;
}> = [
  {
    method: 'GET',
    path: '/api/v1/public/usage',
    scope: 'Any active key',
    description: 'Inspect current key plan limits, today’s request usage, and remaining daily quota.',
    curl: 'curl -H "X-API-Key: YOUR_API_KEY" http://localhost:5000/api/v1/public/usage',
  },
  {
    method: 'GET',
    path: '/api/v1/public/breaches?search=adobe&limit=10',
    scope: 'breaches:read',
    description: 'Search and filter the merged BreachCatalog with server-side pagination.',
    curl: 'curl -H "X-API-Key: YOUR_API_KEY" "http://localhost:5000/api/v1/public/breaches?search=adobe&limit=10"',
  },
  {
    method: 'GET',
    path: '/api/v1/public/breaches/stats',
    scope: 'breaches:read',
    description: 'Retrieve aggregated catalog counts by year, industry, and exposed data class.',
    curl: 'curl -H "X-API-Key: YOUR_API_KEY" http://localhost:5000/api/v1/public/breaches/stats',
  },
  {
    method: 'GET',
    path: '/api/v1/public/breaches/:id',
    scope: 'breaches:read',
    description: 'Fetch a single breach entry by Mongo ID or canonical slug.',
    curl: 'curl -H "X-API-Key: YOUR_API_KEY" http://localhost:5000/api/v1/public/breaches/Adobe',
  },
  {
    method: 'POST',
    path: '/api/v1/public/email/lookup',
    scope: 'email:search',
    description: 'Check an email address against configured breach intelligence providers.',
    curl: 'curl -X POST -H "X-API-Key: YOUR_API_KEY" -H "Content-Type: application/json" -d \'{"email":"alice@example.com"}\' http://localhost:5000/api/v1/public/email/lookup',
  },
  {
    method: 'POST',
    path: '/api/v1/public/domain/lookup',
    scope: 'domain:lookup',
    description: 'Evaluate domain exposure metadata, catalog matches, and DNS posture.',
    curl: 'curl -X POST -H "X-API-Key: YOUR_API_KEY" -H "Content-Type: application/json" -d \'{"domain":"example.com"}\' http://localhost:5000/api/v1/public/domain/lookup',
  },
  {
    method: 'POST',
    path: '/api/v1/public/passwords/range',
    scope: 'passwords:check',
    description: 'Query Pwned Passwords k-anonymity SHA-1 5-char hash prefix range.',
    curl: 'curl -X POST -H "X-API-Key: YOUR_API_KEY" -H "Content-Type: application/json" -d \'{"prefix":"5BAA6"}\' http://localhost:5000/api/v1/public/passwords/range',
  },
];

function csvCell(val: unknown): string {
  const s = String(val ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

export const ApiAccessPage: React.FC = () => {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';

  const [tab, setTab] = useState<'keys' | 'owners' | 'limits' | 'docs'>('keys');
  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);
  const [apiSummary, setApiSummary] = useState<ApiSummaryData>(EMPTY_API_SUMMARY);
  const [loadingKeys, setLoadingKeys] = useState(true);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Server-side search, filters & pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [envFilter, setEnvFilter] = useState('all');
  const [scopeFilter, setScopeFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalKeysCount, setTotalKeysCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [summaryDays, setSummaryDays] = useState<7 | 30 | 90>(30);

  const [actionMenuOpenId, setActionMenuOpenId] = useState<string | null>(null);

  // Create key modal
  const [isCreateKeyOpen, setIsCreateKeyOpen] = useState(false);
  const [creatingKey, setCreatingKey] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [newOwnerEmail, setNewOwnerEmail] = useState('');
  const [newEnvironment, setNewEnvironment] = useState<'production' | 'staging' | 'development'>('production');
  const [newScopes, setNewScopes] = useState<ApiScope[]>(['breaches:read']);
  const [newExpiresInDays, setNewExpiresInDays] = useState<string>('never');
  const [newRpmOverride, setNewRpmOverride] = useState<string>('');
  const [newDailyOverride, setNewDailyOverride] = useState<string>('');

  // One-time secret reveal modal (Create or Rotate)
  const [secretModal, setSecretModal] = useState<{ title: string; subtitle: string; token: string } | null>(null);

  // Inspect / Edit Permissions modal
  const [inspectKey, setInspectKey] = useState<ApiKeyItem | null>(null);
  const [editScopes, setEditScopes] = useState<ApiScope[]>([]);
  const [editRpmOverride, setEditRpmOverride] = useState<string>('');
  const [editDailyOverride, setEditDailyOverride] = useState<string>('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Confirmations
  const [confirmRevokeKey, setConfirmRevokeKey] = useState<ApiKeyItem | null>(null);
  const [confirmRotateKey, setConfirmRotateKey] = useState<ApiKeyItem | null>(null);

  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  // Debounce search input for server-side query
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(searchQuery);
      setCurrentPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Close open dropdown menu when clicking outside
  useEffect(() => {
    if (!actionMenuOpenId) return;
    const onDocClick = () => setActionMenuOpenId(null);
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [actionMenuOpenId]);

  const loadKeysList = useCallback(async () => {
    setLoadingKeys(true);
    setLoadError(null);
    try {
      const res = await adminClient.get('/api-keys', {
        params: {
          page: currentPage,
          limit: pageSize,
          q: debouncedQuery || undefined,
          status: statusFilter,
          environment: envFilter,
          scope: scopeFilter,
        },
      });
      const rows = Array.isArray(res.data?.data) ? res.data.data : [];
      const meta = res.data?.meta || {};
      setApiKeys(rows);
      setTotalKeysCount(typeof meta.total === 'number' ? meta.total : rows.length);
      setTotalPages(typeof meta.totalPages === 'number' ? Math.max(1, meta.totalPages) : 1);
    } catch (err: any) {
      const msg = err?.response?.data?.error?.message || 'Failed to load API keys';
      setLoadError(msg);
      setToast(msg);
    } finally {
      setLoadingKeys(false);
    }
  }, [currentPage, pageSize, debouncedQuery, statusFilter, envFilter, scopeFilter]);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    try {
      const res = await adminClient.get('/api-keys/summary', {
        params: { days: summaryDays },
      });
      if (res.data) {
        setApiSummary((prev) => ({ ...prev, ...res.data }));
      }
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to load API usage summary');
    } finally {
      setLoadingSummary(false);
    }
  }, [summaryDays]);

  useEffect(() => {
    loadKeysList();
  }, [loadKeysList]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const reloadAll = useCallback(async () => {
    await Promise.all([loadKeysList(), loadSummary()]);
  }, [loadKeysList, loadSummary]);

  const toggleScope = (
    list: ApiScope[],
    setList: React.Dispatch<React.SetStateAction<ApiScope[]>>,
    scope: ApiScope
  ) => {
    if (list.includes(scope)) {
      if (list.length === 1) {
        setToast('At least one API scope must remain selected.');
        return;
      }
      setList(list.filter((s) => s !== scope));
    } else {
      setList([...list, scope]);
    }
  };

  const resetCreateForm = () => {
    setNewKeyName('');
    setNewOwnerEmail('');
    setNewEnvironment('production');
    setNewScopes(['breaches:read']);
    setNewExpiresInDays('never');
    setNewRpmOverride('');
    setNewDailyOverride('');
  };

  const handleCreateKeySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) return;
    if (newScopes.length === 0) {
      setToast('Select at least one API scope.');
      return;
    }

    setCreatingKey(true);
    try {
      const payload: Record<string, any> = {
        name: newKeyName.trim(),
        environment: newEnvironment,
        scopes: newScopes,
      };
      if (newOwnerEmail.trim()) payload.ownerEmail = newOwnerEmail.trim();
      if (newExpiresInDays !== 'never') payload.expiresInDays = Number(newExpiresInDays);
      if (newRpmOverride.trim()) payload.rpmLimitOverride = Number(newRpmOverride.trim());
      if (newDailyOverride.trim()) payload.dailyLimitOverride = Number(newDailyOverride.trim());

      const res = await adminClient.post('/api-keys', payload);
      setIsCreateKeyOpen(false);
      resetCreateForm();
      if (res.data?.rawSecretToken) {
        setSecretModal({
          title: 'API Key Generated',
          subtitle: 'Copy this secret token now. It is stored as a SHA-256 hash and will never be shown again.',
          token: res.data.rawSecretToken,
        });
      }
      await reloadAll();
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to create API key');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRotateKey = async (key: ApiKeyItem) => {
    try {
      const res = await adminClient.post(`/api-keys/${key.id}/rotate`);
      if (res.data?.rawSecretToken) {
        setSecretModal({
          title: `API Key Rotated: ${key.name}`,
          subtitle: 'The previous secret is immediately invalid. Copy the replacement token now.',
          token: res.data.rawSecretToken,
        });
      }
      await reloadAll();
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to rotate API key');
    }
  };

  const handleRevokeKey = async (key: ApiKeyItem) => {
    try {
      await adminClient.post(`/api-keys/${key.id}/revoke`);
      setActionMenuOpenId(null);
      setToast(`API Key "${key.name}" has been revoked.`);
      await reloadAll();
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to revoke API key');
    }
  };

  const handleSaveInspectEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectKey) return;
    setSavingEdit(true);
    try {
      const payload: Record<string, any> = {
        scopes: editScopes,
        rpmLimitOverride: editRpmOverride.trim() ? Number(editRpmOverride.trim()) : null,
        dailyLimitOverride: editDailyOverride.trim() ? Number(editDailyOverride.trim()) : null,
      };
      await adminClient.patch(`/api-keys/${inspectKey.id}`, payload);
      setInspectKey(null);
      setToast(`Updated permissions & rate limits for "${inspectKey.name}".`);
      await reloadAll();
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to update API key');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCopyKey = (key: ApiKeyItem) => {
    navigator.clipboard?.writeText(key.keyPrefix);
    setActionMenuOpenId(null);
    setToast(`Copied masked identifier for "${key.name}"`);
  };

  const openInspectModal = (key: ApiKeyItem) => {
    setActionMenuOpenId(null);
    setInspectKey(key);
    setEditScopes((key.scopes?.length ? key.scopes : ['breaches:read']) as ApiScope[]);
    setEditRpmOverride(key.rpmLimitOverride ? String(key.rpmLimitOverride) : '');
    setEditDailyOverride(key.dailyLimitOverride ? String(key.dailyLimitOverride) : '');
  };

  const handleExportCsv = () => {
    if (apiKeys.length === 0) {
      setToast('No API keys on this view to export.');
      return;
    }
    const headers = [
      'Name',
      'Masked Key',
      'Owner',
      'Owner Email (Masked)',
      'Plan',
      'Environment',
      'Status',
      'Scopes',
      'Requests (24h)',
      'Requests (30d)',
      'Rate Limit',
      'Last Used',
      'Created On',
    ];
    const lines = [
      headers.map(csvCell).join(','),
      ...apiKeys.map((k) =>
        [
          k.name,
          k.keyPrefix,
          k.clientName,
          k.ownerEmail || '',
          k.planSlug || 'free',
          k.environment,
          k.status,
          (k.scopes || []).join(' '),
          k.requests24h,
          k.requests30d ?? 0,
          k.rateLimit,
          k.lastUsed,
          k.createdOn,
        ]
          .map(csvCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `breachradar-api-keys-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setToast(`Exported ${apiKeys.length} masked API key record(s).`);
  };

  const kpis = [
    {
      title: 'Total API Keys',
      value: String(apiSummary.totalKeys),
      delta: apiSummary.deltas.totalKeys,
      positive: true,
      icon: KeyRound,
      glow: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20',
    },
    {
      title: 'Active API Keys',
      value: String(apiSummary.activeKeys),
      delta: apiSummary.deltas.activeKeys,
      positive: true,
      icon: CheckCircle2,
      glow: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
    },
    {
      title: `Requests (${summaryDays}d)`,
      value: apiSummary.requestsThisMonth,
      delta: apiSummary.deltas.requestsThisMonth,
      positive: (apiSummary.deltaPercent ?? 0) >= 0,
      icon: Activity,
      glow: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20',
    },
    {
      title: 'Rate Limit Hits',
      value: apiSummary.rateLimitHits,
      delta: apiSummary.deltas.rateLimitHits,
      positive: apiSummary.rateLimitHitsCount === 0,
      icon: AlertTriangle,
      glow: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
    },
    {
      title: `Errors (${summaryDays}d)`,
      value: String(apiSummary.errorsThisMonth),
      delta: apiSummary.deltas.errorsThisMonth,
      positive: apiSummary.errorsThisMonth === 0,
      icon: ShieldAlert,
      glow: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20',
    },
    {
      title: 'Success Rate',
      value: apiSummary.avgResponseTime,
      delta: apiSummary.deltas.avgResponseTime,
      positive: (apiSummary.successRate ?? 100) >= 95,
      icon: Clock,
      glow: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20',
    },
  ];

  const startRow = totalKeysCount === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endRow = Math.min(currentPage * pageSize, totalKeysCount);

  const pageNumbers = (() => {
    const pages: number[] = [];
    const start = Math.max(1, currentPage - 1);
    const end = Math.min(totalPages, start + 2);
    for (let p = Math.max(1, end - 2); p <= end; p++) {
      pages.push(p);
    }
    return pages;
  })();

  const hasChartTraffic = apiSummary.keyBreakdown.some((k) => k.requests > 0);
  const hasTimelineTraffic = apiSummary.timeline.some((t) => t.requests > 0);

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto pb-12 font-sans transition-colors duration-200">
      {/* ─── 1. TOP ROW: 6 KPI CARDS ────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        {kpis.map((kpi) => (
          <div
            key={kpi.title}
            className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 shadow-sm dark:shadow-lg transition-all"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium text-[var(--muted)] truncate">{kpi.title}</span>
              <div className={`w-6 h-6 rounded-lg ${kpi.glow} flex items-center justify-center shrink-0`}>
                <kpi.icon className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight">
              {loadingSummary && apiSummary.totalKeys === 0 ? '…' : kpi.value}
            </div>
            <div className="mt-1 flex items-center gap-1 text-[10px] font-mono">
              <span className={kpi.positive ? 'text-emerald-500 font-semibold' : 'text-amber-500 font-semibold'}>
                {kpi.delta}
              </span>
            </div>
          </div>
        ))}
      </div>

      {loadError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-500 flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={reloadAll}
            className="px-3 py-1 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-500 shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* ─── 2. MAIN PANEL CONTAINER ────────────────────────────────────────── */}
      <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3.5">
        {/* Navigation Tabs */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] pb-2 overflow-x-auto scrollbar-none">
          <div className="flex items-center gap-1.5">
            {[
              { id: 'keys', label: 'API Keys' },
              { id: 'owners', label: 'Owners & Activity' },
              { id: 'limits', label: 'Plans & Policy' },
              { id: 'docs', label: 'Documentation' },
            ].map((t) => {
              const isActive = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                    isActive
                      ? 'bg-purple-600/15 text-purple-600 dark:text-purple-300 border border-purple-500/40 shadow-sm'
                      : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => {
                resetCreateForm();
                setIsCreateKeyOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm shrink-0 transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Generate New Key</span>
            </button>
          )}
        </div>

        {/* TAB 1: API KEYS */}
        {tab === 'keys' && (
          <>
            {/* Filter Controls Bar */}
            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
              <div className="flex-1 relative min-w-[220px]">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-soft)] pointer-events-none" />
                <input
                  type="text"
                  aria-label="Search API keys"
                  placeholder="Search by key name, prefix, owner name/email, or scope..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400 transition-colors"
                />
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
                >
                  <option value="all">All Status</option>
                  <option value="active">Active</option>
                  <option value="expired">Expired</option>
                  <option value="revoked">Revoked</option>
                </select>

                <select
                  aria-label="Filter by environment"
                  value={envFilter}
                  onChange={(e) => {
                    setEnvFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
                >
                  <option value="all">All Environments</option>
                  <option value="production">Production</option>
                  <option value="staging">Staging</option>
                  <option value="development">Development</option>
                </select>

                <select
                  aria-label="Filter by scope"
                  value={scopeFilter}
                  onChange={(e) => {
                    setScopeFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
                >
                  <option value="all">All Scopes</option>
                  {ALL_SCOPES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setDebouncedQuery('');
                    setStatusFilter('all');
                    setEnvFilter('all');
                    setScopeFilter('all');
                    setCurrentPage(1);
                  }}
                  title="Reset Filters"
                  className="h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] hover:border-purple-400 flex items-center gap-1.5 transition-colors"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Reset</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  title="Export current view (masked keys CSV)"
                  className="h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] hover:border-purple-400 flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Export CSV</span>
                </button>
              </div>
            </div>

            {/* API Keys Table */}
            <div className="overflow-x-auto rounded-lg border border-[var(--line)]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--panel-soft)] border-b border-[var(--line)] text-[var(--muted)] uppercase font-mono text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3">Key Name</th>
                    <th className="py-2.5 px-3">Owner</th>
                    <th className="py-2.5 px-3">Environment</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Requests (24h / 30d)</th>
                    <th className="py-2.5 px-3">Enforced Limit</th>
                    <th className="py-2.5 px-3">Last Used</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)] font-sans">
                  {loadingKeys ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <tr key={i} className="animate-pulse">
                        <td colSpan={8} className="py-3.5 px-3">
                          <div className="h-4 bg-[var(--panel-soft)] rounded w-full" />
                        </td>
                      </tr>
                    ))
                  ) : apiKeys.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-[var(--muted)] text-xs">
                        {debouncedQuery || statusFilter !== 'all' || envFilter !== 'all' || scopeFilter !== 'all'
                          ? 'No API keys match your current search or filter criteria.'
                          : 'No API keys found in MongoDB yet.'}
                      </td>
                    </tr>
                  ) : (
                    apiKeys.map((key) => (
                      <tr key={key.id} className="hover:bg-[var(--panel-soft)] transition-colors group">
                        {/* Key Name & Masked Prefix */}
                        <td className="py-3 px-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-[var(--text)] text-xs">{key.name}</span>
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-mono bg-[var(--panel-soft)] text-[var(--muted)] border border-[var(--line)]">
                                {key.scopes?.length || 0} scope{(key.scopes?.length || 0) === 1 ? '' : 's'}
                              </span>
                            </div>
                            <p className="font-mono text-[11px] text-[var(--muted)] mt-0.5 tracking-tight">
                              {key.keyPrefix}
                            </p>
                          </div>
                        </td>

                        {/* Owner (masked email) */}
                        <td className="py-3 px-3">
                          <div className="min-w-0">
                            <p className="font-medium text-[var(--text)] text-xs">{key.clientName}</p>
                            <p className="text-[10px] text-[var(--muted)] font-mono">
                              {key.ownerEmail || 'No email'} · {key.planSlug || 'free'}
                            </p>
                          </div>
                        </td>

                        {/* Environment */}
                        <td className="py-3 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold capitalize ${
                              key.environment === 'production'
                                ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30'
                                : key.environment === 'staging'
                                ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300 border border-blue-500/30'
                                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                            }`}
                          >
                            {key.environment}
                          </span>
                        </td>

                        {/* Status */}
                        <td className="py-3 px-3">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                key.status === 'active'
                                  ? 'bg-emerald-500 dark:bg-emerald-400'
                                  : key.status === 'expired' || key.status === 'inactive'
                                  ? 'bg-amber-500 dark:bg-amber-400'
                                  : 'bg-rose-500 dark:bg-rose-400'
                              }`}
                            />
                            <span
                              className={
                                key.status === 'active'
                                  ? 'text-emerald-600 dark:text-emerald-400 capitalize'
                                  : key.status === 'expired' || key.status === 'inactive'
                                  ? 'text-amber-600 dark:text-amber-400 capitalize'
                                  : 'text-rose-600 dark:text-rose-400 capitalize font-semibold'
                              }
                            >
                              {key.status}
                            </span>
                          </span>
                        </td>

                        {/* Requests */}
                        <td className="py-3 px-3 font-mono text-xs text-[var(--text)]">
                          <span className="font-semibold">{key.requests24h.toLocaleString()}</span>
                          <span className="text-[var(--muted)] text-[10px]">
                            {' '}/ {(key.requests30d ?? key.requests24h).toLocaleString()}
                          </span>
                        </td>

                        {/* Rate Limit */}
                        <td className="py-3 px-3 font-mono text-[11px] text-[var(--muted)]">
                          {key.rateLimit}
                        </td>

                        {/* Last Used */}
                        <td className="py-3 px-3 text-xs text-[var(--muted)]">
                          <p>{key.lastUsed}</p>
                          {key.lastEndpoint && (
                            <p className="text-[10px] font-mono text-[var(--muted-soft)] truncate max-w-[160px]">
                              {key.lastEndpoint} ({key.lastStatusCode ?? 200})
                            </p>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="py-3 px-3 text-right relative">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActionMenuOpenId(actionMenuOpenId === key.id ? null : key.id);
                            }}
                            className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] hover:border-purple-400 inline-flex items-center justify-center transition-all"
                            title="Key Actions"
                            aria-label={`Actions for ${key.name}`}
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>

                          {actionMenuOpenId === key.id && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-3 top-10 z-30 w-52 rounded-xl border border-[var(--line)] bg-[var(--panel)] py-1 shadow-2xl text-left text-xs"
                            >
                              <button
                                type="button"
                                onClick={() => handleCopyKey(key)}
                                className="w-full px-3 py-2 text-left text-[var(--text)] hover:bg-[var(--panel-soft)] flex items-center gap-2"
                              >
                                <Copy className="w-3.5 h-3.5 text-purple-500" />
                                <span>Copy Masked Prefix</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openInspectModal(key)}
                                className="w-full px-3 py-2 text-left text-[var(--text)] hover:bg-[var(--panel-soft)] flex items-center gap-2"
                              >
                                <Lock className="w-3.5 h-3.5 text-blue-500" />
                                <span>{isSuperAdmin && key.status !== 'revoked' ? 'Inspect & Edit Key' : 'Inspect Permissions'}</span>
                              </button>
                              {isSuperAdmin && key.status !== 'revoked' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionMenuOpenId(null);
                                    setConfirmRotateKey(key);
                                  }}
                                  className="w-full px-3 py-2 text-left text-amber-500 hover:bg-amber-500/10 flex items-center gap-2"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>Rotate Key</span>
                                </button>
                              )}
                              {isSuperAdmin && key.status !== 'revoked' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionMenuOpenId(null);
                                    setConfirmRevokeKey(key);
                                  }}
                                  className="w-full px-3 py-2 text-left text-rose-500 hover:bg-rose-500/10 flex items-center gap-2"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Revoke Key</span>
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Footer / Server-Side Pagination */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--muted)] pt-1">
              <div>
                Showing <span className="font-semibold text-[var(--text)]">{startRow}</span> to{' '}
                <span className="font-semibold text-[var(--text)]">{endRow}</span> of{' '}
                <span className="font-semibold text-[var(--text)]">{totalKeysCount}</span> API keys
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous page"
                  className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>

                {pageNumbers.map((pageNum) => (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setCurrentPage(pageNum)}
                    className={`w-7 h-7 rounded flex items-center justify-center text-xs transition-colors ${
                      pageNum === currentPage
                        ? 'bg-purple-600 text-white font-bold shadow-sm'
                        : 'border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {pageNum}
                  </button>
                ))}

                <button
                  type="button"
                  aria-label="Next page"
                  className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>

                <select
                  aria-label="Keys per page"
                  value={String(pageSize)}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="h-7 rounded bg-[var(--panel-soft)] border border-[var(--line)] text-[11px] text-[var(--text)] px-2 ml-1 focus:outline-none"
                >
                  <option value="10">10 / page</option>
                  <option value="25">25 / page</option>
                  <option value="50">50 / page</option>
                </select>
              </div>
            </div>
          </>
        )}

        {/* TAB 2: OWNERS & AUDIT ACTIVITY */}
        {tab === 'owners' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 overflow-x-auto rounded-lg border border-[var(--line)]">
              <div className="px-3.5 py-2.5 bg-[var(--panel-soft)] border-b border-[var(--line)] flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--text)]">
                  <Users className="w-3.5 h-3.5 text-purple-500" />
                  <span>Key Owners & Quotas ({summaryDays}d)</span>
                </div>
                <span className="text-[10px] font-mono text-[var(--muted)]">Live DB aggregation</span>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--panel-soft)]/60 border-b border-[var(--line)] text-[var(--muted)] uppercase font-mono text-[10px]">
                  <tr>
                    <th className="py-2 px-3">Owner</th>
                    <th className="py-2 px-3">Plan</th>
                    <th className="py-2 px-3">Keys</th>
                    <th className="py-2 px-3">Requests</th>
                    <th className="py-2 px-3">429 Hits</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {apiSummary.ownerBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[var(--muted)]">
                        No API key owners found yet.
                      </td>
                    </tr>
                  ) : (
                    apiSummary.ownerBreakdown.map((o) => (
                      <tr key={o.ownerId} className="hover:bg-[var(--panel-soft)]">
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-[var(--text)]">{o.name}</p>
                          <p className="text-[10px] font-mono text-[var(--muted)]">{o.email}</p>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] capitalize text-purple-500 font-semibold">
                          {o.planSlug} ({o.rpmLimit} RPM)
                        </td>
                        <td className="py-2.5 px-3 font-mono">
                          {o.activeKeys} / {o.maxKeys}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold">{o.requests.toLocaleString()}</td>
                        <td className="py-2.5 px-3 font-mono text-amber-500">{o.rateLimited.toLocaleString()}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="lg:col-span-5 rounded-lg border border-[var(--line)] flex flex-col">
              <div className="px-3.5 py-2.5 bg-[var(--panel-soft)] border-b border-[var(--line)] flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--text)]">
                  <Shield className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Recent API Key Audit Events</span>
                </div>
                <span className="text-[10px] font-mono text-[var(--muted)]">AuditLog</span>
              </div>
              <div className="divide-y divide-[var(--line)] flex-1">
                {apiSummary.recentActivity.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[var(--muted)]">
                    No API key audit events recorded yet.
                  </p>
                ) : (
                  apiSummary.recentActivity.map((ev) => (
                    <div key={ev.id} className="px-3.5 py-2.5 text-xs flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--text)] font-mono">{ev.action}</p>
                        <p className="text-[11px] text-[var(--muted)] truncate">{ev.targetKey}</p>
                        <p className="text-[10px] text-[var(--muted-soft)] font-mono">
                          by {ev.actorEmail} · IP {ev.ip}
                        </p>
                      </div>
                      <span className="text-[10px] text-[var(--muted)] shrink-0 font-mono">{ev.time}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: PLANS & POLICY */}
        {tab === 'limits' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {apiSummary.planTiers.map((tier) => (
                <div
                  key={tier.slug}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[var(--text)]">{tier.name}</span>
                    <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-500 text-[10px] font-mono font-bold">
                      {tier.monthlyPrice !== null ? `$${tier.monthlyPrice}/mo` : tier.slug}
                    </span>
                  </div>
                  <div className="space-y-1 text-[11px] font-mono text-[var(--muted)]">
                    <div className="flex justify-between">
                      <span>Max Active Keys</span>
                      <span className="text-[var(--text)] font-semibold">{tier.maxKeys}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>RPM Limit</span>
                      <span className="text-[var(--text)] font-semibold">{tier.rpmLimit.toLocaleString()} / min</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Daily Quota</span>
                      <span className="text-[var(--text)] font-semibold">{tier.dailyLimit.toLocaleString()} / day</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-bold text-[var(--text)]">Platform API Policy (PlatformSetting)</p>
                <p className="text-[11px] text-[var(--muted)] mt-0.5">
                  Public API access: <strong className="text-[var(--text)]">{apiSummary.policy.apiAccessEnabled ? 'Enabled' : 'Disabled'}</strong> · Rate limit mode:{' '}
                  <strong className="text-[var(--text)]">{apiSummary.policy.apiRateLimitMode}</strong> · Default expiry policy:{' '}
                  <strong className="text-[var(--text)]">{apiSummary.policy.apiKeyExpiryPolicy}</strong> · Global IP Allowlist:{' '}
                  <strong className="text-[var(--text)]">{apiSummary.policy.ipAllowlistEnabled ? 'Enabled' : 'Disabled'}</strong>
                </p>
              </div>
              <span className="text-[10px] font-mono px-2 py-1 rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                Redis / Memory 60s RPM + UTC Daily Quota Enforced
              </span>
            </div>
          </div>
        )}

        {/* TAB 4: DOCUMENTATION */}
        {tab === 'docs' && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3.5 space-y-2">
              <p className="font-bold text-[var(--text)]">Authentication & Rate-Limit Headers</p>
              <p className="text-[11px] text-[var(--muted)] leading-relaxed">
                Send your secret key in either <code className="px-1.5 py-0.5 rounded bg-[var(--panel)] font-mono">X-API-Key: br_live_...</code> or{' '}
                <code className="px-1.5 py-0.5 rounded bg-[var(--panel)] font-mono">Authorization: Bearer br_live_...</code>. Every response includes{' '}
                <code className="font-mono">X-RateLimit-Limit</code>, <code className="font-mono">X-RateLimit-Remaining</code>,{' '}
                <code className="font-mono">X-RateLimit-Daily-Limit</code>, and <code className="font-mono">X-RateLimit-Daily-Remaining</code> (plus{' '}
                <code className="font-mono">Retry-After</code> on HTTP 429).
              </p>
            </div>

            <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] overflow-hidden">
              {PUBLIC_API_ENDPOINTS.map((ep) => (
                <div key={ep.path} className="p-3 bg-[var(--panel)] space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                          ep.method === 'GET'
                            ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                            : 'bg-blue-500/15 text-blue-500 border border-blue-500/30'
                        }`}
                      >
                        {ep.method}
                      </span>
                      <code className="font-mono font-bold text-[var(--text)]">{ep.path}</code>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-purple-500/10 text-purple-500 border border-purple-500/20 font-mono text-[10px]">
                      Scope: {ep.scope}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--muted)]">{ep.description}</p>
                  <div className="flex items-center justify-between gap-2 bg-[var(--panel-soft)] border border-[var(--line)] rounded-lg px-2.5 py-1.5">
                    <code className="font-mono text-[11px] text-[var(--text)] overflow-x-auto">{ep.curl}</code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(ep.curl);
                        setToast(`Copied curl example for ${ep.path}`);
                      }}
                      className="px-2 py-1 rounded border border-[var(--line)] bg-[var(--panel)] hover:border-purple-400 text-[10px] font-semibold shrink-0 flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ─── 3. MIDDLE ROW: USAGE OVERVIEW & KEY STATUS OVERVIEW ──────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Left Card: API Usage Overview */}
        <div className="lg:col-span-8 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] pb-3">
            <div>
              <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">API Usage Overview</h3>
              <div className="flex items-baseline gap-2 mt-1 flex-wrap">
                <span className="text-xl font-extrabold text-[var(--text)]">{apiSummary.requestsThisMonth}</span>
                {apiSummary.deltaPercent !== null ? (
                  <span
                    className={`text-[11px] font-bold flex items-center gap-0.5 ${
                      apiSummary.deltaPercent >= 0 ? 'text-emerald-500' : 'text-rose-500'
                    }`}
                  >
                    {apiSummary.deltaPercent >= 0 ? (
                      <TrendingUp className="w-3 h-3" />
                    ) : (
                      <TrendingDown className="w-3 h-3" />
                    )}
                    {apiSummary.deltaPercent >= 0 ? '+' : ''}
                    {apiSummary.deltaPercent}% vs prior {summaryDays}d
                  </span>
                ) : (
                  <span className="text-[10px] text-[var(--muted-soft)]">
                    Last {summaryDays} UTC days (ApiUsageDaily)
                  </span>
                )}
              </div>
            </div>

            <select
              aria-label="Usage timeframe"
              value={String(summaryDays)}
              onChange={(e) => setSummaryDays(Number(e.target.value) as 7 | 30 | 90)}
              className="px-2.5 py-1 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] focus:outline-none focus:border-purple-400"
            >
              <option value="7">Last 7 Days</option>
              <option value="30">Last 30 Days</option>
              <option value="90">Last 90 Days</option>
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 py-3 items-center">
            {/* Donut Breakdown */}
            <div className="md:col-span-5 flex flex-col items-center justify-center">
              {hasChartTraffic ? (
                <>
                  <div className="relative w-36 h-36">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={apiSummary.keyBreakdown.map((k, idx) => ({
                            name: k.name,
                            value: k.requests,
                            color: CHART_COLORS[idx % CHART_COLORS.length],
                          }))}
                          dataKey="value"
                          nameKey="name"
                          innerRadius="65%"
                          outerRadius="90%"
                          paddingAngle={3}
                          stroke="none"
                        >
                          {apiSummary.keyBreakdown.map((_, idx) => (
                            <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className="text-xs font-black text-[var(--text)] leading-tight">{apiSummary.activeKeys}</span>
                      <span className="text-[9px] uppercase tracking-wider text-[var(--muted)]">Active</span>
                    </div>
                  </div>
                  <div className="w-full space-y-1.5 mt-3 text-xs">
                    {apiSummary.keyBreakdown.map((k, idx) => (
                      <div key={k.id} className="flex items-center justify-between text-[11px]">
                        <div className="flex items-center gap-1.5 truncate">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                          />
                          <span className="text-[var(--text)] truncate">{k.name}</span>
                        </div>
                        <span className="text-[var(--muted)] font-mono text-[10px] shrink-0 ml-1">
                          {k.requests.toLocaleString()} req
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="py-8 text-center space-y-1">
                  <Activity className="w-6 h-6 mx-auto text-[var(--muted-soft)]" />
                  <p className="text-xs font-semibold text-[var(--text)]">No Public API Traffic Yet</p>
                  <p className="text-[11px] text-[var(--muted)]">
                    Calls authenticated with a key to <code className="font-mono">/api/v1/public/*</code> will appear here.
                  </p>
                </div>
              )}
            </div>

            {/* Area Chart Spline */}
            <div className="md:col-span-7 h-48 w-full relative">
              {!hasTimelineTraffic && (
                <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
                  <span className="px-2.5 py-1 rounded-md bg-[var(--panel-soft)] border border-[var(--line)] text-[11px] text-[var(--muted)]">
                    0 requests recorded in last {summaryDays} days
                  </span>
                </div>
              )}
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={apiSummary.timeline.map((t) => ({
                    time: t.label,
                    requests: t.requests,
                    issues: t.errors + t.rateLimited,
                  }))}
                  margin={{ top: 10, right: 10, left: -25, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="primaryWave" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.45} />
                      <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="secondaryWave" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="#f59e0b" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--line)" vertical={false} />
                  <XAxis dataKey="time" stroke="var(--muted-soft)" fontSize={10} tickLine={false} axisLine={false} />
                  <YAxis
                    stroke="var(--muted-soft)"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(val) => `${val >= 1000 ? `${val / 1000}K` : val}`}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        return (
                          <div className="bg-[var(--panel)] border border-purple-500/50 rounded-lg px-2.5 py-1.5 text-xs shadow-xl">
                            <p className="text-[10px] text-purple-600 dark:text-purple-300 font-mono">
                              {payload[0].payload.time}
                            </p>
                            <p className="font-bold text-[var(--text)] text-xs">
                              {Number(payload[0].value || 0).toLocaleString()} requests
                            </p>
                            {payload[1] && (
                              <p className="text-[10px] text-amber-500 font-mono">
                                {Number(payload[1].value || 0).toLocaleString()} errors / 429s
                              </p>
                            )}
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="requests"
                    stroke="#8b5cf6"
                    strokeWidth={2.5}
                    fill="url(#primaryWave)"
                    activeDot={{ r: 4, fill: '#ffffff', stroke: '#8b5cf6', strokeWidth: 2 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="issues"
                    stroke="#f59e0b"
                    strokeWidth={1.5}
                    strokeDasharray="3 3"
                    fill="url(#secondaryWave)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="border-t border-[var(--line)] pt-2.5 flex items-center justify-between text-xs text-[var(--muted)]">
            <span>{summaryDays}-Day Total: {apiSummary.requestsThisMonth} requests</span>
            <span className="font-bold text-emerald-500 font-mono">
              {apiSummary.activeKeys} / {apiSummary.totalKeys} active keys
            </span>
          </div>
        </div>

        {/* Right Card: Recent API Key Status */}
        <div className="lg:col-span-4 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
            <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">API Keys Overview</h3>
            <span className="text-[10px] text-[var(--muted)] font-mono">MongoDB</span>
          </div>

          <div className="py-2.5 space-y-3.5 my-auto">
            {apiKeys.length === 0 ? (
              <p className="text-xs text-[var(--muted)] py-4 text-center">No API keys created yet.</p>
            ) : (
              apiKeys.slice(0, 5).map((k) => (
                <div key={k.id} className="flex items-start gap-2.5 text-xs">
                  <span
                    className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                      k.status === 'active'
                        ? 'bg-emerald-500'
                        : k.status === 'expired' || k.status === 'inactive'
                        ? 'bg-amber-500'
                        : 'bg-rose-500'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[var(--text)] text-xs truncate">{k.name}</p>
                    <p className="text-[10px] text-[var(--muted)] font-mono truncate">
                      {k.keyPrefix} · {k.lastUsed}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-[var(--line)] pt-2.5 flex items-center justify-between text-xs text-[var(--muted)]">
            <span>Rate Limit Mode: {apiSummary.policy.apiRateLimitMode}</span>
            <span className="font-bold text-purple-600 dark:text-purple-400 font-mono">
              {apiSummary.policy.apiAccessEnabled ? 'Enforced' : 'Disabled'}
            </span>
          </div>
        </div>
      </div>

      {/* ─── 4. BOTTOM ROW: QUICK NAVIGATION CARDS ───────────────────────────── */}
      <div className="space-y-2 pt-2">
        <div>
          <h3 className="text-xs font-bold text-[var(--text)] tracking-wide uppercase font-mono">API Reference & Governance</h3>
          <p className="text-[11px] text-[var(--muted)] mt-0.5">Live endpoints, scope controls, quotas, and audit events.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
            <div>
              <div className="w-7 h-7 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 flex items-center justify-center mb-2">
                <BookOpen className="w-3.5 h-3.5" />
              </div>
              <h4 className="font-bold text-xs text-[var(--text)]">Public API Documentation</h4>
              <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
                Explore live `/api/v1/public` endpoints with scopes and copyable curl commands.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('docs')}
              className="text-[11px] font-bold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 mt-3"
            >
              <span>Open Docs</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-emerald-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
            <div>
              <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center mb-2">
                <Lock className="w-3.5 h-3.5" />
              </div>
              <h4 className="font-bold text-xs text-[var(--text)]">Scope Enforcement</h4>
              <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
                Keys are SHA-256 hashed and checked against endpoint scopes on every call.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('docs')}
              className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 mt-3"
            >
              <span>View Scopes</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-blue-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
            <div>
              <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center mb-2">
                <Code2 className="w-3.5 h-3.5" />
              </div>
              <h4 className="font-bold text-xs text-[var(--text)]">Plan Quotas & RPM Limits</h4>
              <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
                Inspect Free, Starter, Professional, and Enterprise limits plus platform policy.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('limits')}
              className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 mt-3"
            >
              <span>View Limits</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-amber-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
            <div>
              <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center mb-2">
                <Server className="w-3.5 h-3.5" />
              </div>
              <h4 className="font-bold text-xs text-[var(--text)]">Owners & Audit Trail</h4>
              <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
                Review per-owner API usage totals and recent key lifecycle audit events.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('owners')}
              className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 mt-3"
            >
              <span>View Activity</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* ─── MODAL: CREATE API KEY ─────────────────────────────────────────── */}
      {isCreateKeyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto space-y-4 font-sans">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div>
                <h3 className="font-bold text-base text-[var(--text)]">Generate New API Key</h3>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Secret is generated server-side, hashed with SHA-256, and displayed once.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateKeyOpen(false)}
                className="w-7 h-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateKeySubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">Key Name *</label>
                <input
                  type="text"
                  placeholder="e.g. CI/CD Pipeline Key"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  required
                  maxLength={100}
                  className="w-full h-9 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] px-3 text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400"
                />
              </div>

              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">
                  Assign to User Email (optional — defaults to your account)
                </label>
                <input
                  type="email"
                  placeholder="owner@company.com"
                  value={newOwnerEmail}
                  onChange={(e) => setNewOwnerEmail(e.target.value)}
                  className="w-full h-9 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] px-3 text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[var(--text)] mb-1">Environment</label>
                  <select
                    value={newEnvironment}
                    onChange={(e) => setNewEnvironment(e.target.value as any)}
                    className="w-full h-9 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] px-3 text-[var(--text)] focus:outline-none focus:border-purple-400"
                  >
                    <option value="production">Production (br_live_)</option>
                    <option value="staging">Staging (br_stg_)</option>
                    <option value="development">Development (br_test_)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[var(--text)] mb-1">Expiration</label>
                  <select
                    value={newExpiresInDays}
                    onChange={(e) => setNewExpiresInDays(e.target.value)}
                    className="w-full h-9 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] px-3 text-[var(--text)] focus:outline-none focus:border-purple-400"
                  >
                    <option value="never">Never expires</option>
                    <option value="30">30 Days</option>
                    <option value="90">90 Days</option>
                    <option value="180">180 Days</option>
                    <option value="365">365 Days</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[var(--text)] mb-1.5">Granted Scopes *</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ALL_SCOPES.map((sc) => {
                    const checked = newScopes.includes(sc.id);
                    return (
                      <label
                        key={sc.id}
                        className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                          checked
                            ? 'border-purple-500/50 bg-purple-500/10'
                            : 'border-[var(--line)] bg-[var(--panel-soft)]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleScope(newScopes, setNewScopes, sc.id)}
                          className="mt-0.5 accent-purple-600"
                        />
                        <div className="min-w-0">
                          <span className="block font-mono font-semibold text-[var(--text)]">{sc.label}</span>
                          <span className="block text-[10px] text-[var(--muted)]">{sc.description}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[var(--text)] mb-1">
                    Custom RPM Cap (optional)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    placeholder="Plan default"
                    value={newRpmOverride}
                    onChange={(e) => setNewRpmOverride(e.target.value)}
                    className="w-full h-9 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] px-3 text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[var(--text)] mb-1">
                    Custom Daily Cap (optional)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000000}
                    placeholder="Plan default"
                    value={newDailyOverride}
                    onChange={(e) => setNewDailyOverride(e.target.value)}
                    className="w-full h-9 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] px-3 text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--line)] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreateKeyOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)] font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingKey}
                  className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-semibold shadow-sm transition-all"
                >
                  {creatingKey ? 'Generating...' : 'Generate Key'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: ONE-TIME SECRET REVEAL (CREATE / ROTATE) ───────────────── */}
      {secretModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-lg w-full space-y-4 font-sans">
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-600 dark:text-emerald-400 space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>{secretModal.title}</span>
              </p>
              <p className="text-[11px] text-[var(--muted)]">{secretModal.subtitle}</p>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[var(--text)]">Secret API Key (Shown Once)</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={secretModal.token}
                  className="w-full h-9 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] px-3 text-xs font-mono text-[var(--text)] select-all"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(secretModal.token);
                    setToast('Copied secret API key to clipboard.');
                  }}
                  className="px-3 h-9 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shrink-0 flex items-center gap-1 shadow-sm"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--line)] flex justify-end">
              <button
                type="button"
                onClick={() => setSecretModal(null)}
                className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs shadow-sm"
              >
                I Have Saved This Key
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: INSPECT / EDIT KEY PERMISSIONS ─────────────────────────── */}
      {inspectKey && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-5 shadow-2xl max-w-md w-full space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <div>
                <h3 className="font-bold text-sm text-[var(--text)]">{inspectKey.name}</h3>
                <p className="text-[11px] text-[var(--muted)] font-mono mt-0.5">{inspectKey.keyPrefix}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectKey(null)}
                className="w-7 h-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="p-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                <span className="text-[var(--muted)] block">Status</span>
                <span className="font-semibold capitalize text-[var(--text)]">{inspectKey.status}</span>
              </div>
              <div className="p-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                <span className="text-[var(--muted)] block">Enforced Limit</span>
                <span className="font-mono font-semibold text-[var(--text)]">{inspectKey.rateLimit}</span>
              </div>
            </div>

            <form onSubmit={handleSaveInspectEdit} className="space-y-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-[var(--muted)]">Granted Scopes</span>
                <div className="space-y-1.5">
                  {ALL_SCOPES.map((sc) => {
                    const checked = editScopes.includes(sc.id);
                    const editable = isSuperAdmin && inspectKey.status !== 'revoked';
                    return (
                      <label
                        key={sc.id}
                        className={`flex items-center gap-2 p-2 rounded-lg border ${
                          checked
                            ? 'border-purple-500/40 bg-purple-500/10'
                            : 'border-[var(--line)] bg-[var(--panel-soft)]'
                        } ${editable ? 'cursor-pointer' : 'opacity-75'}`}
                      >
                        <input
                          type="checkbox"
                          disabled={!editable}
                          checked={checked}
                          onChange={() => toggleScope(editScopes, setEditScopes, sc.id)}
                          className="accent-purple-600"
                        />
                        <span className="font-mono text-[11px] text-[var(--text)]">{sc.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {isSuperAdmin && inspectKey.status !== 'revoked' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
                      RPM Override
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      placeholder="Plan default"
                      value={editRpmOverride}
                      onChange={(e) => setEditRpmOverride(e.target.value)}
                      className="w-full h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] px-2.5 text-xs text-[var(--text)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
                      Daily Override
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1000000}
                      placeholder="Plan default"
                      value={editDailyOverride}
                      onChange={(e) => setEditDailyOverride(e.target.value)}
                      className="w-full h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] px-2.5 text-xs text-[var(--text)]"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => setInspectKey(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--line)] text-[var(--text)] font-semibold"
                >
                  Close
                </button>
                {isSuperAdmin && inspectKey.status !== 'revoked' && (
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-semibold"
                  >
                    {savingEdit ? 'Saving...' : 'Save Changes'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── CONFIRM ROTATE KEY ────────────────────────────────────────────── */}
      {confirmRotateKey && (
        <ConfirmDialog
          open
          title="Rotate API Key"
          message={`Generate a new secret for "${confirmRotateKey.name}" (${confirmRotateKey.keyPrefix})? The old secret will stop working immediately.`}
          confirmLabel="Rotate Key"
          danger
          onConfirm={async () => {
            const target = confirmRotateKey;
            setConfirmRotateKey(null);
            await handleRotateKey(target);
          }}
          onCancel={() => setConfirmRotateKey(null)}
        />
      )}

      {/* ─── CONFIRM REVOKE KEY ────────────────────────────────────────────── */}
      {confirmRevokeKey && (
        <ConfirmDialog
          open
          title="Revoke API Key"
          message={`Permanently revoke "${confirmRevokeKey.name}" (${confirmRevokeKey.keyPrefix})? Any clients using this key will immediately receive 401 Unauthorized.`}
          confirmLabel="Revoke Key"
          danger
          onConfirm={async () => {
            const target = confirmRevokeKey;
            setConfirmRevokeKey(null);
            await handleRevokeKey(target);
          }}
          onCancel={() => setConfirmRevokeKey(null)}
        />
      )}

      {/* ─── TOAST NOTIFICATION ────────────────────────────────────────────── */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-[80] rounded-xl border border-purple-500/30 bg-[var(--panel)] px-4 py-2.5 text-xs font-semibold text-[var(--text)] shadow-2xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};
