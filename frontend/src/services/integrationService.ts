import {
  CreateIntegrationInput,
  DeliveryLogListResponse,
  IntegrationDto,
  IntegrationListResponse,
  TestIntegrationResponse,
  UpdateIntegrationInput,
} from '@breachradar/shared';
import { api, ApiError } from './apiClient';

export const integrationService = {
  async listIntegrations(): Promise<IntegrationListResponse> {
    return api.get<IntegrationListResponse>('/integrations');
  },

  async createIntegration(
    input: CreateIntegrationInput
  ): Promise<{ integration: IntegrationDto; generatedSecret?: string }> {
    return api.post<{ integration: IntegrationDto; generatedSecret?: string }>(
      '/integrations',
      input
    );
  },

  async updateIntegration(
    id: string,
    input: UpdateIntegrationInput
  ): Promise<{ integration: IntegrationDto }> {
    return api.patch<{ integration: IntegrationDto }>(`/integrations/${id}`, input);
  },

  async deleteIntegration(id: string): Promise<void> {
    await api.delete(`/integrations/${id}`);
  },

  async enableIntegration(id: string): Promise<{ integration: IntegrationDto }> {
    return api.post<{ integration: IntegrationDto }>(`/integrations/${id}/enable`);
  },

  async disableIntegration(id: string): Promise<{ integration: IntegrationDto }> {
    return api.post<{ integration: IntegrationDto }>(`/integrations/${id}/disable`);
  },

  async testIntegration(id: string): Promise<TestIntegrationResponse> {
    try {
      return await api.post<TestIntegrationResponse>(`/integrations/${id}/test`);
    } catch (err) {
      if (err instanceof ApiError && err.statusCode === 503) {
        return {
          success: false,
          status: 'failed',
          message: err.message || 'Integration delivery queue unavailable (Redis offline).',
          httpStatus: null,
          queueAvailable: false,
        };
      }
      throw err;
    }
  },

  async listDeliveries(id: string, page = 1, limit = 15): Promise<DeliveryLogListResponse> {
    return api.get<DeliveryLogListResponse>(
      `/integrations/${id}/deliveries?page=${page}&limit=${limit}`
    );
  },
};
