import mongoose, { Types } from 'mongoose';
import { assertCommunityId } from '../../common/database/tenant-scope.js';
import { ItemMediaModel, type ItemMediaDocument } from './item-media.model.js';
import { ItemModel, type ItemDocument, type ItemStatus, type ItemType } from './item.model.js';

export interface ItemMediaDTO {
  id: string;
  url: string | null;
  mimeType: string;
  originalSizeBytes: number;
  sanitizedSizeBytes: number;
  bytesRemoved: number;
  exifStripped: boolean;
  removed: boolean;
}

export interface ItemDTO {
  id: string;
  code: string;
  communityId: string;
  type: ItemType;
  title: string;
  category: string;
  isSensitive: boolean;
  sensitiveAcknowledged: boolean;
  publicDescription: string;
  /** Included ONLY for the posting owner or community admin/super_admin (FR-FOUND-02, FR-PRIV-01). */
  privateIdentifyingDetail?: string | null;
  verificationQuestion: string | null;
  dateOccurred: string;
  locationZone: string;
  approxCoords: { lat: number; lng: number } | null;
  storageMethod: 'with_finder' | 'drop_off' | null;
  dropOffPointId: string | null;
  custodianName: string | null;
  custodyConfirmedAt: string | null;
  media: ItemMediaDTO[];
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

export interface CandidateMatchDTO {
  item: ItemDTO;
  score: number;
  reasons: string[];
}

export function toMediaDTO(doc: ItemMediaDocument, apiPrefix = '/api/v1'): ItemMediaDTO {
  return {
    id: doc._id.toString(),
    url: doc.removed ? null : `${apiPrefix}/items/media/${doc._id.toString()}`,
    mimeType: doc.mimeType,
    originalSizeBytes: doc.originalSizeBytes,
    sanitizedSizeBytes: doc.sanitizedSizeBytes,
    bytesRemoved: doc.bytesRemoved,
    exifStripped: doc.exifStripped,
    removed: doc.removed,
  };
}

export function toItemDTO(
  doc: ItemDocument,
  mediaMap: Map<string, ItemMediaDTO>,
  includePrivate = false
): ItemDTO {
  const dto: ItemDTO = {
    id: doc._id.toString(),
    code: doc.code,
    communityId: doc.communityId.toString(),
    type: doc.type,
    title: doc.title,
    category: doc.category,
    isSensitive: doc.isSensitive,
    sensitiveAcknowledged: doc.sensitiveAcknowledged,
    publicDescription: doc.publicDescription,
    verificationQuestion: doc.verificationQuestion,
    dateOccurred: doc.dateOccurred.toISOString(),
    locationZone: doc.locationZone,
    approxCoords: doc.approxCoords ? { lat: doc.approxCoords.lat, lng: doc.approxCoords.lng } : null,
    storageMethod: doc.storageMethod,
    dropOffPointId: doc.dropOffPointId ? doc.dropOffPointId.toString() : null,
    custodianName: doc.custodianName,
    custodyConfirmedAt: doc.custodyConfirmedAt ? doc.custodyConfirmedAt.toISOString() : null,
    media: doc.mediaIds
      .map((id) => mediaMap.get(id.toString()))
      .filter((m): m is ItemMediaDTO => Boolean(m)),
    exifStripped: doc.exifStripped,
    reporterId: doc.reporterId.toString(),
    reporterDisplayName: doc.reporterDisplayName,
    status: doc.status,
    adminVerified: doc.adminVerified,
    estimatedValue: doc.estimatedValue,
    flagCount: doc.flagCount,
    hiddenReason: doc.hiddenReason,
    renewCount: doc.renewCount,
    version: doc.version,
    statusHistory: doc.statusHistory.map((h) => ({
      status: h.status,
      timestamp: new Date(h.timestamp).toISOString(),
      actorName: h.actorName,
      note: h.note,
    })),
    expiresAt: doc.expiresAt.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };

  if (includePrivate) {
    dto.privateIdentifyingDetail = doc.privateIdentifyingDetail ?? null;
  }

  return dto;
}

const EXCLUDED_DEFAULT_STATUSES: ItemStatus[] = ['Resolved', 'Expired', 'Removed', 'Closed'];

export class ItemRepository {
  public async loadMediaMap(
    communityId: string,
    mediaIds: Types.ObjectId[],
    apiPrefix = '/api/v1'
  ): Promise<Map<string, ItemMediaDTO>> {
    const map = new Map<string, ItemMediaDTO>();
    if (mediaIds.length === 0) return map;

    const scoped = assertCommunityId(communityId);
    const docs = await ItemMediaModel.find({
      _id: { $in: mediaIds },
      communityId: scoped,
    });

    for (const doc of docs) {
      map.set(doc._id.toString(), toMediaDTO(doc, apiPrefix));
    }
    return map;
  }

