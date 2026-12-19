import { apiClient } from './apiClient';
import {
  ApiResponse,
  AlertDto,
  AlertsQueryFilter,
  AlertsListResponse,
  UnreadAlertsCountResponse,
  AlertStatusState,
} from '@breachradar/shared';

export const alertService = {
  async getAlerts(filter: AlertsQueryFilter = {}): Promise<AlertsListResponse> {
    const res = await apiClient.get<ApiResponse<AlertsListResponse>>('/alerts', {
      params: filter,
    });
    return (
      res.data.data || {
        alerts: [],
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 1,
        unreadCount: 0,
      }
    );
  },

  async getUnreadCount(): Promise<number> {
    try {
      const res = await apiClient.get<ApiResponse<UnreadAlertsCountResponse>>('/alerts/unread-count');
      return res.data.data?.count || 0;
    } catch {
      return 0;
    }
  },

  async updateAlertStatus(id: string, status: AlertStatusState): Promise<AlertDto> {
    const res = await apiClient.patch<ApiResponse<AlertDto>>(`/alerts/${id}`, { status });
    return res.data.data!;
  },

  async bulkMarkRead(ids?: string[], all?: boolean): Promise<{ count: number }> {
    const res = await apiClient.post<ApiResponse<{ count: number }>>('/alerts/bulk-read', {
      ids,
      all,
    });
    return res.data.data || { count: 0 };
  },
};
