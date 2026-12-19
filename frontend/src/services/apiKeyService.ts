import {
  ApiKeyDto,
  ApiKeyListResponse,
  ApiKeyUsageResponse,
  CreateApiKeyInput,
  CreateApiKeyResponse,
} from '@breachradar/shared';
import { api } from './apiClient';

export const apiKeyService = {
  async listKeys(): Promise<ApiKeyListResponse> {
    return api.get<ApiKeyListResponse>('/api-keys');
  },

  async createKey(input: CreateApiKeyInput): Promise<CreateApiKeyResponse> {
    return api.post<CreateApiKeyResponse>('/api-keys', input);
  },

  async rotateKey(id: string): Promise<CreateApiKeyResponse> {
    return api.post<CreateApiKeyResponse>(`/api-keys/${encodeURIComponent(id)}/rotate`);
  },

  async revokeKey(id: string): Promise<ApiKeyDto> {
    return api.post<ApiKeyDto>(`/api-keys/${encodeURIComponent(id)}/revoke`);
  },

  async getUsageStats(days = 30): Promise<ApiKeyUsageResponse> {
    return api.get<ApiKeyUsageResponse>(`/api-keys/usage?days=${days}`);
  },
};
