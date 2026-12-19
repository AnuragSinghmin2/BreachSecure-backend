import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Search,
  Filter,
  Calendar,
  Download,
  Eye,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Shield,
  ShieldCheck,
  ChevronRight,
  ChevronLeft,
  Plus,
  RefreshCw,
  X,
  FileSpreadsheet,
  Trash2,
  Loader2,
  AlertCircle,
  HelpCircle,
  Layers,
  Sparkles,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  ReportDto,
  ReportType,
  ReportFormat,
  ReportStatus,
  ReportListResponse,
} from '@breachradar/shared';
import { reportService } from '../services/reportService';

const REPORT_TYPE_LABELS: Record<ReportType, { title: string; desc: string }> = {
  exposure_summary: {
    title: 'Exposure Summary',
    desc: 'High-level posture across watchlist targets, active breaches, and exposure classes',
  },
  watchlist_status: {
    title: 'Watchlist Status',
    desc: 'Itemized audit of all monitored email and domain targets, breach counts, and scan states',
  },
  alert_history: {
    title: 'Alert History',
    desc: 'Detailed record of security alerts, baseline breaches, and notifications',
  },
};

const TABS = [
  { id: 'all', label: 'All Reports' },
  { id: 'exposure_summary', label: 'Exposure Summaries' },
  { id: 'watchlist_status', label: 'Watchlist Status' },
  { id: 'alert_history', label: 'Alert History' },
];

function formatBytes(bytes?: number): string {
  if (bytes === undefined || bytes === null || bytes === 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

function formatDate(isoString: string): { date: string; time: string } {
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return { date: isoString, time: '' };
    return {
      date: d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }),
      time: d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
    };
  } catch {
    return { date: isoString, time: '' };
  }
}

