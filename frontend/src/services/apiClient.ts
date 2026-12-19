import axios, { AxiosError, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';
import { ApiResponse } from '@breachradar/shared';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export class ApiError extends Error {
  statusCode?: number;
  errors?: any[];

  constructor(message: string, statusCode?: number, errors?: any[]) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.errors = errors;
  }
}

// Login state lives in HttpOnly cookies set by the server. Nothing sensitive is stored in localStorage.
export const apiClient = axios.create({
  baseURL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// These endpoints must never trigger a refresh attempt (a 401 here is a real answer, not an expired session).
const NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/verify-email',
  '/auth/resend-verification',
];

// If several requests fail with 401 at the same time, they all wait for ONE refresh call.
let refreshPromise: Promise<void> | null = null;

function refreshSession(): Promise<void> {
  if (!refreshPromise) {
    // Plain axios (not apiClient) so this call does not go through the interceptor below.
    refreshPromise = axios
      .post(`${baseURL}/auth/refresh`, null, { withCredentials: true })
      .then(() => undefined)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<{ message?: string; errors?: any[] }>) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    const url = original?.url || '';

    const canRefresh =
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !NO_REFRESH_PATHS.some((path) => url.includes(path));

    if (canRefresh && original) {
      original._retry = true;
      try {
        await refreshSession();
        return apiClient(original);
      } catch {
        // Refresh failed: the session is really over. Fall through and report the original error.
      }
    }

    const message =
      error.response?.data?.message || error.message || 'An unexpected API error occurred.';
    const statusCode = error.response?.status;
    const errorDetails = error.response?.data?.errors;

    return Promise.reject(new ApiError(message, statusCode, errorDetails));
  }
);

/**
 * Shared typed API wrapper layer for user-facing and common service calls.
 * Automatically unpacks standard ApiResponse<T> payloads or raw responses.
 */
export const api = {
  async get<T = any>(url: string, config?: AxiosRequestConfig): Promise<T> {
    const response = await apiClient.get<ApiResponse<T> | T>(url, config);
    if (response.data && typeof response.data === 'object' && 'data' in response.data) {
      return (response.data as ApiResponse<T>).data as T;
    }
    return response.data as T;
  },

  async post<T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T> {
    const response = await apiClient.post<ApiResponse<T> | T>(url, data, config);
    if (response.data && typeof response.data === 'object' && 'data' in response.data) {
      return (response.data as ApiResponse<T>).data as T;
    }
    return response.data as T;
  },

  async put<T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T> {
    const response = await apiClient.put<ApiResponse<T> | T>(url, data, config);
    if (response.data && typeof response.data === 'object' && 'data' in response.data) {
      return (response.data as ApiResponse<T>).data as T;
    }
    return response.data as T;
  },

  async patch<T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T> {
    const response = await apiClient.patch<ApiResponse<T> | T>(url, data, config);
    if (response.data && typeof response.data === 'object' && 'data' in response.data) {
      return (response.data as ApiResponse<T>).data as T;
    }
    return response.data as T;
  },

  async delete<T = any>(url: string, config?: AxiosRequestConfig): Promise<T> {
    const response = await apiClient.delete<ApiResponse<T> | T>(url, config);
    if (response.data && typeof response.data === 'object' && 'data' in response.data) {
      return (response.data as ApiResponse<T>).data as T;
    }
    return response.data as T;
  },
};
