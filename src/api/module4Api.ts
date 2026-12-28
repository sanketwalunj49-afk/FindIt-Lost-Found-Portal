import type { ItemCategory, ItemType } from '../types/findit';
import { apiRequest, getAccessToken } from './client';
import type { ApiItemDTO } from './itemsApi';

export interface SavedSearchDTO {
  id: string;
  communityId: string;
  query: string;
  typeFilter: 'all' | ItemType;
  categoryFilter: 'all' | ItemCategory;
  createdAt: string;
}

export interface ApiMatchDTO {
  lostItem: ApiItemDTO;
  foundItem: ApiItemDTO;
  score: number;
  reasons: string[];
}

export const discoveryApi = {
  async search(params: {
    q?: string;
    type?: ItemType;
    category?: ItemCategory;
    zone?: string;
    dropOffPointId?: string;
    dateFrom?: string;
    dateTo?: string;
    lat?: number;
    lng?: number;
    radiusKm?: 1 | 5 | 10 | 25;
    page?: number;
    limit?: number;
  }) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const res = await apiRequest<{
      items: (ApiItemDTO & { distanceKm: number | null })[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/discovery/search?${qs.toString()}`);
    return res.data;
  },

  async listSavedSearches() {
    const res = await apiRequest<{ savedSearches: SavedSearchDTO[] }>('/discovery/saved-searches');
    return res.data.savedSearches;
  },

  async createSavedSearch(payload: {
    query: string;
    typeFilter: 'all' | ItemType;
    categoryFilter: 'all' | ItemCategory;
  }) {
    const res = await apiRequest<{ savedSearch: SavedSearchDTO }>('/discovery/saved-searches', {
      method: 'POST',
      body: payload,
    });
    return res.data.savedSearch;
  },

  async deleteSavedSearch(id: string) {
    return apiRequest<{ deleted: boolean }>(`/discovery/saved-searches/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  async listMatches() {
    const res = await apiRequest<{ matches: ApiMatchDTO[] }>('/discovery/matches');
    return res.data.matches;
  },

  async dismissMatch(lostItemId: string, foundItemId: string) {
    return apiRequest<{ dismissed: boolean }>('/discovery/matches/dismiss', {
      method: 'POST',
      body: { lostItemId, foundItemId },
    });
  },
};

export interface ApiClaimDTO {
  id: string;
  communityId: string;
  itemId: string;
  itemTitle: string;
  itemCode: string;
  finderId: string;
  claimantId: string;
  claimantDisplayName: string;
  status: string;
  resubmissionCount: number;
  decisionReason: string | null;
  requiresAdminApproval: boolean;
  handoverPlace: string | null;
  handoverTime: string | null;
  finderConfirmedHandover: boolean;
  ownerConfirmedHandover: boolean;
  threadId: string | null;
  answerToQuestion?: string;
  uniqueIdentifierDesc?: string;
  proofMediaUrls?: string[];
  createdAt: string;
  updatedAt: string;
}

export const claimsApi = {
  async list(params?: { itemId?: string; status?: string }) {
    const qs = new URLSearchParams();
    if (params?.itemId) qs.set('itemId', params.itemId);
    if (params?.status) qs.set('status', params.status);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiRequest<{ claims: ApiClaimDTO[] }>(`/claims${suffix}`);
    return res.data.claims;
  },

  async submit(payload: {
    itemId: string;
    answerToQuestion: string;
    uniqueIdentifierDesc: string;
    proofMediaIds?: string[];
  }) {
    const res = await apiRequest<{ claim: ApiClaimDTO; threadId: string }>('/claims', {
      method: 'POST',
      body: payload,
    });
    return res.data;
  },

  async decide(
    claimId: string,
    decision: 'approve' | 'reject' | 'escalate' | 'request_more',
    reason?: string
  ) {
    const res = await apiRequest<{ claim: ApiClaimDTO }>(
      `/claims/${encodeURIComponent(claimId)}/decide`,
      { method: 'POST', body: { decision, reason } }
    );
    return res.data.claim;
  },

  async cancel(claimId: string) {
    const res = await apiRequest<{ claim: ApiClaimDTO }>(
      `/claims/${encodeURIComponent(claimId)}/cancel`,
      { method: 'POST', body: {} }
    );
    return res.data.claim;
  },

  async scheduleHandover(claimId: string, place: string, dateTime: string) {
    const res = await apiRequest<{ claim: ApiClaimDTO }>(
      `/claims/${encodeURIComponent(claimId)}/schedule-handover`,
      { method: 'POST', body: { place, dateTime } }
    );
    return res.data.claim;
  },

  async confirmHandover(claimId: string) {
    const res = await apiRequest<{ claim: ApiClaimDTO; itemStatus: string }>(
      `/claims/${encodeURIComponent(claimId)}/confirm-handover`,
      { method: 'POST', body: {} }
    );
    return res.data;
  },

  async dispute(claimId: string, reason: string) {
    const res = await apiRequest<{ claim: ApiClaimDTO }>(
      `/claims/${encodeURIComponent(claimId)}/dispute`,
      { method: 'POST', body: { reason } }
    );
    return res.data.claim;
  },

  async deskReturn(claimId: string, reason: string) {
    const res = await apiRequest<{ claim: ApiClaimDTO; itemStatus: string }>(
      `/claims/${encodeURIComponent(claimId)}/desk-return`,
      { method: 'POST', body: { reason } }
    );
    return res.data;
  },
};

export interface ApiThreadDTO {
  id: string;
  communityId: string;
  itemId: string;
  itemCode: string;
  itemTitle: string;
  claimId: string;
  finderId: string;
  finderDisplayName: string;
  claimantId: string;
  claimantDisplayName: string;
  adminEscalated: boolean;
  closed: boolean;
  lastMessageAt: string;
}

export interface ApiMessageDTO {
  id: string;
  senderId: string;
  senderDisplayName: string;
  text: string;
  flaggedPattern: 'phone' | 'link' | null;
  reported: boolean;
  createdAt: string;
}

export const messagesApi = {
  async listThreads() {
    const res = await apiRequest<{ threads: ApiThreadDTO[] }>('/messages/threads');
    return res.data.threads;
  },

  async getThread(threadId: string) {
    const res = await apiRequest<{
      thread: {
        id: string;
        itemCode: string;
        itemTitle: string;
        finderDisplayName: string;
        claimantDisplayName: string;
        adminEscalated: boolean;
        closed: boolean;
        safeHandoverGuidance: string;
      };
      messages: ApiMessageDTO[];
    }>(`/messages/threads/${encodeURIComponent(threadId)}`);
    return res.data;
  },

  async sendMessage(threadId: string, text: string) {
    const res = await apiRequest<{ message: ApiMessageDTO; warning: string | null }>(
      `/messages/threads/${encodeURIComponent(threadId)}`,
      { method: 'POST', body: { text } }
    );
    return res.data;
  },

  async reportMessage(messageId: string, reason: string) {
    return apiRequest<{ reported: boolean }>(`/messages/${encodeURIComponent(messageId)}/report`, {
      method: 'POST',
      body: { reason },
    });
  },
};

export interface ApiNotificationDTO {
  id: string;
  communityId: string;
  category: 'matches' | 'claims' | 'messages' | 'status' | 'moderation';
  title: string;
  body: string;
  itemId: string | null;
  claimId: string | null;
  threadId: string | null;
  read: boolean;
  createdAt: string;
}

export const notificationsApi = {
  async list(limit = 50) {
    const res = await apiRequest<{ notifications: ApiNotificationDTO[]; unreadCount: number }>(
      `/notifications?limit=${limit}`
    );
    return res.data;
  },

  async markRead(notificationId: string) {
    return apiRequest<{ notification: ApiNotificationDTO }>(
      `/notifications/${encodeURIComponent(notificationId)}/read`,
      { method: 'PATCH' }
    );
  },

  async markAllRead() {
    return apiRequest<{ updatedCount: number }>('/notifications/read-all', { method: 'POST' });
  },
};

export const moderationApi = {
  async flagObject(payload: {
    targetType: 'item' | 'claim' | 'message' | 'user';
    targetId: string;
    targetTitle: string;
    reason: string;
  }) {
    const res = await apiRequest<{
      moderationCase: { id: string; status: string };
      autoHidden: boolean;
    }>('/moderation/flags', { method: 'POST', body: payload });
    return res.data;
  },

  async listCases(params?: { status?: string; targetType?: string }) {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.targetType) qs.set('targetType', params.targetType);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiRequest<{
      cases: {
        id: string;
        targetType: string;
        targetId: string;
        targetTitle: string;
        reporterDisplayName: string;
        reason: string;
        status: string;
        resolutionNote: string | null;
        createdAt: string;
      }[];
    }>(`/moderation/cases${suffix}`);
    return res.data.cases;
  },

  async resolveCase(caseId: string, status: 'In Review' | 'Actioned' | 'Dismissed', note: string) {
    return apiRequest(`/moderation/cases/${encodeURIComponent(caseId)}`, {
      method: 'PATCH',
      body: { status, note },
    });
  },
};

export const reportingApi = {
  async getSummary(params?: { from?: string; to?: string }) {
    const qs = new URLSearchParams();
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiRequest<{
      summary: {
        totalReported: number;
        openItems: number;
        flaggedItems: number;
        returned: number;
        unclaimed: number;
        returnRatePct: number;
        avgTimeToReturnHours: number | null;
        openModerationCases: number;
        pendingClaims: number;
        escalatedClaims: number;
        topCategories: { category: string; count: number }[];
        hotspotZones: { zone: string; count: number }[];
      };
    }>(`/reports/summary${suffix}`);
    return res.data.summary;
  },

  async getPlatformMetrics() {
    const res = await apiRequest<{
      communities: {
        communityId: string;
        name: string;
        type: string;
        status: string;
        memberCount: number;
        totalItems: number;
        returnedItems: number;
        returnRatePct: number;
      }[];
      totals: { communities: number; members: number; items: number; returned: number };
    }>('/reports/platform');
    return res.data;
  },

  async downloadCsv(): Promise<string> {
    const token = getAccessToken();
    const res = await fetch('/api/v1/reports/export-csv', {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('Failed to export community CSV');
    return res.text();
  },
};
