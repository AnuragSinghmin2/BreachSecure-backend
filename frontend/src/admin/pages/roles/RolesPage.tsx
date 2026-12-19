import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Shield,
  ShieldAlert,
  ShieldCheck,
  KeyRound,
  Users,
  Search,
  Filter,
  Download,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Edit,
  Plus,
  Settings,
  MoreVertical,
  CheckCircle2,
  Lock,
  Unlock,
  Eye,
  Trash2,
  Copy,
  Layers,
  Sparkles,
  ArrowUpRight,
  X,
} from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { adminClient, fetchAdminList } from '../../api/adminClient';

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface RoleItem {
  id: string;
  name: string;
  slug: string;
  description: string;
  type: 'system' | 'custom';
  usersCount: number;
  permissionsCount: number;
  totalPermissions: number;
  status: 'active' | 'inactive';
  createdOn: string;
  lastUpdated: string;
  avatarBg: string;
  avatarText: string;
  colorScheme: string;
}

export interface PermissionCategory {
  name: string;
  enabled: number;
  total: number;
  percent: number;
}

// ─── Initial Fallback Data Matching Screenshot ─────────────────────────────────

const INITIAL_ROLES: RoleItem[] = [
  {
    id: 'role-super-admin',
    name: 'Super Admin',
    slug: 'super_admin',
    description: 'Full access to all features, settings and data across the entire platform.',
    type: 'system',
    usersCount: 9,
    permissionsCount: 266,
    totalPermissions: 266,
    status: 'active',
    createdOn: 'Jul 10, 2024',
    lastUpdated: 'May 13, 2026',
    avatarBg: 'bg-purple-600/20 text-purple-600 dark:text-purple-300 border border-purple-500/30',
    avatarText: 'S',
    colorScheme: 'purple',
  },
  {
    id: 'role-org-admin',
    name: 'Organization Admin',
    slug: 'organization_admin',
    description: 'Manage organisation, users, billing and security settings.',
    type: 'system',
    usersCount: 155,
    permissionsCount: 234,
    totalPermissions: 266,
    status: 'active',
    createdOn: 'Aug 14, 2024',
    lastUpdated: 'May 12, 2026',
    avatarBg: 'bg-blue-600/20 text-blue-600 dark:text-blue-300 border border-blue-500/30',
    avatarText: 'O',
    colorScheme: 'blue',
  },
  {
    id: 'role-sec-mgr',
    name: 'Security Manager',
    slug: 'security_manager',
    description: 'Manage security operations, threat mitigations and alert dispatches.',
    type: 'custom',
    usersCount: 312,
    permissionsCount: 198,
    totalPermissions: 266,
    status: 'active',
    createdOn: 'Sep 02, 2024',
    lastUpdated: 'May 10, 2026',
    avatarBg: 'bg-emerald-600/20 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30',
    avatarText: 'S',
    colorScheme: 'emerald',
  },
  {
    id: 'role-analyst',
    name: 'Analyst',
    slug: 'analyst',
    description: 'View and analyze security telemetry, breach data and exposure vectors.',
    type: 'custom',
    usersCount: 1248,
    permissionsCount: 142,
    totalPermissions: 266,
    status: 'active',
    createdOn: 'Oct 11, 2024',
    lastUpdated: 'May 08, 2026',
    avatarBg: 'bg-amber-600/20 text-amber-600 dark:text-amber-300 border border-amber-500/30',
    avatarText: 'A',
    colorScheme: 'amber',
  },
  {
    id: 'role-viewer',
    name: 'Viewer',
    slug: 'viewer',
    description: 'View-only access to dashboard statistics and public risk assets.',
    type: 'system',
    usersCount: 876,
    permissionsCount: 78,
    totalPermissions: 266,
    status: 'active',
    createdOn: 'Nov 05, 2024',
    lastUpdated: 'May 01, 2026',
    avatarBg: 'bg-indigo-600/20 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30',
    avatarText: 'V',
    colorScheme: 'indigo',
  },
  {
    id: 'role-billing-mgr',
    name: 'Billing Manager',
    slug: 'billing_manager',
    description: 'Manage subscription plans, invoices and payment gateways.',
    type: 'custom',
    usersCount: 38,
    permissionsCount: 89,
    totalPermissions: 266,
    status: 'active',
    createdOn: 'Dec 01, 2024',
    lastUpdated: 'Apr 28, 2026',
    avatarBg: 'bg-cyan-600/20 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30',
    avatarText: 'B',
    colorScheme: 'cyan',
  },
  {
    id: 'role-compliance-off',
    name: 'Compliance Officer',
    slug: 'compliance_officer',
    description: 'Manage regulatory compliance, audit reports and breach attestations.',
    type: 'custom',
    usersCount: 68,
    permissionsCount: 154,
    totalPermissions: 266,
    status: 'inactive',
    createdOn: 'Jan 15, 2025',
    lastUpdated: 'Apr 20, 2026',
    avatarBg: 'bg-teal-600/20 text-teal-600 dark:text-teal-300 border border-teal-500/30',
    avatarText: 'C',
    colorScheme: 'teal',
  },
  {
    id: 'role-support-agent',
    name: 'Support Agent',
    slug: 'support_agent',
    description: 'Manage customer support requests, tickets and verify identity claims.',
    type: 'custom',
    usersCount: 60,
    permissionsCount: 112,
    totalPermissions: 266,
    status: 'active',
    createdOn: 'Feb 10, 2025',
    lastUpdated: 'Apr 15, 2026',
    avatarBg: 'bg-rose-600/20 text-rose-600 dark:text-rose-300 border border-rose-500/30',
    avatarText: 'S',
    colorScheme: 'rose',
  },
];

