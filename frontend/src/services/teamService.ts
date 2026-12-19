import { apiClient } from './apiClient';
import { ApiResponse, TeamInvitationDto, TeamMemberDto, TeamOverviewDto } from '@breachradar/shared';

export const teamService = {
  async getOverview(): Promise<TeamOverviewDto> {
    const res = await apiClient.get<ApiResponse<TeamOverviewDto>>('/team');
    if (!res.data.data) throw new Error('Failed to load team details');
    return res.data.data;
  },

  async inviteMember(input: {
    email: string;
    role: 'admin' | 'member' | 'analyst';
  }): Promise<{ invitation: TeamInvitationDto; devInviteToken?: string }> {
    const res = await apiClient.post<
      ApiResponse<{ invitation: TeamInvitationDto; devInviteToken?: string }>
    >('/team/invitations', input);
    if (!res.data.data) throw new Error('Failed to send invitation');
    return res.data.data;
  },

  async acceptInvitation(token: string): Promise<TeamOverviewDto> {
    const res = await apiClient.post<ApiResponse<TeamOverviewDto>>('/team/invitations/accept', {
      token,
    });
    if (!res.data.data) throw new Error('Failed to accept invitation');
    return res.data.data;
  },

  async revokeInvitation(invitationId: string): Promise<void> {
    await apiClient.delete(`/team/invitations/${invitationId}`);
  },

  async updateMemberRole(
    memberId: string,
    role: 'admin' | 'member' | 'analyst'
  ): Promise<TeamMemberDto> {
    const res = await apiClient.patch<ApiResponse<{ member: TeamMemberDto }>>(
      `/team/members/${memberId}`,
      { role }
    );
    if (!res.data.data?.member) throw new Error('Failed to update role');
    return res.data.data.member;
  },

  async removeMember(memberId: string): Promise<void> {
    await apiClient.delete(`/team/members/${memberId}`);
  },
};
