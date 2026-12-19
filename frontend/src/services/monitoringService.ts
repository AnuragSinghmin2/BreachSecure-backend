import { apiClient } from './apiClient';
import {
  ApiResponse,
  MonitoringOverviewDto,
  ScansQueryFilter,
  ScansListResponse,
  ManualScanResponse,
} from '@breachradar/shared';

export const monitoringService = {
  async getOverview(): Promise<MonitoringOverviewDto> {
    const res = await apiClient.get<ApiResponse<MonitoringOverviewDto>>('/monitoring/overview');
    return (
      res.data.data || {
        totalTargets: 0,
        activeTargets: 0,
        clean: 0,
        exposed: 0,
        scanFailed: 0,
        notSupported: 0,
        neverScanned: 0,
        lastScanAt: null,
        activeScans: 0,
        queueStatus: 'online',
      }
    );
  },

  async getScans(filter: ScansQueryFilter = {}): Promise<ScansListResponse> {
    const res = await apiClient.get<ApiResponse<ScansListResponse>>('/scans', {
      params: filter,
    });
    return res.data.data || { scans: [], total: 0, page: 1, limit: 10, totalPages: 1 };
  },

  async triggerScan(): Promise<ManualScanResponse> {
    const res = await apiClient.post<ApiResponse<ManualScanResponse>>('/scans');
    return res.data.data || (res.data as any);
  },
};