  public async findByIdInCommunity(
    communityId: string,
    itemId: string,
    includePrivate = false
  ): Promise<ItemDocument | null> {
    const scoped = assertCommunityId(communityId);
    if (!Types.ObjectId.isValid(itemId)) return null;
    const query = ItemModel.findOne({ _id: new Types.ObjectId(itemId), communityId: scoped });
    if (includePrivate) {
      query.select('+privateIdentifyingDetail');
    }
    return query;
  }

  public async findByIdempotencyKey(
    communityId: string,
    reporterId: string,
    idempotencyKey: string
  ): Promise<ItemDocument | null> {
    const scoped = assertCommunityId(communityId);
    return ItemModel.findOne({
      communityId: scoped,
      reporterId: new Types.ObjectId(reporterId),
      idempotencyKey,
    }).select('+privateIdentifyingDetail');
  }

  public async countPostsSince(
    communityId: string,
    reporterId: string,
    since: Date
  ): Promise<number> {
    const scoped = assertCommunityId(communityId);
    return ItemModel.countDocuments({
      communityId: scoped,
      reporterId: new Types.ObjectId(reporterId),
      createdAt: { $gte: since },
    });
  }

  public async findRecentDuplicates(
    communityId: string,
    reporterId: string,
    type: ItemType,
    category: string,
    since: Date
  ): Promise<ItemDocument[]> {
    const scoped = assertCommunityId(communityId);
    return ItemModel.find({
      communityId: scoped,
      reporterId: new Types.ObjectId(reporterId),
      type,
      category,
      status: { $nin: ['Removed', 'Expired'] },
      createdAt: { $gte: since },
    }).sort({ createdAt: -1 });
  }

  public async findOppositeCandidates(
    communityId: string,
    oppositeType: ItemType,
    limit = 50
  ): Promise<ItemDocument[]> {
    const scoped = assertCommunityId(communityId);
    return ItemModel.find({
      communityId: scoped,
      type: oppositeType,
      status: { $nin: ['Returned', 'Resolved', 'Closed', 'Expired', 'Removed', 'Under Review'] },
    })
      .sort({ updatedAt: -1 })
      .limit(limit);
  }

  public async listInCommunity(options: {
    communityId: string;
    type?: ItemType;
    category?: string;
    status?: ItemStatus;
    reporterId?: string;
    search?: string;
    isAdmin: boolean;
    page: number;
    limit: number;
  }): Promise<{ docs: ItemDocument[]; total: number }> {
    const scoped = assertCommunityId(options.communityId);
    const filter: Record<string, unknown> = { communityId: scoped };

    if (options.type) filter.type = options.type;
    if (options.category) filter.category = options.category;
    if (options.reporterId) filter.reporterId = new Types.ObjectId(options.reporterId);

    if (options.status) {
      filter.status = options.status;
    } else if (!options.reporterId && !options.isAdmin) {
      filter.status = { $nin: EXCLUDED_DEFAULT_STATUSES };
    }

    if (options.search?.trim()) {
      const escaped = options.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { title: { $regex: escaped, $options: 'i' } },
        { category: { $regex: escaped, $options: 'i' } },
        { publicDescription: { $regex: escaped, $options: 'i' } },
        { locationZone: { $regex: escaped, $options: 'i' } },
      ];
    }

    const skip = (options.page - 1) * options.limit;
    const [docs, total] = await Promise.all([
      ItemModel.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(options.limit),
      ItemModel.countDocuments(filter),
    ]);

    return { docs, total };
  }

  public async countOpenClaimsForItem(communityId: string, itemId: string): Promise<number> {
    const db = mongoose.connection.db;
    if (!db) return 0;

    const existing = await db.listCollections({ name: 'claims' }).toArray();
    if (existing.length === 0) return 0;

    const scoped = assertCommunityId(communityId);
    const itemObjId = Types.ObjectId.isValid(itemId) ? new Types.ObjectId(itemId) : itemId;

    return db.collection('claims').countDocuments({
      communityId: scoped,
      $or: [{ itemId: itemObjId }, { itemId }],
      status: { $in: ['Requested', 'Verified', 'Escalated', 'On Hold'] },
    });
  }
}