export const ReportsPage: React.FC = () => {
  const navigate = useNavigate();

  // Data state
  const [reportsData, setReportsData] = useState<ReportListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Filter & Pagination state
  const [activeTab, setActiveTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFormat, setSelectedFormat] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  // Action states
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reportToDelete, setReportToDelete] = useState<ReportDto | null>(null);
  const [inspectedReport, setInspectedReport] = useState<ReportDto | null>(null);

  // Generate Modal state
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [modalType, setModalType] = useState<ReportType>('exposure_summary');
  const [modalFormat, setModalFormat] = useState<ReportFormat>('pdf');
  const [dateRangePreset, setDateRangePreset] = useState<'all' | '7d' | '30d' | '90d' | 'custom'>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  const pollingRef = useRef<any>(null);

  // Fetch reports from API
  const fetchReports = useCallback(
    async (showLoading = false) => {
      if (showLoading) setLoading(true);
      try {
        const data = await reportService.listReports(currentPage, rowsPerPage);
        setReportsData(data);
        setError(null);
      } catch (err: any) {
        setError(err.message || 'Failed to load security reports.');
      } finally {
        if (showLoading) setLoading(false);
        setIsRefreshing(false);
      }
    },
    [currentPage, rowsPerPage]
  );

  // Initial load and on page/limit changes
  useEffect(() => {
    fetchReports(true);
  }, [fetchReports]);

  // Polling: if any report is queued or running, poll every 3 seconds
  useEffect(() => {
    const hasPending = reportsData?.reports.some(
      (r) => r.status === 'queued' || r.status === 'running'
    );

    if (hasPending) {
      if (!pollingRef.current) {
        pollingRef.current = setInterval(() => {
          fetchReports(false);
        }, 3000);
      }
    } else {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    }

    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    };
  }, [reportsData, fetchReports]);

  // Handle Manual Refresh
  const handleRefresh = () => {
    setIsRefreshing(true);
    fetchReports(false);
  };

  // Handle Download
  const handleDownload = async (report: ReportDto) => {
    if (report.status !== 'done') return;
    setDownloadingId(report.id);
    try {
      await reportService.downloadReport(report.id, report.fileName);
    } catch (err: any) {
      alert(err.message || 'Failed to download report.');
    } finally {
      setDownloadingId(null);
    }
  };

  // Handle Delete
  const confirmDelete = async () => {
    if (!reportToDelete) return;
    setDeletingId(reportToDelete.id);
    try {
      await reportService.deleteReport(reportToDelete.id);
      setReportToDelete(null);
      fetchReports(false);
    } catch (err: any) {
      alert(err.message || 'Failed to delete report.');
    } finally {
      setDeletingId(null);
    }
  };

  // Handle Create Report Submission
  const handleCreateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerateError(null);
    setIsSubmitting(true);

    try {
      let dateRange: { from: string; to: string } | undefined = undefined;
      const now = new Date();

      if (dateRangePreset === '7d') {
        const from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        dateRange = { from: from.toISOString(), to: now.toISOString() };
      } else if (dateRangePreset === '30d') {
        const from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        dateRange = { from: from.toISOString(), to: now.toISOString() };
      } else if (dateRangePreset === '90d') {
        const from = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
        dateRange = { from: from.toISOString(), to: now.toISOString() };
      } else if (dateRangePreset === 'custom') {
        if (!customFrom || !customTo) {
          throw new Error('Please select both from and to dates for custom range.');
        }
        dateRange = {
          from: new Date(customFrom).toISOString(),
          to: new Date(customTo).toISOString(),
        };
      }

      await reportService.createReport({
        type: modalType,
        format: modalFormat,
        dateRange,
      });

      setIsGenerateModalOpen(false);
      setDateRangePreset('all');
      setCustomFrom('');
      setCustomTo('');
      fetchReports(false);
    } catch (err: any) {
      setGenerateError(err.message || 'Failed to queue report generation.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filter reports
  const allReports = useMemo(() => reportsData?.reports || [], [reportsData]);

  const filteredReports = useMemo(() => {
    return allReports.filter((item) => {
      // Tab filter
      if (activeTab !== 'all' && item.type !== activeTab) {
        return false;
      }
      // Format filter
      if (selectedFormat !== 'all' && item.format !== selectedFormat) {
        return false;
      }
      // Status filter
      if (selectedStatus !== 'all' && item.status !== selectedStatus) {
        return false;
      }
      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const typeMatch = item.type.toLowerCase().includes(q);
        const fileMatch = item.fileName ? item.fileName.toLowerCase().includes(q) : false;
        const formatMatch = item.format.toLowerCase().includes(q);
        const titleMatch = (REPORT_TYPE_LABELS[item.type]?.title || '').toLowerCase().includes(q);
        if (!typeMatch && !fileMatch && !formatMatch && !titleMatch) {
          return false;
        }
      }
      return true;
    });
  }, [allReports, activeTab, selectedFormat, selectedStatus, searchQuery]);

  // Real KPIs calculated from API data
  const totalCount = reportsData?.total ?? 0;
  const usedThisMonth = reportsData?.reportsUsedThisMonth ?? 0;
  const reportLimit = reportsData?.reportsLimit ?? 3;
  const remainingReports = Math.max(0, reportLimit - usedThisMonth);
  const usage = {
    usedThisMonth,
    limit: reportLimit,
    remaining: remainingReports,
  };
  const doneCount = allReports.filter((r) => r.status === 'done').length;
  const inProgressCount = allReports.filter((r) => r.status === 'queued' || r.status === 'running').length;
  const failedCount = allReports.filter((r) => r.status === 'failed').length;

  // Breakdown statistics for bottom analytics
  const typeCounts = useMemo(() => {
    const counts = { exposure_summary: 0, watchlist_status: 0, alert_history: 0 };
    for (const r of allReports) {
      if (r.type in counts) counts[r.type]++;
    }
    return counts;
  }, [allReports]);

  const formatCounts = useMemo(() => {
    const counts = { pdf: 0, csv: 0 };
    for (const r of allReports) {
      if (r.format in counts) counts[r.format]++;
    }
    return counts;
  }, [allReports]);

  const totalStorageBytes = useMemo(() => {
    return allReports.reduce((acc, r) => acc + (r.sizeBytes || 0), 0);
  }, [allReports]);

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 pb-16 px-1 sm:px-2 text-[var(--text)] font-sans">
      {/* ─── 1. TOP HEADER SECTION & REPORT TABS ──────────────────────────── */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] text-purple-400 shadow-sm">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text)]">
                  Security Reports &amp; Exports
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-purple-500/25 bg-purple-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-purple-400">
                  <ShieldCheck className="h-3 w-3" /> Audit Archive
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Generate, inspect, and export executive PDF dossiers and CSV spreadsheets from your real watchlist and alert telemetry.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing}
              title="Refresh list"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] disabled:opacity-50 transition shadow-sm"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-purple-400' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setGenerateError(null);
                setIsGenerateModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--active-border)] bg-[var(--primary)] px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:brightness-110 active:scale-95 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Generate New Report</span>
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
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Queue Offline Warning Banner if reported by API */}
      {reportsData && reportsData.queueAvailable === false && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-300 flex items-start gap-3 shadow-sm">
          <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-sm text-amber-200">Background Worker Queue Offline</div>
            <p className="mt-0.5 text-amber-300/90">
              The report generation queue is currently unavailable. You can still inspect and download previously generated reports. New generation will be restored shortly.
            </p>
          </div>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-300 flex items-start gap-3 shadow-sm">
          <AlertCircle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="font-bold text-sm text-rose-200">Unable to load reports</div>
            <p className="mt-0.5 text-rose-300/90">{error}</p>
          </div>
          <button
            onClick={() => fetchReports(true)}
            className="rounded-lg border border-rose-500/30 bg-rose-500/20 px-3 py-1 font-semibold text-rose-200 hover:bg-rose-500/30 transition"
          >
            Retry
          </button>
        </div>
      )}

      {/* ─── 2. TOP 4 REAL KPI METRIC CARDS ─────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Monthly Quota */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] text-purple-400">
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--muted)]">Monthly Quota</div>
              <div className="text-2xl font-black text-[var(--text)]">
                {usage.usedThisMonth}{' '}
                <span className="text-xs font-normal text-[var(--muted)]">/ {usage.limit}</span>
              </div>
            </div>
          </div>
          <span
            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
              usage.remaining > 0
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-400'
            }`}
          >
            {usage.remaining > 0 ? `${usage.remaining} left` : 'Limit reached'}
          </span>
        </div>

        {/* Card 2: Total Generated */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] text-blue-400">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--muted)]">Total Generated</div>
              <div className="text-2xl font-black text-[var(--text)]">{totalCount}</div>
            </div>
          </div>
          <span className="rounded-md border border-[var(--line)] bg-[var(--panel-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
            Active history
          </span>
        </div>

        {/* Card 3: Ready for Download */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--muted)]">Ready to Download</div>
              <div className="text-2xl font-black text-emerald-400">{doneCount}</div>
            </div>
          </div>
          <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
            Available
          </span>
        </div>

        {/* Card 4: In Progress / Failed */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                inProgressCount > 0
                  ? 'border-blue-500/30 bg-blue-500/10 text-blue-400'
                  : failedCount > 0
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-400'
                  : 'border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)]'
              }`}
            >
              {inProgressCount > 0 ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : failedCount > 0 ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <Clock className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="text-xs font-semibold text-[var(--muted)]">
                {inProgressCount > 0 ? 'Generating Now' : 'Failed Jobs'}
              </div>
              <div
                className={`text-2xl font-black ${
                  inProgressCount > 0
                    ? 'text-blue-400'
                    : failedCount > 0
                    ? 'text-rose-400'
                    : 'text-[var(--text)]'
                }`}
              >
                {inProgressCount > 0 ? inProgressCount : failedCount}
              </div>
            </div>
          </div>
          <span className="text-[10px] font-medium text-[var(--muted)]">
            {inProgressCount > 0 ? 'Background queue' : 'Last 7 days'}
          </span>
        </div>
      </div>

      {/* ─── 3. SEARCH & ADVANCED FILTER CONTROLS ─────────────────────────── */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative flex-1 max-w-xl">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search by report name, file name, or format..."
            className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] pl-10 pr-4 py-2 text-xs sm:text-sm text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--active-border)] focus:outline-none transition shadow-inner"
          />
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Format selector */}
          <select
            value={selectedFormat}
            onChange={(e) => {
              setSelectedFormat(e.target.value);
              setCurrentPage(1);
            }}
            className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] focus:outline-none focus:border-[var(--active-border)]"
          >
            <option value="all">All Formats</option>
            <option value="pdf">PDF Dossiers</option>
            <option value="csv">CSV Spreadsheets</option>
          </select>

          {/* Status selector */}
          <select
            value={selectedStatus}
            onChange={(e) => {
              setSelectedStatus(e.target.value);
              setCurrentPage(1);
            }}
            className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] focus:outline-none focus:border-[var(--active-border)]"
          >
            <option value="all">All Status</option>
            <option value="done">Ready (Done)</option>
            <option value="queued">Queued</option>
            <option value="running">In Progress</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </div>

      {/* ─── 4. REAL REPORTS TABLE ────────────────────────────────────────── */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between pb-3 border-b border-[var(--line)] mb-3">
            <div>
              <h2 className="text-base font-bold text-[var(--text)]">Generated Security Reports</h2>
              <p className="text-xs text-[var(--muted)]">
                Authentic reports compiled from real database records. Files expire automatically after 7 days.
              </p>
            </div>
            <span className="text-xs font-mono text-[var(--muted)]">
              {filteredReports.length} Available
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[10px] uppercase font-mono tracking-wider text-[var(--muted)]">
                  <th className="pb-3 font-semibold">Report Dossier</th>
                  <th className="pb-3 font-semibold">Format</th>
                  <th className="pb-3 font-semibold">Coverage Period</th>
                  <th className="pb-3 font-semibold">File Size</th>
                  <th className="pb-3 font-semibold">Generated Date</th>
                  <th className="pb-3 font-semibold">Status</th>
                  <th className="pb-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-xs text-[var(--muted)]">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Loader2 className="h-6 w-6 animate-spin text-purple-400" />
                        <span>Loading security reports...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredReports.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-xs text-[var(--muted)]">
                      <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
                        <FileText className="h-8 w-8 text-[var(--muted)] opacity-50" />
                        <div className="font-bold text-sm text-[var(--text)]">No security reports yet</div>
                        <p className="text-xs text-[var(--muted)]">
                          {searchQuery || activeTab !== 'all' || selectedFormat !== 'all' || selectedStatus !== 'all'
                            ? 'No reports match your selected filter criteria.'
                            : 'Generate your first PDF or CSV report from your real watchlist and alert data.'}
                        </p>
                        {!searchQuery && activeTab === 'all' && selectedFormat === 'all' && selectedStatus === 'all' && (
                          <button
                            type="button"
                            onClick={() => {
                              setGenerateError(null);
                              setIsGenerateModalOpen(true);
                            }}
                            className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-[var(--active-border)] bg-[var(--primary)] px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:brightness-110 transition"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Generate First Report</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredReports.map((row) => {
                    const info = REPORT_TYPE_LABELS[row.type] || {
                      title: row.type,
                      desc: 'Security Report',
                    };
                    const dateFormatted = formatDate(row.createdAt);
                    const isDone = row.status === 'done';
                    const isQueued = row.status === 'queued';
                    const isRunning = row.status === 'running';
                    const isFailed = row.status === 'failed';

                    return (
                      <tr key={row.id} className="hover:bg-[var(--panel-soft)]/50 transition">
                        {/* Report Dossier / Type */}
                        <td className="py-3.5 pr-4 font-bold text-[var(--text)]">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-purple-400 shrink-0">
                              {row.format === 'pdf' ? (
                                <FileText className="h-4 w-4 text-purple-400" />
                              ) : (
                                <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
                              )}
                            </div>
                            <div>
                              <div className="font-bold text-[var(--text)]">{info.title}</div>
                              <div className="text-[10px] text-[var(--muted)] font-mono truncate max-w-xs">
                                {row.fileName || info.desc}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Format */}
                        <td className="py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase font-mono ${
                              row.format === 'pdf'
                                ? 'border-purple-500/30 bg-purple-500/10 text-purple-400'
                                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                            }`}
                          >
                            {row.format}
                          </span>
                        </td>

                        {/* Coverage Period */}
                        <td className="py-3.5 whitespace-nowrap font-mono text-[11px] text-[var(--muted)]">
                          {row.dateRange?.from && row.dateRange?.to ? (
                            <span>
                              {new Date(row.dateRange.from).toLocaleDateString()} -{' '}
                              {new Date(row.dateRange.to).toLocaleDateString()}
                            </span>
                          ) : (
                            <span className="text-[var(--muted-soft)]">All Time</span>
                          )}
                        </td>

                        {/* File Size */}
                        <td className="py-3.5 whitespace-nowrap font-mono text-[11px] text-[var(--muted)]">
                          {formatBytes(row.sizeBytes ?? undefined)}
                        </td>

                        {/* Generated Date */}
                        <td className="py-3.5 text-[var(--muted)] whitespace-nowrap">
                          <div>{dateFormatted.date}</div>
                          <div className="text-[10px] text-[var(--muted-soft)]">{dateFormatted.time}</div>
                        </td>

                        {/* Status */}
                        <td className="py-3.5 whitespace-nowrap">
                          {isDone && (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-400 text-[11px]">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Ready
                            </span>
                          )}
                          {isQueued && (
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-400 text-[11px]">
                              <Clock className="h-3.5 w-3.5 animate-pulse" />
                              Queued
                            </span>
                          )}
                          {isRunning && (
                            <span className="inline-flex items-center gap-1 font-semibold text-blue-400 text-[11px]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Generating...
                            </span>
                          )}
                          {isFailed && (
                            <span className="inline-flex items-center gap-1 font-semibold text-rose-400 text-[11px]">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Failed
                            </span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1 text-[var(--muted)]">
                            {/* Inspect Error if Failed */}
                            {isFailed && (
                              <button
                                type="button"
                                onClick={() => setInspectedReport(row)}
                                title="View Failure Details"
                                className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/10 transition"
                              >
                                <AlertCircle className="h-4 w-4" />
                              </button>
                            )}

                            {/* Download Button */}
                            {isDone && (
                              <button
                                type="button"
                                onClick={() => handleDownload(row)}
                                disabled={downloadingId === row.id}
                                title="Download Report File"
                                className="p-1.5 rounded-lg hover:bg-[var(--panel-soft)] text-purple-400 hover:text-purple-300 disabled:opacity-50 transition"
                              >
                                {downloadingId === row.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Download className="h-4 w-4" />
                                )}
                              </button>
                            )}

                            {/* Delete Button */}
                            <button
                              type="button"
                              onClick={() => setReportToDelete(row)}
                              disabled={deletingId === row.id}
                              title="Delete Report"
                              className="p-1.5 rounded-lg hover:bg-rose-500/10 hover:text-rose-400 transition"
                            >
                              {deletingId === row.id ? (
                                <Loader2 className="h-4 w-4 animate-spin text-rose-400" />
                              ) : (
                                <Trash2 className="h-4 w-4" />
                              )}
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

        {/* Footer Pagination */}
        {filteredReports.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-[var(--line)] mt-4 text-xs text-[var(--muted)]">
            <div>
              Showing page {currentPage} of {reportsData?.totalPages || 1} ({reportsData?.total || 0} total reports)
            </div>

            <div className="flex items-center gap-1.5">
              <button
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--text)] hover:border-[var(--active-border)] disabled:opacity-40 transition"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-2 font-mono text-[11px] font-bold text-[var(--text)]">
                {currentPage} / {reportsData?.totalPages || 1}
              </span>
              <button
                disabled={currentPage >= (reportsData?.totalPages || 1)}
                onClick={() => setCurrentPage((p) => Math.min(reportsData?.totalPages || 1, p + 1))}
                className="px-2.5 py-1 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--text)] hover:border-[var(--active-border)] disabled:opacity-40 transition"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span>Rows per page:</span>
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
        )}
      </div>

      {/* ─── 5. BOTTOM REAL ANALYTICS & QUICK ACTIONS ROW ─────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Box 1: Reports Distribution by Type (4 cols) */}
        <div className="lg:col-span-4 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 lg:p-6 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-[var(--text)] mb-1">Reports Distribution</h3>
            <p className="text-xs text-[var(--muted)] mb-4">Breakdown across your generated report types.</p>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="font-semibold text-[var(--text)]">Exposure Summary</span>
                  <span className="font-mono text-[var(--muted)]">{typeCounts.exposure_summary} reports</span>
                </div>
                <div className="w-full bg-[var(--panel-soft)] border border-[var(--line)] h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-purple-500 h-full rounded-full transition-all"
                    style={{
                      width: `${totalCount ? (typeCounts.exposure_summary / totalCount) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="font-semibold text-[var(--text)]">Watchlist Status</span>
                  <span className="font-mono text-[var(--muted)]">{typeCounts.watchlist_status} reports</span>
                </div>
                <div className="w-full bg-[var(--panel-soft)] border border-[var(--line)] h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-blue-500 h-full rounded-full transition-all"
                    style={{
                      width: `${totalCount ? (typeCounts.watchlist_status / totalCount) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="font-semibold text-[var(--text)]">Alert History</span>
                  <span className="font-mono text-[var(--muted)]">{typeCounts.alert_history} reports</span>
                </div>
                <div className="w-full bg-[var(--panel-soft)] border border-[var(--line)] h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-emerald-500 h-full rounded-full transition-all"
                    style={{
                      width: `${totalCount ? (typeCounts.alert_history / totalCount) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-[var(--line)] text-[11px] text-[var(--muted)] flex items-center justify-between">
            <span>Total generated:</span>
            <span className="font-bold text-[var(--text)]">{totalCount} files</span>
          </div>
        </div>

        {/* Box 2: Formats & Retention (5 cols) */}
        <div className="lg:col-span-5 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 lg:p-6 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-[var(--text)] mb-1">Formats &amp; Retention</h3>
            <p className="text-xs text-[var(--muted)] mb-3">Storage footprint and automated lifecycle policy.</p>

            <div className="grid grid-cols-2 gap-3 mb-3">
              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3">
                <div className="flex items-center gap-2 text-purple-400 mb-1">
                  <FileText className="h-4 w-4" />
                  <span className="font-bold text-xs text-[var(--text)]">PDF Dossiers</span>
                </div>
                <div className="text-xl font-black text-[var(--text)]">{formatCounts.pdf}</div>
                <div className="text-[10px] text-[var(--muted)]">Formatted documents</div>
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3">
                <div className="flex items-center gap-2 text-emerald-400 mb-1">
                  <FileSpreadsheet className="h-4 w-4" />
                  <span className="font-bold text-xs text-[var(--text)]">CSV Spreadsheets</span>
                </div>
                <div className="text-xl font-black text-[var(--text)]">{formatCounts.csv}</div>
                <div className="text-[10px] text-[var(--muted)]">Raw tabular exports</div>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3 flex items-start gap-2.5 text-[11px] text-[var(--muted)]">
              <Clock className="h-4 w-4 text-purple-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-[var(--text)]">7-Day Retention:</span> Generated report files are automatically deleted after 7 days to preserve storage and privacy.
              </div>
            </div>
          </div>

          <div className="mt-3 pt-3 border-t border-[var(--line)] text-[11px] text-[var(--muted)] flex items-center justify-between">
            <span>Total stored footprint:</span>
            <span className="font-mono font-bold text-[var(--text)]">{formatBytes(totalStorageBytes)}</span>
          </div>
        </div>

        {/* Box 3: Quick Actions (3 cols) */}
        <div className="lg:col-span-3 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 lg:p-6 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-[var(--text)] mb-3">Quick Actions</h3>

            <div className="space-y-2 text-xs">
              <div
                onClick={() => navigate('/watchlist')}
                className="group cursor-pointer p-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] hover:border-[var(--active-border)] transition duration-150 flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-purple-500/10 text-purple-400">
                    <Shield className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <div className="font-bold text-[var(--text)] group-hover:text-purple-400 transition">
                      Watchlist
                    </div>
                    <div className="text-[10px] text-[var(--muted)]">Manage monitored items</div>
                  </div>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--muted)] group-hover:text-[var(--text)] transition" />
              </div>

              <div
                onClick={() => navigate('/alerts')}
                className="group cursor-pointer p-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] hover:border-[var(--active-border)] transition duration-150 flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/10 text-amber-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <div className="font-bold text-[var(--text)] group-hover:text-amber-400 transition">
                      Alerts Feed
                    </div>
                    <div className="text-[10px] text-[var(--muted)]">Review detected breaches</div>
                  </div>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--muted)] group-hover:text-[var(--text)] transition" />
              </div>

              <div
                onClick={() => navigate('/search/email')}
                className="group cursor-pointer p-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] hover:border-[var(--active-border)] transition duration-150 flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
                    <Search className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <div className="font-bold text-[var(--text)] group-hover:text-emerald-400 transition">
                      Email Search
                    </div>
                    <div className="text-[10px] text-[var(--muted)]">On-demand lookup</div>
                  </div>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--muted)] group-hover:text-[var(--text)] transition" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ─── 6. FAILURE DETAILS MODAL ─────────────────────────────────────── */}
      {inspectedReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-2xl text-[var(--text)] space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-400">
                  <AlertCircle className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text)]">Report Generation Failed</h3>
                  <p className="text-xs text-[var(--muted)]">
                    {REPORT_TYPE_LABELS[inspectedReport.type]?.title || inspectedReport.type}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setInspectedReport(null)}
                className="rounded-lg p-1.5 text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)] transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-3.5 text-xs text-rose-300">
              <span className="font-bold text-rose-200 block mb-1">Reason:</span>
              <p className="font-mono break-words">{inspectedReport.error || 'Unknown compilation error.'}</p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={() => setInspectedReport(null)}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── 7. DELETE CONFIRMATION MODAL ─────────────────────────────────── */}
      {reportToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-sm rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-2xl text-[var(--text)] space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-400 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[var(--text)]">Delete Report?</h3>
                <p className="text-xs text-[var(--muted)]">This will delete both the record and the saved file.</p>
              </div>
            </div>

            <p className="text-xs text-[var(--muted)]">
              Are you sure you want to delete this {REPORT_TYPE_LABELS[reportToDelete.type]?.title || 'report'} (
              <span className="font-mono text-[var(--text)]">{reportToDelete.format.toUpperCase()}</span>)?
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={() => setReportToDelete(null)}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deletingId !== null}
                className="rounded-xl border border-rose-500/30 bg-rose-500 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-rose-600 disabled:opacity-50 transition flex items-center gap-1.5"
              >
                {deletingId !== null ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── 8. GENERATE NEW REPORT MODAL ─────────────────────────────────── */}
      {isGenerateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-2xl text-[var(--text)] space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-500/25 bg-purple-500/10 text-purple-400">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text)]">Generate Security Report</h3>
                  <p className="text-xs text-[var(--muted)]">
                    {usage.remaining} of {usage.limit} reports remaining this month
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsGenerateModalOpen(false)}
                className="rounded-lg p-1.5 text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)] transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Quota alert if at limit */}
            {usage.remaining <= 0 && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300 flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                <span>You have reached your monthly report limit ({usage.limit}). Upgrade your plan to generate more.</span>
              </div>
            )}

            {/* Generation error alert */}
            {generateError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300 flex items-center gap-2.5">
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                <span>{generateError}</span>
              </div>
            )}

            <form onSubmit={handleCreateReport} className="space-y-4 text-xs">
              {/* Report Type Selector */}
              <div>
                <label className="block font-semibold text-[var(--text)] mb-1.5">
                  Report Type <span className="text-rose-400">*</span>
                </label>
                <div className="grid grid-cols-1 gap-2">
                  <label
                    className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${
                      modalType === 'exposure_summary'
                        ? 'border-purple-500/50 bg-purple-500/10'
                        : 'border-[var(--line)] bg-[var(--panel-soft)] hover:border-[var(--active-border)]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="reportType"
                      value="exposure_summary"
                      checked={modalType === 'exposure_summary'}
                      onChange={() => setModalType('exposure_summary')}
                      className="mt-0.5 text-purple-500"
                    />
                    <div>
                      <div className="font-bold text-[var(--text)]">Exposure Summary</div>
                      <div className="text-[11px] text-[var(--muted)]">
                        Overall posture: watchlist summary, exposure classes, and recent breach alerts.
                      </div>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${
                      modalType === 'watchlist_status'
                        ? 'border-purple-500/50 bg-purple-500/10'
                        : 'border-[var(--line)] bg-[var(--panel-soft)] hover:border-[var(--active-border)]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="reportType"
                      value="watchlist_status"
                      checked={modalType === 'watchlist_status'}
                      onChange={() => setModalType('watchlist_status')}
                      className="mt-0.5 text-purple-500"
                    />
                    <div>
                      <div className="font-bold text-[var(--text)]">Watchlist Status</div>
                      <div className="text-[11px] text-[var(--muted)]">
                        Itemized status of all monitored emails and domains with scan states and risk levels.
                      </div>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${
                      modalType === 'alert_history'
                        ? 'border-purple-500/50 bg-purple-500/10'
                        : 'border-[var(--line)] bg-[var(--panel-soft)] hover:border-[var(--active-border)]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="reportType"
                      value="alert_history"
                      checked={modalType === 'alert_history'}
                      onChange={() => setModalType('alert_history')}
                      className="mt-0.5 text-purple-500"
                    />
                    <div>
                      <div className="font-bold text-[var(--text)]">Alert History</div>
                      <div className="text-[11px] text-[var(--muted)]">
                        Comprehensive log of all breach notifications (baseline and new) and resolution status.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Format Selector */}
              <div>
                <label className="block font-semibold text-[var(--text)] mb-1.5">
                  Export Format <span className="text-rose-400">*</span>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label
                    className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition ${
                      modalFormat === 'pdf'
                        ? 'border-purple-500/50 bg-purple-500/10'
                        : 'border-[var(--line)] bg-[var(--panel-soft)] hover:border-[var(--active-border)]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="reportFormat"
                      value="pdf"
                      checked={modalFormat === 'pdf'}
                      onChange={() => setModalFormat('pdf')}
                      className="text-purple-500"
                    />
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-purple-400" />
                      <div>
                        <div className="font-bold text-[var(--text)]">PDF Document</div>
                        <div className="text-[10px] text-[var(--muted)]">Executive dossier</div>
                      </div>
                    </div>
                  </label>

                  <label
                    className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition ${
                      modalFormat === 'csv'
                        ? 'border-emerald-500/50 bg-emerald-500/10'
                        : 'border-[var(--line)] bg-[var(--panel-soft)] hover:border-[var(--active-border)]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="reportFormat"
                      value="csv"
                      checked={modalFormat === 'csv'}
                      onChange={() => setModalFormat('csv')}
                      className="text-emerald-500"
                    />
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
                      <div>
                        <div className="font-bold text-[var(--text)]">CSV Spreadsheet</div>
                        <div className="text-[10px] text-[var(--muted)]">Tabular raw export</div>
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Date Range Selector */}
              <div>
                <label className="block font-semibold text-[var(--text)] mb-1.5">
                  Date Range (Optional)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 mb-2">
                  {(['all', '7d', '30d', '90d', 'custom'] as const).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDateRangePreset(preset)}
                      className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition ${
                        dateRangePreset === preset
                          ? 'bg-[var(--primary)] text-white'
                          : 'bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      {preset === 'all'
                        ? 'All Time'
                        : preset === '7d'
                        ? '7 Days'
                        : preset === '30d'
                        ? '30 Days'
                        : preset === '90d'
                        ? '90 Days'
                        : 'Custom'}
                    </button>
                  ))}
                </div>

                {dateRangePreset === 'custom' && (
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <div>
                      <label className="block text-[10px] text-[var(--muted)] mb-1">From Date</label>
                      <input
                        type="date"
                        value={customFrom}
                        onChange={(e) => setCustomFrom(e.target.value)}
                        className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs text-[var(--text)] focus:outline-none focus:border-[var(--active-border)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[var(--muted)] mb-1">To Date</label>
                      <input
                        type="date"
                        value={customTo}
                        onChange={(e) => setCustomTo(e.target.value)}
                        className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs text-[var(--text)] focus:outline-none focus:border-[var(--active-border)]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Data Notice & Transparency */}
              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3 text-[11px] text-[var(--muted)] space-y-1">
                <div className="font-semibold text-[var(--text)] flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-purple-400" />
                  <span>Real Data &amp; Privacy Notice</span>
                </div>
                <p>
                  Reports are compiled from your real database records. Email addresses are strictly masked. Free data sources have limited coverage; lack of findings is not proof that no exposure exists.
                </p>
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => setIsGenerateModalOpen(false)}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || usage.remaining <= 0}
                  className="rounded-xl border border-[var(--active-border)] bg-[var(--primary)] px-5 py-2 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-50 transition flex items-center gap-1.5"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Queueing Job...</span>
                    </>
                  ) : (
                    <span>Generate Report</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
