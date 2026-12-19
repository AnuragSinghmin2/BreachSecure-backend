import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  CheckCircle,
  Clock,
  XCircle,
  ShieldAlert,
  Search,
  SlidersHorizontal,
  Download,
  Plus,
  Eye,
  Edit2,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Calendar,
  Shield,
  FileCheck,
  Headphones,
  ArrowUpRight,
  CheckCircle2,
  X,
  UserPlus,
  Building,
  Mail,
  Award,
  Filter,
} from 'lucide-react';
import { adminClient, revealAdminPii } from '../../api/adminClient';
import { useAuth } from '../../../context/AuthContext';

// ─── Interfaces ───────────────────────────────────────────────────────────────

export type LewUserStatus = 'verified' | 'pending' | 'rejected' | 'suspended';
export type LewPlan = 'LEW Basic' | 'LEW Professional' | 'LEW Enterprise' | 'None';

export interface ILewUser {
  _id: string;
  lewId: string;
  name: string;
  email: string;
  organization: string;
  designation: string;
  department?: string;
  status: LewUserStatus;
  statusDetail?: string;
  subscriptionPlan: LewPlan;
  joinedOn: string;
  lastActive: string;
  avatarText: string;
  avatarBg: string;
  idProofType?: string;
  idProofNumber?: string;
}

// ─── Empty Initial State ─────────────────────────────────────────────────────

const EMPTY_LEW_SUMMARY = {
  totalUsers: 0,
  verifiedUsers: 0,
  pendingUsers: 0,
  rejectedUsers: 0,
  suspendedUsers: 0,
};

