import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Megaphone,
  Send,
  Users,
  Eye,
  Calendar,
  FileEdit,
  Search,
  Filter,
  Download,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Clock,
  CheckCircle2,
  AlertCircle,
  Plus,
  ArrowUpRight,
  Copy,
  BarChart3,
  Settings,
  Mail,
  Bell,
  MessageSquare,
  Smartphone,
  X,
  Radio,
  FileText,
  Share2,
} from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { adminClient } from '../../api/adminClient';

// ─── Interfaces ───────────────────────────────────────────────────────────────

export type AnnouncementStatus = 'sent' | 'scheduled' | 'draft' | 'archived';
export type AnnouncementChannel = 'email' | 'in_app' | 'sms' | 'push';

export interface IAnnouncement {
  _id: string;
  id?: string;
  title: string;
  content: string;
  audience: string;
  audienceCount: number;
  channels: AnnouncementChannel[];
  status: AnnouncementStatus;
  scheduledFor?: string;
  sentAt?: string;
  readRate: number;
  readCount: number;
  recipientCount: number;
  author: {
    id?: string;
    name: string;
    email?: string;
  };
  letterBadge: string;
  badgeBg: string;
  createdAt: string;
}

export interface IAnnouncementsSummary {
  totalAnnouncements: number;
  sentAnnouncements: number;
  totalRecipients: number;
  readRate: number;
  scheduled: number;
  drafts: number;
  overview: {
    sent: number;
    scheduled: number;
    drafts: number;
    archived: number;
  };
  channelsUsed: Array<{
    key: string;
    name: string;
    letter: string;
    count: number;
    percent: string;
    color: string;
    barColor: string;
  }>;
  upcoming: Array<{
    month: string;
    day: string;
    title: string;
    time: string;
    status: string;
  }>;
  recentActivity: Array<{
    author: string;
    action: string;
    time: string;
    badge: string;
    badgeBg: string;
  }>;
}

// Real announcements and summary stats are fetched from /api/admin/announcements

