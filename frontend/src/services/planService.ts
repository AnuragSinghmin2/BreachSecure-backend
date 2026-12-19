import { apiClient } from './apiClient';
import { ApiResponse, ISubscriptionPlan } from '@breachradar/shared';

export const planService = {
  async getPlans(): Promise<ISubscriptionPlan[]> {
    const response = await apiClient.get<ApiResponse<ISubscriptionPlan[]>>('/plans');
    return response.data.data || [];
  },

  async getPlanBySlug(slug: string): Promise<ISubscriptionPlan | null> {
    const response = await apiClient.get<ApiResponse<ISubscriptionPlan>>(`/plans/${slug}`);
    return response.data.data || null;
  },
};
