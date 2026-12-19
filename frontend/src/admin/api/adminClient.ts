import axios, { AxiosError, AxiosInstance } from 'axios';
import type { AdminErrorBody, Paginated, SidebarCounts } from './types';

const adminBaseURL = '/api/admin';

export class AdminApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'AdminApiError';
    this.code = code;
    this.status = status;
  }
}

function readError(error: AxiosError<AdminErrorBody & { message?: string }>): AdminApiError {
  const status = error.response?.status ?? 0;
  const body = error.response?.data;
  const message = body?.error?.message || body?.message || error.message || 'Admin request failed.';
  const code = body?.error?.code || (status === 401 ? 'UNAUTHORIZED' : status === 403 ? 'FORBIDDEN' : 'ERROR');
  return new AdminApiError(message, code, status);
}

export const adminClient: AxiosInstance = axios.create({
  baseURL: adminBaseURL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

adminClient.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const rawAuth = localStorage.getItem('breachradar_auth_v1');
    let token = localStorage.getItem('token') || localStorage.getItem('accessToken');
    if (!token && rawAuth) {
      try {
        const parsed = JSON.parse(rawAuth);
        token = parsed.token || parsed.accessToken;
      } catch {
        // ignore
      }
    }
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

adminClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<AdminErrorBody & { message?: string }>) => Promise.reject(readError(error))
);

export async function fetchSidebarCounts(): Promise<SidebarCounts> {
  const { data } = await adminClient.get<{ data: SidebarCounts }>('/_counts');
  return data.data;
}

export async function fetchAdminList<T>(path: string, params?: Record<string, string | number | undefined>): Promise<Paginated<T>> {
  const { data } = await adminClient.get<Paginated<T>>(path, { params });
  return data;
}

export type PiiRevealResource =
  | 'user'
  | 'audit_log'
  | 'verification_request'
  | 'lew_user'
  | 'support_ticket'
  | 'report'
  | 'invitation';

export async function revealAdminPii(resource: PiiRevealResource, id: string): Promise<Record<string, string>> {
  const { data } = await adminClient.post<{ data: Record<string, string> }>('/pii/reveal', { resource, id });
  return data.data;
}
