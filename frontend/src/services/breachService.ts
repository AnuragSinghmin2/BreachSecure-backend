import { apiClient } from './apiClient';
import {
  ApiResponse,
  BreachCatalogResponse,
  BreachItem,
  BreachQueryFilter,
  BreachStats,
  CatalogSyncStatusDto,
} from '@breachradar/shared';

export const breachService = {
  async getBreaches(params?: BreachQueryFilter): Promise<BreachCatalogResponse> {
    const res = await apiClient.get<ApiResponse<BreachCatalogResponse>>('/breaches', {
      params,
    });
    return (
      res.data.data || {
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 1,
        totalRecordsSum: 0,
        breaches: [],
        lastSyncedAt: null,
      }
    );
  },

  async getBreachByName(idOrName: string): Promise<BreachItem> {
    const res = await apiClient.get<ApiResponse<BreachItem>>(
      `/breaches/${encodeURIComponent(idOrName)}`
    );
    if (!res.data.data) {
      throw new Error(res.data.message || 'Breach not found');
    }
    return res.data.data;
  },

  async getBreachStats(options?: {
    includeNoise?: boolean;
    includeFabricated?: boolean;
    includeSpamList?: boolean;
  }): Promise<BreachStats> {
    const res = await apiClient.get<ApiResponse<BreachStats>>('/breaches/stats', {
      params: options,
    });
    return (
      res.data.data || {
        totalBreaches: 0,
        totalRecords: 0,
        totalDataClasses: 0,
        topDataClasses: [],
        topIndustries: [],
        breachesByYear: [],
        sourceCounts: { xposedornot: 0, haveibeenpwned: 0, merged: 0 },
        excludedCounts: { fabricated: 0, spamList: 0 },
        lastSyncedAt: null,
      }
    );
  },

  async getSyncStatus(): Promise<CatalogSyncStatusDto> {
    const res = await apiClient.get<ApiResponse<CatalogSyncStatusDto>>('/breaches/sync-status');
    if (!res.data.data) {
      throw new Error(res.data.message || 'Failed to load catalog sync status');
    }
    return res.data.data;
  },
};
