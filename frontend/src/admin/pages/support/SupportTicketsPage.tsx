import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ticket,
  Inbox,
  Clock,
  CheckCircle2,
  TrendingUp,
  Zap,
  Search,
  Filter,
  Download,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Plus,
  FileText,
  SlidersHorizontal,
  Settings,
  FolderOpen,
  ArrowUpRight,
  AlertTriangle,
  User,
  Users,
  Check,
  X,
  ExternalLink,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { adminClient, revealAdminPii } from '../../api/adminClient';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useAuth } from '../../../context/AuthContext';

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface ISupportTicket {
  id: string;
  ticketId: string;
  subject: string;
  organization: string;
  requester: string;
  requesterEmail?: string;
  priority: 'High' | 'Medium' | 'Low';
  status: 'Open' | 'Pending' | 'In Progress' | 'Resolved';
  sla: 'In Progress' | 'SLA Breached' | 'Met';
  updatedAt: string;
  assignee: string;
  category: string;
}

export interface ISupportAgent {
  id: string;
  name: string;
  avatar: string;
  tickets: number;
  avgResponse: string;
  slaMet: string;
}

// ─── Empty Initial State ─────────────────────────────────────────────────────

const EMPTY_KPIS = {
  totalTickets: { value: '0', label: 'Total Tickets', change: 'In database', period: 'All time', positive: true },
  openTickets: { value: '0', label: 'Open Tickets', change: '0.0%', period: 'Current', positive: true },
  pendingTickets: { value: '0', label: 'Pending / In Progress', change: '0.0%', period: 'Current', positive: true },
  resolvedTickets: { value: '0', label: 'Resolved Tickets', change: '0.0%', period: 'All time', positive: true },
  slaMet: { value: 'N/A', label: 'SLA Compliance', change: '0 breached', period: '0 evaluated', positive: true },
  avgResponseTime: { value: 'N/A', label: 'Avg. Response Time', change: '0 responded', period: 'Measured', positive: true },
};

const EMPTY_SLA = {
  slaMetCount: 0,
  slaMetPercent: 'N/A',
  slaBreachedCount: 0,
  slaBreachedPercent: '0.0%',
  avgResponseTime: 'N/A',
  trend: '0 tickets evaluated',
};

