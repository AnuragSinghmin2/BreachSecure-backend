import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  UserCheck,
  UserX,
  ShieldAlert,
  Shield,
  Crown,
  Mail,
  Download,
  Plus,
  RefreshCw,
  Eye,
} from 'lucide-react';
import { PageHeader } from '../../layout/PageHeader';
import {
  KpiCard,
  Tabs,
  DataTable,
  DonutChart,
  StatusBadge,
  RowActionsMenu,
  ConfirmDialog,
  Modal,
  QuickActionsCard,
} from '../../components';
import type { DataTableColumn, RowAction, DonutSlice, TabItem, QuickAction } from '../../components';
import { adminClient, fetchAdminList, revealAdminPii } from '../../api/adminClient';
import { useAuth } from '../../../context/AuthContext';

// ─── Types ───────────────────────────────────────────────────────────────────

interface AdminUserRow {
  _id: string;
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  emailVerified: boolean;
  lastLoginAt?: string;
  createdAt: string;
}

interface TeamRow {
  _id: string;
  id: string;
  name: string;
  description: string;
  members: string[];
  status: string;
  createdAt: string;
}

interface InvitationRow {
  _id: string;
  id: string;
  email: string;
  role: string;
  status: string;
  expiresAt: string;
  createdAt: string;
}

interface UsersSummary {
  totalUsers: number;
  activeUsers: number;
  totalTeams: number;
  adminCount: number;
  invitationsPending: number;
  deactivatedUsers: number;
  roleDistribution: Record<string, number>;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const ROLE_COLORS: Record<string, string> = {
  super_admin: '#f59e0b',
  admin: '#9d6bff',
  user: '#38bdf8',
};

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  user: 'User',
};

function roleToSlices(dist: Record<string, number>): DonutSlice[] {
  return Object.entries(dist).map(([key, value]) => ({
    name: ROLE_LABELS[key] || key,
    value,
    color: ROLE_COLORS[key] || '#94a3b8',
  }));
}

// ─── Page ────────────────────────────────────────────────────────────────────

