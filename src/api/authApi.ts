import type { Community, MembershipRecord, User } from '../types/findit';
import { apiRequest, setAccessToken, type ApiSuccessEnvelope } from './client';

export interface AuthSessionPayload {
  accessToken: string;
  expiresInSeconds: number;
  user: User;
  activeCommunity: Community;
  accessibleCommunities: Community[];
  memberships: MembershipRecord[];
}

export interface RegisterResponseData {
  pendingVerificationEmail?: string;
  community: Community;
  verificationExpiresAt?: string;
  emailQueued?: boolean;
  autoActivated?: boolean;
  accessToken?: string;
  expiresInSeconds?: number;
  user?: User;
  activeCommunity?: Community;
  accessibleCommunities?: Community[];
  memberships?: MembershipRecord[];
}

export interface MeResponseData {
  user: User;
  activeCommunity: Community;
  accessibleCommunities: Community[];
  memberships: MembershipRecord[];
}

export const authApi = {
  async register(payload: {
    fullName: string;
    email: string;
    phoneNumber?: string;
    password: string;
    confirmPassword?: string;
    communityId?: string;
    consentAccepted: boolean;
    honeypot?: string;
  }): Promise<ApiSuccessEnvelope<RegisterResponseData>> {
    const res = await apiRequest<RegisterResponseData>('/auth/register', {
      method: 'POST',
      body: payload,
      auth: false,
    });
    if (res.data.autoActivated && res.data.accessToken) {
      setAccessToken(res.data.accessToken);
    }
    return res;
  },

  async verifyEmail(token: string): Promise<ApiSuccessEnvelope<AuthSessionPayload & { purpose: string }>> {
    const res = await apiRequest<AuthSessionPayload & { purpose: string }>('/auth/verify-email', {
      method: 'POST',
      body: { token },
      auth: false,
    });
    setAccessToken(res.data.accessToken);
    return res;
  },

  async resendVerification(
    email: string,
    purpose: 'verify_email' | 'join_community' = 'verify_email'
  ): Promise<ApiSuccessEnvelope<{ sent: boolean; emailQueued?: boolean; expiresAt?: string }>> {
    return apiRequest<{ sent: boolean; emailQueued?: boolean; expiresAt?: string }>(
      '/auth/resend-verification',
      {
        method: 'POST',
        body: { email, purpose },
        auth: false,
      }
    );
  },

  async login(payload: {
    email: string;
    password: string;
    honeypot?: string;
  }): Promise<ApiSuccessEnvelope<AuthSessionPayload>> {
    const res = await apiRequest<AuthSessionPayload>('/auth/login', {
      method: 'POST',
      body: payload,
      auth: false,
    });
    setAccessToken(res.data.accessToken);
    return res;
  },

  async adminLogin(payload: {
    email: string;
    password: string;
    honeypot?: string;
  }): Promise<ApiSuccessEnvelope<AuthSessionPayload>> {
    const res = await apiRequest<AuthSessionPayload>('/auth/admin/login', {
      method: 'POST',
      body: payload,
      auth: false,
    });
    setAccessToken(res.data.accessToken);
    return res;
  },

  async changePassword(payload: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }): Promise<ApiSuccessEnvelope<{ user: User; mustChangePassword: boolean }>> {
    return apiRequest<{ user: User; mustChangePassword: boolean }>('/auth/change-password', {
      method: 'POST',
      body: payload,
      auth: true,
    });
  },

  async refresh(): Promise<ApiSuccessEnvelope<AuthSessionPayload>> {
    const res = await apiRequest<AuthSessionPayload>('/auth/refresh', {
      method: 'POST',
      body: {},
      auth: false,
      retryOnUnauthorized: false,
    });
    setAccessToken(res.data.accessToken);
    return res;
  },

  async logout(): Promise<void> {
    try {
      await apiRequest('/auth/logout', {
        method: 'POST',
        body: {},
        auth: true,
        retryOnUnauthorized: false,
      });
    } finally {
      setAccessToken(null);
    }
  },

  async logoutAll(): Promise<void> {
    try {
      await apiRequest('/auth/logout-all', {
        method: 'POST',
        body: {},
        auth: true,
        retryOnUnauthorized: false,
      });
    } finally {
      setAccessToken(null);
    }
  },

  async forgotPassword(
    email: string
  ): Promise<ApiSuccessEnvelope<{ accepted: boolean; emailQueued?: boolean; message: string }>> {
    return apiRequest<{ accepted: boolean; emailQueued?: boolean; message: string }>(
      '/auth/forgot-password',
      {
        method: 'POST',
        body: { email },
        auth: false,
      }
    );
  },

  async resetPassword(token: string, newPassword: string): Promise<ApiSuccessEnvelope<{ reset: boolean }>> {
    return apiRequest<{ reset: boolean }>('/auth/reset-password', {
      method: 'POST',
      body: { token, newPassword },
      auth: false,
    });
  },

  async me(): Promise<ApiSuccessEnvelope<MeResponseData>> {
    return apiRequest<MeResponseData>('/auth/me');
  },

  async switchCommunity(communityId: string): Promise<ApiSuccessEnvelope<AuthSessionPayload>> {
    const res = await apiRequest<AuthSessionPayload>('/auth/switch-community', {
      method: 'POST',
      body: { communityId },
    });
    setAccessToken(res.data.accessToken);
    return res;
  },

  async joinCommunity(
    communityId: string,
    email: string
  ): Promise<
    ApiSuccessEnvelope<{ pendingEmail: string; community: Community; emailQueued?: boolean }>
  > {
    return apiRequest<{ pendingEmail: string; community: Community; emailQueued?: boolean }>(
      '/auth/join-community',
      {
        method: 'POST',
        body: { communityId, email },
      }
    );
  },
};