export const SupportTicketsPage: React.FC = () => {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const [kpis, setKpis] = useState(EMPTY_KPIS);
  const [tickets, setTickets] = useState<ISupportTicket[]>([]);
  const [statusDist, setStatusDist] = useState<Array<{ name: string; value: number; percentage: string; color: string }>>([]);
  const [priorityDist, setPriorityDist] = useState<Array<{ name: string; count: number; percentage: string; color: string }>>([]);
  const [categories, setCategories] = useState<Array<{ name: string; count: number; percentage: string; color: string }>>([]);
  const [slaOverview, setSlaOverview] = useState(EMPTY_SLA);
  const [unassigned, setUnassigned] = useState<Array<{ id: string; ticketId: string; subject: string; org: string; timeAgo: string; priority: string }>>([]);
  const [agents, setAgents] = useState<ISupportAgent[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Active view tab & filters
  const [activeTab, setActiveTab] = useState<'all' | 'my' | 'unassigned' | 'breached'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [orgFilter, setOrgFilter] = useState('all');
  const [selectedTicket, setSelectedTicket] = useState<ISupportTicket | null>(null);

  // New ticket modal state
  const [showNewTicketModal, setShowNewTicketModal] = useState(false);
  const [newSubject, setNewSubject] = useState('');
  const [newOrg, setNewOrg] = useState('');
  const [newRequester, setNewRequester] = useState('');
  const [newPriority, setNewPriority] = useState<'High' | 'Medium' | 'Low'>('Medium');
  const [newCategory, setNewCategory] = useState('Account & Access');
  const [revealedEmail, setRevealedEmail] = useState<string | null>(null);
  const [revealingEmail, setRevealingEmail] = useState(false);
  const [confirmTicketAction, setConfirmTicketAction] = useState<{
    type: 'resolve' | 'delete';
    ticket: ISupportTicket;
  } | null>(null);

  // Fetch summary from backend
  const fetchSummary = useCallback(async () => {
    try {
      const res = await adminClient.get('/support/summary');
      if (res.data) {
        if (res.data.kpis) setKpis(res.data.kpis);
        setTickets(Array.isArray(res.data.tickets) ? res.data.tickets : []);
        setStatusDist(Array.isArray(res.data.statusDistribution) ? res.data.statusDistribution : []);
        setPriorityDist(Array.isArray(res.data.priorityDistribution) ? res.data.priorityDistribution : []);
        setCategories(Array.isArray(res.data.topCategories) ? res.data.topCategories : []);
        if (res.data.slaOverview) setSlaOverview(res.data.slaOverview);
        setUnassigned(Array.isArray(res.data.unassignedTickets) ? res.data.unassignedTickets : []);
        setAgents(Array.isArray(res.data.supportAgents) ? res.data.supportAgents : []);
      }
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to load support tickets');
    }
  }, []);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  // Toast Timer
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Filtered tickets
  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      // Tab filter
      if (activeTab === 'unassigned' && t.assignee !== 'Unassigned') return false;
      if (activeTab === 'breached' && t.sla !== 'SLA Breached') return false;
      if (activeTab === 'my' && t.assignee === 'Unassigned') return false;

      // Dropdown filters
      if (statusFilter !== 'all' && t.status.toLowerCase() !== statusFilter.toLowerCase()) return false;
      if (priorityFilter !== 'all' && t.priority.toLowerCase() !== priorityFilter.toLowerCase()) return false;
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (orgFilter !== 'all' && t.organization !== orgFilter) return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matches =
          t.ticketId.toLowerCase().includes(q) ||
          t.subject.toLowerCase().includes(q) ||
          t.organization.toLowerCase().includes(q) ||
          t.requester.toLowerCase().includes(q) ||
          t.assignee.toLowerCase().includes(q);
        if (!matches) return false;
      }

      return true;
    });
  }, [tickets, activeTab, statusFilter, priorityFilter, categoryFilter, orgFilter, searchQuery]);

  // Handle Create Ticket
  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubject.trim()) {
      setToast('Please enter a ticket subject');
      return;
    }

    const payload = {
      subject: newSubject.trim(),
      organization: newOrg.trim() || 'General Organization',
      requester: newRequester.trim() || 'Admin User',
      priority: newPriority,
      category: newCategory,
    };

    try {
      const res = await adminClient.post('/support/tickets', payload);
      setToast(res.data?.message || `Ticket "${payload.subject}" submitted successfully`);
      setShowNewTicketModal(false);
      setNewSubject('');
      setNewOrg('');
      setNewRequester('');
      await fetchSummary();
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to create ticket');
    }
  };

  const handleUpdateTicketStatus = async (ticket: ISupportTicket, status: ISupportTicket['status']) => {
    try {
      await adminClient.patch(`/support/tickets/${ticket.id}`, { status });
      setToast(`Ticket ${ticket.ticketId} updated to ${status}`);
      setSelectedTicket(null);
      await fetchSummary();
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to update ticket');
    }
  };

  const handleDeleteTicket = async (ticket: ISupportTicket) => {
    try {
      await adminClient.delete(`/support/tickets/${ticket.id}`);
      setToast(`Ticket ${ticket.ticketId} deleted`);
      setSelectedTicket(null);
      await fetchSummary();
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to delete ticket');
    }
  };

  return (
    <div className="space-y-4 font-sans text-[var(--text)] pb-12">
      {/* ─── 1. TOP ROW: 6 KPI CARDS ────────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* KPI 1: Total Tickets */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-purple-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">Total Tickets</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.totalTickets.value}
              </div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400 shrink-0">
              <Ticket className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.totalTickets.change}</span>
            <span className="text-[var(--muted-soft)]">{kpis.totalTickets.period}</span>
          </div>
        </div>

        {/* KPI 2: Open Tickets */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-amber-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">Open Tickets</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.openTickets.value}
              </div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <Inbox className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.openTickets.change}</span>
            <span className="text-[var(--muted-soft)]">{kpis.openTickets.period}</span>
          </div>
        </div>

        {/* KPI 3: Pending Tickets */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-yellow-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">Pending Tickets</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.pendingTickets.value}
              </div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-yellow-500/15 border border-yellow-500/30 flex items-center justify-center text-yellow-400 shrink-0">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.pendingTickets.change}</span>
            <span className="text-[var(--muted-soft)]">{kpis.pendingTickets.period}</span>
          </div>
        </div>

        {/* KPI 4: Resolved Tickets */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-emerald-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">Resolved Tickets</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.resolvedTickets.value}
              </div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.resolvedTickets.change}</span>
            <span className="text-[var(--muted-soft)]">{kpis.resolvedTickets.period}</span>
          </div>
        </div>

        {/* KPI 5: SLA Met */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-blue-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">SLA Met</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.slaMet.value}
              </div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.slaMet.change}</span>
            <span className="text-[var(--muted-soft)]">{kpis.slaMet.period}</span>
          </div>
        </div>

        {/* KPI 6: Avg. Response Time */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-violet-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">Avg. Response Time</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.avgResponseTime.value}
              </div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-400 shrink-0">
              <Zap className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.avgResponseTime.change}</span>
            <span className="text-[var(--muted-soft)]">{kpis.avgResponseTime.period}</span>
          </div>
        </div>
      </div>

      {/* ─── 2. ROW 2: TICKETS TABLE SECTION ─────────────────────────────────── */}
      <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm space-y-3">
        {/* Header */}
        <div className="flex items-center justify-between pb-2 border-b border-[var(--line)]">
          <div>
            <h3 className="text-sm font-bold text-[var(--text)]">Tickets</h3>
            <p className="text-[11px] text-[var(--muted)]">View and manage all support tickets.</p>
          </div>
          <button
            type="button"
            disabled
            title="Not available yet"
            className="h-8 px-3 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-xs font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1.5"
          >
            <span>Not available yet</span>
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Tabs & Filter Bar */}
        <div className="flex flex-col gap-3">
          {/* Tabs */}
          <div className="flex items-center gap-4 text-xs font-semibold border-b border-[var(--line)] pb-2 overflow-x-auto scrollbar-none">
            {[
              { id: 'all', label: 'All Tickets' },
              { id: 'my', label: 'My Tickets' },
              { id: 'unassigned', label: 'Unassigned' },
              { id: 'breached', label: 'SLA Breached' },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`pb-1 transition-colors relative whitespace-nowrap ${
                    isActive
                      ? 'text-purple-600 dark:text-purple-400 font-bold'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {tab.label}
                  {isActive && (
                    <span className="absolute bottom-[-9px] left-0 right-0 h-0.5 bg-purple-600 dark:bg-purple-400 rounded-full" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {/* Search */}
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-soft)]" />
              <input
                type="text"
                placeholder="Search tickets..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* Status Dropdown */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none"
            >
              <option value="all">Status</option>
              <option value="open">Open</option>
              <option value="pending">Pending</option>
              <option value="resolved">Resolved</option>
            </select>

            {/* Priority Dropdown */}
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none"
            >
              <option value="all">Priority</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>

            {/* Category Dropdown */}
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none"
            >
              <option value="all">Category</option>
              <option value="Account & Access">Account & Access</option>
              <option value="Scan & Threats">Scan & Threats</option>
              <option value="Billing & Payments">Billing & Payments</option>
              <option value="Integrations">Integrations</option>
              <option value="Reports">Reports</option>
              <option value="Other">Other</option>
            </select>

            {/* Organizations Dropdown */}
            <select
              value={orgFilter}
              onChange={(e) => setOrgFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none"
            >
              <option value="all">All Organizations</option>
              {Array.from(new Set(tickets.map((t) => t.organization).filter(Boolean))).map((orgName) => (
                <option key={orgName} value={orgName}>
                  {orgName}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
                setPriorityFilter('all');
                setCategoryFilter('all');
                setOrgFilter('all');
              }}
              className="h-8 px-2.5 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-xs text-[var(--muted)] hover:text-[var(--text)] flex items-center gap-1 transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto mt-2">
          <table className="w-full text-left text-xs">
            <thead className="text-[10px] uppercase font-mono text-[var(--muted)] border-b border-[var(--line)]">
              <tr>
                <th className="py-2.5 px-2 font-semibold">Ticket ID</th>
                <th className="py-2.5 px-2 font-semibold">Subject</th>
                <th className="py-2.5 px-2 font-semibold">Organization</th>
                <th className="py-2.5 px-2 font-semibold">Requester</th>
                <th className="py-2.5 px-2 font-semibold">Priority</th>
                <th className="py-2.5 px-2 font-semibold">Status</th>
                <th className="py-2.5 px-2 font-semibold">SLA</th>
                <th className="py-2.5 px-2 font-semibold">Updated</th>
                <th className="py-2.5 px-2 font-semibold">Assignee</th>
                <th className="py-2.5 px-2 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {filteredTickets.map((t) => (
                <tr
                  key={t.id}
                  onClick={() => setSelectedTicket(t)}
                  className="hover:bg-[var(--panel-soft)]/50 transition-colors group cursor-pointer"
                >
                  {/* Ticket ID */}
                  <td className="py-3 px-2 font-mono text-[11px] font-semibold text-[var(--text)] group-hover:text-purple-400">
                    {t.ticketId}
                  </td>

                  {/* Subject */}
                  <td className="py-3 px-2 font-medium text-[var(--text)] max-w-xs truncate">
                    {t.subject}
                  </td>

                  {/* Organization */}
                  <td className="py-3 px-2 text-[var(--muted)] text-[11px]">
                    {t.organization}
                  </td>

                  {/* Requester */}
                  <td className="py-3 px-2 text-[var(--muted)] text-[11px]">
                    {t.requester}
                  </td>

                  {/* Priority */}
                  <td className="py-3 px-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                        t.priority === 'High'
                          ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                          : t.priority === 'Medium'
                          ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                          : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      }`}
                    >
                      {t.priority}
                    </span>
                  </td>

                  {/* Status */}
                  <td className="py-3 px-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                        t.status === 'Open'
                          ? 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                          : t.status === 'Pending'
                          ? 'bg-orange-500/15 text-orange-400 border-orange-500/30'
                          : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      }`}
                    >
                      {t.status}
                    </span>
                  </td>

                  {/* SLA */}
                  <td className="py-3 px-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                        t.sla === 'In Progress'
                          ? 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                          : t.sla === 'SLA Breached'
                          ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                          : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      }`}
                    >
                      {t.sla}
                    </span>
                  </td>

                  {/* Updated */}
                  <td className="py-3 px-2 font-mono text-[11px] text-[var(--muted-soft)]">
                    {t.updatedAt}
                  </td>

                  {/* Assignee */}
                  <td className="py-3 px-2 text-[11px] text-[var(--text)]">
                    {t.assignee}
                  </td>

                  {/* Actions */}
                  <td className="py-3 px-2 text-right" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      title="Inspect Ticket"
                      onClick={() => {
                        setRevealedEmail(null);
                        setSelectedTicket(t);
                      }}
                      className="p-1 rounded bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] border border-[var(--line)]"
                    >
                      <MoreHorizontal className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex items-center justify-between text-xs text-[var(--muted)] pt-3 border-t border-[var(--line)]">
          <span>
            Showing {filteredTickets.length > 0 ? 1 : 0} to {filteredTickets.length} of {kpis.totalTickets.value} tickets
          </span>
          <div className="flex items-center gap-1.5 font-mono">
            <button
              type="button"
              className="w-6 h-6 rounded border border-[var(--line)] bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)]"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              className="w-6 h-6 rounded bg-purple-600 text-white font-bold flex items-center justify-center text-xs"
            >
              1
            </button>
            <button
              type="button"
              className="w-6 h-6 rounded border border-[var(--line)] bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)]"
            >
              2
            </button>
            <button
              type="button"
              className="w-6 h-6 rounded border border-[var(--line)] bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)]"
            >
              3
            </button>
            <span className="px-1 text-[var(--muted-soft)]">…</span>
            <button
              type="button"
              className="w-6 h-6 rounded border border-[var(--line)] bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] text-[11px]"
            >
              156
            </button>
            <button
              type="button"
              className="w-6 h-6 rounded border border-[var(--line)] bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)]"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* ─── 3. ROW 3: 3 METRIC CARDS ───────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* CARD 1: Tickets by Status */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-[var(--text)] pb-2 border-b border-[var(--line)]">
            Tickets by Status
          </h3>

          <div className="flex items-center justify-center gap-4 pt-1">
            {/* Donut */}
            <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusDist}
                    cx="50%"
                    cy="50%"
                    innerRadius={38}
                    outerRadius={56}
                    paddingAngle={3}
                    dataKey="value"
                    stroke="none"
                  >
                    {statusDist.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-sm font-bold font-mono text-[var(--text)]">{kpis.totalTickets.value}</span>
                <span className="text-[9px] text-[var(--muted)]">Total</span>
              </div>
            </div>

            {/* Legend */}
            <div className="space-y-1.5 text-xs flex-1">
              {statusDist.map((item) => (
                <div key={item.name} className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                    <span className="text-[var(--muted)]">{item.name}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--text)] font-semibold">
                    {item.value} ({item.percentage})
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* CARD 2: Tickets by Priority */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-[var(--text)] pb-2 border-b border-[var(--line)]">
            Tickets by Priority
          </h3>

          <div className="space-y-3 pt-2">
            {priorityDist.map((item) => (
              <div key={item.name} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--text)]">{item.name}</span>
                  <span className="font-mono text-[11px] text-[var(--muted)]">
                    {item.count} ({item.percentage})
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[var(--panel-soft)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: item.percentage,
                      backgroundColor: item.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* CARD 3: Top Ticket Categories */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--line)]">
            <h3 className="text-sm font-bold text-[var(--text)]">Top Ticket Categories</h3>
            <button
              type="button"
              disabled
              title="Not available yet"
              className="text-xs font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed"
            >
              Not available yet
            </button>
          </div>

          <div className="space-y-2 pt-1 text-xs">
            {categories.map((cat) => (
              <div key={cat.name} className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: cat.color }} />
                  <span className="text-[var(--text)] font-medium">{cat.name}</span>
                </div>
                <span className="font-mono text-[11px] text-[var(--muted)]">
                  {cat.count} ({cat.percentage})
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ─── 4. ROW 4: SLA OVERVIEW & UNASSIGNED TICKETS ─────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* LEFT: SLA Overview */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-[var(--line)]">
              <h3 className="text-sm font-bold text-[var(--text)]">SLA Overview</h3>
              <button
                type="button"
                disabled
                title="Not available yet"
                className="text-xs font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed"
              >
                Not available yet
              </button>
            </div>

            <div className="space-y-4 pt-2">
              {/* SLA Met */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-[var(--text)]">SLA Met</span>
                  <span className="font-mono text-emerald-400 font-bold">{slaOverview.slaMetPercent}</span>
                </div>
                <div className="text-2xl font-bold font-mono text-[var(--text)]">
                  {slaOverview.slaMetCount.toLocaleString()}
                </div>
              </div>

              {/* SLA Breached */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-[var(--text)]">SLA Breached</span>
                  <span className="font-mono text-rose-500 font-bold">{slaOverview.slaBreachedPercent}</span>
                </div>
                <div className="text-2xl font-bold font-mono text-rose-500">
                  {slaOverview.slaBreachedCount}
                </div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--line)]">
            <span className="text-[11px] text-[var(--muted)] block">Average Response Time</span>
            <div className="text-xl font-bold font-mono text-[var(--text)]">{slaOverview.avgResponseTime}</div>
            <div className="text-[10px] text-emerald-500 font-semibold font-mono">{slaOverview.trend}</div>
          </div>
        </div>

        {/* RIGHT: Unassigned Tickets */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-[var(--line)]">
              <h3 className="text-sm font-bold text-[var(--text)]">Unassigned Tickets</h3>
              <button
                type="button"
                onClick={() => setActiveTab('unassigned')}
                className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline"
              >
                View All
              </button>
            </div>

            {/* List */}
            <div className="divide-y divide-[var(--line)] text-xs mt-1">
              {unassigned.map((item) => (
                <div
                  key={item.id}
                  onClick={() => {
                    const match = tickets.find((tk) => tk.id === item.id);
                    if (match) {
                      setRevealedEmail(null);
                      setSelectedTicket(match);
                    }
                  }}
                  className="py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--panel-soft)]/50 px-1 rounded transition-colors cursor-pointer"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-purple-400">{item.ticketId}</span>
                      <span className="font-semibold text-[var(--text)] line-clamp-1">{item.subject}</span>
                    </div>
                    <div className="text-[10px] text-[var(--muted-soft)]">{item.org}</div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-mono text-[10px] text-[var(--muted-soft)]">{item.timeAgo}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                        item.priority === 'High'
                          ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                          : item.priority === 'Medium'
                          ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                          : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      }`}
                    >
                      {item.priority}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs pt-3 border-t border-[var(--line)]">
            <span className="text-[var(--muted)]">Total Unassigned: <strong className="text-[var(--text)]">{unassigned.length}</strong></span>
            <button
              type="button"
              onClick={() => setActiveTab('unassigned')}
              className="font-semibold text-purple-600 dark:text-purple-400 hover:underline"
            >
              View All Unassigned
            </button>
          </div>
        </div>
      </div>

      {/* ─── 5. ROW 5: SUPPORT AGENTS & QUICK ACTIONS ───────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* LEFT: Support Agents */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between space-y-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--text)] pb-2 border-b border-[var(--line)]">
              Support Agents
            </h3>

            {/* Table */}
            <div className="overflow-x-auto mt-2">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase font-mono text-[var(--muted)] border-b border-[var(--line)]">
                  <tr>
                    <th className="py-2 px-2 font-semibold">Support Agents</th>
                    <th className="py-2 px-2 font-semibold">Tickets</th>
                    <th className="py-2 px-2 font-semibold">Avg. Response</th>
                    <th className="py-2 px-2 font-semibold text-right">SLA Met</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {agents.map((ag) => (
                    <tr key={ag.id} className="hover:bg-[var(--panel-soft)]/50 transition-colors">
                      <td className="py-2.5 px-2">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-purple-600 to-indigo-500 flex items-center justify-center text-[10px] font-bold text-white shrink-0">
                            {ag.avatar}
                          </div>
                          <span className="font-semibold text-[var(--text)]">{ag.name}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px] text-[var(--text)]">
                        {ag.tickets}
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px] text-[var(--muted)]">
                        {ag.avgResponse}
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px] text-emerald-400 font-semibold text-right">
                        {ag.slaMet}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between text-xs text-[var(--muted)] pt-3 border-t border-[var(--line)]">
            <span>Showing {agents.length > 0 ? 1 : 0} to {agents.length} of {agents.length} agents</span>
            <div className="flex items-center gap-1.5 font-mono">
              <button
                type="button"
                className="w-6 h-6 rounded border border-[var(--line)] bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted)]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                className="w-6 h-6 rounded bg-purple-600 text-white font-bold flex items-center justify-center text-xs"
              >
                1
              </button>
              <button
                type="button"
                className="w-6 h-6 rounded border border-[var(--line)] bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted)]"
              >
                2
              </button>
              <button
                type="button"
                className="w-6 h-6 rounded border border-[var(--line)] bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted)]"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT: Quick Actions */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between space-y-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--text)] pb-2 border-b border-[var(--line)]">
              Quick Actions
            </h3>

            {/* Actions List */}
            <div className="space-y-2 pt-1 text-xs">
              <button
                type="button"
                onClick={() => setShowNewTicketModal(true)}
                className="w-full py-2.5 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] hover:border-purple-500/50 hover:bg-purple-500/10 text-left font-semibold text-[var(--text)] flex items-center gap-2 transition-all"
              >
                <Plus className="w-4 h-4 text-purple-400" />
                <span>New Ticket</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className="w-full py-2.5 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] hover:border-purple-500/50 hover:bg-purple-500/10 text-left font-semibold text-[var(--text)] flex items-center gap-2 transition-all"
              >
                <FileText className="w-4 h-4 text-purple-400" />
                <span>View All Tickets</span>
              </button>

              <button
                type="button"
                disabled
                title="Not available yet"
                className="w-full py-2.5 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-left font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-2"
              >
                <Clock className="w-4 h-4" />
                <span>Not available yet</span>
              </button>

              <button
                type="button"
                disabled
                title="Not available yet"
                className="w-full py-2.5 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-left font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-2"
              >
                <FolderOpen className="w-4 h-4" />
                <span>Not available yet</span>
              </button>

              <button
                type="button"
                disabled
                title="Not available yet"
                className="w-full py-2.5 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-left font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-2"
              >
                <Settings className="w-4 h-4" />
                <span>Not available yet</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ─── NEW TICKET MODAL ────────────────────────────────────────────────── */}
      {showNewTicketModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl shadow-2xl w-full max-w-md p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-purple-500/15 flex items-center justify-center text-purple-400">
                  <Ticket className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-[var(--text)]">Create New Ticket</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowNewTicketModal(false)}
                className="p-1 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTicket} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[var(--text)] mb-1">
                  Subject <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Incident response support requested"
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] focus:outline-none focus:border-purple-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-[var(--text)] mb-1">Organization</label>
                  <input
                    type="text"
                    placeholder="e.g. Organization Name"
                    value={newOrg}
                    onChange={(e) => setNewOrg(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] focus:outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[var(--text)] mb-1">Requester</label>
                  <input
                    type="text"
                    placeholder="e.g. John Doe"
                    value={newRequester}
                    onChange={(e) => setNewRequester(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] focus:outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-[var(--text)] mb-1">Priority</label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as any)}
                    className="w-full h-9 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] focus:outline-none focus:border-purple-500"
                  >
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[var(--text)] mb-1">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] focus:outline-none focus:border-purple-500"
                  >
                    <option value="Account & Access">Account & Access</option>
                    <option value="Scan & Threats">Scan & Threats</option>
                    <option value="Billing & Payments">Billing & Payments</option>
                    <option value="Integrations">Integrations</option>
                    <option value="Reports">Reports</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => setShowNewTicketModal(false)}
                  className="px-3.5 py-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] hover:bg-[var(--line)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 hover:brightness-110 text-white font-bold text-xs shadow-sm"
                >
                  Create Ticket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── TICKET DETAIL DRAWER / MODAL ────────────────────────────────────── */}
      {selectedTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl shadow-2xl w-full max-w-lg p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-bold text-purple-400">{selectedTicket.ticketId}</span>
                <span className="text-xs text-[var(--muted)]">• {selectedTicket.category}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="p-1 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <h4 className="text-base font-bold text-[var(--text)]">{selectedTicket.subject}</h4>

              <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                <div>
                  <span className="text-[10px] text-[var(--muted-soft)] block">Organization</span>
                  <span className="font-medium text-[var(--text)]">{selectedTicket.organization}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--muted-soft)] block">Requester</span>
                  <span className="font-medium text-[var(--text)]">{selectedTicket.requester}</span>
                </div>
                {selectedTicket.requesterEmail && (
                  <div className="col-span-2 flex items-center justify-between gap-2 pt-1 border-t border-[var(--line)]">
                    <div>
                      <span className="text-[10px] text-[var(--muted-soft)] block">Requester Email</span>
                      <span className="font-mono text-[var(--text)]">
                        {revealedEmail ?? selectedTicket.requesterEmail}
                      </span>
                    </div>
                    {isSuperAdmin && !revealedEmail && (
                      <button
                        type="button"
                        disabled={revealingEmail}
                        onClick={async () => {
                          setRevealingEmail(true);
                          try {
                            const data = await revealAdminPii('support_ticket', selectedTicket.id);
                            setRevealedEmail(data.requesterEmail || selectedTicket.requesterEmail || '');
                          } catch {
                            setToast('Failed to reveal requester email');
                          } finally {
                            setRevealingEmail(false);
                          }
                        }}
                        className="rounded-lg border border-purple-500/40 bg-purple-500/10 px-2.5 py-1 text-[11px] font-semibold text-purple-400 hover:bg-purple-500/20 disabled:opacity-50"
                      >
                        {revealingEmail ? 'Revealing…' : 'Reveal'}
                      </button>
                    )}
                  </div>
                )}
                <div>
                  <span className="text-[10px] text-[var(--muted-soft)] block">Priority</span>
                  <span className="font-semibold text-rose-400">{selectedTicket.priority}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--muted-soft)] block">Assignee</span>
                  <span className="font-medium text-[var(--text)]">{selectedTicket.assignee}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--muted-soft)] block">Status</span>
                  <span className="font-semibold text-blue-400">{selectedTicket.status}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--muted-soft)] block">SLA Condition</span>
                  <span className="font-semibold text-emerald-400">{selectedTicket.sla}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[var(--line)] text-xs">
              <div className="flex items-center gap-2">
                {selectedTicket.status !== 'Resolved' && (
                  <button
                    type="button"
                    onClick={() => setConfirmTicketAction({ type: 'resolve', ticket: selectedTicket })}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-600/30 font-semibold"
                  >
                    Resolve Ticket
                  </button>
                )}
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => setConfirmTicketAction({ type: 'delete', ticket: selectedTicket })}
                    className="px-3 py-1.5 rounded-lg bg-rose-600/15 text-rose-400 border border-rose-500/30 hover:bg-rose-600/25 font-semibold"
                  >
                    Delete
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedTicket(null);
                  setRevealedEmail(null);
                }}
                className="px-4 py-1.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] hover:bg-[var(--line)] font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmTicketAction && (
        <ConfirmDialog
          open
          title={confirmTicketAction.type === 'delete' ? 'Delete Support Ticket' : 'Resolve Support Ticket'}
          message={
            confirmTicketAction.type === 'delete'
              ? `Permanently delete support ticket ${confirmTicketAction.ticket.ticketId} ("${confirmTicketAction.ticket.subject}")?`
              : `Mark support ticket ${confirmTicketAction.ticket.ticketId} as Resolved?`
          }
          confirmLabel={confirmTicketAction.type === 'delete' ? 'Delete Ticket' : 'Resolve Ticket'}
          danger={confirmTicketAction.type === 'delete'}
          onConfirm={async () => {
            const target = confirmTicketAction;
            setConfirmTicketAction(null);
            if (target.type === 'delete') {
              await handleDeleteTicket(target.ticket);
            } else {
              await handleUpdateTicketStatus(target.ticket, 'Resolved');
            }
          }}
          onCancel={() => setConfirmTicketAction(null)}
        />
      )}

      {/* ─── TOAST NOTIFICATION ──────────────────────────────────────────────── */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl bg-[var(--panel)] border border-purple-500/50 text-[var(--text)] shadow-2xl text-xs flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span className="font-medium">{toast}</span>
        </div>
      )}
    </div>
  );
};

