import type {
  Community,
  ConsentHistoryEntry,
  DirectoryUser,
  MembershipRecord,
  NotificationPreferences,
  PublicUser,
  User,
  UserHistory,
} from '../types/findit';
import { apiRequest } from './client';

export interface UserProfileResponse {
  user: User;
  memberships: MembershipRecord[];
  activeCommunity: Community | null;
  securityEmailsLocked: boolean;
  retentionPolicyDays: number;
}

export interface ConsentResponse {
  consentVersion: string;
  consentTimestamp: string;
  consentHistory: ConsentHistoryEntry[];
}

export interface DeletionRequestResponse {
  deletionRequestedAt: string;
  deletionScheduledFor: string;
  deletionReason: string | null;
  message: string;
}

export const usersApi = {
  async getMe(): Promise<UserProfileResponse> {
    const res = await apiRequest<UserProfileResponse>('/users/me');
    return res.data;
  },

  async updateProfile(payload: {
    displayName?: string;
    titleOrUnit?: string;
    avatarUrl?: string | null;
  }): Promise<User> {
    const res = await apiRequest<{ user: User }>('/users/me/profile', {
      method: 'PATCH',
      body: payload,
    });
    return res.data.user;
  },

  async updatePreferences(
    prefs: Partial<NotificationPreferences>
  ): Promise<{ notificationPrefs: NotificationPreferences; securityEmailsLocked: boolean }> {
    const res = await apiRequest<{
      notificationPrefs: NotificationPreferences;
      securityEmailsLocked: boolean;
    }>('/users/me/preferences', {
      method: 'PATCH',
      body: prefs,
    });
    return res.data;
  },

  async getConsent(): Promise<ConsentResponse> {
    const res = await apiRequest<ConsentResponse>('/users/me/consent');
    return res.data;
  },

  async recordConsent(version: string, accepted: true): Promise<ConsentResponse> {
    const res = await apiRequest<ConsentResponse>('/users/me/consent', {
      method: 'POST',
      body: { version, accepted },
    });
    return res.data;
  },

  async getHistory(): Promise<UserHistory> {
    const res = await apiRequest<UserHistory>('/users/me/history');
    return res.data;
  },

  async exportData(): Promise<Record<string, unknown>> {
    const res = await apiRequest<{ export: Record<string, unknown> }>('/users/me/export');
    return res.data.export;
  },

  async requestDeletion(reason?: string): Promise<DeletionRequestResponse> {
    const res = await apiRequest<DeletionRequestResponse>('/users/me/deletion-request', {
      method: 'POST',
      body: reason ? { reason } : {},
    });
    return res.data;
  },

  async cancelDeletion(): Promise<{ cancelled: boolean }> {
    const res = await apiRequest<{ cancelled: boolean }>('/users/me/deletion-request', {
      method: 'DELETE',
    });
    return res.data;
  },

  async listBlocked(): Promise<PublicUser[]> {
    const res = await apiRequest<{ blockedUsers: PublicUser[] }>('/users/me/blocked');
    return res.data.blockedUsers;
  },

  async blockUser(
    targetUserId: string
  ): Promise<{ blockedUserIds: string[]; blockedUsers: PublicUser[] }> {
    const res = await apiRequest<{ blockedUserIds: string[]; blockedUsers: PublicUser[] }>(
      '/users/me/blocked',
      {
        method: 'POST',
        body: { targetUserId },
      }
    );
    return res.data;
  },

  async unblockUser(
    targetUserId: string
  ): Promise<{ blockedUserIds: string[]; blockedUsers: PublicUser[] }> {
    const res = await apiRequest<{ blockedUserIds: string[]; blockedUsers: PublicUser[] }>(
      `/users/me/blocked/${encodeURIComponent(targetUserId)}`,
      {
        method: 'DELETE',
      }
    );
    return res.data;
  },

  async listCommunityDirectory(search?: string, limit = 25): Promise<DirectoryUser[]> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (search?.trim()) params.set('search', search.trim());
    const res = await apiRequest<{ members: DirectoryUser[] }>(
      `/users/community-members?${params.toString()}`
    );
    return res.data.members;
  },

  async getPublicProfile(userId: string): Promise<PublicUser> {
    const res = await apiRequest<{ profile: PublicUser }>(
      `/users/${encodeURIComponent(userId)}/public`
    );
    return res.data.profile;
  },
};
