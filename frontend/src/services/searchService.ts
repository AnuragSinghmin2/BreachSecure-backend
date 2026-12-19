import { apiClient } from './apiClient';
import {
  ApiResponse,
  EmailSearchResponse,
  SearchHistoryItem,
  DomainSearchResult,
  DomainExposedAccountsResult,
  DomainSearchHistoryResponse,
  DomainBypassStatusResponse,
} from '@breachradar/shared';

export interface SearchHistoryResponse {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  history: SearchHistoryItem[];
}

export const searchService = {
  async searchEmail(email: string, otp?: string, bypassVerification?: boolean): Promise<EmailSearchResponse> {
    const res = await apiClient.post<ApiResponse<EmailSearchResponse>>('/search/email', {
      email,
      otp: otp?.trim() || undefined,
      bypassVerification: Boolean(bypassVerification),
    });
    if (!res.data.data) {
      throw new Error(res.data.message || 'Failed to search email exposure');
    }
    return res.data.data;
  },

  async requestSearchOtp(email: string): Promise<{ success: boolean; message: string }> {
    const res = await apiClient.post<ApiResponse<{ success: boolean; message: string }>>(
      '/search/email/request-otp',
      { email }
    );
    return res.data.data || { success: true, message: res.data.message || 'Verification code sent.' };
  },

  async getSearchHistory(page = 1, limit = 10): Promise<SearchHistoryResponse> {
    const res = await apiClient.get<ApiResponse<SearchHistoryResponse>>('/search/history', {
      params: { page, limit },
    });
    return res.data.data || { total: 0, page: 1, limit, totalPages: 1, history: [] };
  },

  async searchDomain(domain: string, forceRefresh = false): Promise<DomainSearchResult> {
    const res = await apiClient.post<ApiResponse<DomainSearchResult>>('/search/domain', {
      domain,
      forceRefresh,
    });
    if (!res.data.data) {
      throw new Error(res.data.message || 'Failed to search domain');
    }
    return res.data.data;
  },

  async recheckDomain(domain: string): Promise<DomainSearchResult> {
    const res = await apiClient.post<ApiResponse<DomainSearchResult>>('/search/domain/recheck', {
      domain,
    });
    if (!res.data.data) {
      throw new Error(res.data.message || 'Failed to re-run domain check');
    }
    return res.data.data;
  },

  async scanDomainExposures(domain: string): Promise<DomainExposedAccountsResult> {
    const res = await apiClient.post<ApiResponse<DomainExposedAccountsResult>>(
      '/search/domain/scan-exposures',
      { domain }
    );
    if (!res.data.data) {
      throw new Error(res.data.message || 'Failed to scan domain exposures');
    }
    return res.data.data;
  },

  async getDomainSearchHistory(page = 1, limit = 20): Promise<DomainSearchHistoryResponse> {
    const res = await apiClient.get<ApiResponse<DomainSearchHistoryResponse>>(
      '/search/domain/history',
      {
        params: { page, limit },
      }
    );
    return (
      res.data.data || {
        history: [],
        total: 0,
        page: 1,
        limit,
        totalPages: 1,
      }
    );
  },

  async getDomainBypassStatus(): Promise<DomainBypassStatusResponse> {
    try {
      const res = await apiClient.get<ApiResponse<DomainBypassStatusResponse>>(
        '/search/domain/bypass-status'
      );
      return (
        res.data.data || {
          bypassActive: false,
          environment: 'development',
          allowedFeatures: [],
          notice: '',
        }
      );
    } catch {
      return {
        bypassActive: false,
        environment: 'development',
        allowedFeatures: [],
        notice: '',
      };
    }
  },
};
