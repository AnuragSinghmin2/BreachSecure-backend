export interface AdminErrorBody {
  error: {
    code: string;
    message: string;
  };
}

export interface ListMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  data: T[];
  meta: ListMeta;
}

export interface SidebarCounts {
  pendingVerifications: number;
  openLewUsers: number;
  openAlerts: number;
  openTickets?: number;
  hasNewAuditLogs?: boolean;
  newAuditLogsCount?: number;
  totalUsers?: number;
  totalTeams?: number;
}

export type AdminRole = 'user' | 'admin' | 'super_admin';
