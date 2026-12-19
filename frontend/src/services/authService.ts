import { apiClient } from './apiClient';
import { ApiResponse, AuthUserResponse, SignupPersona } from '@breachradar/shared';

export const authService = {
  async register(name: string, email: string, password: string, signupPersona: SignupPersona): Promise<AuthUserResponse> {
    const response = await apiClient.post<ApiResponse<AuthUserResponse>>('/auth/register', {
      name,
      email,
      password,
      signupPersona,
    });
    return response.data.data!;
  },

  async login(email: string, password: string): Promise<AuthUserResponse> {
    const response = await apiClient.post<ApiResponse<AuthUserResponse>>('/auth/login', {
      email,
      password,
    });
    return response.data.data!;
  },

  async logout(): Promise<void> {
    await apiClient.post('/auth/logout');
  },

  async me(): Promise<AuthUserResponse> {
    const response = await apiClient.get<ApiResponse<AuthUserResponse>>('/auth/me');
    return response.data.data!;
  },

  async forgotPassword(email: string): Promise<string> {
    const response = await apiClient.post<ApiResponse<null>>('/auth/forgot-password', { email });
    return response.data.message || 'Password reset link sent.';
  },

  async resetPassword(token: string, password: string): Promise<string> {
    const response = await apiClient.post<ApiResponse<null>>('/auth/reset-password', {
      token,
      password,
    });
    return response.data.message || 'Password reset successfully.';
  },

  async verifyEmail(token: string): Promise<string> {
    const response = await apiClient.get<ApiResponse<null>>(`/auth/verify-email?token=${encodeURIComponent(token)}`);
    return response.data.message || 'Email verified successfully.';
  },

  async resendVerification(email: string): Promise<string> {
    const response = await apiClient.post<ApiResponse<null>>('/auth/resend-verification', {
      email,
    });
    return response.data.message || 'Verification email sent.';
  },
};