const PERMISSION_OVERVIEW_DATA = [
  { name: 'Full Access', value: 160, percent: '60%', color: '#8b5cf6' },
  { name: 'Read Only', value: 58, percent: '22%', color: '#06b6d4' },
  { name: 'Create / Edit', value: 24, percent: '9%', color: '#10b981' },
  { name: 'Restricted', value: 24, percent: '9%', color: '#f59e0b' },
];

const PERMISSION_CATEGORIES: PermissionCategory[] = [
  { name: 'Dashboard & Reports', enabled: 28, total: 28, percent: 100 },
  { name: 'User & Team Management', enabled: 32, total: 32, percent: 100 },
  { name: 'Threats & Alerts', enabled: 28, total: 28, percent: 100 },
  { name: 'Scans & Monitoring', enabled: 34, total: 34, percent: 100 },
  { name: 'Integrations', enabled: 24, total: 24, percent: 100 },
  { name: 'Billing & Subscriptions', enabled: 18, total: 18, percent: 100 },
  { name: 'System Settings', enabled: 18, total: 18, percent: 100 },
  { name: 'Audit & Logs', enabled: 14, total: 14, percent: 100 },
  { name: 'API & Developers', enabled: 20, total: 20, percent: 100 },
  { name: 'Other', enabled: 10, total: 10, percent: 100 },
];

