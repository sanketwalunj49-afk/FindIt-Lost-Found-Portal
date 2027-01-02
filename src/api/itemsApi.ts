import type { DropOffPoint, ItemCategory, ItemStatus, ItemType } from '../types/findit';
import { apiRequest } from './client';

export interface UploadedMediaDTO {
  id: string;
  url: string | null;
  mimeType: string;
  originalSizeBytes: number;
  sanitizedSizeBytes: number;
  bytesRemoved: number;
  exifStripped: boolean;
  removed: boolean;
}

export interface ApiItemDTO {
  id: string;
  code: string;
  communityId: string;
  type: ItemType;
  title: string;
  category: ItemCategory;
  isSensitive: boolean;
  sensitiveAcknowledged: boolean;
  publicDescription: string;
  privateIdentifyingDetail?: string | null;
  verificationQuestion: string | null;
  dateOccurred: string;
  locationZone: string;
  approxCoords: { lat: number; lng: number } | null;
  storageMethod: 'with_finder' | 'drop_off' | null;
  dropOffPointId: string | null;
  custodianName: string | null;
  custodyConfirmedAt: string | null;
  media: UploadedMediaDTO[];
  exifStripped: boolean;
  reporterId: string;
  reporterDisplayName: string;
  status: ItemStatus;
  adminVerified: boolean;
  estimatedValue: string | null;
  flagCount: number;
  hiddenReason: string | null;
  renewCount: number;
  version: number;
  statusHistory: {
    status: ItemStatus;
    timestamp: string;
    actorName: string;
    note: string;
  }[];
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApiCandidateMatchDTO {
  item: ApiItemDTO;
  score: number;
  reasons: string[];
}

export const dropOffPointsApi = {
  async list(activeOnly = true): Promise<DropOffPoint[]> {
    const res = await apiRequest<{ dropOffPoints: DropOffPoint[] }>(
      `/drop-off-points?activeOnly=${activeOnly ? 'true' : 'false'}`
    );
    return res.data.dropOffPoints;
  },

  async create(payload: {
    name: string;
    location: string;
    hours: string;
    active?: boolean;
  }): Promise<DropOffPoint> {
    const res = await apiRequest<{ dropOffPoint: DropOffPoint }>('/drop-off-points', {
      method: 'POST',
      body: payload,
    });
    return res.data.dropOffPoint;
  },

  async update(
    pointId: string,
    payload: { name?: string; location?: string; hours?: string; active?: boolean }
  ): Promise<DropOffPoint> {
    const res = await apiRequest<{ dropOffPoint: DropOffPoint }>(
      `/drop-off-points/${encodeURIComponent(pointId)}`,
      {
        method: 'PATCH',
        body: payload,
      }
    );
    return res.data.dropOffPoint;
  },
};

export const itemsApi = {
  async uploadMedia(dataUrl: string): Promise<UploadedMediaDTO> {
    const res = await apiRequest<{ media: UploadedMediaDTO }>('/items/media', {
      method: 'POST',
      body: { dataUrl },
    });
    return res.data.media;
  },

  async flagMedia(mediaId: string, reason: string): Promise<{ flagged: boolean; flagCount: number }> {
    const res = await apiRequest<{ flagged: boolean; flagCount: number }>(
      `/items/media/${encodeURIComponent(mediaId)}/flag`,
      {
        method: 'POST',
        body: { reason },
      }
    );
    return res.data;
  },

  async removeMedia(mediaId: string, reason: string): Promise<{ removed: boolean }> {
    const res = await apiRequest<{ removed: boolean }>(
      `/items/media/${encodeURIComponent(mediaId)}`,
      {
        method: 'DELETE',
        body: { reason },
      }
    );
    return res.data;
  },

  async create(
    payload: {
      type: ItemType;
      title: string;
      category: ItemCategory;
      publicDescription: string;
      privateIdentifyingDetail?: string;
      verificationQuestion?: string;
      dateOccurred: string;
      locationZone: string;
      approxCoords?: { lat: number; lng: number };
      storageMethod?: 'with_finder' | 'drop_off';
      dropOffPointId?: string;
      mediaIds: string[];
      estimatedValue?: string;
      sensitiveAcknowledged?: boolean;
      confirmDuplicate?: boolean;
      idempotencyKey?: string;
      honeypot?: string;
    }
  ): Promise<{
    item: ApiItemDTO;
    candidateMatches: ApiCandidateMatchDTO[];
    warnings: string[];
    idempotentReplay: boolean;
  }> {
    const res = await apiRequest<{
      item: ApiItemDTO;
      candidateMatches: ApiCandidateMatchDTO[];
      warnings: string[];
      idempotentReplay: boolean;
    }>('/items', {
      method: 'POST',
      body: payload,
    });
    return res.data;
  },

  async list(params?: {
    type?: ItemType;
    category?: ItemCategory;
    status?: ItemStatus;
    mine?: boolean;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    items: ApiItemDTO[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const qs = new URLSearchParams();
    if (params?.type) qs.set('type', params.type);
    if (params?.category) qs.set('category', params.category);
    if (params?.status) qs.set('status', params.status);
    if (params?.mine) qs.set('mine', 'true');
    if (params?.search) qs.set('search', params.search);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiRequest<{
      items: ApiItemDTO[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/items${suffix}`);
    return res.data;
  },

  async getById(itemId: string): Promise<ApiItemDTO> {
    const res = await apiRequest<{ item: ApiItemDTO }>(`/items/${encodeURIComponent(itemId)}`);
    return res.data.item;
  },

  async update(
    itemId: string,
    payload: {
      version: number;
      title?: string;
      category?: ItemCategory;
      publicDescription?: string;
      privateIdentifyingDetail?: string;
      verificationQuestion?: string;
      dateOccurred?: string;
      locationZone?: string;
      approxCoords?: { lat: number; lng: number } | null;
      estimatedValue?: string | null;
      mediaIds?: string[];
    }
  ): Promise<{
    item: ApiItemDTO;
    candidateMatches: ApiCandidateMatchDTO[];
    warnings: string[];
  }> {
    const res = await apiRequest<{
      item: ApiItemDTO;
      candidateMatches: ApiCandidateMatchDTO[];
      warnings: string[];
    }>(`/items/${encodeURIComponent(itemId)}`, {
      method: 'PATCH',
      body: payload,
    });
    return res.data;
  },

  async updateStatus(
    itemId: string,
    status: ItemStatus,
    options?: { note?: string; reason?: string }
  ): Promise<ApiItemDTO> {
    const res = await apiRequest<{ item: ApiItemDTO }>(
      `/items/${encodeURIComponent(itemId)}/status`,
      {
        method: 'POST',
        body: { status, ...options },
      }
    );
    return res.data.item;
  },

  async renew(itemId: string): Promise<ApiItemDTO> {
    const res = await apiRequest<{ item: ApiItemDTO }>(
      `/items/${encodeURIComponent(itemId)}/renew`,
      {
        method: 'POST',
        body: {},
      }
    );
    return res.data.item;
  },

  async confirmCustody(itemId: string): Promise<ApiItemDTO> {
    const res = await apiRequest<{ item: ApiItemDTO }>(
      `/items/${encodeURIComponent(itemId)}/confirm-custody`,
      {
        method: 'POST',
        body: {},
      }
    );
    return res.data.item;
  },

  async remove(itemId: string, reason?: string): Promise<{ removed: boolean; code: string }> {
    const res = await apiRequest<{ removed: boolean; code: string }>(
      `/items/${encodeURIComponent(itemId)}`,
      {
        method: 'DELETE',
        body: reason ? { reason } : {},
      }
    );
    return res.data;
  },

  async listReplies(itemId: string): Promise<ItemReplyDTO[]> {
    const res = await apiRequest<{ replies: ItemReplyDTO[] }>(
      `/items/${encodeURIComponent(itemId)}/replies`
    );
    return res.data.replies;
  },

  async addReply(
    itemId: string,
    message: string
  ): Promise<{ reply: ItemReplyDTO; warning: string | null }> {
    const res = await apiRequest<{ reply: ItemReplyDTO; warning: string | null }>(
      `/items/${encodeURIComponent(itemId)}/replies`,
      {
        method: 'POST',
        body: { message },
      }
    );
    return res.data;
  },

  async deleteReply(itemId: string, replyId: string): Promise<{ deleted: boolean }> {
    const res = await apiRequest<{ deleted: boolean }>(
      `/items/${encodeURIComponent(itemId)}/replies/${encodeURIComponent(replyId)}`,
      { method: 'DELETE' }
    );
    return res.data;
  },
};

export interface ItemReplyDTO {
  id: string;
  communityId: string;
  itemId: string;
  authorId: string;
  authorDisplayName: string;
  authorIsOwner: boolean;
  message: string;
  flaggedPattern: 'phone' | 'link' | null;
  createdAt: string;
}
