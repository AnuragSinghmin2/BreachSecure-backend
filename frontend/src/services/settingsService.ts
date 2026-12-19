import { apiClient } from './apiClient';
import {
  ApiResponse,
  NotificationPreferencesDto,
  PrivacyPreferencesDto,
  SettingsOverviewDto,
  SignupPersona,
} from '@breachradar/shared';

export const settingsService = {
  async getOverview(): Promise<SettingsOverviewDto> {
    const res = await apiClient.get<ApiResponse<SettingsOverviewDto>>('/settings');
    if (!res.data.data) throw new Error('Failed to load settings');
    return res.data.data;
  },

  async updateProfile(input: { name: string; signupPersona?: SignupPersona }) {
    const res = await apiClient.patch<ApiResponse<{ user: any }>>('/settings/profile', input);
    return res.data.data?.user;
  },

  async changePassword(input: { currentPassword: string; newPassword: string }) {
    const res = await apiClient.post<ApiResponse<{ revokedOtherSessions: number }>>(
      '/settings/password',
      input
    );
    return res.data.data;
  },

  async updateNotificationPreferences(
    input: Partial<NotificationPreferencesDto> & { notificationsEnabled?: boolean }
  ) {
    const res = await apiClient.patch<
      ApiResponse<{ notificationsEnabled: boolean; notificationPreferences: NotificationPreferencesDto }>
    >('/settings/notifications', input);
    return res.data.data;
  },

  async updatePrivacyPreferences(input: Partial<PrivacyPreferencesDto>) {
    const res = await apiClient.patch<ApiResponse<PrivacyPreferencesDto>>(
      '/settings/privacy',
      input
    );
    return res.data.data;
  },

  async revokeSession(sessionId: string): Promise<void> {
    await apiClient.delete(`/settings/sessions/${sessionId}`);
  },

  async revokeOtherSessions(): Promise<{ revokedCount: number }> {
    const res = await apiClient.post<ApiResponse<{ revokedCount: number }>>(
      '/settings/sessions/revoke-others'
    );
    return res.data.data || { revokedCount: 0 };
  },

  async exportData(): Promise<Blob> {
    const res = await apiClient.get('/settings/export', {
      responseType: 'blob',
    });
    return res.data;
  },

  async deleteAccount(input: { currentPassword: string; confirmationText: string }): Promise<void> {
    await apiClient.post('/settings/account/delete', input);
  },
};
