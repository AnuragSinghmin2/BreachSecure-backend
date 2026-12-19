import { apiClient } from './apiClient';
import {
  ApiResponse,
  WatchlistItemDto,
  WatchlistStats,
  WatchlistQueryFilter,
  WatchlistListResponse,
  CreateWatchlistItemInput,
  BulkCreateWatchlistResult,
  WatchlistType,
  WatchlistStatus,
} from '@breachradar/shared';

export const watchlistService = {
  async getWatchlist(filter: WatchlistQueryFilter = {}): Promise<WatchlistListResponse> {
    const res = await apiClient.get<ApiResponse<WatchlistListResponse>>('/watchlist', {
      params: filter,
    });
    return (
      res.data.data || {
        items: [],
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 1,
        stats: {
          total: 0,
          active: 0,
          paused: 0,
          unverified: 0,
          compromised: 0,
          maxLimit: 5,
          usagePercentage: 0,
          typeCounts: { email: 0, domain: 0, keyword: 0, ip: 0 },
          riskCounts: { High: 0, Medium: 0, Low: 0, 'No Risk': 0 },
        },
      }
    );
  },

  async getWatchlistStats(): Promise<WatchlistStats> {
    const res = await apiClient.get<ApiResponse<WatchlistStats>>('/watchlist/stats');
    return (
      res.data.data || {
        total: 0,
        active: 0,
        paused: 0,
        unverified: 0,
        compromised: 0,
        maxLimit: 5,
        usagePercentage: 0,
        typeCounts: { email: 0, domain: 0, keyword: 0, ip: 0 },
        riskCounts: { High: 0, Medium: 0, Low: 0, 'No Risk': 0 },
      }
    );
  },

  async createWatchlistItem(
    input: CreateWatchlistItemInput
  ): Promise<{ item?: WatchlistItemDto; requiresVerification?: boolean; message?: string }> {
    const res = await apiClient.post<ApiResponse<WatchlistItemDto | { requiresVerification: boolean; message: string }>>(
      '/watchlist',
      input
    );

    const data = res.data.data as any;
    if (data && data.requiresVerification) {
      return {
        requiresVerification: true,
        message: data.message || res.data.message,
      };
    }

    return { item: data as WatchlistItemDto };
  },

  async requestWatchlistOtp(email: string): Promise<{ success: boolean; message: string }> {
    const res = await apiClient.post<ApiResponse<{ success: boolean; message: string }>>(
      '/watchlist/request-otp',
      { email }
    );
    return res.data.data || { success: true, message: res.data.message || 'Verification code sent.' };
  },

  async updateWatchlistItem(
    id: string,
    input: { status?: WatchlistStatus; notes?: string }
  ): Promise<WatchlistItemDto> {
    const res = await apiClient.put<ApiResponse<WatchlistItemDto>>(`/watchlist/${id}`, input);
    if (!res.data.data) {
      throw new Error(res.data.message || 'Failed to update watchlist target.');
    }
    return res.data.data;
  },

  async pauseWatchlistItem(id: string): Promise<WatchlistItemDto> {
    const res = await apiClient.patch<ApiResponse<WatchlistItemDto>>(`/watchlist/${id}/pause`);
    if (!res.data.data) {
      throw new Error(res.data.message || 'Failed to pause watchlist target.');
    }
    return res.data.data;
  },

  async resumeWatchlistItem(id: string): Promise<WatchlistItemDto> {
    const res = await apiClient.patch<ApiResponse<WatchlistItemDto>>(`/watchlist/${id}/resume`);
    if (!res.data.data) {
      throw new Error(res.data.message || 'Failed to resume watchlist target.');
    }
    return res.data.data;
  },

  async deleteWatchlistItem(id: string): Promise<void> {
    await apiClient.delete<ApiResponse<null>>(`/watchlist/${id}`);
  },

  async bulkCreateWatchlist(
    items: Array<{ type: WatchlistType; value: string; notes?: string }>
  ): Promise<BulkCreateWatchlistResult> {
    const res = await apiClient.post<ApiResponse<BulkCreateWatchlistResult>>('/watchlist/bulk', {
      items,
    });
    return (
      res.data.data || {
        createdCount: 0,
        skippedCount: 0,
        errors: [],
        items: [],
      }
    );
  },

  async bulkDeleteWatchlist(ids: string[]): Promise<{ deletedCount: number }> {
    const res = await apiClient.post<ApiResponse<{ deletedCount: number }>>('/watchlist/bulk-delete', {
      ids,
    });
    return res.data.data || { deletedCount: 0 };
  },
};
