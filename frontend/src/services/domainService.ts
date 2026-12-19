import { apiClient } from './apiClient';
import {
  ApiResponse,
  DomainDto,
  DomainListResponse,
  VerifyDomainResponse,
} from '@breachradar/shared';

export const domainService = {
  async listDomains(): Promise<DomainListResponse> {
    const res = await apiClient.get<ApiResponse<DomainListResponse>>('/domains');
    return (
      res.data.data || {
        domains: [],
        total: 0,
        maxLimit: 1,
        verifiedCount: 0,
        unverifiedCount: 0,
      }
    );
  },

  async addDomain(domain: string): Promise<DomainDto> {
    const res = await apiClient.post<ApiResponse<DomainDto>>('/domains', { domain });
    if (!res.data.data) {
      throw new Error(res.data.message || 'Failed to add domain');
    }
    return res.data.data;
  },

  async verifyDomain(domainId: string): Promise<VerifyDomainResponse> {
    const res = await apiClient.post<ApiResponse<VerifyDomainResponse>>(
      `/domains/${domainId}/verify`
    );
    return (
      res.data.data || {
        success: Boolean(res.data.success),
        status: res.data.success ? 'verified' : 'unverified',
        message: res.data.message || 'Verification completed.',
      }
    );
  },

  async deleteDomain(domainId: string): Promise<{ success: boolean; message: string }> {
    const res = await apiClient.delete<ApiResponse<{ success: boolean; message: string }>>(
      `/domains/${domainId}`
    );
    return res.data.data || { success: true, message: res.data.message || 'Domain deleted.' };
  },
};