export const UsersPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isSuperAdmin = user?.role === 'super_admin';
  const [tab, setTab] = useState('users');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Summary
  const [summary, setSummary] = useState<UsersSummary | null>(null);

  // Users tab state
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [usersMeta, setUsersMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [usersQ, setUsersQ] = useState('');
  const [usersRole, setUsersRole] = useState('');
  const [usersStatus, setUsersStatus] = useState('');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [userSort, setUserSort] = useState('createdAt');
  const [userSortDir, setUserSortDir] = useState<'asc' | 'desc'>('desc');

  // Teams tab state
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [teamsMeta, setTeamsMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });

  // Invitations tab state
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [invitationsMeta, setInvitationsMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });

  // Modals
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('user');
  const [inviteTeam, setInviteTeam] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [detailUser, setDetailUser] = useState<AdminUserRow | null>(null);
  const [revealedEmail, setRevealedEmail] = useState<string | null>(null);
  const [revealingEmail, setRevealingEmail] = useState(false);

  // Confirm dialog
  const [confirm, setConfirm] = useState<{ title: string; message: string; danger?: boolean; onConfirm: () => void } | null>(null);

  // Toast
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  // ── Fetch ──────────────────────────────────────────────────────────────────

  const fetchSummary = useCallback(async () => {
    try {
      const { data } = await adminClient.get<{ data: UsersSummary }>('/users/summary');
      setSummary(data.data);
    } catch {
      // silent
    }
  }, []);

  const fetchUsers = useCallback(async (page = 1) => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string | number> = { page, limit: 20 };
      if (usersQ) params.q = usersQ;
      if (usersRole) params.role = usersRole;
      if (usersStatus) params.status = usersStatus;
      params.sort = `${userSort}:${userSortDir}`;
      const result = await fetchAdminList<AdminUserRow>('/users', params);
      setUsers(result.data);
      setUsersMeta(result.meta);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, [usersQ, usersRole, usersStatus, userSort, userSortDir]);

  const fetchTeams = useCallback(async (page = 1) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAdminList<TeamRow>('/teams', { page, limit: 20 });
      setTeams(result.data);
      setTeamsMeta(result.meta);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load teams.');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchInvitations = useCallback(async (page = 1) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAdminList<InvitationRow>('/invitations', { page, limit: 20 });
      setInvitations(result.data);
      setInvitationsMeta(result.meta);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load invitations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  useEffect(() => {
    if (tab === 'users') fetchUsers();
    else if (tab === 'teams') fetchTeams();
    else if (tab === 'invitations') fetchInvitations();
  }, [tab, fetchUsers, fetchTeams, fetchInvitations]);

  // ── Actions ────────────────────────────────────────────────────────────────

  const handlePatchUser = async (id: string, body: Record<string, string>) => {
    await adminClient.patch(`/users/${id}`, body);
    fetchUsers(usersMeta.page);
    fetchSummary();
  };

  const handleUserAction = (action: string, row: AdminUserRow) => {
    switch (action) {
      case 'suspend':
        setConfirm({
          title: 'Suspend User',
          message: `Are you sure you want to suspend ${row.name}?`,
          danger: true,
          onConfirm: async () => {
            await handlePatchUser(row.id || row._id, { status: 'suspended' });
            setToast(`${row.name} has been suspended.`);
            setConfirm(null);
          },
        });
        break;
      case 'activate':
        setConfirm({
          title: 'Activate User',
          message: `Activate ${row.name}?`,
          danger: false,
          onConfirm: async () => {
            await handlePatchUser(row.id || row._id, { status: 'active' });
            setToast(`${row.name} is now active.`);
            setConfirm(null);
          },
        });
        break;
      case 'make_admin':
        setConfirm({
          title: 'Make Admin',
          message: `Grant admin role to ${row.name}?`,
          danger: false,
          onConfirm: async () => {
            await handlePatchUser(row.id || row._id, { role: 'admin' });
            setToast(`${row.name} is now an admin.`);
            setConfirm(null);
          },
        });
        break;
      case 'remove_admin':
        setConfirm({
          title: 'Remove Admin',
          message: `Remove admin role from ${row.name}?`,
          danger: false,
          onConfirm: async () => {
            await handlePatchUser(row.id || row._id, { role: 'user' });
            setToast(`Admin role removed from ${row.name}.`);
            setConfirm(null);
          },
        });
        break;
      default:
        break;
    }
  };

  const handleBulkSuspend = () => {
    if (!selectedUserIds.length) return;
    setConfirm({
      title: 'Bulk Suspend',
      message: `Suspend ${selectedUserIds.length} selected user(s)?`,
      danger: true,
      onConfirm: async () => {
        await Promise.allSettled(selectedUserIds.map((id) => adminClient.patch(`/users/${id}`, { status: 'suspended' })));
        setSelectedUserIds([]);
        fetchUsers(usersMeta.page);
        fetchSummary();
        setToast(`${selectedUserIds.length} user(s) suspended.`);
        setConfirm(null);
      },
    });
  };

  const handleInvite = async () => {
    if (!inviteEmail.trim()) {
      setInviteError('Email is required.');
      return;
    }
    setInviteLoading(true);
    setInviteError('');
    try {
      await adminClient.post('/invitations', {
        email: inviteEmail.trim(),
        role: inviteRole,
        teamId: inviteTeam || undefined,
      });
      setInviteOpen(false);
      setInviteEmail('');
      setInviteRole('user');
      setInviteTeam('');
      setToast(`Invitation sent to ${inviteEmail.trim()}`);
      fetchInvitations();
      fetchSummary();
    } catch (err: unknown) {
      setInviteError(err instanceof Error ? err.message : 'Failed to send invitation.');
    } finally {
      setInviteLoading(false);
    }
  };

  const handleResendInvite = (id: string, email: string) => {
    setConfirm({
      title: 'Resend Invitation',
      message: `Regenerate the token and extend expiry for the invitation to ${email}?`,
      danger: false,
      onConfirm: async () => {
        await adminClient.post(`/invitations/${id}/resend`);
        setToast('Invitation resent.');
        fetchInvitations(invitationsMeta.page);
        setConfirm(null);
      },
    });
  };

  const handleRevokeInvite = (id: string, email: string) => {
    setConfirm({
      title: 'Revoke Invitation',
      message: `Revoke the pending invitation to ${email}?`,
      danger: true,
      onConfirm: async () => {
        await adminClient.post(`/invitations/${id}/revoke`);
        setToast('Invitation revoked.');
        fetchInvitations(invitationsMeta.page);
        fetchSummary();
        setConfirm(null);
      },
    });
  };

  // ── User table columns ────────────────────────────────────────────────────

  const userActions = useCallback((row: AdminUserRow): RowAction[] => {
    const actions: RowAction[] = [
      {
        id: 'view',
        label: 'View Details',
        onSelect: () => {
          setRevealedEmail(null);
          setDetailUser(row);
        },
      },
    ];
    if (!isSuperAdmin) return actions;
    if (row.status === 'active') {
      actions.push({ id: 'suspend', label: 'Suspend', danger: true, onSelect: () => handleUserAction('suspend', row) });
    } else {
      actions.push({ id: 'activate', label: 'Activate', onSelect: () => handleUserAction('activate', row) });
    }
    if (row.role !== 'admin' && row.role !== 'super_admin') {
      actions.push({ id: 'make_admin', label: 'Make Admin', onSelect: () => handleUserAction('make_admin', row) });
    } else if (row.role === 'admin') {
      actions.push({ id: 'remove_admin', label: 'Remove Admin', onSelect: () => handleUserAction('remove_admin', row) });
    }
    return actions;
  }, [isSuperAdmin]);

  const userColumns: DataTableColumn<AdminUserRow>[] = useMemo(() => [
    {
      id: 'user',
      header: 'User',
      sortable: true,
      sticky: true,
      render: (row) => (
        <div className="flex items-center gap-3 min-w-0">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[var(--primary)] to-[var(--primary-2)] text-xs font-bold shrink-0">
            {row.name?.charAt(0)?.toUpperCase() || '?'}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{row.name}</p>
            <p className="text-xs text-[var(--muted)] truncate">{row.email}</p>
          </div>
        </div>
      ),
    },
    {
      id: 'role',
      header: 'Role',
      sortable: true,
      render: (row) => (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: ROLE_COLORS[row.role] || 'var(--muted)' }}>
          {row.role === 'super_admin' ? <Crown className="h-3 w-3" /> : row.role === 'admin' ? <ShieldAlert className="h-3 w-3" /> : null}
          {ROLE_LABELS[row.role] || row.role}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      sortable: true,
      render: (row) => (
        <StatusBadge variant={row.status === 'active' ? 'success' : row.status === 'suspended' ? 'danger' : 'warning'}>
          {row.status}
        </StatusBadge>
      ),
    },
    {
      id: 'emailVerified',
      header: 'Verified',
      render: (row) => (
        row.emailVerified
          ? <UserCheck className="h-4 w-4 text-[var(--success)]" />
          : <span className="text-[10px] font-bold uppercase text-[var(--warning)]">Pending</span>
      ),
    },
    {
      id: 'lastLogin',
      header: 'Last Active',
      sortable: true,
      render: (row) => (
        <span className="text-xs text-[var(--muted)]">
          {row.lastLoginAt ? new Date(row.lastLoginAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
        </span>
      ),
    },
    {
      id: 'actions',
      header: '',
      render: (row) => <RowActionsMenu actions={userActions(row)} />,
    },
  ], [userActions]);

  // ── Teams columns ──────────────────────────────────────────────────────────

  const teamColumns: DataTableColumn<TeamRow>[] = useMemo(() => [
    {
      id: 'name',
      header: 'Team',
      sortable: true,
      render: (row) => (
        <div>
          <p className="text-sm font-semibold">{row.name}</p>
          {row.description ? <p className="text-xs text-[var(--muted)] truncate max-w-[200px]">{row.description}</p> : null}
        </div>
      ),
    },
    {
      id: 'members',
      header: 'Members',
      render: (row) => <span className="text-xs font-semibold">{row.members?.length || 0}</span>,
    },
    {
      id: 'status',
      header: 'Status',
      render: (row) => (
        <StatusBadge variant={row.status === 'active' ? 'success' : 'neutral'}>
          {row.status}
        </StatusBadge>
      ),
    },
    {
      id: 'createdAt',
      header: 'Created',
      render: (row) => <span className="text-xs text-[var(--muted)]">{new Date(row.createdAt).toLocaleDateString()}</span>,
    },
  ], []);

  // ── Invitations columns ────────────────────────────────────────────────────

  const invitationColumns: DataTableColumn<InvitationRow>[] = useMemo(() => [
    {
      id: 'email',
      header: 'Email',
      render: (row) => <span className="text-sm font-medium">{row.email}</span>,
    },
    {
      id: 'role',
      header: 'Role',
      render: (row) => (
        <span className="text-xs font-semibold" style={{ color: ROLE_COLORS[row.role] || 'var(--muted)' }}>
          {ROLE_LABELS[row.role] || row.role}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      render: (row) => {
        const v = row.status === 'pending' ? 'warning' : row.status === 'accepted' ? 'success' : row.status === 'revoked' ? 'danger' : 'neutral';
        return (
          <StatusBadge variant={v as 'success' | 'danger' | 'warning' | 'neutral'}>
            {row.status}
          </StatusBadge>
        );
      },
    },
    {
      id: 'expires',
      header: 'Expires',
      render: (row) => <span className="text-xs text-[var(--muted)]">{new Date(row.expiresAt).toLocaleDateString()}</span>,
    },
    {
      id: 'actions',
      header: '',
      render: (row) =>
        row.status === 'pending' ? (
          <RowActionsMenu
            actions={[
              { id: 'resend', label: 'Resend', onSelect: () => handleResendInvite(row.id || row._id, row.email) },
              { id: 'revoke', label: 'Revoke', danger: true, onSelect: () => handleRevokeInvite(row.id || row._id, row.email) },
            ]}
          />
        ) : null,
    },
  ], []);

  // ── Tabs ───────────────────────────────────────────────────────────────────

  const tabItems: TabItem[] = [
    { id: 'users', label: 'Users', count: summary?.totalUsers },
    { id: 'teams', label: 'Teams', count: summary?.totalTeams },
    { id: 'invitations', label: 'Invitations', count: summary?.invitationsPending },
  ];

  // ── Quick Actions ──────────────────────────────────────────────────────────

  const quickActions: QuickAction[] = [
    { id: 'invite-user', label: 'Invite User', icon: Mail, onClick: () => setInviteOpen(true) },
    { id: 'create-team', label: 'View Teams', icon: Users, onClick: () => setTab('teams') },
    { id: 'manage-roles', label: 'Manage Roles', icon: Shield, onClick: () => navigate('/admin/roles') },
  ];

  // ── Donut data ─────────────────────────────────────────────────────────────

  const donutData = summary ? roleToSlices(summary.roleDistribution) : [];

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <>
      <PageHeader
        title="Users & Teams"
        subtitle="Manage accounts, roles, and invitations across the platform."
        actions={
          <>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2 text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)] transition-colors"
              onClick={() => { fetchUsers(); fetchSummary(); }}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
            <button
              type="button"
              disabled
              title="Not available yet"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2 text-xs font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed"
            >
              <Download className="h-3.5 w-3.5" /> Not available yet
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-2 text-xs font-semibold text-white"
              onClick={() => setInviteOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" /> Invite User
            </button>
          </>
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-6">
        <KpiCard title="Total Users" value={summary?.totalUsers ?? '—'} icon={Users} loading={!summary} />
        <KpiCard title="Active Users" value={summary?.activeUsers ?? '—'} icon={UserCheck} loading={!summary} />
        <KpiCard title="Teams" value={summary?.totalTeams ?? '—'} icon={Users} loading={!summary} />
        <KpiCard title="Admins" value={summary?.adminCount ?? '—'} icon={ShieldAlert} loading={!summary} />
        <KpiCard title="Invitations Pending" value={summary?.invitationsPending ?? '—'} icon={Mail} loading={!summary} />
        <KpiCard title="Deactivated" value={summary?.deactivatedUsers ?? '—'} icon={UserX} loading={!summary} />
      </div>

      {/* Layout: left column + right column */}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-4 mb-6">
        {/* Left column */}
        <div className="xl:col-span-3 space-y-4">
          {/* Tabs + Table */}
          <div className="admin-card">
            <div className="px-4 pt-3">
              <Tabs items={tabItems} value={tab} onChange={setTab} />
            </div>

            {/* Search / Filters for Users tab */}
            {tab === 'users' && (
              <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-[var(--line)]">
                <input
                  type="text"
                  placeholder="Search name or email…"
                  value={usersQ}
                  onChange={(e) => setUsersQ(e.target.value)}
                  className="h-9 min-w-[180px] flex-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--muted-soft)]"
                />
                <select
                  value={usersRole}
                  onChange={(e) => setUsersRole(e.target.value)}
                  className="h-9 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 text-xs text-[var(--muted)]"
                >
                  <option value="">All Roles</option>
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                  <option value="super_admin">Super Admin</option>
                </select>
                <select
                  value={usersStatus}
                  onChange={(e) => setUsersStatus(e.target.value)}
                  className="h-9 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 text-xs text-[var(--muted)]"
                >
                  <option value="">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                  <option value="pending">Pending</option>
                </select>
              </div>
            )}

            {tab === 'users' && (
              <DataTable<AdminUserRow>
                columns={userColumns}
                rows={users}
                rowKey={(r) => r.id || r._id}
                loading={loading}
                error={error}
                onRetry={() => fetchUsers(usersMeta.page)}
                emptyTitle="No users found"
                emptyMessage="Try adjusting your search or filters."
                selectable={isSuperAdmin}
                selectedIds={selectedUserIds}
                onSelectedIdsChange={setSelectedUserIds}
                bulkActions={
                  isSuperAdmin ? (
                    <button
                      type="button"
                      className="rounded-lg border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--danger)]"
                      onClick={handleBulkSuspend}
                    >
                      Suspend selected
                    </button>
                  ) : undefined
                }
                sortId={userSort}
                sortDir={userSortDir}
                onSortChange={(id, dir) => { setUserSort(id); setUserSortDir(dir); }}
                page={usersMeta.page}
                limit={usersMeta.limit}
                total={usersMeta.total}
                onPageChange={(next) => fetchUsers(next.page ?? 1)}
              />
            )}

            {tab === 'teams' && (
              <DataTable<TeamRow>
                columns={teamColumns}
                rows={teams}
                rowKey={(r) => r.id || r._id}
                loading={loading}
                error={error}
                onRetry={() => fetchTeams(teamsMeta.page)}
                emptyTitle="No teams yet"
                emptyMessage="Create a team to organize your users."
                page={teamsMeta.page}
                limit={teamsMeta.limit}
                total={teamsMeta.total}
                onPageChange={(next) => fetchTeams(next.page ?? 1)}
              />
            )}

            {tab === 'invitations' && (
              <DataTable<InvitationRow>
                columns={invitationColumns}
                rows={invitations}
                rowKey={(r) => r.id || r._id}
                loading={loading}
                error={error}
                onRetry={() => fetchInvitations(invitationsMeta.page)}
                emptyTitle="No invitations"
                emptyMessage="Send invitations to onboard new users."
                page={invitationsMeta.page}
                limit={invitationsMeta.limit}
                total={invitationsMeta.total}
                onPageChange={(next) => fetchInvitations(next.page ?? 1)}
              />
            )}
          </div>
        </div>

        {/* Right column */}
        <div className="space-y-4">
          {/* User Roles donut */}
          <div className="admin-card p-4">
            <h3 className="mb-3 text-sm font-bold">User Roles</h3>
            <DonutChart data={donutData} totalLabel="Users" loading={!summary} />
          </div>

          {/* Quick Actions */}
          <QuickActionsCard title="Quick Actions" actions={quickActions} />
        </div>
      </div>

      {/* ── Invite Modal ── */}
      <Modal open={inviteOpen} title="Invite User" onClose={() => { setInviteOpen(false); setInviteError(''); }}>
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[var(--muted)] mb-1">Email</label>
            <input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="user@company.com"
              className="h-10 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--muted-soft)]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--muted)] mb-1">Role</label>
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value)}
              className="h-10 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 text-sm text-[var(--muted)]"
            >
              <option value="user">User</option>
              {isSuperAdmin && (
                <>
                  <option value="admin">Admin</option>
                  <option value="super_admin">Super Admin</option>
                </>
              )}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--muted)] mb-1">Team (optional)</label>
            <select
              value={inviteTeam}
              onChange={(e) => setInviteTeam(e.target.value)}
              className="h-10 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 text-sm text-[var(--muted)]"
            >
              <option value="">No team</option>
              {teams.map((t) => (
                <option key={t.id || t._id} value={t.id || t._id}>{t.name}</option>
              ))}
            </select>
          </div>
          {inviteError && <p className="text-xs text-[var(--danger)]">{inviteError}</p>}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => { setInviteOpen(false); setInviteError(''); }}
            className="rounded-lg border border-[var(--line)] px-3 py-2 text-xs font-semibold text-[var(--muted)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleInvite}
            disabled={inviteLoading}
            className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {inviteLoading ? 'Sending…' : 'Send Invitation'}
          </button>
        </div>
      </Modal>

      {/* ── User Detail Modal (with Super-Admin Audited Reveal) ── */}
      {detailUser && (
        <Modal
          open
          title={`User: ${detailUser.name}`}
          onClose={() => {
            setDetailUser(null);
            setRevealedEmail(null);
          }}
        >
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-3 flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] uppercase text-[var(--muted)] font-semibold">Email</p>
                <p className="font-mono text-sm text-[var(--text)] mt-0.5">
                  {revealedEmail ?? detailUser.email}
                </p>
              </div>
              {isSuperAdmin && !revealedEmail && (
                <button
                  type="button"
                  disabled={revealingEmail}
                  onClick={async () => {
                    setRevealingEmail(true);
                    try {
                      const data = await revealAdminPii('user', detailUser.id || detailUser._id);
                      setRevealedEmail(data.email || detailUser.email);
                    } catch {
                      setToast('Failed to reveal email.');
                    } finally {
                      setRevealingEmail(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-purple-400 hover:bg-purple-500/20 disabled:opacity-50"
                >
                  <Eye className="h-3.5 w-3.5" />
                  {revealingEmail ? 'Revealing…' : 'Reveal'}
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-2.5">
                <p className="text-[10px] uppercase text-[var(--muted)] font-semibold">Role</p>
                <p className="font-semibold text-[var(--text)] mt-0.5">{ROLE_LABELS[detailUser.role] || detailUser.role}</p>
              </div>
              <div className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-2.5">
                <p className="text-[10px] uppercase text-[var(--muted)] font-semibold">Status</p>
                <p className="font-semibold text-[var(--text)] mt-0.5 capitalize">{detailUser.status}</p>
              </div>
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setDetailUser(null);
                setRevealedEmail(null);
              }}
              className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-xs font-semibold text-[var(--muted)]"
            >
              Close
            </button>
          </div>
        </Modal>
      )}

      {/* ── Confirm Dialog ── */}
      {confirm && (
        <ConfirmDialog
          open
          title={confirm.title}
          message={confirm.message}
          danger={confirm.danger}
          onConfirm={confirm.onConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}

      {/* ── Toast ── */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-[80] rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-xs font-semibold shadow-2xl">
          {toast}
        </div>
      )}
    </>
  );
};
