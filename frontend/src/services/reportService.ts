import { api, apiClient } from './apiClient';
import {
  ReportDto,
  CreateReportInput,
  ReportListResponse,
} from '@breachradar/shared';

export const reportService = {
  /**
   * List the user's reports with pagination and usage stats.
   */
  async listReports(page = 1, limit = 10): Promise<ReportListResponse> {
    return api.get<ReportListResponse>(`/reports?page=${page}&limit=${limit}`);
  },

  /**
   * Request generation of a new security report.
   */
  async createReport(input: CreateReportInput): Promise<ReportDto> {
    return api.post<ReportDto>('/reports', input);
  },

  /**
   * Fetch single report status and details.
   */
  async getReport(id: string): Promise<ReportDto> {
    return api.get<ReportDto>(`/reports/${id}`);
  },

  /**
   * Download a generated report file as an attachment.
   */
  async downloadReport(id: string, fallbackFileName?: string): Promise<void> {
    const response = await apiClient.get(`/reports/${id}/download`, {
      responseType: 'blob',
    });

    // Extract filename from Content-Disposition header if available
    let fileName = fallbackFileName || 'report';
    const disposition = response.headers['content-disposition'];
    if (disposition) {
      const match = disposition.match(/filename="?([^"]+)"?/);
      if (match && match[1]) {
        fileName = match[1];
      }
    }

    const contentType = response.headers['content-type'];
    const mimeType = typeof contentType === 'string' ? contentType : 'application/octet-stream';
    const blob = new Blob([response.data], {
      type: mimeType,
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  },

  /**
   * Delete a report document and its storage file.
   */
  async deleteReport(id: string): Promise<void> {
    await api.delete(`/reports/${id}`);
  },
};
