import { apiClient } from './apiClient';
import {
  ApiResponse,
  ExposureIntelSummaryResponse,
  ExposureIntelFeedResponse,
  DarkWebMentionsResult,
  IntelFindingsListResponse,
  IntelFindingDto,
  IntelFindingStatus,
  IntelScanResultDto,
  OsintLookupInput,
  OsintLookupResponse,
} from '@breachradar/shared';

export interface FindingsFilterParams {
  category?: string;
  severity?: string;
  status?: string;
  source?: string;
  q?: string;
  page?: number;
  limit?: number;
}

export const exposureIntelService = {
  async getSummary(): Promise<ExposureIntelSummaryResponse> {
    const res = await apiClient.get<ApiResponse<ExposureIntelSummaryResponse>>(
      '/exposure-intel/summary'
    );
    if (!res.data.data) {
      throw new Error(res.data.message || 'Failed to fetch exposure intelligence summary');
    }
    return res.data.data;
  },

  async getLatestFeed(): Promise<ExposureIntelFeedResponse> {
    const res = await apiClient.get<ApiResponse<ExposureIntelFeedResponse>>('/exposure-intel/feed');
    return (
      res.data.data || {
        feed: [],
        total: 0,
        source: 'Unavailable',
        cachedAt: new Date().toISOString(),
      }
    );
  },

  async searchMentions(query: string): Promise<DarkWebMentionsResult> {
    const res = await apiClient.get<ApiResponse<DarkWebMentionsResult>>(
      '/exposure-intel/mentions',
      { params: { q: query } }
    );
    return (
      res.data.data || {
        status: 'provider_not_configured',
        supported: false,
        mentions: [],
        total: 0,
        message:
          'Dark web monitoring is not available with the current data source. A threat-intelligence provider is required.',
      }
    );
  },

  async listFindings(params: FindingsFilterParams = {}): Promise<IntelFindingsListResponse> {
    const res = await apiClient.get<ApiResponse<IntelFindingsListResponse>>(
      '/exposure-intel/findings',
      { params }
    );
    if (!res.data.data) {
      throw new Error(res.data.message || 'Failed to load threat-intelligence findings');
    }
    return res.data.data;
  },

  async getFindingById(id: string): Promise<IntelFindingDto> {
    const res = await apiClient.get<ApiResponse<{ finding: IntelFindingDto }>>(
      `/exposure-intel/findings/${id}`
    );
    if (!res.data.data?.finding) {
      throw new Error(res.data.message || 'Finding not found');
    }
    return res.data.data.finding;
  },

  async updateFindingStatus(id: string, status: IntelFindingStatus): Promise<IntelFindingDto> {
    const res = await apiClient.patch<ApiResponse<{ finding: IntelFindingDto }>>(
      `/exposure-intel/findings/${id}/status`,
      { status }
    );
    if (!res.data.data?.finding) {
      throw new Error(res.data.message || 'Failed to update finding status');
    }
    return res.data.data.finding;
  },

  async triggerIntelScan(): Promise<IntelScanResultDto> {
    const res = await apiClient.post<ApiResponse<IntelScanResultDto>>('/exposure-intel/scan');
    if (!res.data.data) {
      throw new Error(res.data.message || 'Watchlist intel scan failed');
    }
    return res.data.data;
  },

  async lookupOsint(input: OsintLookupInput): Promise<OsintLookupResponse> {
    const res = await apiClient.post<ApiResponse<OsintLookupResponse>>(
      '/exposure-intel/osint/lookup',
      input
    );
    if (!res.data.data) {
      throw new Error(res.data.message || 'OSINT lookup failed');
    }
    return res.data.data;
  },
};
