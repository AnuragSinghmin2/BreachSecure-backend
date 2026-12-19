import { Request, Response } from 'express';
import { User } from '../../models/User';
import { OrganizationMember } from '../../models/OrganizationMember';

export interface AdminRoleItem {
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

const SYSTEM_ROLES_METADATA = [
  {
    id: 'role-super-admin',
    name: 'Super Admin',
    slug: 'super_admin',
    description: 'Full access to all platform settings, billing configuration, API keys, and RBAC.',
    type: 'system' as const,
    permissionsCount: 30,
    totalPermissions: 30,
    status: 'active' as const,
    createdOn: 'System Core',
    lastUpdated: 'Enforced',
    avatarBg: 'from-purple-600 to-indigo-600 text-white',
    avatarText: 'S',
    colorScheme: 'purple',
  },
  {
    id: 'role-admin',
    name: 'Admin',
    slug: 'admin',
    description: 'Manage users, organizations, OSINT verifications, support tickets, and monitoring.',
    type: 'system' as const,
    permissionsCount: 22,
    totalPermissions: 30,
    status: 'active' as const,
    createdOn: 'System Core',
    lastUpdated: 'Enforced',
    avatarBg: 'from-blue-600 to-cyan-600 text-white',
    avatarText: 'A',
    colorScheme: 'blue',
  },
  {
    id: 'role-user',
    name: 'Standard User',
    slug: 'user',
    description: 'Access user dashboard, breach search, watchlist monitoring, alerts, and reports.',
    type: 'system' as const,
    permissionsCount: 12,
    totalPermissions: 30,
    status: 'active' as const,
    createdOn: 'System Core',
    lastUpdated: 'Enforced',
    avatarBg: 'from-emerald-500 to-teal-600 text-white',
    avatarText: 'U',
    colorScheme: 'emerald',
  },
];

export async function listRoles(req: Request, res: Response): Promise<void> {
  const { q, status, type } = req.query as { q?: string; status?: string; type?: string };

  const [superAdminCount, adminCount, userCount, orgOwnerCount, orgAdminCount, orgAnalystCount] =
    await Promise.all([
      User.countDocuments({ role: 'super_admin' }),
      User.countDocuments({ role: 'admin' }),
      User.countDocuments({ role: 'user' }),
      OrganizationMember.countDocuments({ role: 'owner' }),
      OrganizationMember.countDocuments({ role: 'admin' }),
      OrganizationMember.countDocuments({ role: 'analyst' }),
    ]);

  let roles: AdminRoleItem[] = [
    { ...SYSTEM_ROLES_METADATA[0], usersCount: superAdminCount },
    { ...SYSTEM_ROLES_METADATA[1], usersCount: adminCount },
    { ...SYSTEM_ROLES_METADATA[2], usersCount: userCount },
    {
      id: 'role-org-owner',
      name: 'Organization Owner',
      slug: 'org_owner',
      description: 'Team and billing owner within an organization workspace.',
      type: 'custom',
      usersCount: orgOwnerCount,
      permissionsCount: 18,
      totalPermissions: 30,
      status: 'active',
      createdOn: 'Workspace Role',
      lastUpdated: 'Enforced',
      avatarBg: 'from-amber-500 to-orange-600 text-white',
      avatarText: 'O',
      colorScheme: 'amber',
    },
    {
      id: 'role-org-admin',
      name: 'Organization Admin',
      slug: 'org_admin',
      description: 'Manage team members and workspace assets inside an organization.',
      type: 'custom',
      usersCount: orgAdminCount,
      permissionsCount: 15,
      totalPermissions: 30,
      status: 'active',
      createdOn: 'Workspace Role',
      lastUpdated: 'Enforced',
      avatarBg: 'from-cyan-500 to-blue-600 text-white',
      avatarText: 'O',
      colorScheme: 'cyan',
    },
    {
      id: 'role-org-analyst',
      name: 'Organization Analyst',
      slug: 'org_analyst',
      description: 'Investigate alerts, exposures, and reports inside an organization workspace.',
      type: 'custom',
      usersCount: orgAnalystCount,
      permissionsCount: 10,
      totalPermissions: 30,
      status: 'active',
      createdOn: 'Workspace Role',
      lastUpdated: 'Enforced',
      avatarBg: 'from-indigo-600 to-purple-600 text-white',
      avatarText: 'A',
      colorScheme: 'indigo',
    },
  ];

  if (q) {
    const lower = q.toLowerCase();
    roles = roles.filter(
      (r) => r.name.toLowerCase().includes(lower) || r.description.toLowerCase().includes(lower)
    );
  }

  if (status && status !== 'all') {
    roles = roles.filter((r) => r.status.toLowerCase() === status.toLowerCase());
  }

  if (type && type !== 'all') {
    roles = roles.filter((r) => r.type.toLowerCase() === type.toLowerCase());
  }

  res.json({
    data: roles,
    meta: {
      page: 1,
      limit: roles.length,
      total: roles.length,
      totalPages: 1,
    },
  });
}

export async function getRolesSummary(_req: Request, res: Response): Promise<void> {
  const assignedUsers = await User.countDocuments();

  res.json({
    totalRoles: 6,
    customRoles: 3,
    systemRoles: 3,
    totalPermissions: 30,
    assignedUsers,
    changes: {
      totalRoles: 'Platform + Workspace',
      customRoles: 'Organization roles',
      systemRoles: 'super_admin, admin, user',
      totalPermissions: 'Route-enforced RBAC',
      assignedUsers: 'Registered accounts',
    },
  });
}