export const AnnouncementsPage: React.FC = () => {
  const [announcements, setAnnouncements] = useState<IAnnouncement[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'all' | 'sent' | 'scheduled' | 'drafts' | 'archived'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [audienceFilter, setAudienceFilter] = useState<string>('all');
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<string>('10');
  const [toast, setToast] = useState<string | null>(null);

  // Modals state
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<IAnnouncement | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>('');
  const [newContent, setNewContent] = useState<string>('');
  const [newAudience, setNewAudience] = useState<string>('All Users');
  const [newChannels, setNewChannels] = useState<AnnouncementChannel[]>(['email', 'in_app']);
  const [newStatus, setNewStatus] = useState<AnnouncementStatus>('sent');
  const [newScheduledDate, setNewScheduledDate] = useState<string>('');
  const [creating, setCreating] = useState<boolean>(false);

  // Auto-dismiss toast
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  // Fetch announcements from backend
  const fetchAnnouncements = useCallback(async () => {
    try {
      setLoading(true);
      const params: Record<string, string> = {
        limit: pageSize,
        page: String(currentPage),
      };
      if (searchQuery.trim()) params.q = searchQuery.trim();
      if (statusFilter !== 'all') params.status = statusFilter;
      if (audienceFilter !== 'all') params.audience = audienceFilter;
      if (channelFilter !== 'all') params.channel = channelFilter;
      if (activeTab === 'sent') params.status = 'sent';
      else if (activeTab === 'scheduled') params.status = 'scheduled';
      else if (activeTab === 'drafts') params.status = 'draft';
      else if (activeTab === 'archived') params.status = 'archived';

      const [listRes, sumRes] = await Promise.all([
        adminClient.get('/announcements', { params }),
        adminClient.get('/announcements/summary'),
      ]);
      setAnnouncements(Array.isArray(listRes.data?.data) ? listRes.data.data : []);
      if (sumRes.data?.data) {
        setSummary(sumRes.data.data);
      }
    } catch {
      setAnnouncements([]);
    } finally {
      setLoading(false);
    }
  }, [activeTab, searchQuery, statusFilter, audienceFilter, channelFilter, currentPage, pageSize]);

  useEffect(() => {
    fetchAnnouncements();
  }, [fetchAnnouncements]);

  // Client-side filtering
  const filteredAnnouncements = useMemo(() => {
    return announcements.filter((item) => {
      // Tab filter
      if (activeTab === 'sent' && item.status !== 'sent') return false;
      if (activeTab === 'scheduled' && item.status !== 'scheduled') return false;
      if (activeTab === 'drafts' && item.status !== 'draft') return false;
      if (activeTab === 'archived' && item.status !== 'archived') return false;

      // Status dropdown
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;

      // Audience dropdown
      if (audienceFilter !== 'all' && !item.audience.toLowerCase().includes(audienceFilter.toLowerCase())) {
        return false;
      }

      // Channel dropdown
      if (channelFilter !== 'all' && !item.channels.includes(channelFilter as AnnouncementChannel)) {
        return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = item.title.toLowerCase().includes(q);
        const matchesContent = item.content.toLowerCase().includes(q);
        const matchesAudience = item.audience.toLowerCase().includes(q);
        if (!matchesTitle && !matchesContent && !matchesAudience) return false;
      }

      return true;
    });
  }, [announcements, activeTab, statusFilter, audienceFilter, channelFilter, searchQuery]);

  // Submit Create Announcement
  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) {
      setToast('Please provide a title and content.');
      return;
    }

    try {
      setCreating(true);
      await adminClient.post('/announcements', {
        title: newTitle.trim(),
        content: newContent.trim(),
        audience: newAudience,
        channels: newChannels,
        status: newStatus,
        scheduledFor: newStatus === 'scheduled' ? newScheduledDate : undefined,
      });

      setToast('Announcement created successfully.');
      setCreateModalOpen(false);
      setNewTitle('');
      setNewContent('');
      fetchAnnouncements();
    } catch (err: any) {
      setToast(err.response?.data?.error?.message || 'Failed to create announcement');
    } finally {
      setCreating(false);
    }
  };

  // Helper for Channel Icons
  const renderChannelBadges = (channels: AnnouncementChannel[]) => {
    return (
      <div className="flex items-center gap-1">
        {channels.map((ch) => {
          if (ch === 'email') {
            return (
              <span
                key={ch}
                title="Email"
                className="w-5 h-5 rounded-full bg-pink-500/15 border border-pink-500/30 text-pink-500 dark:text-pink-400 font-bold text-[10px] flex items-center justify-center font-mono"
              >
                E
              </span>
            );
          }
          if (ch === 'in_app') {
            return (
              <span
                key={ch}
                title="In-App Notification"
                className="w-5 h-5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-500 dark:text-blue-400 font-bold text-[10px] flex items-center justify-center font-mono"
              >
                N
              </span>
            );
          }
          if (ch === 'sms') {
            return (
              <span
                key={ch}
                title="SMS"
                className="w-5 h-5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 dark:text-emerald-400 font-bold text-[10px] flex items-center justify-center font-mono"
              >
                S
              </span>
            );
          }
          if (ch === 'push') {
            return (
              <span
                key={ch}
                title="Push Notification"
                className="w-5 h-5 rounded-full bg-orange-500/15 border border-orange-500/30 text-orange-500 dark:text-orange-400 font-bold text-[10px] flex items-center justify-center font-mono"
              >
                P
              </span>
            );
          }
          return null;
        })}
      </div>
    );
  };

  // Helper for Status Badge
  const renderStatusBadge = (status: AnnouncementStatus) => {
    switch (status) {
      case 'sent':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span>Sent</span>
          </span>
        );
      case 'scheduled':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30 inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
            <span>Scheduled</span>
          </span>
        );
      case 'draft':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-500/15 text-slate-600 dark:text-slate-400 border border-slate-500/30 inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
            <span>Draft</span>
          </span>
        );
      case 'archived':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
            <span>Archived</span>
          </span>
        );
      default:
        return null;
    }
  };

  // KPI Data from /announcements/summary
  const kpis = [
    {
      title: 'Total Announcements',
      value: (summary?.totalAnnouncements ?? 0).toString(),
      change: 'Database',
      changePositive: true,
      subtitle: 'All campaigns',
      icon: Megaphone,
      glow: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20',
    },
    {
      title: 'Sent Announcements',
      value: (summary?.sentAnnouncements ?? 0).toString(),
      change: 'Published',
      changePositive: true,
      subtitle: '',
      icon: Send,
      glow: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
    },
    {
      title: 'Total Recipients',
      value: (summary?.totalRecipients ?? 0).toLocaleString(),
      change: 'Active accounts',
      changePositive: true,
      subtitle: '',
      icon: Users,
      glow: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20',
    },
    {
      title: 'Read Rate',
      value: `${summary?.readRate ?? 0}%`,
      change: 'Average read',
      changePositive: true,
      subtitle: '',
      icon: Eye,
      glow: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
    },
    {
      title: 'Scheduled',
      value: (summary?.scheduled ?? 0).toString(),
      change: 'Upcoming',
      changePositive: true,
      subtitle: '',
      icon: Clock,
      glow: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20',
    },
    {
      title: 'Drafts',
      value: (summary?.drafts ?? 0).toString(),
      change: 'Unpublished',
      changePositive: false,
      subtitle: '',
      icon: FileEdit,
      glow: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20',
    },
  ];

  const overviewChartData = [
    { name: 'Sent', value: summary?.overview?.sent ?? 0, color: '#6366f1' },
    { name: 'Scheduled', value: summary?.overview?.scheduled ?? 0, color: '#06b6d4' },
    { name: 'Drafts', value: summary?.overview?.drafts ?? 0, color: '#f59e0b' },
    { name: 'Archived', value: summary?.overview?.archived ?? 0, color: '#10b981' },
  ];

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
              {kpi.value}
            </div>
            <div className="mt-1 flex items-center gap-1 text-[10px] font-mono">
              <span className={kpi.changePositive ? 'text-emerald-500 font-bold' : 'text-rose-500 font-bold'}>
                {kpi.change}
              </span>
              {kpi.subtitle && <span className="text-[var(--muted-soft)]">{kpi.subtitle}</span>}
            </div>
          </div>
        ))}
      </div>

      {/* ─── 2. MAIN TWO-COLUMN CONTENT ROW ─────────────────────────────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
        {/* Left Column: Announcements Table Container (9 cols = ~75%) */}
        <div className="xl:col-span-9 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3.5">
          {/* Tabs Header */}
          <div className="flex items-center gap-4 border-b border-[var(--line)] pb-2 overflow-x-auto">
            {(['all', 'sent', 'scheduled', 'drafts', 'archived'] as const).map((tab) => {
              const label =
                tab === 'all'
                  ? 'All Announcements'
                  : tab.charAt(0).toUpperCase() + tab.slice(1);
              const isActive = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab);
                    setCurrentPage(1);
                  }}
                  className={`text-xs font-semibold pb-1.5 transition-colors relative whitespace-nowrap ${
                    isActive
                      ? 'text-purple-600 dark:text-purple-400 font-bold'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {label}
                  {isActive && (
                    <span className="absolute bottom-[-9px] left-0 right-0 h-0.5 bg-purple-600 dark:bg-purple-400 rounded-full" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Filter Bar */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 pt-1">
            {/* Search Input */}
            <div className="flex-1 relative min-w-[220px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-soft)] pointer-events-none" />
              <input
                type="text"
                placeholder="Search announcements by title or content..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400 transition-colors"
              />
            </div>

            {/* Filter Dropdowns & Buttons */}
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Status</option>
                <option value="sent">Sent</option>
                <option value="scheduled">Scheduled</option>
                <option value="draft">Draft</option>
                <option value="archived">Archived</option>
              </select>

              <select
                value={audienceFilter}
                onChange={(e) => {
                  setAudienceFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Audience</option>
                <option value="All Users">All Users</option>
                <option value="Admins & Managers">Admins & Managers</option>
                <option value="Organization Owners">Organization Owners</option>
              </select>

              <select
                value={channelFilter}
                onChange={(e) => {
                  setChannelFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
              >
                <option value="all">All Channels</option>
                <option value="email">Email</option>
                <option value="in_app">In-App Notification</option>
                <option value="sms">SMS</option>
                <option value="push">Push Notification</option>
              </select>

              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setAudienceFilter('all');
                  setChannelFilter('all');
                  setCurrentPage(1);
                }}
                title="Reset Filters"
                className="h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] hover:border-purple-400 text-xs text-[var(--text)] inline-flex items-center gap-1.5 transition-colors"
              >
                <SlidersHorizontal className="w-3 h-3 text-[var(--muted)]" />
                <span>Reset</span>
              </button>

              <button
                type="button"
                disabled
                title="Not available yet"
                className="h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--muted-soft)] opacity-50 cursor-not-allowed inline-flex items-center gap-1.5"
              >
                <Download className="w-3 h-3" />
                <span>Not available yet</span>
              </button>
            </div>
          </div>

          {/* Table Container */}
          <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--panel-soft)] text-[var(--muted)] font-mono text-[11px] border-b border-[var(--line)]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Announcement</th>
                  <th className="py-2.5 px-3 font-semibold">Audience</th>
                  <th className="py-2.5 px-3 font-semibold">Channels</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Sent / Scheduled</th>
                  <th className="py-2.5 px-3 font-semibold">Read Rate</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {filteredAnnouncements.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-[var(--muted)] text-xs">
                      No announcements found matching the active filters.
                    </td>
                  </tr>
                ) : (
                  filteredAnnouncements.map((item) => (
                    <tr
                      key={item._id}
                      onClick={() => setSelectedAnnouncement(item)}
                      className="hover:bg-[var(--panel-soft)]/60 cursor-pointer transition-colors"
                    >
                      {/* Announcement Info */}
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5 min-w-[240px]">
                          <div
                            className={`w-7 h-7 rounded-lg ${item.badgeBg} flex items-center justify-center font-bold text-xs shrink-0 font-mono`}
                          >
                            {item.letterBadge}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-xs text-[var(--text)] truncate hover:text-purple-600 dark:hover:text-purple-400 transition-colors">
                              {item.title}
                            </p>
                            <p className="text-[10px] text-[var(--muted)] truncate max-w-[280px]">
                              {item.content}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Audience */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <p className="font-medium text-[var(--text)] text-xs">{item.audience}</p>
                        <p className="text-[10px] text-[var(--muted)] font-mono">
                          {item.audienceCount.toLocaleString()} users
                        </p>
                      </td>

                      {/* Channels */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {renderChannelBadges(item.channels)}
                      </td>

                      {/* Status */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {renderStatusBadge(item.status)}
                      </td>

                      {/* Sent / Scheduled Date */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-[11px] font-mono text-[var(--muted)]">
                        {item.status === 'sent' && item.sentAt ? (
                          <span>{item.sentAt}</span>
                        ) : item.status === 'scheduled' && item.scheduledFor ? (
                          <span>{item.scheduledFor}</span>
                        ) : (
                          <span>-</span>
                        )}
                      </td>

                      {/* Read Rate */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {item.status === 'sent' && item.readRate > 0 ? (
                          <div className="w-24 space-y-1">
                            <div className="text-[11px] font-mono font-bold text-[var(--text)]">
                              {item.readRate}%
                            </div>
                            <div className="h-1.5 w-full bg-[var(--panel-soft)] rounded-full overflow-hidden border border-[var(--line)]">
                              <div
                                className="h-full bg-emerald-500 rounded-full transition-all"
                                style={{ width: `${item.readRate}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[var(--muted)] font-mono">-</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedAnnouncement(item);
                          }}
                          className="px-2 py-1 rounded bg-[var(--panel-soft)] hover:bg-purple-600/10 text-purple-600 dark:text-purple-300 border border-[var(--line)] hover:border-purple-400 text-xs font-semibold inline-flex items-center gap-1 transition-all"
                        >
                          <Eye className="w-3 h-3" />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Table Footer / Pagination */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--muted)] pt-1">
            <div>
              Showing <span className="font-semibold text-[var(--text)]">1</span> to{' '}
              <span className="font-semibold text-[var(--text)]">{filteredAnnouncements.length}</span> of{' '}
              <span className="font-semibold text-[var(--text)]">156</span> announcements
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors disabled:opacity-40"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                className="w-7 h-7 rounded bg-purple-600 text-white font-bold flex items-center justify-center text-xs shadow-sm"
              >
                1
              </button>
              <button
                type="button"
                className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center text-xs"
              >
                2
              </button>
              <button
                type="button"
                className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center text-xs"
              >
                3
              </button>
              <button
                type="button"
                className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center text-xs"
              >
                4
              </button>
              <button
                type="button"
                className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center text-xs"
              >
                5
              </button>
              <span className="text-[var(--muted-soft)]">…</span>
              <button
                type="button"
                className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center text-xs font-mono"
              >
                16
              </button>

              <button
                type="button"
                className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
                onClick={() => setCurrentPage(currentPage + 1)}
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <select
                value={pageSize}
                onChange={(e) => setPageSize(e.target.value)}
                className="h-7 rounded bg-[var(--panel-soft)] border border-[var(--line)] text-[11px] text-[var(--text)] px-2 ml-1 focus:outline-none"
              >
                <option value="10">10 / page</option>
                <option value="25">25 / page</option>
                <option value="50">50 / page</option>
              </select>
            </div>
          </div>
        </div>

        {/* Right Column: 4 Analytical Stack Widgets (3 cols = ~25%) */}
        <div className="xl:col-span-3 space-y-3.5">
          {/* Widget 1: Announcement Overview Donut */}
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-2.5">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
              <h4 className="text-xs font-bold text-[var(--text)] tracking-wide">
                Announcement Overview
              </h4>
              <div className="flex items-center gap-1 text-[10px] text-[var(--muted)] bg-[var(--panel-soft)] border border-[var(--line)] px-2 py-0.5 rounded">
                <span>This Month</span>
                <ChevronDown className="w-3 h-3 text-[var(--muted)]" />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 py-1">
              {/* Donut Chart */}
              <div className="relative w-28 h-28 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={overviewChartData.some((d) => d.value > 0) ? overviewChartData : [{ name: 'None', value: 1, color: '#334155' }]}
                      dataKey="value"
                      nameKey="name"
                      innerRadius="65%"
                      outerRadius="90%"
                      paddingAngle={3}
                      stroke="none"
                    >
                      {(overviewChartData.some((d) => d.value > 0) ? overviewChartData : [{ name: 'None', value: 1, color: '#334155' }]).map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[12px] font-black text-[var(--text)] leading-tight">{summary?.totalAnnouncements ?? 0}</span>
                  <span className="text-[8px] uppercase tracking-wider text-[var(--muted)] font-semibold">Total</span>
                </div>
              </div>

              {/* Donut Legend */}
              <div className="space-y-1.5 text-xs flex-1 min-w-0">
                {overviewChartData.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-[10px]">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="text-[var(--text)] truncate">{item.name}</span>
                    </div>
                    <span className="text-[var(--muted)] font-mono text-[9px] shrink-0 ml-1">
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Widget 2: Channels Used (Bar Stats) */}
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-2.5">
            <h4 className="text-xs font-bold text-[var(--text)] tracking-wide border-b border-[var(--line)] pb-2">
              Channels Used
            </h4>

            <div className="space-y-2.5 pt-1">
              {(summary?.channelsUsed || []).length === 0 ? (
                <p className="text-xs text-[var(--muted)] py-2">No channel usage data yet.</p>
              ) : (
                (summary?.channelsUsed || []).map((ch: any) => (
                  <div key={ch.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-500 font-bold text-[10px] flex items-center justify-center font-mono">
                          {ch.letter}
                        </span>
                        <span className="text-[var(--text)] font-medium text-xs">{ch.name}</span>
                      </div>
                      <span className="font-mono text-[10px] text-[var(--muted)]">
                        {ch.count} ({ch.percent})
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[var(--panel-soft)] rounded-full overflow-hidden border border-[var(--line)]">
                      <div className={`h-full ${ch.barColor || 'bg-purple-500'} rounded-full`} style={{ width: ch.percent }} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Widget 3: Upcoming Announcements */}
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-2.5">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
              <h4 className="text-xs font-bold text-[var(--text)] tracking-wide">
                Upcoming Announcements
              </h4>
            </div>

            <div className="space-y-2.5 pt-1">
              {(summary?.upcoming || []).length === 0 ? (
                <p className="text-xs text-[var(--muted)] py-2">No scheduled announcements.</p>
              ) : (
                (summary?.upcoming || []).map((item: any, idx: number) => (
                  <div key={idx} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] flex flex-col items-center justify-center shrink-0">
                        <span className="text-[8px] font-bold text-[var(--muted)] uppercase leading-none">{item.month}</span>
                        <span className="text-xs font-black text-[var(--text)] leading-none mt-0.5">{item.day}</span>
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-xs text-[var(--text)] truncate">{item.title}</p>
                        <p className="text-[10px] text-[var(--muted)] truncate">{item.time}</p>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-500/15 text-blue-500 border border-blue-500/30 shrink-0">
                      {item.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Widget 4: Recent Activity */}
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-2.5">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
              <h4 className="text-xs font-bold text-[var(--text)] tracking-wide">Recent Activity</h4>
            </div>

            <div className="space-y-2.5 pt-1">
              {(summary?.recentActivity || []).length === 0 ? (
                <p className="text-xs text-[var(--muted)] py-2">No recent announcement activity.</p>
              ) : (
                (summary?.recentActivity || []).map((act: any, idx: number) => (
                  <div key={idx} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-500 font-bold text-[10px] flex items-center justify-center shrink-0">
                        {act.badge || 'A'}
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium text-xs text-[var(--text)] truncate">
                          <span className="font-bold">{act.author}</span> {act.action}
                        </p>
                      </div>
                    </div>
                    <span className="text-[10px] text-[var(--muted-soft)] font-mono shrink-0">{act.time}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ─── 3. BOTTOM ROW: 4 MANAGEMENT CARDS ──────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Card 1: Create Announcement */}
        <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
          <div>
            <div className="w-7 h-7 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 flex items-center justify-center mb-2">
              <Plus className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">Create Announcement</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
              Create and send announcements to specific audiences.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="text-[11px] font-bold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 mt-3"
          >
            <span>Create Now</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>

        {/* Card 2: Announcement Templates */}
        <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
          <div>
            <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center mb-2">
              <Copy className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">Announcement Templates</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
              Use pre-built templates for common announcements.
            </p>
          </div>
          <button
            type="button"
            disabled
            title="Not available yet"
            className="text-[11px] font-bold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1 mt-3"
          >
            <span>Not available yet</span>
          </button>
        </div>

        {/* Card 3: Delivery Reports */}
        <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
          <div>
            <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center mb-2">
              <BarChart3 className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">Delivery Reports</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
              View detailed delivery and read reports.
            </p>
          </div>
          <button
            type="button"
            disabled
            title="Not available yet"
            className="text-[11px] font-bold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1 mt-3"
          >
            <span>Not available yet</span>
          </button>
        </div>

        {/* Card 4: Channel Settings */}
        <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
          <div>
            <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center mb-2">
              <Settings className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">Channel Settings</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
              Configure announcement channels.
            </p>
          </div>
          <button
            type="button"
            disabled
            title="Not available yet"
            className="text-[11px] font-bold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1 mt-3"
          >
            <span>Not available yet</span>
          </button>
        </div>
      </div>

      {/* ─── MODAL: CREATE ANNOUNCEMENT ──────────────────────────────────────── */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-lg w-full space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div>
                <h3 className="font-bold text-base text-[var(--text)]">Create Announcement</h3>
                <p className="text-xs text-[var(--muted)]">Send a platform broadcast across active channels</p>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="w-7 h-7 rounded-lg bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAnnouncement} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[var(--muted)] font-medium mb-1">Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Scheduled Infrastructure Maintenance"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-[var(--muted)] font-medium mb-1">Content / Message *</label>
                <textarea
                  required
                  rows={3}
                  placeholder="Type the announcement announcement details here..."
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-500 resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--muted)] font-medium mb-1">Target Audience</label>
                  <select
                    value={newAudience}
                    onChange={(e) => setNewAudience(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] focus:outline-none focus:border-purple-500"
                  >
                    <option value="All Users">All Users</option>
                    <option value="Admins & Managers">Admins &amp; Managers</option>
                    <option value="Organization Owners">Organization Owners</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--muted)] font-medium mb-1">Status</label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as AnnouncementStatus)}
                    className="w-full h-9 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] focus:outline-none focus:border-purple-500"
                  >
                    <option value="sent">Send Immediately</option>
                    <option value="scheduled">Schedule for Later</option>
                    <option value="draft">Save as Draft</option>
                  </select>
                </div>
              </div>

              {newStatus === 'scheduled' && (
                <div>
                  <label className="block text-[var(--muted)] font-medium mb-1">Schedule Date & Time</label>
                  <input
                    type="datetime-local"
                    value={newScheduledDate}
                    onChange={(e) => setNewScheduledDate(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] focus:outline-none focus:border-purple-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-[var(--muted)] font-medium mb-1">Broadcast Channels</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  {[
                    { key: 'email', label: 'Email', icon: Mail },
                    { key: 'in_app', label: 'In-App', icon: Bell },
                    { key: 'sms', label: 'SMS', icon: MessageSquare },
                    { key: 'push', label: 'Push', icon: Smartphone },
                  ].map((ch) => {
                    const isChecked = newChannels.includes(ch.key as AnnouncementChannel);
                    return (
                      <label
                        key={ch.key}
                        className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-purple-500/10 border-purple-500 text-purple-600 dark:text-purple-300 font-semibold'
                            : 'bg-[var(--panel-soft)] border-[var(--line)] text-[var(--muted)]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setNewChannels([...newChannels, ch.key as AnnouncementChannel]);
                            } else {
                              setNewChannels(newChannels.filter((c) => c !== ch.key));
                            }
                          }}
                          className="hidden"
                        />
                        <ch.icon className="w-3.5 h-3.5" />
                        <span className="text-[11px]">{ch.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[var(--line)] pt-3.5">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-bold hover:brightness-110 shadow-sm disabled:opacity-50"
                >
                  {creating ? 'Creating...' : 'Create Announcement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: ANNOUNCEMENT DETAIL VIEW ─────────────────────────────────── */}
      {selectedAnnouncement && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-lg w-full space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-8 h-8 rounded-lg ${selectedAnnouncement.badgeBg} flex items-center justify-center font-bold text-sm shrink-0 font-mono`}
                >
                  {selectedAnnouncement.letterBadge}
                </div>
                <div>
                  <h3 className="font-bold text-base text-[var(--text)] leading-tight">
                    {selectedAnnouncement.title}
                  </h3>
                  <div className="flex items-center gap-2 mt-0.5">
                    {renderStatusBadge(selectedAnnouncement.status)}
                    <span className="text-[10px] text-[var(--muted)] font-mono">
                      {selectedAnnouncement._id}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAnnouncement(null)}
                className="w-7 h-7 rounded-lg bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-[var(--muted)] block text-[10px] font-mono uppercase tracking-wider mb-1">
                  Message Content
                </span>
                <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] leading-relaxed">
                  {selectedAnnouncement.content}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] text-[var(--muted)] block">Audience</span>
                  <p className="font-bold text-[var(--text)] mt-0.5">{selectedAnnouncement.audience}</p>
                  <p className="text-[10px] text-[var(--muted)] font-mono">
                    {selectedAnnouncement.audienceCount.toLocaleString()} targeted users
                  </p>
                </div>

                <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] text-[var(--muted)] block">Channels</span>
                  <div className="mt-1">{renderChannelBadges(selectedAnnouncement.channels)}</div>
                </div>
              </div>

              {selectedAnnouncement.status === 'sent' && (
                <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)] space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--muted)]">Engagement & Read Rate</span>
                    <span className="font-bold text-emerald-500 font-mono">
                      {selectedAnnouncement.readRate}% Read
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[var(--panel)] rounded-full overflow-hidden border border-[var(--line)]">
                    <div
                      className="h-full bg-emerald-500 rounded-full"
                      style={{ width: `${selectedAnnouncement.readRate}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[var(--muted)] font-mono">
                    <span>{selectedAnnouncement.readCount.toLocaleString()} delivered & read</span>
                    <span>{selectedAnnouncement.recipientCount.toLocaleString()} total</span>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[var(--line)] pt-3 text-xs">
              <span className="text-[11px] text-[var(--muted)]">
                Author: {selectedAnnouncement.author?.name || 'Admin'}
              </span>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="px-3 py-1.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--muted-soft)] opacity-50 cursor-not-allowed font-bold"
              >
                Not available yet
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── TOAST NOTIFICATION ──────────────────────────────────────────────── */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl bg-[var(--panel)] border border-purple-500/50 text-[var(--text)] shadow-2xl text-xs flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};

