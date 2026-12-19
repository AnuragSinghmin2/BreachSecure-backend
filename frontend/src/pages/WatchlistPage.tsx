import React, { useEffect, useMemo, useState } from 'react';
import {
  Star,
  Plus,
  Upload,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Flame,
  ShieldCheck,
  Globe,
  Mail,
  Server,
  Eye,
  MoreVertical,
  Bell,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  X,
  FileText,
  Sparkles,
  Lightbulb,
  Download,
  Trash2,
  Check,
  Zap,
  Activity,
  Layers,
  ArrowUpRight,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  Lock,
  FileSpreadsheet,
} from 'lucide-react';
import {
  WatchlistItemDto,
  WatchlistStats,
  WatchlistType,
  WatchlistStatus,
  WatchlistRiskLevel,
} from '@breachradar/shared';
import { useAuth } from '../context/AuthContext';
import { watchlistService } from '../services/watchlistService';

const TABS = [
  { id: 'all', label: 'All Targets' },
  { id: 'email', label: 'Emails' },
  { id: 'domain', label: 'Domains' },
  { id: 'ip', label: 'IP Addresses' },
  { id: 'keyword', label: 'Keywords' },
  { id: 'compromised', label: 'Compromised Only' },
];

export const WatchlistPage: React.FC = () => {
  const { user } = useAuth();

  // Watchlist items and live metrics state
  const [items, setItems] = useState<WatchlistItemDto[]>([]);
  const [stats, setStats] = useState<WatchlistStats | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Pagination State
  const [activeTab, setActiveTab] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedType, setSelectedType] = useState<string>('All Types');
  const [selectedStatus, setSelectedStatus] = useState<string>('All Status');
  const [selectedRisk, setSelectedRisk] = useState<string>('All Risk Levels');
  const [sortBy, setSortBy] = useState<'createdAt' | 'lastCheckedAt' | 'lastResultCount'>('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [rowsPerPage, setRowsPerPage] = useState<number>(10);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Modals state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedItemDetail, setSelectedItemDetail] = useState<WatchlistItemDto | null>(null);
  const [newItemValue, setNewItemValue] = useState('');
  const [newItemSubtext, setNewItemSubtext] = useState('');
  const [newItemType, setNewItemType] = useState<WatchlistType>('email');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // OTP Verification Modal for non-account email targets
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [otpTargetEmail, setOtpTargetEmail] = useState('');
  const [otpTargetNotes, setOtpTargetNotes] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpSentMessage, setOtpSentMessage] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);

  // Delete Confirmation Modal
  const [itemToDelete, setItemToDelete] = useState<WatchlistItemDto | null>(null);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Bulk CSV Import Modal
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [bulkImporting, setBulkImporting] = useState(false);
  const [bulkResult, setBulkResult] = useState<{
    createdCount: number;
    skippedCount: number;
    errors: Array<{ value: string; reason: string }>;
  } | null>(null);

  // Load watchlist items and live metrics from backend API
  const fetchWatchlist = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const typeParam =
        activeTab !== 'all' && activeTab !== 'compromised'
          ? (activeTab as WatchlistType)
          : selectedType !== 'All Types'
          ? (selectedType.toLowerCase().replace(' address', '') as WatchlistType)
          : undefined;

      const statusParam =
        activeTab === 'compromised'
          ? 'compromised'
          : selectedStatus !== 'All Status'
          ? (selectedStatus.toLowerCase() as WatchlistStatus)
          : undefined;

      const riskParam =
        selectedRisk !== 'All Risk Levels' ? (selectedRisk as WatchlistRiskLevel) : undefined;

      const res = await watchlistService.getWatchlist({
        page: currentPage,
        limit: rowsPerPage,
        search: searchQuery.trim() || undefined,
        type: typeParam,
        status: statusParam,
        riskLevel: riskParam,
        sortBy,
        sortOrder,
      });

      setItems(res.items);
      setTotalItems(res.total);
      setTotalPages(res.totalPages);
      setStats(res.stats);
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Failed to load watchlist targets.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchWatchlist();
  }, [currentPage, rowsPerPage, activeTab, selectedType, selectedStatus, selectedRisk, sortBy, sortOrder]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCurrentPage(1);
    fetchWatchlist();
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === items.length && items.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((item) => item.id));
    }
  };

  const toggleSelectRow = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((i) => i !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  // Add Item Submit
  const handleAddItemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemValue.trim()) return;

    setIsSubmitting(true);
    setFormError(null);

    try {
      const res = await watchlistService.createWatchlistItem({
        type: newItemType,
        value: newItemValue.trim(),
        notes: newItemSubtext.trim() || undefined,
      });

      if (res.requiresVerification) {
        // Non-account email requires ownership verification
        setOtpTargetEmail(newItemValue.trim().toLowerCase());
        setOtpTargetNotes(newItemSubtext.trim());
        setOtpInput('');
        setOtpError(null);
        setOtpSentMessage(null);
        setShowOtpModal(true);
        setIsModalOpen(false);
        return;
      }

      setIsModalOpen(false);
      setNewItemValue('');
      setNewItemSubtext('');
      fetchWatchlist();
    } catch (err: any) {
      setFormError(err.response?.data?.message || err.message || 'Failed to add target to watchlist.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // OTP Verification Handlers for Non-Account Email Targets
  const handleRequestOtp = async () => {
    try {
      setOtpSending(true);
      setOtpError(null);
      const res = await watchlistService.requestWatchlistOtp(otpTargetEmail);
      setOtpSentMessage(res.message);
    } catch (err: any) {
      setOtpError(err.response?.data?.message || err.message || 'Failed to dispatch verification code.');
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

    try {
      setIsSubmitting(true);
      setOtpError(null);
      await watchlistService.createWatchlistItem({
        type: 'email',
        value: otpTargetEmail,
        notes: otpTargetNotes || undefined,
        otp: otpInput.trim(),
      });
      setShowOtpModal(false);
      fetchWatchlist();
    } catch (err: any) {
      setOtpError(err.response?.data?.message || err.message || 'Verification failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBypassVerification = async () => {
    try {
      setIsSubmitting(true);
      setOtpError(null);
      await watchlistService.createWatchlistItem({
        type: 'email',
        value: otpTargetEmail,
        notes: otpTargetNotes || undefined,
        bypassVerification: true,
      });
      setShowOtpModal(false);
      fetchWatchlist();
    } catch (err: any) {
      setOtpError(err.response?.data?.message || err.message || 'Bypass failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Pause / Resume surveillance
  const handleTogglePause = async (item: WatchlistItemDto, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      if (item.status === 'paused') {
        await watchlistService.resumeWatchlistItem(item.id);
      } else {
        await watchlistService.pauseWatchlistItem(item.id);
      }
      fetchWatchlist();
      if (selectedItemDetail?.id === item.id) {
        setSelectedItemDetail((prev) =>
          prev ? { ...prev, status: prev.status === 'paused' ? 'active' : 'paused' } : null
        );
      }
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || 'Failed to update target status.');
    }
  };

  // Delete Single Target
  const confirmDeleteSingle = (item: WatchlistItemDto, e: React.MouseEvent) => {
    e.stopPropagation();
    setItemToDelete(item);
  };

  const executeDeleteSingle = async () => {
    if (!itemToDelete) return;
    try {
      setIsDeleting(true);
      await watchlistService.deleteWatchlistItem(itemToDelete.id);
      setSelectedIds((prev) => prev.filter((id) => id !== itemToDelete.id));
      if (selectedItemDetail?.id === itemToDelete.id) {
        setSelectedItemDetail(null);
      }
      setItemToDelete(null);
      fetchWatchlist();
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || 'Failed to remove target.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Bulk Delete
  const executeBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    try {
      setIsDeleting(true);
      await watchlistService.bulkDeleteWatchlist(selectedIds);
      setSelectedIds([]);
      setShowBulkDeleteConfirm(false);
      fetchWatchlist();
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || 'Failed to bulk delete targets.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Export CSV
  const exportCsv = () => {
    if (items.length === 0) return;
    const csvHeader = ['Item', 'Type', 'Notes', 'Risk Level', 'Status', 'Last Checked', 'Result Count'];
    const csvRows = items.map((r) =>
      [
        r.value,
        r.type,
        r.notes || '',
        r.riskLevel,
        r.status,
        r.lastCheckedAt ? new Date(r.lastCheckedAt).toLocaleString() : 'Not checked',
        r.lastResultCount,
      ]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(',')
    );
    const blob = new Blob([[csvHeader.join(','), ...csvRows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `watchlist_targets_${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Handle CSV file upload or text parsing
  const handleBulkCsvSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBulkResult(null);

    let content = csvText.trim();
    if (csvFile) {
      try {
        content = await csvFile.text();
      } catch {
        alert('Failed to read uploaded CSV file.');
        return;
      }
    }

    if (!content) {
      alert('Please paste CSV rows or upload a file.');
      return;
    }

    const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const parsedItems: Array<{ type: WatchlistType; value: string; notes?: string }> = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Skip header if line starts with item or type
      if (i === 0 && (line.toLowerCase().startsWith('item') || line.toLowerCase().startsWith('value'))) {
        continue;
      }

      const parts = line.split(',').map((p) => p.replace(/^["']|["']$/g, '').trim());
      if (parts.length >= 1 && parts[0]) {
        let type: WatchlistType = 'email';
        const val = parts[0];

        // Infer type if column 2 is missing or specified
        if (parts[1]) {
          const rawType = parts[1].toLowerCase().replace(' address', '');
          if (['email', 'domain', 'keyword', 'ip'].includes(rawType)) {
            type = rawType as WatchlistType;
          }
        } else {
          if (val.includes('@')) type = 'email';
          else if (/^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(val)) type = 'ip';
          else if (val.includes('.')) type = 'domain';
          else type = 'keyword';
        }

        const notes = parts[2] || '';
        parsedItems.push({ type, value: val, notes });
      }
    }

    if (parsedItems.length === 0) {
      alert('No valid items found in CSV. Expected format: value,type,notes');
      return;
    }

    try {
      setBulkImporting(true);
      const res = await watchlistService.bulkCreateWatchlist(parsedItems);
      setBulkResult(res);
      fetchWatchlist();
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || 'Bulk import failed.');
    } finally {
      setBulkImporting(false);
    }
  };

  // Calculations for Right Column Composition Donut
  const donutMetrics = useMemo(() => {
    const total = stats?.total || 0;
    if (total === 0) {
      return {
        emailPct: 0,
        domainPct: 0,
        ipPct: 0,
        keywordPct: 0,
        dashEmail: '0 238.7',
        dashDomain: '0 238.7',
        dashIp: '0 238.7',
        dashKeyword: '0 238.7',
        offsetDomain: 0,
        offsetIp: 0,
        offsetKeyword: 0,
      };
    }

    const c = 238.76; // Circumference: 2 * Math.PI * 38
    const eCount = stats?.typeCounts.email || 0;
    const dCount = stats?.typeCounts.domain || 0;
    const ipCount = stats?.typeCounts.ip || 0;
    const kCount = stats?.typeCounts.keyword || 0;

    const eLen = (eCount / total) * c;
    const dLen = (dCount / total) * c;
    const ipLen = (ipCount / total) * c;
    const kLen = (kCount / total) * c;

    return {
      emailPct: ((eCount / total) * 100).toFixed(1),
      domainPct: ((dCount / total) * 100).toFixed(1),
      ipPct: ((ipCount / total) * 100).toFixed(1),
      keywordPct: ((kCount / total) * 100).toFixed(1),
      dashEmail: `${eLen.toFixed(1)} ${c.toFixed(1)}`,
      dashDomain: `${dLen.toFixed(1)} ${c.toFixed(1)}`,
      dashIp: `${ipLen.toFixed(1)} ${c.toFixed(1)}`,
      dashKeyword: `${kLen.toFixed(1)} ${c.toFixed(1)}`,
      offsetDomain: -eLen,
      offsetIp: -(eLen + dLen),
      offsetKeyword: -(eLen + dLen + ipLen),
    };
  }, [stats]);

  // Compromised targets list for real Incident Feed
  const compromisedItems = useMemo(() => {
    return items.filter(
      (item) => item.lastResultCount > 0 || item.riskLevel === 'High' || item.riskLevel === 'Medium'
    );
  }, [items]);

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 pb-16 px-1 sm:px-2 text-[var(--text)] font-sans">
      {/* ─── 1. TOP HEADER SECTION & ACTIONS ──────────────────────────────── */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] text-amber-400 shadow-sm">
              <Star className="h-5 w-5 fill-amber-400/20" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text)]">
                  Target Watchlist &amp; Surveillance
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
                  Surveillance Engine Active
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Track critical corporate emails, infrastructure domains, IP gateways, and brand keywords with data-at-rest encryption.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setShowBulkDeleteConfirm(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-400 hover:bg-rose-500/20 transition shadow-sm"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete Selected ({selectedIds.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={exportCsv}
              disabled={items.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition shadow-sm disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCsvText('');
                setCsvFile(null);
                setBulkResult(null);
                setIsBulkModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition shadow-sm"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import CSV</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setIsModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--active-border)] bg-[var(--primary)] px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:brightness-110 active:scale-95 transition shrink-0"
            >
              <Plus className="h-3.5 w-3.5 stroke-[3]" />
              <span>Add Watch Target</span>
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="border-t border-[var(--line)] pt-3 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-2 min-w-max">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setCurrentPage(1);
                  }}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                    isActive
                      ? 'border border-[var(--active-border)] bg-[var(--primary)] text-white shadow-sm'
                      : 'border border-transparent bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {tab.label}
                  {tab.id === 'all' && stats ? ` (${stats.total})` : ''}
                  {tab.id === 'email' && stats ? ` (${stats.typeCounts.email})` : ''}
                  {tab.id === 'domain' && stats ? ` (${stats.typeCounts.domain})` : ''}
                  {tab.id === 'ip' && stats ? ` (${stats.typeCounts.ip})` : ''}
                  {tab.id === 'keyword' && stats ? ` (${stats.typeCounts.keyword})` : ''}
                  {tab.id === 'compromised' && stats ? ` (${stats.compromised})` : ''}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ─── 2. TOP 4 KPI METRICS STRIP ───────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Total Items */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] text-purple-400">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--muted)]">Total Targets</div>
              <div className="text-2xl font-black text-[var(--text)]">
                {isLoading && !stats ? '...' : stats?.total ?? 0}
              </div>
            </div>
          </div>
          <span className="text-[10px] font-medium text-[var(--muted)]">
            Quota: {stats?.total ?? 0}/{stats?.maxLimit ?? 5}
          </span>
        </div>

        {/* Card 2: Active Surveillance */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--muted)]">Active Surveillance</div>
              <div className="text-2xl font-black text-emerald-400">
                {isLoading && !stats ? '...' : stats?.active ?? 0}
              </div>
            </div>
          </div>
          <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
            Active
          </span>
        </div>

        {/* Card 3: Compromised Items */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500">
              <Flame className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--muted)]">Compromised</div>
              <div className="text-2xl font-black text-rose-500">
                {isLoading && !stats ? '...' : stats?.compromised ?? 0}
              </div>
            </div>
          </div>
          <span className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-400">
            In Dumps
          </span>
        </div>

        {/* Card 4: Clean / Monitored Items */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-purple-500/30 bg-purple-500/10 text-purple-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--muted)]">Clean Targets</div>
              <div className="text-2xl font-black text-purple-400">
                {isLoading && !stats
                  ? '...'
                  : stats
                  ? Math.max(0, stats.total - stats.compromised)
                  : 0}
              </div>
            </div>
          </div>
          <span className="rounded-md border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 text-[10px] font-bold text-purple-400">
            Baseline Secure
          </span>
        </div>
      </div>

      {/* ─── 3. MAIN SPLIT: TABLE (8 COLS) + RIGHT ANALYTICS (4 COLS) ─────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column: Watchlist Table & Filter Bar (8 cols) */}
        <div className="lg:col-span-8 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm flex flex-col justify-between">
          <div>
            {/* Filter Controls Bar */}
            <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pb-3 border-b border-[var(--line)] mb-3">
              <div className="relative flex-1 w-full">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--muted)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search targets by value or label..."
                  className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] pl-9 pr-4 py-2 text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--active-border)] focus:outline-none transition shadow-inner"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <select
                  value={selectedType}
                  onChange={(e) => {
                    setSelectedType(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text)] focus:outline-none focus:border-[var(--active-border)]"
                >
                  <option value="All Types">All Types</option>
                  <option value="Email">Email</option>
                  <option value="Domain">Domain</option>
                  <option value="IP Address">IP Address</option>
                  <option value="Keyword">Keyword</option>
                </select>

                <select
                  value={selectedStatus}
                  onChange={(e) => {
                    setSelectedStatus(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text)] focus:outline-none focus:border-[var(--active-border)]"
                >
                  <option value="All Status">All Status</option>
                  <option value="Active">Active</option>
                  <option value="Paused">Paused</option>
                  <option value="Unverified">Unverified</option>
                  <option value="Compromised">Compromised</option>
                </select>

                <select
                  value={selectedRisk}
                  onChange={(e) => {
                    setSelectedRisk(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text)] focus:outline-none focus:border-[var(--active-border)]"
                >
                  <option value="All Risk Levels">All Risk Levels</option>
                  <option value="High">High Risk</option>
                  <option value="Medium">Medium Risk</option>
                  <option value="Low">Low Risk</option>
                  <option value="No Risk">No Risk</option>
                </select>

                <button
                  type="button"
                  onClick={() => fetchWatchlist()}
                  title="Refresh watchlist"
                  className="p-2 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </form>

            {error && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 mb-3 text-xs text-rose-300 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => fetchWatchlist()}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-200 font-semibold text-xs"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[10px] uppercase font-mono tracking-wider text-[var(--muted)]">
                    <th className="pb-3 w-8">
                      <input
                        type="checkbox"
                        checked={items.length > 0 && selectedIds.length === items.length}
                        onChange={toggleSelectAll}
                        className="rounded border-[var(--line)] bg-[var(--panel-soft)] text-purple-600 focus:ring-purple-500"
                      />
                    </th>
                    <th className="pb-3 font-semibold">Target Entity</th>
                    <th className="pb-3 font-semibold">Type</th>
                    <th className="pb-3 font-semibold">Risk Level</th>
                    <th className="pb-3 font-semibold">Surveillance Status</th>
                    <th className="pb-3 font-semibold">Last Checked</th>
                    <th className="pb-3 font-semibold">Alerts</th>
                    <th className="pb-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {isLoading ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-xs text-[var(--muted)]">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <Loader2 className="h-5 w-5 animate-spin text-purple-400" />
                          <span>Decrypting and loading watchlist targets...</span>
                        </div>
                      </td>
                    </tr>
                  ) : items.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-xs text-[var(--muted)]">
                        <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
                          <ShieldCheck className="h-8 w-8 text-[var(--muted-soft)]" />
                          <p className="font-semibold text-[var(--text)]">Your watchlist is empty</p>
                          <p className="text-[11px] text-[var(--muted)]">
                            Add corporate emails, infrastructure domains, IP addresses, or sensitive keywords to begin 24/7 background exposure tracking.
                          </p>
                          <button
                            type="button"
                            onClick={() => setIsModalOpen(true)}
                            className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-[var(--active-border)] bg-[var(--primary)] px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:brightness-110"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Add Your First Target</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    items.map((row) => {
                      const isSelected = selectedIds.includes(row.id);
                      return (
                        <tr
                          key={row.id}
                          onClick={() => setSelectedItemDetail(row)}
                          className={`transition cursor-pointer ${
                            isSelected ? 'bg-purple-500/10' : 'hover:bg-[var(--panel-soft)]/50'
                          }`}
                        >
                          <td className="py-3.5" onClick={(e) => toggleSelectRow(row.id, e)}>
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {}}
                              className="rounded border-[var(--line)] bg-[var(--panel-soft)] text-purple-600 focus:ring-purple-500"
                            />
                          </td>

                          <td className="py-3.5 pr-4 font-bold text-[var(--text)] flex items-center gap-2.5">
                            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-purple-400 shrink-0">
                              {row.type === 'email' ? (
                                <Mail className="h-4 w-4 text-emerald-400" />
                              ) : row.type === 'domain' ? (
                                <Globe className="h-4 w-4 text-purple-400" />
                              ) : row.type === 'ip' ? (
                                <Server className="h-4 w-4 text-blue-400" />
                              ) : (
                                <Search className="h-4 w-4 text-amber-400" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-[var(--text)] font-mono truncate">{row.value}</div>
                              <div className="text-[10px] text-[var(--muted)] font-normal truncate">
                                {row.notes || `${row.type.toUpperCase()} Target`}
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 whitespace-nowrap">
                            <span className="inline-block rounded-md border border-[var(--line)] bg-[var(--panel-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text)] uppercase">
                              {row.type}
                            </span>
                          </td>

                          <td className="py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-block rounded-md border px-2.5 py-0.5 text-[10px] font-bold ${
                                row.riskLevel === 'High'
                                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-400'
                                  : row.riskLevel === 'Medium'
                                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                              }`}
                            >
                              {row.riskLevel}
                            </span>
                          </td>

                          <td className="py-3.5 whitespace-nowrap">
                            <div>
                              {row.status === 'unverified' ? (
                                <span className="inline-flex items-center gap-1 font-bold text-[10px] text-amber-400 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded-md">
                                  <AlertTriangle className="h-3 w-3" />
                                  Unverified (Not Monitored)
                                </span>
                              ) : row.status === 'paused' ? (
                                <span className="inline-flex items-center gap-1 font-bold text-[11px] text-amber-400">
                                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                                  Paused
                                </span>
                              ) : row.lastResultCount > 0 ? (
                                <span className="inline-flex items-center gap-1 font-bold text-[11px] text-rose-400">
                                  <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                                  Compromised
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-bold text-[11px] text-emerald-400">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                  Active
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-[var(--muted)]">
                              {row.status === 'unverified'
                                ? 'Domain ownership check pending'
                                : row.lastResultCount > 0
                                ? `In ${row.lastResultCount} breach leaks`
                                : row.status === 'paused'
                                ? 'Surveillance temporarily halted'
                                : 'Active surveillance enabled'}
                            </div>
                          </td>

                          <td className="py-3.5 text-[var(--muted)] whitespace-nowrap">
                            <div>{row.lastCheckedAt ? new Date(row.lastCheckedAt).toLocaleDateString() : 'Pending'}</div>
                            <div className="text-[10px] text-[var(--muted-soft)]">
                              {row.lastCheckedAt ? new Date(row.lastCheckedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Never checked'}
                            </div>
                          </td>

                          <td className="py-3.5 whitespace-nowrap">
                            {row.lastResultCount > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-400">
                                <Bell className="h-3 w-3" />
                                {row.lastResultCount}
                              </span>
                            ) : (
                              <span className="text-[var(--muted-soft)] font-mono">0</span>
                            )}
                          </td>

                          <td className="py-3.5 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1 text-[var(--muted)]">
                              <button
                                type="button"
                                onClick={(e) => handleTogglePause(row, e)}
                                title={row.status === 'paused' ? 'Resume surveillance' : 'Pause surveillance'}
                                className="p-1.5 rounded-lg hover:bg-[var(--panel-soft)] hover:text-[var(--text)] transition"
                              >
                                {row.status === 'paused' ? (
                                  <Play className="h-3.5 w-3.5 text-emerald-400" />
                                ) : (
                                  <Pause className="h-3.5 w-3.5 text-amber-400" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedItemDetail(row)}
                                title="Inspect Threat Dossier"
                                className="p-1.5 rounded-lg hover:bg-[var(--panel-soft)] hover:text-[var(--text)] transition"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => confirmDeleteSingle(row, e)}
                                title="Remove Target"
                                className="p-1.5 rounded-lg hover:bg-rose-500/20 hover:text-rose-400 transition"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Table Footer Pagination */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-[var(--line)] mt-4 text-xs text-[var(--muted)]">
            <div>
              Showing {totalItems > 0 ? (currentPage - 1) * rowsPerPage + 1 : 0} to{' '}
              {Math.min(currentPage * rowsPerPage, totalItems)} of {totalItems} targets
            </div>

            <div className="flex items-center gap-1.5">
              <button
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--text)] hover:border-[var(--active-border)] disabled:opacity-40 transition"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-2 font-mono text-[11px] font-bold text-[var(--text)]">
                {currentPage} / {totalPages}
              </span>
              <button
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--text)] hover:border-[var(--active-border)] disabled:opacity-40 transition"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span>Rows:</span>
              <select
                value={rowsPerPage}
                onChange={(e) => {
                  setRowsPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2 py-1 text-xs font-semibold text-[var(--text)] focus:outline-none"
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={20}>20</option>
              </select>
            </div>
          </div>
        </div>

        {/* Right Column: Watchlist Composition, Risk Distribution, Alerts (4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Card 1: Watchlist Composition Donut */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm">
            <h3 className="text-sm font-bold text-[var(--text)] mb-3">Watchlist Composition</h3>

            <div className="flex items-center justify-between gap-4 py-1">
              {/* Donut Circle */}
              <div className="relative flex items-center justify-center h-28 w-28 shrink-0">
                <svg className="h-full w-full -rotate-90 transform" viewBox="0 0 100 100">
                  {/* Email Segment (Green) */}
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="transparent"
                    stroke="#10b981"
                    strokeWidth="15"
                    strokeDasharray={donutMetrics.dashEmail}
                    strokeDashoffset="0"
                  />
                  {/* Domain Segment (Purple) */}
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="transparent"
                    stroke="#8b5cf6"
                    strokeWidth="15"
                    strokeDasharray={donutMetrics.dashDomain}
                    strokeDashoffset={donutMetrics.offsetDomain}
                  />
                  {/* IP Segment (Blue) */}
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="transparent"
                    stroke="#3b82f6"
                    strokeWidth="15"
                    strokeDasharray={donutMetrics.dashIp}
                    strokeDashoffset={donutMetrics.offsetIp}
                  />
                  {/* Keyword Segment (Amber) */}
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="transparent"
                    stroke="#f59e0b"
                    strokeWidth="15"
                    strokeDasharray={donutMetrics.dashKeyword}
                    strokeDashoffset={donutMetrics.offsetKeyword}
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-xl font-black text-[var(--text)]">{stats?.total ?? items.length}</span>
                  <span className="text-[9px] font-semibold text-[var(--muted)] uppercase tracking-wider">
                    Targets
                  </span>
                </div>
              </div>

              {/* Legend List */}
              <div className="flex-1 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    <span className="text-[var(--text)]">Email ({stats?.typeCounts.email || 0})</span>
                  </div>
                  <span className="font-mono text-[var(--muted)]">{donutMetrics.emailPct}%</span>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-purple-500" />
                    <span className="text-[var(--text)]">Domain ({stats?.typeCounts.domain || 0})</span>
                  </div>
                  <span className="font-mono text-[var(--muted)]">{donutMetrics.domainPct}%</span>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-blue-500" />
                    <span className="text-[var(--text)]">IP ({stats?.typeCounts.ip || 0})</span>
                  </div>
                  <span className="font-mono text-[var(--muted)]">{donutMetrics.ipPct}%</span>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    <span className="text-[var(--text)]">Keyword ({stats?.typeCounts.keyword || 0})</span>
                  </div>
                  <span className="font-mono text-[var(--muted)]">{donutMetrics.keywordPct}%</span>
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Risk Distribution Progress Bars */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm">
            <h3 className="text-sm font-bold text-[var(--text)] mb-3">Risk Distribution</h3>

            <div className="space-y-2.5 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="font-semibold text-rose-400">High Risk</span>
                  <span className="font-mono font-bold text-[var(--text)]">
                    {stats?.riskCounts.High || 0} Targets
                  </span>
                </div>
                <div className="w-full bg-[var(--panel-soft)] border border-[var(--line)] h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-rose-500 h-full rounded-full shadow-sm transition-all duration-300"
                    style={{
                      width: `${
                        stats && stats.total > 0
                          ? Math.round(((stats.riskCounts.High || 0) / stats.total) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="font-semibold text-amber-400">Medium Risk</span>
                  <span className="font-mono font-bold text-[var(--text)]">
                    {stats?.riskCounts.Medium || 0} Targets
                  </span>
                </div>
                <div className="w-full bg-[var(--panel-soft)] border border-[var(--line)] h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-amber-500 h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${
                        stats && stats.total > 0
                          ? Math.round(((stats.riskCounts.Medium || 0) / stats.total) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="font-semibold text-emerald-400">Low / Clean</span>
                  <span className="font-mono font-bold text-[var(--text)]">
                    {(stats?.riskCounts.Low || 0) + (stats?.riskCounts['No Risk'] || 0)} Targets
                  </span>
                </div>
                <div className="w-full bg-[var(--panel-soft)] border border-[var(--line)] h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-emerald-400 h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${
                        stats && stats.total > 0
                          ? Math.round(
                              (((stats.riskCounts.Low || 0) + (stats.riskCounts['No Risk'] || 0)) /
                                stats.total) *
                                100
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Card 3: Recent Alerts for Watchlisted Items */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--line)] mb-3">
              <h3 className="text-sm font-bold text-[var(--text)]">Target Incident Feed</h3>
              <span className="text-[10px] font-mono text-[var(--muted)]">Real-Time</span>
            </div>

            <div className="space-y-2.5 text-xs">
              {compromisedItems.length === 0 ? (
                <div className="p-3 text-center text-xs text-[var(--muted)] flex flex-col items-center gap-1.5">
                  <ShieldCheck className="h-6 w-6 text-emerald-400/80" />
                  <span>No active security incidents detected across your monitored targets.</span>
                </div>
              ) : (
                compromisedItems.slice(0, 3).map((ci) => (
                  <div key={ci.id} className="p-2.5 rounded-xl border border-rose-500/25 bg-rose-500/10">
                    <div className="flex items-center justify-between font-bold text-[var(--text)]">
                      <div className="flex items-center gap-1.5 font-mono truncate mr-2">
                        <AlertTriangle className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                        <span className="truncate">{ci.value}</span>
                      </div>
                      <span className="text-[10px] text-[var(--muted)] shrink-0">
                        {ci.lastCheckedAt ? new Date(ci.lastCheckedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recent'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--muted)] mt-1 pl-5">
                      Compromised in {ci.lastResultCount || 1} breach dump(s)
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ─── 4. ADD NEW TARGET MODAL ──────────────────────────────────────── */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-2xl text-[var(--text)] space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-500/25 bg-purple-500/10 text-purple-400">
                  <Plus className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text)]">Add Watchlist Target</h3>
                  <p className="text-xs text-[var(--muted)]">Configure background exposure surveillance</p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1.5 text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)] transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-400">
                {formError}
              </div>
            )}

            <form onSubmit={handleAddItemSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">Target Category</label>
                <select
                  value={newItemType}
                  onChange={(e) => setNewItemType(e.target.value as WatchlistType)}
                  className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3.5 py-2.5 text-xs text-[var(--text)] focus:border-[var(--active-border)] focus:outline-none"
                >
                  <option value="email">Email Address</option>
                  <option value="domain">Domain / Hostname</option>
                  <option value="ip">IP Address</option>
                  <option value="keyword">Sensitive Keyword</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">
                  Target Value <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newItemValue}
                  onChange={(e) => setNewItemValue(e.target.value)}
                  placeholder={
                    newItemType === 'email'
                      ? 'e.g. user@company.com'
                      : newItemType === 'domain'
                      ? 'e.g. company.com'
                      : newItemType === 'ip'
                      ? 'e.g. 192.168.1.1'
                      : 'e.g. internal api key'
                  }
                  className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3.5 py-2.5 text-xs sm:text-sm font-mono text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--active-border)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">Description / Asset Label</label>
                <input
                  type="text"
                  value={newItemSubtext}
                  onChange={(e) => setNewItemSubtext(e.target.value)}
                  placeholder="e.g. CEO Primary Inbox or Staging Gateway"
                  className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3.5 py-2.5 text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--active-border)] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-xl border border-[var(--active-border)] bg-[var(--primary)] px-5 py-2 text-xs font-bold text-white shadow-sm hover:brightness-110 transition disabled:opacity-50"
                >
                  {isSubmitting ? 'Adding...' : 'Activate Surveillance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── 5. FORENSIC TARGET DETAIL MODAL ──────────────────────────────── */}
      {selectedItemDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-2xl text-[var(--text)] space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-500/25 bg-purple-500/10 text-purple-400">
                  <Eye className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text)] font-mono">{selectedItemDetail.value}</h3>
                  <p className="text-xs text-[var(--muted)]">
                    {selectedItemDetail.notes || 'Unlabelled Target'} &bull; {selectedItemDetail.type.toUpperCase()}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedItemDetail(null)}
                className="rounded-lg p-1.5 text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)] transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-2.5">
                <span className="text-[10px] text-[var(--muted)]">Surveillance Status</span>
                <div className="font-bold text-sm text-[var(--text)] flex items-center gap-1.5 mt-0.5">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      selectedItemDetail.status === 'unverified'
                        ? 'bg-amber-400'
                        : selectedItemDetail.status === 'paused'
                        ? 'bg-amber-500'
                        : selectedItemDetail.lastResultCount > 0
                        ? 'bg-rose-500'
                        : 'bg-emerald-500'
                    }`}
                  />
                  <span className="capitalize">{selectedItemDetail.status}</span>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-2.5">
                <span className="text-[10px] text-[var(--muted)]">Risk Rating</span>
                <div className="font-bold text-sm text-[var(--text)] mt-0.5">
                  {selectedItemDetail.riskLevel}
                </div>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3 text-xs">
              <div className="flex justify-between py-1 border-b border-[var(--line)]">
                <span className="text-[var(--muted)]">Notes / Label</span>
                <span className="font-semibold text-[var(--text)]">{selectedItemDetail.notes || 'None'}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[var(--line)]">
                <span className="text-[var(--muted)]">Last Verified</span>
                <span className="font-mono text-[var(--text)]">
                  {selectedItemDetail.lastCheckedAt
                    ? new Date(selectedItemDetail.lastCheckedAt).toLocaleString()
                    : 'Pending initial scan'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-[var(--line)]">
                <span className="text-[var(--muted)]">Exposures Identified</span>
                <span className="font-mono text-[var(--text)]">{selectedItemDetail.lastResultCount} breach leaks</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-[var(--muted)]">Added to Watchlist</span>
                <span className="font-mono text-[var(--text)]">
                  {new Date(selectedItemDetail.createdAt).toLocaleDateString()}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={(e) => handleTogglePause(selectedItemDetail, e)}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition flex items-center gap-1.5"
              >
                {selectedItemDetail.status === 'paused' ? (
                  <>
                    <Play className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Resume Surveillance</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-3.5 w-3.5 text-amber-400" />
                    <span>Pause Surveillance</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedItemDetail(null)}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    setSelectedItemDetail(null);
                    confirmDeleteSingle(selectedItemDetail, e);
                  }}
                  className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-bold text-rose-400 hover:bg-rose-500/20 transition flex items-center gap-1.5"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove Target</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── 6. OWNERSHIP VERIFICATION MODAL FOR NON-ACCOUNT EMAILS ────────── */}
      {showOtpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-2xl space-y-4 animate-in fade-in duration-150">
            <div className="flex items-start justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/25">
                  <Lock className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text)]">Ownership Verification Required</h3>
                  <div className="text-xs text-[var(--muted)] font-mono">{otpTargetEmail}</div>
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
              To prevent unauthorized surveillance, adding an email address other than your account email requires ownership confirmation. We will dispatch a 6-digit verification code to that inbox.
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
                    disabled={otpInput.length !== 6 || isSubmitting}
                    className="rounded-xl bg-gradient-to-r from-[var(--primary)] to-[var(--primary-2)] px-4 py-2 text-xs font-bold text-white hover:brightness-110 shadow-sm disabled:opacity-40"
                  >
                    Verify & Add
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── 7. DELETE CONFIRMATION DIALOG ────────────────────────────────── */}
      {(itemToDelete || showBulkDeleteConfirm) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-sm rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-2xl text-[var(--text)] space-y-3">
            <div className="flex items-center gap-2.5 text-rose-400">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h3 className="text-sm font-bold text-[var(--text)]">Confirm Removal</h3>
            </div>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              {itemToDelete
                ? `Are you sure you want to remove target "${itemToDelete.value}" from your watchlist? Surveillance alerts will be discontinued.`
                : `Are you sure you want to remove ${selectedIds.length} targets from your watchlist?`}
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={() => {
                  setItemToDelete(null);
                  setShowBulkDeleteConfirm(false);
                }}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={itemToDelete ? executeDeleteSingle : executeBulkDelete}
                className="rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-1.5 text-xs font-bold text-white shadow-sm disabled:opacity-50"
              >
                {isDeleting ? 'Removing...' : 'Confirm Remove'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── 8. BULK CSV IMPORT MODAL ──────────────────────────────────────── */}
      {isBulkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-2xl text-[var(--text)] space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-500/25 bg-blue-500/10 text-blue-400">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text)]">Bulk Import Targets</h3>
                  <p className="text-xs text-[var(--muted)]">Import targets from CSV file or raw lines (max 50)</p>
                </div>
              </div>
              <button
                onClick={() => setIsBulkModalOpen(false)}
                className="rounded-lg p-1.5 text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)] transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {bulkResult && (
              <div
                className={`p-3 rounded-xl border text-xs space-y-1 ${
                  bulkResult.createdCount > 0
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                }`}
              >
                <div className="font-bold">
                  Import Summary: {bulkResult.createdCount} created, {bulkResult.skippedCount} skipped.
                </div>
                {bulkResult.errors.length > 0 && (
                  <ul className="list-disc pl-4 text-[11px] opacity-80 space-y-0.5">
                    {bulkResult.errors.slice(0, 5).map((e, i) => (
                      <li key={i}>
                        {e.value}: {e.reason}
                      </li>
                    ))}
                    {bulkResult.errors.length > 5 && <li>...and {bulkResult.errors.length - 5} more</li>}
                  </ul>
                )}
              </div>
            )}

            <form onSubmit={handleBulkCsvSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">
                  Upload CSV File (.csv, .txt)
                </label>
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={(e) => setCsvFile(e.target.files ? e.target.files[0] : null)}
                  className="w-full text-xs text-[var(--muted)] file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border file:border-[var(--line)] file:bg-[var(--panel-soft)] file:text-xs file:font-semibold file:text-[var(--text)] hover:file:border-[var(--active-border)]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">
                  Or Paste CSV Content (format: value,type,notes)
                </label>
                <textarea
                  rows={4}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder="company.com,domain,Primary corporate domain&#10;192.168.1.1,ip,Staging gateway&#10;api key leak,keyword,Secret token search"
                  className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3 font-mono text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--active-border)] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => setIsBulkModalOpen(false)}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)]"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={bulkImporting || (!csvText.trim() && !csvFile)}
                  className="rounded-xl border border-[var(--active-border)] bg-[var(--primary)] px-5 py-2 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-40"
                >
                  {bulkImporting ? 'Importing...' : 'Start Import'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
