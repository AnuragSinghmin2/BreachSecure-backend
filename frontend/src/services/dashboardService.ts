import { apiClient } from './apiClient';
import { ApiResponse, DashboardSummaryDto } from '@breachradar/shared';

export const dashboardService = {
  async getSummary(refresh = false): Promise<DashboardSummaryDto> {
    const res = await apiClient.get<ApiResponse<DashboardSummaryDto>>('/dashboard/summary', {
      params: refresh ? { refresh: 'true' } : undefined,
    });
    if (!res.data.data) {
      throw new Error(res.data.message || 'No dashboard data returned');
    }
    return res.data.data;
  },
};