export const LewUsersPage: React.FC = () => {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const navigate = useNavigate();
  const [users, setUsers] = useState<ILewUser[]>([]);
  const [summaryCounts, setSummaryCounts] = useState(EMPTY_LEW_SUMMARY);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'all' | 'verified' | 'pending' | 'rejected' | 'suspended'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [planFilter, setPlanFilter] = useState<string>('all');
  const [orgFilter, setOrgFilter] = useState<string>('all');
  const [designationFilter, setDesignationFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<string>('10');
  const [toast, setToast] = useState<string | null>(null);

  // Modals state
  const [selectedUser, setSelectedUser] = useState<ILewUser | null>(null);
  const [revealedLewPii, setRevealedLewPii] = useState<{ email?: string; idProofNumber?: string } | null>(null);
  const [revealingLewPii, setRevealingLewPii] = useState<boolean>(false);
  const [addModalOpen, setAddModalOpen] = useState<boolean>(false);
  const [newName, setNewName] = useState<string>('');
  const [newEmail, setNewEmail] = useState<string>('');
  const [newOrg, setNewOrg] = useState<string>('Delhi Police Cyber Cell');
  const [newDesignation, setNewDesignation] = useState<string>('Cyber Analyst');
  const [newPlan, setNewPlan] = useState<LewPlan>('LEW Professional');
  const [newStatus, setNewStatus] = useState<LewUserStatus>('verified');
  const [creating, setCreating] = useState<boolean>(false);

  // Auto-dismiss toast
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  // Fetch users from backend
  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      const params: Record<string, string> = {
        limit: pageSize,
        page: String(currentPage),
      };
      if (searchQuery.trim()) params.q = searchQuery.trim();
      if (statusFilter !== 'all') params.status = statusFilter;
      if (activeTab !== 'all') params.tab = activeTab;
      if (planFilter !== 'all') params.plan = planFilter;
      if (orgFilter !== 'all') params.organization = orgFilter;
      if (designationFilter !== 'all') params.designation = designationFilter;

      const [listRes, summaryRes] = await Promise.all([
        adminClient.get('/osint/users', { params }),
        adminClient.get('/osint/users/summary'),
      ]);
      setUsers(Array.isArray(listRes.data?.data) ? listRes.data.data : []);
      if (summaryRes.data?.data) setSummaryCounts(summaryRes.data.data);
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to load LEW users');
    } finally {
      setLoading(false);
    }
  }, [activeTab, searchQuery, statusFilter, planFilter, orgFilter, designationFilter, currentPage, pageSize]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Client filtering fallback
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      // Tab filter
      if (activeTab !== 'all' && u.status !== activeTab) return false;

      // Status dropdown
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;

      // Plan dropdown
      if (planFilter !== 'all' && u.subscriptionPlan !== planFilter) return false;

      // Organization filter
      if (orgFilter !== 'all' && !u.organization.toLowerCase().includes(orgFilter.toLowerCase())) {
        return false;
      }

      // Designation filter
      if (
        designationFilter !== 'all' &&
        !u.designation.toLowerCase().includes(designationFilter.toLowerCase())
      ) {
        return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const mName = u.name.toLowerCase().includes(q);
        const mEmail = u.email.toLowerCase().includes(q);
        const mOrg = u.organization.toLowerCase().includes(q);
        const mId = u.lewId.toLowerCase().includes(q);
        if (!mName && !mEmail && !mOrg && !mId) return false;
      }

      return true;
    });
  }, [users, activeTab, statusFilter, planFilter, orgFilter, designationFilter, searchQuery]);

  // Create User
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim()) {
      setToast('Name and email are required.');
      return;
    }

    try {
      setCreating(true);
      await adminClient.post('/osint/users', {
        name: newName.trim(),
        email: newEmail.trim(),
        organization: newOrg,
        designation: newDesignation,
        subscriptionPlan: newPlan,
        status: newStatus,
      });

      setToast(`LEW User ${newName.trim()} created successfully.`);
      setAddModalOpen(false);
      setNewName('');
      setNewEmail('');
      fetchUsers();
    } catch (err: any) {
      setToast(err.response?.data?.error?.message || 'Failed to create user');
    } finally {
      setCreating(false);
    }
  };

  // Helper for Status Badge
  const renderStatusBadge = (status: LewUserStatus) => {
    switch (status) {
      case 'verified':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
            LEW Verified
          </span>
        );
      case 'pending':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-500 border border-amber-500/30">
            Pending
          </span>
        );
      case 'rejected':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-500/15 text-rose-500 border border-rose-500/30">
            Rejected
          </span>
        );
      case 'suspended':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-500/15 text-slate-400 border border-slate-500/30">
            Suspended
          </span>
        );
      default:
        return null;
    }
  };

  // Helper for Status Detail
  const renderStatusDetail = (status: LewUserStatus, detail?: string) => {
    if (status === 'verified') {
      return (
        <div className="flex items-center gap-1.5 text-xs text-emerald-500">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          <span className="font-semibold">Verified</span>
          <span className="text-[10px] text-[var(--muted)] font-mono">• Active</span>
        </div>
      );
    }
    if (status === 'pending') {
      return (
        <div className="flex items-center gap-1.5 text-xs text-amber-500">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
          <span className="font-semibold">Pending</span>
          <span className="text-[10px] text-[var(--muted)] font-mono">• Under Review</span>
        </div>
      );
    }
    if (status === 'rejected') {
      return (
        <div className="flex items-center gap-1.5 text-xs text-rose-500">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
          <span className="font-semibold">Rejected</span>
          <span className="text-[10px] text-[var(--muted)] font-mono">• Invalid Documents</span>
        </div>
      );
    }
    return (
      <div className="flex items-center gap-1.5 text-xs text-rose-400">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
        <span className="font-semibold">Suspended</span>
        <span className="text-[10px] text-[var(--muted)] font-mono">• Policy Violation</span>
      </div>
    );
  };

  // Helper for Plan Color
  const renderPlanBadge = (plan: LewPlan) => {
    if (plan === 'LEW Professional') {
      return <span className="text-purple-600 dark:text-purple-400 font-bold text-xs">LEW Professional</span>;
    }
    if (plan === 'LEW Enterprise') {
      return <span className="text-amber-500 font-bold text-xs">LEW Enterprise</span>;
    }
    if (plan === 'LEW Basic') {
      return <span className="text-blue-500 font-bold text-xs">LEW Basic</span>;
    }
    return <span className="text-[var(--muted)] font-mono text-xs">-</span>;
  };

  // KPI Array
  const kpis = [
    {
      title: 'Total LEW Users',
      value: summaryCounts.totalUsers.toLocaleString('en-US'),
      change: 'Database count',
      changePositive: true,
      icon: Users,
      glow: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20',
    },
    {
      title: 'Verified Users',
      value: summaryCounts.verifiedUsers.toLocaleString('en-US'),
      change: 'Active LEW access',
      changePositive: true,
      icon: CheckCircle,
      glow: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
    },
    {
      title: 'Pending Verification',
      value: summaryCounts.pendingUsers.toLocaleString('en-US'),
      change: 'Awaiting review',
      changePositive: true,
      icon: Clock,
      glow: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
    },
    {
      title: 'Rejected Users',
      value: summaryCounts.rejectedUsers.toLocaleString('en-US'),
      change: 'Declined',
      changePositive: false,
      icon: XCircle,
      glow: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20',
    },
    {
      title: 'Suspended Users',
      value: summaryCounts.suspendedUsers.toLocaleString('en-US'),
      change: 'Restricted',
      changePositive: false,
      icon: ShieldAlert,
      glow: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20',
    },
  ];

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto pb-12 font-sans transition-colors duration-200">
      {/* ─── 1. HEADER ROW ──────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-[var(--text)] tracking-tight">
            User Management (LEW Users)
          </h2>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Manage all verified LEW users, their access, roles, and subscriptions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled
            title="Not available yet"
            className="h-8 px-3 rounded-lg bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--muted-soft)] opacity-50 cursor-not-allowed font-semibold inline-flex items-center gap-1.5 shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Not available yet</span>
          </button>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="h-8 px-3.5 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-bold text-xs inline-flex items-center gap-1.5 hover:brightness-110 shadow-sm transition-all"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add LEW User</span>
          </button>
        </div>
      </div>

      {/* ─── 2. TOP ROW: 5 KPI CARDS ────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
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
              <span className="text-[var(--muted-soft)]">vs last month</span>
            </div>
          </div>
        ))}
      </div>

      {/* ─── 3. LEW USERS TABLE (FULL WIDTH SINGLE ROW) ────────────────────── */}
      <div className="w-full bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3.5">
        {/* Tabs */}
        <div className="flex items-center justify-between border-b border-[var(--line)] pb-2 overflow-x-auto">
          <div className="flex items-center gap-4">
            {[
              { key: 'all', label: `All Users (${summaryCounts.totalUsers})` },
              { key: 'verified', label: `Verified (${summaryCounts.verifiedUsers})` },
              { key: 'pending', label: `Pending (${summaryCounts.pendingUsers})` },
              { key: 'rejected', label: `Rejected (${summaryCounts.rejectedUsers})` },
              { key: 'suspended', label: `Suspended (${summaryCounts.suspendedUsers})` },
            ].map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.key as any);
                    setCurrentPage(1);
                  }}
                  className={`text-xs font-semibold pb-1.5 transition-colors relative whitespace-nowrap ${isActive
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

          {/* Quick Top Search & Status inside Tab row */}
          <div className="hidden sm:flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-soft)]" />
              <input
                type="text"
                placeholder="Search users..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="h-7 w-48 pl-7 pr-2.5 rounded bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] focus:outline-none focus:border-purple-400"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="h-7 rounded bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2 focus:outline-none"
            >
              <option value="all">All Status</option>
              <option value="verified">Verified</option>
              <option value="pending">Pending</option>
              <option value="rejected">Rejected</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        </div>

        {/* Table Container */}
        <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--panel-soft)] text-[var(--muted)] font-mono text-[10px] uppercase tracking-wider border-b border-[var(--line)]">
              <tr>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">User</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Email</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Organization</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Designation</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Status</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Subscription Plan</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Joined On</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Last Active</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-[var(--muted)] text-xs">
                    No LEW users found matching your active filters.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((item) => (
                  <tr
                    key={item._id}
                    onClick={() => setSelectedUser(item)}
                    className="hover:bg-[var(--panel-soft)]/60 cursor-pointer transition-colors"
                  >
                    {/* User Info (Single Row Layout at 100% zoom) */}
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-7 h-7 rounded-lg ${item.avatarBg} flex items-center justify-center font-bold text-xs shrink-0 font-mono`}
                        >
                          {item.avatarText}
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-xs text-[var(--text)] hover:text-purple-600 dark:hover:text-purple-400">
                            {item.name}
                          </span>
                          {renderStatusBadge(item.status)}
                          <span className="text-[10px] text-[var(--muted)] font-mono">({item.lewId})</span>
                        </div>
                      </div>
                    </td>

                    {/* Email */}
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-[var(--text)]">
                      {item.email}
                    </td>

                    {/* Organization */}
                    <td className="py-2.5 px-3 whitespace-nowrap text-xs text-[var(--text)] font-medium">
                      {item.organization}
                    </td>

                    {/* Designation */}
                    <td className="py-2.5 px-3 whitespace-nowrap text-xs text-[var(--muted)]">
                      {item.designation}
                    </td>

                    {/* Status */}
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {renderStatusDetail(item.status, item.statusDetail)}
                    </td>

                    {/* Subscription Plan */}
                    <td className="py-2.5 px-3 whitespace-nowrap font-semibold">
                      {renderPlanBadge(item.subscriptionPlan)}
                    </td>

                    {/* Joined On */}
                    <td className="py-2.5 px-3 whitespace-nowrap text-[11px] font-mono text-[var(--muted)]">
                      {item.joinedOn}
                    </td>

                    {/* Last Active */}
                    <td className="py-2.5 px-3 whitespace-nowrap text-[11px] font-mono">
                      {item.lastActive !== '-' ? (
                        <div className="flex items-center gap-1 text-[var(--muted)]">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          <span>{item.lastActive}</span>
                        </div>
                      ) : (
                        <span className="text-[var(--muted)]">-</span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-2.5 px-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          title="View Details"
                          onClick={() => {
                            setRevealedLewPii(null);
                            setSelectedUser(item);
                          }}
                          className="p-1 rounded bg-[var(--panel-soft)] hover:bg-purple-500/10 text-purple-600 dark:text-purple-300 border border-[var(--line)] transition-all"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </div>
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
            Showing <span className="font-semibold text-[var(--text)]">{filteredUsers.length > 0 ? 1 : 0}</span> to{' '}
            <span className="font-semibold text-[var(--text)]">{filteredUsers.length}</span> of{' '}
            <span className="font-semibold text-[var(--text)]">{summaryCounts.totalUsers}</span> users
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
            <span className="text-[var(--muted-soft)]">…</span>
            <button
              type="button"
              className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center text-xs font-mono"
            >
              125
            </button>

            <button
              type="button"
              className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              onClick={() => setCurrentPage(currentPage + 1)}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <span className="text-[11px] ml-2 text-[var(--muted)]">Rows per page:</span>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(e.target.value)}
              className="h-7 rounded bg-[var(--panel-soft)] border border-[var(--line)] text-[11px] text-[var(--text)] px-2 ml-1 focus:outline-none"
            >
              <option value="10">10</option>
              <option value="25">25</option>
              <option value="50">50</option>
            </select>
          </div>
        </div>
      </div>

      {/* ─── 4. FILTERS ROW (NEW ROW UNDERNEATH TABLE) ───────────────────────── */}
      <div className="w-full bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3">
        <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-purple-600 dark:text-purple-400" />
            <h4 className="text-xs sm:text-sm font-bold text-[var(--text)] tracking-wide">
              Advanced Filters
            </h4>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
                setPlanFilter('all');
                setOrgFilter('all');
                setDesignationFilter('all');
                setActiveTab('all');
                setCurrentPage(1);
                setToast('Filters reset to default');
              }}
              className="text-xs font-bold text-purple-600 dark:text-purple-400 hover:underline"
            >
              Clear All
            </button>
            <button
              type="button"
              onClick={() => {
                fetchUsers();
                setToast('Filters applied to LEW user roster');
              }}
              className="h-7 px-3 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 hover:brightness-110 text-white font-bold text-xs shadow-sm transition-all flex items-center gap-1.5"
            >
              <Filter className="w-3 h-3" />
              <span>Apply Filters</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs pt-1">
          {/* 1. Search Filter */}
          <div>
            <label className="block text-[var(--muted)] font-medium mb-1">Search</label>
            <div className="relative">
              <input
                type="text"
                placeholder="Search by name, email, or ID..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full h-8 pl-3 pr-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400"
              />
              <Search className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-soft)] pointer-events-none" />
            </div>
          </div>

          {/* 2. Status Filter */}
          <div>
            <label className="block text-[var(--muted)] font-medium mb-1">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Status</option>
              <option value="verified">Verified</option>
              <option value="pending">Pending</option>
              <option value="rejected">Rejected</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>

          {/* 3. Subscription Plan Filter */}
          <div>
            <label className="block text-[var(--muted)] font-medium mb-1">Subscription Plan</label>
            <select
              value={planFilter}
              onChange={(e) => {
                setPlanFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Plans</option>
              <option value="LEW Professional">LEW Professional</option>
              <option value="LEW Enterprise">LEW Enterprise</option>
              <option value="LEW Basic">LEW Basic</option>
            </select>
          </div>

          {/* 4. Organization Filter */}
          <div>
            <label className="block text-[var(--muted)] font-medium mb-1">Organization</label>
            <select
              value={orgFilter}
              onChange={(e) => {
                setOrgFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Organizations</option>
              <option value="Delhi Police Cyber Cell">Delhi Police Cyber Cell</option>
              <option value="CERT-In">CERT-In</option>
              <option value="Ministry of Home Affairs">Ministry of Home Affairs</option>
              <option value="Gujarat Police Cyber Cell">Gujarat Police Cyber Cell</option>
              <option value="State CERT Team">State CERT Team</option>
              <option value="Uttar Pradesh Police">Uttar Pradesh Police</option>
              <option value="Maharashtra Cyber">Maharashtra Cyber</option>
              <option value="Rajasthan Police">Rajasthan Police</option>
            </select>
          </div>

          {/* 5. Designation Filter */}
          <div>
            <label className="block text-[var(--muted)] font-medium mb-1">Designation</label>
            <select
              value={designationFilter}
              onChange={(e) => {
                setDesignationFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Designations</option>
              <option value="Cyber Analyst">Cyber Analyst</option>
              <option value="Security Analyst">Security Analyst</option>
              <option value="Investigator">Investigator</option>
              <option value="Cyber Expert">Cyber Expert</option>
              <option value="Threat Analyst">Threat Analyst</option>
              <option value="Sub Inspector">Sub Inspector</option>
            </select>
          </div>

          {/* 6. Joined On Filter */}
          <div>
            <label className="block text-[var(--muted)] font-medium mb-1">Joined On</label>
            <div className="relative">
              <input
                type="text"
                disabled
                title="Not available yet"
                placeholder="Not available yet"
                className="w-full h-8 pl-3 pr-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--muted-soft)] opacity-50 cursor-not-allowed focus:outline-none"
              />
              <Calendar className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-soft)] pointer-events-none" />
            </div>
          </div>
        </div>
      </div>

      {/* ─── 5. BOTTOM ROW: 3 INFORMATION CARDS ─────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Card 1: LEW User Guidelines */}
        <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
          <div>
            <div className="w-7 h-7 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 flex items-center justify-center mb-2">
              <Shield className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">LEW User Guidelines</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
              All LEW users must be verified before accessing OSINT tools and intelligence features.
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

        {/* Card 2: Verification Required */}
        <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
          <div>
            <div className="w-7 h-7 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 flex items-center justify-center mb-2">
              <FileCheck className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">Verification Required</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
              Users with pending status cannot access OSINT features until verification is approved.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/admin/osint')}
            className="text-[11px] font-bold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 mt-3"
          >
            <span>Review Pending Requests</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>

        {/* Card 3: Need Help? */}
        <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 flex flex-col justify-between shadow-sm dark:shadow-md transition-all">
          <div>
            <div className="w-7 h-7 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 flex items-center justify-center mb-2">
              <Headphones className="w-3.5 h-3.5" />
            </div>
            <h4 className="font-bold text-xs text-[var(--text)]">Need Help?</h4>
            <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
              If you face any issues managing users, contact our support team.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/admin/support')}
            className="text-[11px] font-bold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 mt-3"
          >
            <span>Contact Support</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* ─── MODAL: ADD LEW USER ─────────────────────────────────────────────── */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-lg w-full space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div>
                <h3 className="font-bold text-base text-[var(--text)]">Add LEW User</h3>
                <p className="text-xs text-[var(--muted)]">Enroll a verified law enforcement officer or agency analyst</p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="w-7 h-7 rounded-lg bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--muted)] font-medium mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Vikramaditya Singh"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="w-full h-8 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-[var(--muted)] font-medium mb-1">Official Gov Email *</label>
                  <input
                    type="email"
                    required
                    placeholder="e.g. officer@gov.in"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="w-full h-8 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] focus:outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--muted)] font-medium mb-1">Organization *</label>
                  <select
                    value={newOrg}
                    onChange={(e) => setNewOrg(e.target.value)}
                    className="w-full h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] focus:outline-none focus:border-purple-500"
                  >
                    <option value="Delhi Police Cyber Cell">Delhi Police Cyber Cell</option>
                    <option value="CERT-In">CERT-In</option>
                    <option value="Ministry of Home Affairs">Ministry of Home Affairs</option>
                    <option value="Gujarat Police Cyber Cell">Gujarat Police Cyber Cell</option>
                    <option value="State CERT Team">State CERT Team</option>
                    <option value="Uttar Pradesh Police">Uttar Pradesh Police</option>
                    <option value="Maharashtra Cyber">Maharashtra Cyber</option>
                    <option value="Rajasthan Police">Rajasthan Police</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--muted)] font-medium mb-1">Designation</label>
                  <input
                    type="text"
                    value={newDesignation}
                    onChange={(e) => setNewDesignation(e.target.value)}
                    className="w-full h-8 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] focus:outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--muted)] font-medium mb-1">Subscription Plan</label>
                  <select
                    value={newPlan}
                    onChange={(e) => setNewPlan(e.target.value as LewPlan)}
                    className="w-full h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] focus:outline-none focus:border-purple-500"
                  >
                    <option value="LEW Professional">LEW Professional</option>
                    <option value="LEW Enterprise">LEW Enterprise</option>
                    <option value="LEW Basic">LEW Basic</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--muted)] font-medium mb-1">Initial Status</label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as LewUserStatus)}
                    className="w-full h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] focus:outline-none focus:border-purple-500"
                  >
                    <option value="verified">Verified (Active)</option>
                    <option value="pending">Pending Verification</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[var(--line)] pt-3.5">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-bold hover:brightness-110 shadow-sm disabled:opacity-50"
                >
                  {creating ? 'Creating...' : 'Enroll LEW User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: USER DETAILS VIEW ────────────────────────────────────────── */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-lg w-full space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-9 h-9 rounded-xl ${selectedUser.avatarBg} flex items-center justify-center font-bold text-sm shrink-0 font-mono`}
                >
                  {selectedUser.avatarText}
                </div>
                <div>
                  <h3 className="font-bold text-base text-[var(--text)] leading-tight">
                    {selectedUser.name}
                  </h3>
                  <div className="flex items-center gap-2 mt-0.5">
                    {renderStatusBadge(selectedUser.status)}
                    <span className="text-[10px] text-[var(--muted)] font-mono">{selectedUser.lewId}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedUser(null);
                  setRevealedLewPii(null);
                }}
                className="w-7 h-7 rounded-lg bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] text-[var(--muted)] block uppercase font-mono">Official Email</span>
                    <p className="font-semibold text-[var(--text)] mt-1 font-mono text-xs truncate">
                      {revealedLewPii?.email ?? selectedUser.email}
                    </p>
                  </div>
                  {isSuperAdmin && !revealedLewPii && (
                    <button
                      type="button"
                      disabled={revealingLewPii}
                      onClick={async () => {
                        setRevealingLewPii(true);
                        try {
                          const data = await revealAdminPii('lew_user', selectedUser._id);
                          setRevealedLewPii(data);
                        } catch {
                          setToast('Failed to reveal sensitive details.');
                        } finally {
                          setRevealingLewPii(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-500/10 px-2 py-1 text-[11px] font-semibold text-purple-400 hover:bg-purple-500/20 disabled:opacity-50 shrink-0"
                    >
                      <Eye className="w-3 h-3" />
                      {revealingLewPii ? '…' : 'Reveal'}
                    </button>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] text-[var(--muted)] block uppercase font-mono">Organization</span>
                  <p className="font-semibold text-[var(--text)] mt-1 text-xs truncate">
                    {selectedUser.organization}
                  </p>
                </div>
              </div>

              {(selectedUser.idProofNumber || revealedLewPii?.idProofNumber) && (
                <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] text-[var(--muted)] block uppercase font-mono">ID Proof Number</span>
                  <p className="font-semibold text-[var(--text)] mt-1 font-mono text-xs">
                    {revealedLewPii?.idProofNumber ?? selectedUser.idProofNumber}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] text-[var(--muted)] block uppercase font-mono">Designation</span>
                  <p className="font-semibold text-[var(--text)] mt-1 text-xs truncate">
                    {selectedUser.designation}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] text-[var(--muted)] block uppercase font-mono">Subscription Plan</span>
                  <p className="font-semibold text-[var(--text)] mt-1 text-xs">
                    {renderPlanBadge(selectedUser.subscriptionPlan)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] text-[var(--muted)] block uppercase font-mono">Joined On</span>
                  <p className="font-semibold text-[var(--text)] mt-1 font-mono text-xs">{selectedUser.joinedOn}</p>
                </div>

                <div className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)]">
                  <span className="text-[10px] text-[var(--muted)] block uppercase font-mono">Last Active</span>
                  <p className="font-semibold text-[var(--text)] mt-1 font-mono text-xs">{selectedUser.lastActive}</p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[var(--line)] pt-3 text-xs">
              <span className="text-[11px] text-[var(--muted)]">Status: {selectedUser.statusDetail || 'Active'}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled
                  title="Not available yet"
                  className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted-soft)] opacity-50 cursor-not-allowed font-semibold"
                >
                  Not available yet
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedUser(null);
                    setRevealedLewPii(null);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[var(--line)] text-[var(--text)] font-semibold"
                >
                  Close
                </button>
              </div>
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