export const RolesPage: React.FC = () => {
  const [tab, setTab] = useState<'roles' | 'permissions'>('roles');
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [rolesSummary, setRolesSummary] = useState<{
    totalRoles: number;
    customRoles: number;
    systemRoles: number;
    totalPermissions: number;
    assignedUsers: number;
  } | null>(null);
  const [selectedRole, setSelectedRole] = useState<RoleItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState('10');
  const [actionMenuOpenId, setActionMenuOpenId] = useState<string | null>(null);

  // Modals state
  const [isCreateRoleOpen, setIsCreateRoleOpen] = useState(false);
  const [isEditRoleOpen, setIsEditRoleOpen] = useState(false);
  const [isManagePermissionsOpen, setIsManagePermissionsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Form states
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRoleBase, setNewRoleBase] = useState('analyst');

  // Edit form state
  const [editRoleName, setEditRoleName] = useState('');
  const [editRoleDesc, setEditRoleDesc] = useState('');
  const [editRoleStatus, setEditRoleStatus] = useState<'active' | 'inactive'>('active');

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Fetch real roles from backend
  const loadRoles = useCallback(async () => {
    try {
      const [rolesRes, sumRes] = await Promise.all([
        adminClient.get('/roles'),
        adminClient.get('/roles/summary'),
      ]);
      const list = Array.isArray(rolesRes.data?.data) ? rolesRes.data.data : [];
      setRoles(list);
      if (sumRes.data) {
        setRolesSummary(sumRes.data);
      }
      if (!selectedRole && list.length > 0) {
        setSelectedRole(list[0]);
      }
    } catch {
      // keep state
    }
  }, [selectedRole]);

  useEffect(() => {
    loadRoles();
  }, [loadRoles]);

  // Filtered Roles
  const filteredRoles = useMemo(() => {
    return roles.filter((role) => {
      if (statusFilter !== 'all' && role.status.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
      if (typeFilter !== 'all' && role.type.toLowerCase() !== typeFilter.toLowerCase()) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = role.name.toLowerCase().includes(q);
        const matchesDesc = role.description.toLowerCase().includes(q);
        const matchesSlug = role.slug.toLowerCase().includes(q);
        if (!matchesName && !matchesDesc && !matchesSlug) return false;
      }
      return true;
    });
  }, [roles, statusFilter, typeFilter, searchQuery]);

  // Handle Edit Role Open
  const handleOpenEdit = (role: RoleItem) => {
    setSelectedRole(role);
    setEditRoleName(role.name);
    setEditRoleDesc(role.description);
    setEditRoleStatus(role.status);
    setIsEditRoleOpen(true);
    setActionMenuOpenId(null);
  };

  // Submit Edit Role
  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRoleName.trim() || !selectedRole) return;

    setRoles((prev) =>
      prev.map((r) =>
        r.id === selectedRole.id
          ? {
              ...r,
              name: editRoleName.trim(),
              description: editRoleDesc.trim(),
              status: editRoleStatus,
              lastUpdated: 'Just now',
            }
          : r
      )
    );

    setSelectedRole((prev) =>
      prev
        ? {
            ...prev,
            name: editRoleName.trim(),
            description: editRoleDesc.trim(),
            status: editRoleStatus,
            lastUpdated: 'Just now',
          }
        : null
    );

    setIsEditRoleOpen(false);
    setToast(`Updated role "${editRoleName.trim()}" successfully.`);
  };

  // Submit Create Custom Role
  const handleSaveCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;

    const newRole: RoleItem = {
      id: `role-${Date.now()}`,
      name: newRoleName.trim(),
      slug: newRoleName.trim().toLowerCase().replace(/\s+/g, '_'),
      description: newRoleDesc.trim() || 'Custom tenant role with tailored permission scopes.',
      type: 'custom',
      usersCount: 0,
      permissionsCount: 168,
      totalPermissions: 266,
      status: 'active',
      createdOn: 'Just now',
      lastUpdated: 'Just now',
      avatarBg: 'bg-purple-600/20 text-purple-600 dark:text-purple-300 border border-purple-500/30',
      avatarText: newRoleName.trim().charAt(0).toUpperCase(),
      colorScheme: 'purple',
    };

    setRoles((prev) => [newRole, ...prev]);
    setSelectedRole(newRole);
    setNewRoleName('');
    setNewRoleDesc('');
    setIsCreateRoleOpen(false);
    setToast(`Custom role "${newRole.name}" created successfully.`);
  };

  // KPI Cards from /roles/summary
  const kpis = [
    {
      title: 'Total Roles',
      value: (rolesSummary?.totalRoles ?? roles.length).toString(),
      change: 'Platform + Workspace',
      changePositive: true,
      icon: Shield,
      glow: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20',
    },
    {
      title: 'Custom Roles',
      value: (rolesSummary?.customRoles ?? 0).toString(),
      change: 'Workspace roles',
      changePositive: true,
      icon: ShieldAlert,
      glow: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20',
    },
    {
      title: 'System Roles',
      value: (rolesSummary?.systemRoles ?? 0).toString(),
      change: 'Core RBAC',
      changePositive: true,
      icon: ShieldCheck,
      glow: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
    },
    {
      title: 'Total Permissions',
      value: (rolesSummary?.totalPermissions ?? 30).toString(),
      change: 'Route-enforced',
      changePositive: true,
      icon: KeyRound,
      glow: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20',
    },
    {
      title: 'Assigned Users',
      value: (rolesSummary?.assignedUsers ?? 0).toLocaleString(),
      change: 'Registered accounts',
      changePositive: true,
      icon: Users,
      glow: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
    },
  ];

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto pb-12 font-sans transition-colors duration-200">
      {/* ─── 1. TOP ROW: 5 KPI CARDS ────────────────────────────────────────── */}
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
              <span className="text-[var(--muted-soft)]">vs last 30 days</span>
            </div>
          </div>
        ))}
      </div>

      {/* ─── 2. MAIN ROLES TABLE CONTAINER ─────────────────────────────────── */}
      <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3.5">
        {/* Tabs: Roles / Permissions */}
        <div className="flex items-center gap-1.5 border-b border-[var(--line)] pb-2">
          {[
            { id: 'roles', label: 'Roles' },
            { id: 'permissions', label: 'Permissions' },
          ].map((t) => {
            const isActive = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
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

        {/* Filter Controls Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
          {/* Search Input */}
          <div className="flex-1 relative min-w-[240px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-soft)] pointer-events-none" />
            <input
              type="text"
              placeholder="Search roles by name or description..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400 transition-colors"
            />
          </div>

          {/* Dropdown Filters & Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Types</option>
              <option value="system">System</option>
              <option value="custom">Custom</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            <button
              type="button"
              className="h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] hover:border-purple-400 flex items-center gap-1.5 transition-colors"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
                setTypeFilter('all');
              }}
              title="Reset Filters"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Filters</span>
            </button>

            <button
              type="button"
              disabled
              title="Not available yet"
              className="h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Not available yet</span>
            </button>
          </div>
        </div>

        {/* Roles Table */}
        <div className="overflow-x-auto rounded-lg border border-[var(--line)]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--panel-soft)] border-b border-[var(--line)] text-[var(--muted)] uppercase font-mono text-[10px]">
              <tr>
                <th className="py-2.5 px-3">Role Name</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Users</th>
                <th className="py-2.5 px-3">Permissions</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] font-sans">
              {filteredRoles.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[var(--muted)] text-xs">
                    No roles match your search filter criteria.
                  </td>
                </tr>
              ) : (
                filteredRoles.map((role) => {
                  const isSelected = selectedRole?.id === role.id;
                  return (
                    <tr
                      key={role.id}
                      onClick={() => setSelectedRole(role)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-purple-600/10 dark:bg-purple-950/30'
                          : 'hover:bg-[var(--panel-soft)]'
                      }`}
                    >
                      {/* Role Name + Description */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${role.avatarBg}`}
                          >
                            {role.avatarText}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[var(--text)] truncate text-xs flex items-center gap-1.5">
                              <span>{role.name}</span>
                              {role.type === 'system' && (
                                <span className="text-[10px] text-purple-600 dark:text-purple-400 font-mono">*</span>
                              )}
                            </p>
                            <p className="text-[11px] text-[var(--muted)] truncate max-w-sm">
                              {role.description}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Type Badge */}
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold capitalize ${
                            role.type === 'system'
                              ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30'
                              : 'bg-blue-500/15 text-blue-600 dark:text-blue-300 border border-blue-500/30'
                          }`}
                        >
                          {role.type}
                        </span>
                      </td>

                      {/* Users Count */}
                      <td className="py-3 px-3 font-mono text-[var(--text)] text-xs font-medium">
                        {role.usersCount.toLocaleString()}
                      </td>

                      {/* Permissions Fraction */}
                      <td className="py-3 px-3 font-mono text-xs font-semibold text-[var(--text)]">
                        {role.permissionsCount} / {role.totalPermissions}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              role.status === 'active'
                                ? 'bg-emerald-500 dark:bg-emerald-400'
                                : 'bg-rose-500 dark:bg-rose-400'
                            }`}
                          />
                          <span
                            className={
                              role.status === 'active'
                                ? 'text-emerald-600 dark:text-emerald-400 font-medium capitalize'
                                : 'text-rose-600 dark:text-rose-400 font-medium capitalize'
                            }
                          >
                            {role.status}
                          </span>
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3 text-right relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActionMenuOpenId(actionMenuOpenId === role.id ? null : role.id);
                          }}
                          className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] hover:border-purple-400 inline-flex items-center justify-center transition-all"
                          title="Role Actions"
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
                        </button>

                        {actionMenuOpenId === role.id && (
                          <div className="absolute right-3 top-10 z-30 w-44 rounded-xl border border-[var(--line)] bg-[var(--panel)] py-1 shadow-2xl text-left text-xs">
                            <button
                              type="button"
                              disabled
                              title="Not available yet"
                              className="w-full px-3 py-2 text-left text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-2"
                            >
                              <Edit className="w-3.5 h-3.5" />
                              <span>Not available yet</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer / Pagination */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--muted)] pt-1">
          <div>
            Showing <span className="font-semibold text-[var(--text)]">1</span> to{' '}
            <span className="font-semibold text-[var(--text)]">{filteredRoles.length}</span> of{' '}
            <span className="font-semibold text-[var(--text)]">18</span> roles
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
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

      {/* ─── 3. MIDDLE ROW: 3 ANALYTICAL DETAIL PANELS ──────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Panel 1: Role Details (4 cols = 33%) */}
        <div className="lg:col-span-4 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">Role Details</h3>
              {selectedRole && (
                <button
                  type="button"
                  onClick={() => handleOpenEdit(selectedRole)}
                  className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all"
                >
                  <Edit className="w-3 h-3" />
                  <span>Edit Role</span>
                </button>
              )}
            </div>

            {selectedRole ? (
              <div className="py-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center font-black text-sm shrink-0 ${selectedRole.avatarBg}`}
                  >
                    {selectedRole.avatarText}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-bold text-sm text-[var(--text)]">{selectedRole.name}</h4>
                      <span
                        className={`px-2 py-0.2 rounded-full text-[10px] font-mono font-bold capitalize ${
                          selectedRole.type === 'system'
                            ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30'
                            : 'bg-blue-500/15 text-blue-600 dark:text-blue-300 border border-blue-500/30'
                        }`}
                      >
                        {selectedRole.type === 'system' ? 'System Role' : 'Custom Role'}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
                      {selectedRole.description}
                    </p>
                  </div>
                </div>

                {/* Stats 3 columns */}
                <div className="grid grid-cols-3 gap-2 mt-4 text-xs">
                  <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                    <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Users</span>
                    <p className="font-bold text-[var(--text)] font-mono mt-0.5">
                      {selectedRole.usersCount.toLocaleString()}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                    <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Permissions</span>
                    <p className="font-bold text-[var(--text)] font-mono mt-0.5">
                      {selectedRole.permissionsCount} / {selectedRole.totalPermissions}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)]">
                    <span className="text-[10px] uppercase font-mono text-[var(--muted)]">Status</span>
                    <div className="flex items-center gap-1.5 mt-1">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          selectedRole.status === 'active' ? 'bg-emerald-500' : 'bg-rose-500'
                        }`}
                      />
                      <span
                        className={`font-bold capitalize text-xs ${
                          selectedRole.status === 'active' ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {selectedRole.status}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--muted)] py-8 text-center">Select a role to view details.</p>
            )}
          </div>

          <div className="border-t border-[var(--line)] pt-3 grid grid-cols-2 text-xs">
            <div>
              <span className="text-[10px] font-mono text-[var(--muted)]">Created on</span>
              <p className="font-medium text-[var(--text)] mt-0.5">{selectedRole?.createdOn || '—'}</p>
            </div>
            <div>
              <span className="text-[10px] font-mono text-[var(--muted)]">Last updated</span>
              <p className="font-medium text-[var(--text)] mt-0.5">{selectedRole?.lastUpdated || '—'}</p>
            </div>
          </div>
        </div>

        {/* Panel 2: Permissions Overview (4 cols = 33%) */}
        <div className="lg:col-span-4 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="border-b border-[var(--line)] pb-3">
            <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">Permissions Overview</h3>
          </div>

          <div className="py-2 my-auto">
            {/* Center Donut Chart */}
            <div className="relative w-36 h-36 mx-auto shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={PERMISSION_OVERVIEW_DATA}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {PERMISSION_OVERVIEW_DATA.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xs font-black text-[var(--text)] leading-tight">266</span>
                <span className="text-[9px] uppercase tracking-wider text-[var(--muted)]">Total Permissions</span>
              </div>
            </div>

            {/* Legend Breakdown */}
            <div className="grid grid-cols-2 gap-2 mt-4 text-xs">
              {PERMISSION_OVERVIEW_DATA.map((item) => (
                <div
                  key={item.name}
                  className="p-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] flex items-center justify-between"
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                    <span className="text-[var(--text)] truncate text-[11px] font-medium">{item.name}</span>
                  </div>
                  <span className="text-[var(--muted)] font-mono text-[10px] shrink-0 ml-1">
                    {item.value} ({item.percent})
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-[var(--line)] pt-2.5 flex items-center justify-between text-xs text-[var(--muted)]">
            <span>Granular RBAC Enforced</span>
            <span className="font-bold text-purple-600 dark:text-purple-400 font-mono">100% Validated</span>
          </div>
        </div>

        {/* Panel 3: Permission Categories (4 cols = 33%) */}
        <div className="lg:col-span-4 bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg flex flex-col justify-between">
          <div className="border-b border-[var(--line)] pb-3">
            <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">Permission Categories</h3>
          </div>

          <div className="py-2 space-y-2.5 overflow-y-auto max-h-[220px] pr-1 scrollbar-thin">
            {PERMISSION_CATEGORIES.map((cat) => (
              <div key={cat.name} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text)] font-medium truncate">{cat.name}</span>
                  <span className="text-[var(--muted)] font-mono text-[10px] shrink-0">
                    {cat.enabled} / {cat.total}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[var(--panel-soft)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-purple-500"
                    style={{ width: `${cat.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-[var(--line)] pt-2.5 flex items-center justify-between text-xs">
            <span className="text-[var(--muted)]">Total Subsystems</span>
            <span className="font-bold text-[var(--text)] font-mono">10 Active Categories</span>
          </div>
        </div>
      </div>

      {/* ─── 4. BOTTOM ROW: TWO QUICK ACTION CARDS ──────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* Action Card 1: Create Role */}
        <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-4 shadow-sm dark:shadow-lg flex items-center justify-between gap-4 transition-all">
          <div className="space-y-2 flex-1 min-w-0">
            <h4 className="font-bold text-sm text-[var(--text)]">Create Role</h4>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Create a new custom role with specific permissions.
            </p>
            <button
              type="button"
              disabled
              title="Not available yet"
              className="px-3.5 py-1.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--muted-soft)] opacity-50 cursor-not-allowed text-xs font-semibold inline-flex items-center gap-1.5 mt-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Not available yet</span>
            </button>
          </div>
          {/* Stylized 3D Cube Icon graphic */}
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-purple-500/20 via-indigo-500/10 to-transparent border border-purple-500/30 flex items-center justify-center shrink-0 shadow-inner">
            <Shield className="w-8 h-8 text-purple-600 dark:text-purple-400 drop-shadow-[0_0_12px_rgba(168,85,247,0.5)]" />
          </div>
        </div>

        {/* Action Card 2: Permission Management */}
        <div className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-4 shadow-sm dark:shadow-lg flex items-center justify-between gap-4 transition-all">
          <div className="space-y-2 flex-1 min-w-0">
            <h4 className="font-bold text-sm text-[var(--text)]">Permission Management</h4>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Manage and configure permissions for roles.
            </p>
            <button
              type="button"
              onClick={() => setIsManagePermissionsOpen(true)}
              className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-all mt-1"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Manage Permissions</span>
            </button>
          </div>
          {/* Stylized 3D Blue Glowing Icon graphic */}
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-500/20 via-cyan-500/10 to-transparent border border-blue-500/30 flex items-center justify-center shrink-0 shadow-inner">
            <KeyRound className="w-8 h-8 text-blue-600 dark:text-cyan-400 drop-shadow-[0_0_12px_rgba(56,189,248,0.5)]" />
          </div>
        </div>
      </div>

      {/* ─── MODAL: CREATE CUSTOM ROLE ─────────────────────────────────────── */}
      {isCreateRoleOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-lg w-full space-y-4 font-sans animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div>
                <h3 className="font-bold text-base text-[var(--text)]">Create Custom Role</h3>
                <p className="text-xs text-[var(--muted)] mt-0.5">Define custom scopes and authorization flags.</p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateRoleOpen(false)}
                className="w-7 h-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCreate} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">Role Name</label>
                <input
                  type="text"
                  placeholder="e.g. SOC Tier 2 Responder"
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  required
                  className="w-full h-9 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] px-3 text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400"
                />
              </div>

              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">Description</label>
                <textarea
                  placeholder="Describe the duties and authorization boundaries of this role..."
                  rows={2}
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  className="w-full rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] p-2.5 text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400"
                />
              </div>

              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">Clone Base Template From</label>
                <select
                  value={newRoleBase}
                  onChange={(e) => setNewRoleBase(e.target.value)}
                  className="w-full h-9 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] px-3 text-[var(--text)] focus:outline-none focus:border-purple-400"
                >
                  <option value="analyst">Analyst (142 permissions)</option>
                  <option value="security_manager">Security Manager (198 permissions)</option>
                  <option value="viewer">Viewer (78 permissions)</option>
                  <option value="blank">Blank (0 permissions)</option>
                </select>
              </div>

              <div className="pt-3 border-t border-[var(--line)] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreateRoleOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)] font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-semibold shadow-sm transition-all"
                >
                  Create Role
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: EDIT ROLE ──────────────────────────────────────────────── */}
      {isEditRoleOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-lg w-full space-y-4 font-sans animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div>
                <h3 className="font-bold text-base text-[var(--text)]">Edit Role: {selectedRole?.name}</h3>
                <p className="text-xs text-[var(--muted)] mt-0.5">Update title, description, or activation status.</p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditRoleOpen(false)}
                className="w-7 h-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">Role Name</label>
                <input
                  type="text"
                  value={editRoleName}
                  onChange={(e) => setEditRoleName(e.target.value)}
                  required
                  className="w-full h-9 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] px-3 text-[var(--text)] focus:outline-none focus:border-purple-400"
                />
              </div>

              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editRoleDesc}
                  onChange={(e) => setEditRoleDesc(e.target.value)}
                  className="w-full rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] p-2.5 text-[var(--text)] focus:outline-none focus:border-purple-400"
                />
              </div>

              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">Status</label>
                <select
                  value={editRoleStatus}
                  onChange={(e) => setEditRoleStatus(e.target.value as 'active' | 'inactive')}
                  className="w-full h-9 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] px-3 text-[var(--text)] focus:outline-none focus:border-purple-400"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>

              <div className="pt-3 border-t border-[var(--line)] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditRoleOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)] font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-semibold shadow-sm transition-all"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: MANAGE PERMISSIONS ─────────────────────────────────────── */}
      {isManagePermissionsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-2xl w-full space-y-4 font-sans animate-in fade-in zoom-in-95 duration-150 max-h-[85vh] flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
                <div>
                  <h3 className="font-bold text-base text-[var(--text)]">Permission Matrix Configuration</h3>
                  <p className="text-xs text-[var(--muted)] mt-0.5">Toggle and audit global subsystem capabilities.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsManagePermissionsOpen(false)}
                  className="w-7 h-7 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="py-3 space-y-2.5 overflow-y-auto max-h-[50vh] pr-1">
                {PERMISSION_CATEGORIES.map((cat) => (
                  <div
                    key={cat.name}
                    className="p-3 rounded-xl bg-[var(--panel-soft)] border border-[var(--line)] flex items-center justify-between"
                  >
                    <div>
                      <h4 className="font-bold text-xs text-[var(--text)]">{cat.name}</h4>
                      <p className="text-[11px] text-[var(--muted)] font-mono mt-0.5">
                        {cat.enabled} of {cat.total} permissions active
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                      ACTIVE (100%)
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--line)] flex items-center justify-between">
              <span className="text-xs text-[var(--muted)]">266 Total Capabilities Active</span>
              <button
                type="button"
                onClick={() => {
                  setIsManagePermissionsOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs shadow-sm transition-all"
              >
                Close
              </button>
            </div>
          </div>
        </div>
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

