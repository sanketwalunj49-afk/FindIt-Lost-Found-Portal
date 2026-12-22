import type {
  AuditLogEntry,
  Community,
  CommunityMember,
  CommunitySettings,
  CommunityType,
} from '../types/findit';
import { apiRequest } from './client';

export const communitiesApi = {
  async listPublic(): Promise<Community[]> {
    const res = await apiRequest<{ communities: Community[] }>('/communities', {
      auth: false,
    });
    return res.data.communities;
  },

  async listAll(includeArchived = true): Promise<Community[]> {
    const res = await apiRequest<{ communities: Community[] }>(
      `/communities/all?includeArchived=${includeArchived ? 'true' : 'false'}`
    );
    return res.data.communities;
  },

  async resolveByEmail(email: string): Promise<{
    matchedCommunity: Community | null;
    publicAlternatives: Community[];
  }> {
    const res = await apiRequest<{
      matchedCommunity: Community | null;
      publicAlternatives: Community[];
    }>(`/communities/resolve-domain?email=${encodeURIComponent(email)}`, {
      auth: false,
    });
    return res.data;
  },

  async create(payload: {
    name: string;
    shortName: string;
    type: CommunityType;
    allowedDomains: string[];
    zones: string[];
    initialAdminEmail?: string;
    initialAdminName?: string;
  }): Promise<{
    community: Community;
    invitedAdminEmail?: string;
    devInviteToken?: string;
  }> {
    const res = await apiRequest<{ community: Community; invitedAdminEmail?: string }>(
      '/communities',
      {
        method: 'POST',
        body: payload,
      }
    );
    return {
      ...res.data,
      devInviteToken: res.meta.devInviteToken,
    };
  },

  async update(
    communityId: string,
    payload: {
      name?: string;
      shortName?: string;
      status?: 'active' | 'suspended' | 'archived';
      allowedDomains?: string[];
      zones?: string[];
      reason?: string;
    }
  ): Promise<Community> {
    const res = await apiRequest<{ community: Community }>(`/communities/${communityId}`, {
      method: 'PATCH',
      body: payload,
    });
    return res.data.community;
  },

  async updateSettings(
    communityId: string,
    settings: CommunitySettings,
    reason: string
  ): Promise<Community> {
    const res = await apiRequest<{ community: Community }>(`/communities/${communityId}/settings`, {
      method: 'PATCH',
      body: { settings, reason },
    });
    return res.data.community;
  },

  async listMembers(communityId: string, search?: string): Promise<CommunityMember[]> {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    const res = await apiRequest<{ members: CommunityMember[] }>(
      `/communities/${communityId}/members${qs}`
    );
    return res.data.members;
  },

  async updateMemberRole(
    communityId: string,
    userId: string,
    role: 'member' | 'admin',
    reason: string
  ): Promise<CommunityMember> {
    const res = await apiRequest<{ member: CommunityMember }>(
      `/communities/${communityId}/members/${userId}/role`,
      {
        method: 'PATCH',
        body: { role, reason },
      }
    );
    return res.data.member;
  },

  async warnMember(
    communityId: string,
    userId: string,
    reason: string
  ): Promise<{ warned: boolean; userId: string }> {
    const res = await apiRequest<{ warned: boolean; userId: string }>(
      `/communities/${communityId}/members/${userId}/warn`,
      {
        method: 'POST',
        body: { reason },
      }
    );
    return res.data;
  },

  async lockAccount(
    communityId: string,
    userId: string,
    reason: string
  ): Promise<{ locked: boolean; userId: string }> {
    const res = await apiRequest<{ locked: boolean; userId: string }>(
      `/communities/${communityId}/members/${userId}/lock`,
      {
        method: 'POST',
        body: { reason },
      }
    );
    return res.data;
  },

  async updateMemberStatus(
    communityId: string,
    userId: string,
    status: 'active' | 'suspended',
    reason: string
  ): Promise<CommunityMember> {
    const res = await apiRequest<{ member: CommunityMember }>(
      `/communities/${communityId}/members/${userId}/status`,
      {
        method: 'PATCH',
        body: { status, reason },
      }
    );
    return res.data.member;
  },

  async listAuditLogs(communityId: string, limit = 50): Promise<AuditLogEntry[]> {
    const res = await apiRequest<{ auditLogs: AuditLogEntry[] }>(
      `/communities/${communityId}/audit-logs?limit=${limit}`
    );
    return res.data.auditLogs;
  },
};
