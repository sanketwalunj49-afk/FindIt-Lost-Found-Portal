import { randomInt } from 'node:crypto';
import { Types } from 'mongoose';
import type { z } from 'zod';
import { assertCommunityId } from '../../common/database/tenant-scope.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  GoneError,
  NotFoundError,
  TooManyRequestsError,
} from '../../common/errors/app-error.js';
import type { RequestContext } from '../../common/types/api.js';
import type { AuditRepository } from '../audit/audit.repository.js';
import { UserModel } from '../auth/user.model.js';
import type { CommunityRepository } from '../communities/community.repository.js';
import type { DropOffPointRepository } from '../drop-off-points/drop-off-point.repository.js';
import { ItemMediaModel } from './item-media.model.js';
import { ItemModel, type ItemDocument, type ItemStatus } from './item.model.js';
import {
  toItemDTO,
  toMediaDTO,
  type CandidateMatchDTO,
  type ItemDTO,
  type ItemMediaDTO,
  type ItemRepository,
} from './item.repository.js';
import type {
  createItemSchema,
  listItemsQuerySchema,
  updateItemSchema,
  updateItemStatusSchema,
} from './item.schema.js';
import {
  fuzzCoordinates,
  parseAndValidateImageDataUrl,
  sanitizePublicDescription,
  stripImageMetadata,
} from './media-sanitizer.js';

export type CreateItemInput = z.infer<typeof createItemSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
export type UpdateItemStatusInput = z.infer<typeof updateItemStatusSchema>;
export type ListItemsQueryInput = z.infer<typeof listItemsQuerySchema>;

const NEW_ACCOUNT_WINDOW_MS = 24 * 60 * 60 * 1000;
const NEW_ACCOUNT_DAILY_POST_LIMIT = 3;

const ALLOWED_STATUS_TRANSITIONS: Record<ItemStatus, ItemStatus[]> = {
  Reported: ['Claim Requested', 'Resolved', 'Expired', 'Removed', 'Under Review'],
  Posted: ['At Drop-off Point', 'Claim Requested', 'Returned', 'Expired', 'Removed', 'Under Review'],
  'At Drop-off Point': ['Claim Requested', 'Returned', 'Expired', 'Removed', 'Under Review'],
  'Claim Requested': ['Claim Verified', 'Posted', 'Under Review', 'Removed'],
  'Claim Verified': ['Handover Scheduled', 'Returned', 'Under Review'],
  'Handover Scheduled': ['Awaiting Confirmation', 'Returned', 'Under Review'],
  'Awaiting Confirmation': ['Returned', 'Under Review'],
  Returned: ['Closed', 'Under Review'],
  Resolved: ['Reported', 'Closed'],
  Closed: ['Posted', 'Reported'],
  'Under Review': ['Posted', 'Reported', 'Removed'],
  Expired: ['Posted', 'Reported', 'Removed'],
  Removed: ['Posted', 'Reported'],
};

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

function titleOverlapRatio(a: string, b: string): number {
  const tokensA = tokenize(a);
  const tokensB = tokenize(b);
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let shared = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) shared += 1;
  }
  return shared / Math.max(1, Math.min(tokensA.size, tokensB.size));
}

function computeCandidateScore(source: ItemDocument, candidate: ItemDocument): {
  score: number;
  reasons: string[];
} {
  let score = 0;
  const reasons: string[] = [];

  if (source.category === candidate.category) {
    score += 35;
    reasons.push(`Same category (${source.category})`);
  }

  const sTokens = tokenize(`${source.title} ${source.publicDescription}`);
  const cTokens = tokenize(`${candidate.title} ${candidate.publicDescription}`);
  const matched: string[] = [];
  for (const w of sTokens) {
    if (cTokens.has(w)) matched.push(w);
  }
  if (matched.length > 0) {
    const ratio = matched.length / Math.max(1, Math.min(sTokens.size, cTokens.size));
    const kwScore = Math.min(40, Math.round(ratio * 45));
    score += kwScore;
    reasons.push(`Keyword overlap: ${matched.slice(0, 3).join(', ')}`);
  }

  if (source.locationZone.toLowerCase() === candidate.locationZone.toLowerCase()) {
    score += 15;
    reasons.push(`Same zone (${source.locationZone})`);
  }

  const diffDays =
    Math.abs(source.dateOccurred.getTime() - candidate.dateOccurred.getTime()) / (1000 * 60 * 60 * 24);
  if (diffDays <= 2) {
    score += 10;
    reasons.push('Occurred within 48h');
  } else if (diffDays <= 7) {
    score += 5;
    reasons.push('Occurred within 7 days');
  }

  return { score: Math.min(100, score), reasons };
}

function generateItemCode(): string {
  return `FI-${randomInt(10000, 99999)}`;
}

export class ItemService {
  constructor(
    private readonly itemRepo: ItemRepository,
    private readonly communityRepo: CommunityRepository,
    private readonly dropOffRepo: DropOffPointRepository,
    private readonly auditRepo: AuditRepository,
    private readonly apiPrefix = '/api/v1'
  ) {}

  private isAdmin(actor: RequestContext): boolean {
    return actor.role === 'admin' || actor.role === 'super_admin';
  }

  private async buildCandidateMatches(source: ItemDocument): Promise<CandidateMatchDTO[]> {
    const oppositeType = source.type === 'lost' ? 'found' : 'lost';
    const candidates = await this.itemRepo.findOppositeCandidates(
      source.communityId.toString(),
      oppositeType,
      50
    );

    const scored = candidates
      .map((cand) => {
        const { score, reasons } = computeCandidateScore(source, cand);
        return { cand, score, reasons };
      })
      .filter((entry) => entry.score >= 30)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    const allMediaIds = scored.flatMap((s) => s.cand.mediaIds);
    const mediaMap = await this.itemRepo.loadMediaMap(
      source.communityId.toString(),
      allMediaIds,
      this.apiPrefix
    );

    // Candidate matches NEVER expose privateIdentifyingDetail
    return scored.map((entry) => ({
      item: toItemDTO(entry.cand, mediaMap, false),
      score: entry.score,
      reasons: entry.reasons,
    }));
  }

  public async uploadMedia(actor: RequestContext, dataUrl: string): Promise<ItemMediaDTO> {
    const validated = parseAndValidateImageDataUrl(dataUrl);
    if (!validated.valid || !validated.buffer || !validated.mimeType) {
      throw new BadRequestError(
        validated.reason ?? 'Invalid image upload',
        undefined,
        'INVALID_MEDIA'
      );
    }

    const sanitized = stripImageMetadata(validated.buffer, validated.mimeType);

    const doc = await ItemMediaModel.create({
      communityId: assertCommunityId(actor.activeCommunityId),
      uploaderId: new Types.ObjectId(actor.userId),
      itemId: null,
      mimeType: sanitized.mimeType,
      data: sanitized.buffer,
      originalSizeBytes: sanitized.originalSizeBytes,
      sanitizedSizeBytes: sanitized.sanitizedSizeBytes,
      bytesRemoved: sanitized.bytesRemoved,
      exifStripped: true,
      removed: false,
    });

    return toMediaDTO(doc, this.apiPrefix);
  }

  public async getMediaBinary(
    actor: RequestContext,
    mediaId: string
  ): Promise<{ buffer: Buffer; mimeType: string }> {
    if (!Types.ObjectId.isValid(mediaId)) {
      throw new NotFoundError('Media asset not found');
    }

    const doc = await ItemMediaModel.findOne({
      _id: new Types.ObjectId(mediaId),
      communityId: assertCommunityId(actor.activeCommunityId),
    }).select('+data');

    if (!doc) {
      throw new NotFoundError('Media asset not found in your active community');
    }
    if (doc.removed) {
      throw new GoneError('This image has been removed by a moderator', 'MEDIA_REMOVED');
    }

    return { buffer: doc.data, mimeType: doc.mimeType };
  }

  public async flagMedia(
    actor: RequestContext,
    mediaId: string,
    reason: string
  ): Promise<{ flagged: true; flagCount: number }> {
    if (!Types.ObjectId.isValid(mediaId)) {
      throw new NotFoundError('Media asset not found');
    }

    const doc = await ItemMediaModel.findOne({
      _id: new Types.ObjectId(mediaId),
      communityId: assertCommunityId(actor.activeCommunityId),
    });
    if (!doc) {
      throw new NotFoundError('Media asset not found in your active community');
    }

    if (doc.flaggedBy.some((id) => id.toString() === actor.userId)) {
      throw new ConflictError('You have already flagged this image');
    }

    doc.flaggedBy.push(new Types.ObjectId(actor.userId));
    doc.flagCount = doc.flaggedBy.length;
    await doc.save();

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'MEDIA_FLAGGED',
      targetEntity: 'ItemMedia',
      targetId: doc._id.toString(),
      reason,
      details: `Image flagged (count: ${doc.flagCount}).`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    return { flagged: true, flagCount: doc.flagCount };
  }

  public async removeMedia(
    actor: RequestContext,
    mediaId: string,
    reason: string
  ): Promise<{ removed: true }> {
    if (!this.isAdmin(actor)) {
      throw new ForbiddenError('Administrator permissions required to remove images');
    }
    if (!Types.ObjectId.isValid(mediaId)) {
      throw new NotFoundError('Media asset not found');
    }

    const doc = await ItemMediaModel.findOne({
      _id: new Types.ObjectId(mediaId),
      communityId: assertCommunityId(actor.activeCommunityId),
    });
    if (!doc) {
      throw new NotFoundError('Media asset not found in your active community');
    }

    doc.removed = true;
    doc.removedReason = reason;
    doc.removedBy = new Types.ObjectId(actor.userId);
    doc.removedAt = new Date();
    // Overwrite stored binary payload so removed image is never served again (FR-MEDIA-04)
    doc.data = Buffer.alloc(0);
    doc.sanitizedSizeBytes = 0;
    await doc.save();

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'MEDIA_REMOVED',
      targetEntity: 'ItemMedia',
      targetId: doc._id.toString(),
      reason,
      details: 'Moderator removed image and replaced with placeholder.',
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    return { removed: true };
  }

  public async createItem(
    actor: RequestContext,
    input: CreateItemInput,
    headerIdempotencyKey?: string
  ): Promise<{
    item: ItemDTO;
    candidateMatches: CandidateMatchDTO[];
    warnings: string[];
    idempotentReplay: boolean;
  }> {
    if (input.honeypot && input.honeypot.trim().length > 0) {
      throw new BadRequestError('Automated submission rejected', undefined, 'BOT_DETECTED');
    }

    const idempotencyKey = headerIdempotencyKey?.trim() || input.idempotencyKey?.trim() || null;

    // NFR-REL-01: return existing record on duplicate idempotency key
    if (idempotencyKey) {
      const existing = await this.itemRepo.findByIdempotencyKey(
        actor.activeCommunityId,
        actor.userId,
        idempotencyKey
      );
      if (existing) {
        const mediaMap = await this.itemRepo.loadMediaMap(
          actor.activeCommunityId,
          existing.mediaIds,
          this.apiPrefix
        );
        const candidateMatches = await this.buildCandidateMatches(existing);
        return {
          item: toItemDTO(existing, mediaMap, true),
          candidateMatches,
          warnings: [],
          idempotentReplay: true,
        };
      }
    }

    const community = await this.communityRepo.findById(actor.activeCommunityId);
    if (!community || community.status !== 'active') {
      throw new NotFoundError('Active community not found');
    }

    // FR-TRUST-01 & FR-TRUST-06: Per-user daily post limit (reduced to 3 for accounts < 24h old)
    const userDoc = await UserModel.findById(actor.userId).select('createdAt').lean();
    const isNewAccount =
      userDoc?.createdAt !== undefined &&
      Date.now() - new Date(userDoc.createdAt).getTime() < NEW_ACCOUNT_WINDOW_MS;
    const effectiveDailyLimit = isNewAccount
      ? Math.min(community.settings.maxPostsPerDay, NEW_ACCOUNT_DAILY_POST_LIMIT)
      : community.settings.maxPostsPerDay;

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentCount = await this.itemRepo.countPostsSince(
      actor.activeCommunityId,
      actor.userId,
      since24h
    );
    if (recentCount >= effectiveDailyLimit) {
      throw new TooManyRequestsError(
        `Daily post limit reached (${effectiveDailyLimit} reports per 24 hours).`,
        3600,
        'POST_RATE_LIMIT_EXCEEDED'
      );
    }

    // FR-FOUND-03: Sensitive category guided handling
    const sensitiveCategories = community.settings.sensitiveCategories ?? [];
    const isSensitive = sensitiveCategories.includes(input.category);
    if (
      input.type === 'found' &&
      isSensitive &&
      input.storageMethod === 'with_finder' &&
      !input.sensitiveAcknowledged
    ) {
      throw new BadRequestError(
        'Sensitive items kept with the finder require explicit acknowledgement of photo masking and drop-off guidance.',
        undefined,
        'SENSITIVE_ACKNOWLEDGEMENT_REQUIRED'
      );
    }

    // FR-ORG-03: Validate active drop-off point if selected
    let dropOffObjectId: Types.ObjectId | null = null;
    if (input.type === 'found' && input.storageMethod === 'drop_off') {
      const point = input.dropOffPointId
        ? await this.dropOffRepo.findByIdInCommunity(actor.activeCommunityId, input.dropOffPointId)
        : null;
      if (!point || !point.active) {
        throw new BadRequestError(
          'Selected drop-off point does not exist or is inactive in this community.',
          undefined,
          'INVALID_DROPOFF_POINT'
        );
      }
      dropOffObjectId = point._id;
    }

    // FR-TRUST-03: Duplicate post detection within 24 hours
    if (!input.confirmDuplicate) {
      const candidates = await this.itemRepo.findRecentDuplicates(
        actor.activeCommunityId,
        actor.userId,
        input.type,
        input.category,
        since24h
      );
      const duplicate = candidates.find((c) => titleOverlapRatio(c.title, input.title) >= 0.6);
      if (duplicate) {
        throw new ConflictError(
          `A very similar report (${duplicate.code}: "${duplicate.title}") was posted within the last 24 hours. Confirm to proceed.`,
          {
            existingItemId: duplicate._id.toString(),
            existingCode: duplicate.code,
            existingTitle: duplicate.title,
          },
          'DUPLICATE_ITEM_WARNING'
        );
      }
    }

    // Validate attached media belongs to this community & uploader
    const uniqueMediaIds = Array.from(new Set(input.mediaIds));
    const mediaObjectIds: Types.ObjectId[] = [];
    for (const mid of uniqueMediaIds) {
      if (!Types.ObjectId.isValid(mid)) {
        throw new BadRequestError(`Invalid media ID: ${mid}`, undefined, 'INVALID_MEDIA');
      }
      mediaObjectIds.push(new Types.ObjectId(mid));
    }

    if (mediaObjectIds.length > 0) {
      const mediaDocs = await ItemMediaModel.find({
        _id: { $in: mediaObjectIds },
        communityId: assertCommunityId(actor.activeCommunityId),
        uploaderId: new Types.ObjectId(actor.userId),
        removed: false,
      });
      if (mediaDocs.length !== mediaObjectIds.length) {
        throw new BadRequestError(
          'One or more attached photos are invalid, removed, or belong to another user/community.',
          undefined,
          'INVALID_MEDIA'
        );
      }
    }

    // PRD §10: Mask accidental phone/email details in public description
    const { sanitizedText, warnings } = sanitizePublicDescription(input.publicDescription);

    const now = new Date();
    const expiresAt = new Date(now.getTime() + community.settings.expiryDays * 24 * 60 * 60 * 1000);
    const initialStatus: ItemStatus = input.type === 'lost' ? 'Reported' : 'Posted';

    let code = generateItemCode();
    for (let attempt = 0; attempt < 5; attempt++) {
      const exists = await ItemModel.exists({ code });
      if (!exists) break;
      code = generateItemCode();
    }

    const item = await ItemModel.create({
      communityId: assertCommunityId(actor.activeCommunityId),
      code,
      type: input.type,
      title: input.title,
      category: input.category,
      isSensitive,
      sensitiveAcknowledged: input.sensitiveAcknowledged,
      publicDescription: sanitizedText,
      privateIdentifyingDetail: input.privateIdentifyingDetail?.trim() || null,
      verificationQuestion:
        input.verificationQuestion?.trim() ||
        (input.type === 'found'
          ? 'Describe a unique hidden mark, accessory, or identifying detail.'
          : null),
      dateOccurred: new Date(input.dateOccurred),
      locationZone: input.locationZone,
      approxCoords: fuzzCoordinates(input.approxCoords),
      storageMethod: input.type === 'found' ? (input.storageMethod ?? null) : null,
      dropOffPointId: dropOffObjectId,
      mediaIds: mediaObjectIds,
      exifStripped: true,
      reporterId: new Types.ObjectId(actor.userId),
      reporterDisplayName: actor.displayName,
      status: initialStatus,
      adminVerified: false,
      estimatedValue: input.estimatedValue || null,
      flagCount: 0,
      flaggedBy: [],
      renewCount: 0,
      version: 1,
      idempotencyKey,
      statusHistory: [
        {
          status: initialStatus,
          timestamp: now,
          actorId: new Types.ObjectId(actor.userId),
          actorName: actor.displayName,
          note: `${input.type === 'lost' ? 'Lost' : 'Found'} report submitted (EXIF metadata stripped).`,
        },
      ],
      expiresAt,
    });

    if (mediaObjectIds.length > 0) {
      await ItemMediaModel.updateMany(
        { _id: { $in: mediaObjectIds }, communityId: item.communityId },
        { $set: { itemId: item._id } }
      );
    }

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: input.type === 'lost' ? 'LOST_ITEM_REPORTED' : 'FOUND_ITEM_REPORTED',
      targetEntity: 'Item',
      targetId: item.code,
      details: `Reported ${input.type} item (${item.category}) in ${item.locationZone} with ${mediaObjectIds.length} photo(s).`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const mediaMap = await this.itemRepo.loadMediaMap(
      actor.activeCommunityId,
      item.mediaIds,
      this.apiPrefix
    );
    const candidateMatches = await this.buildCandidateMatches(item);

    return {
      item: toItemDTO(item, mediaMap, true),
      candidateMatches,
      warnings,
      idempotentReplay: false,
    };
  }

  public async listItems(
    actor: RequestContext,
    query: ListItemsQueryInput
  ): Promise<{
    items: ItemDTO[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const isAdmin = this.isAdmin(actor);
    const mineOnly = query.mine === 'true';

    const { docs, total } = await this.itemRepo.listInCommunity({
      communityId: actor.activeCommunityId,
      type: query.type,
      category: query.category,
      status: query.status,
      reporterId: mineOnly ? actor.userId : undefined,
      search: query.search,
      isAdmin,
      page: query.page,
      limit: query.limit,
    });

    const allMediaIds = docs.flatMap((d) => d.mediaIds);
    const mediaMap = await this.itemRepo.loadMediaMap(
      actor.activeCommunityId,
      allMediaIds,
      this.apiPrefix
    );

    // Public list NEVER exposes privateIdentifyingDetail (FR-FOUND-02, FR-PRIV-01)
    return {
      items: docs.map((d) => toItemDTO(d, mediaMap, false)),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  public async getItemById(actor: RequestContext, itemId: string): Promise<ItemDTO> {
    const isAdmin = this.isAdmin(actor);
    const doc = await this.itemRepo.findByIdInCommunity(actor.activeCommunityId, itemId, true);
    if (!doc) {
      throw new NotFoundError('Item report not found in your active community');
    }

    const isOwner = doc.reporterId.toString() === actor.userId;
    const includePrivate = isOwner || isAdmin;
    const mediaMap = await this.itemRepo.loadMediaMap(
      actor.activeCommunityId,
      doc.mediaIds,
      this.apiPrefix
    );

    return toItemDTO(doc, mediaMap, includePrivate);
  }

  public async updateItem(
    actor: RequestContext,
    itemId: string,
    input: UpdateItemInput
  ): Promise<{ item: ItemDTO; candidateMatches: CandidateMatchDTO[]; warnings: string[] }> {
    const doc = await this.itemRepo.findByIdInCommunity(actor.activeCommunityId, itemId, true);
    if (!doc) {
      throw new NotFoundError('Item report not found in your active community');
    }

    const isOwner = doc.reporterId.toString() === actor.userId;
    const isAdmin = this.isAdmin(actor);
    if (!isOwner && !isAdmin) {
      throw new ForbiddenError('Only the item reporter or an administrator can edit this report');
    }

    // PRD §10: Optimistic concurrency check prevents silent last-writer-wins overwrites
    if (doc.version !== input.version) {
      throw new ConflictError(
        'This report was updated by someone else. Please refresh and re-apply your edits.',
        { currentVersion: doc.version },
        'EDIT_CONFLICT'
      );
    }

    const warnings: string[] = [];
    if (input.title !== undefined) doc.title = input.title;
    if (input.category !== undefined) {
      doc.category = input.category;
      const community = await this.communityRepo.findById(actor.activeCommunityId);
      doc.isSensitive = Boolean(community?.settings.sensitiveCategories.includes(input.category));
    }
    if (input.publicDescription !== undefined) {
      const sanitized = sanitizePublicDescription(input.publicDescription);
      doc.publicDescription = sanitized.sanitizedText;
      warnings.push(...sanitized.warnings);
    }
    if (input.privateIdentifyingDetail !== undefined) {
      doc.privateIdentifyingDetail = input.privateIdentifyingDetail;
    }
    if (input.verificationQuestion !== undefined) {
      doc.verificationQuestion = input.verificationQuestion;
    }
    if (input.dateOccurred !== undefined) {
      doc.dateOccurred = new Date(input.dateOccurred);
    }
    if (input.locationZone !== undefined) {
      doc.locationZone = input.locationZone;
    }
    if (input.approxCoords !== undefined) {
      doc.approxCoords = fuzzCoordinates(input.approxCoords);
    }
    if (input.estimatedValue !== undefined) {
      doc.estimatedValue = input.estimatedValue;
    }
    if (input.mediaIds !== undefined) {
      if (doc.type === 'found' && input.mediaIds.length < 1) {
        throw new BadRequestError('Found item reports must retain at least 1 photo');
      }
      const nextIds = Array.from(new Set(input.mediaIds)).map((id) => new Types.ObjectId(id));
      doc.mediaIds = nextIds;
    }

    doc.version += 1;
    doc.statusHistory.push({
      status: doc.status,
      timestamp: new Date(),
      actorId: new Types.ObjectId(actor.userId),
      actorName: actor.displayName,
      note: 'Report details edited.',
    });
    await doc.save();

    const mediaMap = await this.itemRepo.loadMediaMap(
      actor.activeCommunityId,
      doc.mediaIds,
      this.apiPrefix
    );
    const candidateMatches = await this.buildCandidateMatches(doc);

    return {
      item: toItemDTO(doc, mediaMap, true),
      candidateMatches,
      warnings,
    };
  }

  public async updateItemStatus(
    actor: RequestContext,
    itemId: string,
    input: UpdateItemStatusInput
  ): Promise<ItemDTO> {
    const doc = await this.itemRepo.findByIdInCommunity(actor.activeCommunityId, itemId, true);
    if (!doc) {
      throw new NotFoundError('Item report not found in your active community');
    }

    const isOwner = doc.reporterId.toString() === actor.userId;
    const isAdmin = this.isAdmin(actor);
    if (!isOwner && !isAdmin) {
      throw new ForbiddenError('Only the item reporter or an administrator can change status');
    }

    if (doc.status === input.status) {
      const mediaMap = await this.itemRepo.loadMediaMap(
        actor.activeCommunityId,
        doc.mediaIds,
        this.apiPrefix
      );
      return toItemDTO(doc, mediaMap, true);
    }

    const allowed = ALLOWED_STATUS_TRANSITIONS[doc.status] ?? [];
    if (!allowed.includes(input.status)) {
      throw new BadRequestError(
        `Invalid status transition from "${doc.status}" to "${input.status}".`,
        undefined,
        'INVALID_STATUS_TRANSITION'
      );
    }

    if (isAdmin && !isOwner && !input.reason?.trim()) {
      throw new BadRequestError(
        'A reason is required when an administrator changes another member’s item status.',
        undefined,
        'REASON_REQUIRED'
      );
    }

    const previousStatus = doc.status;
    doc.status = input.status;
    doc.version += 1;
    if (input.status === 'Under Review' || input.status === 'Removed') {
      doc.hiddenReason = input.reason?.trim() || input.note?.trim() || null;
    }
    doc.statusHistory.push({
      status: input.status,
      timestamp: new Date(),
      actorId: new Types.ObjectId(actor.userId),
      actorName: actor.displayName,
      note:
        input.note?.trim() ||
        input.reason?.trim() ||
        `Status changed from ${previousStatus} to ${input.status}.`,
    });
    await doc.save();

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'ITEM_STATUS_UPDATED',
      targetEntity: 'Item',
      targetId: doc.code,
      previousValue: { status: previousStatus },
      newValue: { status: input.status },
      reason: input.reason?.trim() || undefined,
      details: `${doc.code} status changed ${previousStatus} -> ${input.status}.`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const mediaMap = await this.itemRepo.loadMediaMap(
      actor.activeCommunityId,
      doc.mediaIds,
      this.apiPrefix
    );
    return toItemDTO(doc, mediaMap, true);
  }

  public async renewItem(actor: RequestContext, itemId: string): Promise<ItemDTO> {
    const doc = await this.itemRepo.findByIdInCommunity(actor.activeCommunityId, itemId, true);
    if (!doc) {
      throw new NotFoundError('Item report not found in your active community');
    }
    if (doc.reporterId.toString() !== actor.userId) {
      throw new ForbiddenError('Only the report owner can renew this item');
    }
    if (doc.renewCount >= 1) {
      throw new ConflictError('Reports may only be renewed once.', undefined, 'RENEW_LIMIT_REACHED');
    }

    const community = await this.communityRepo.findById(actor.activeCommunityId);
    const expiryDays = community?.settings.expiryDays ?? 90;
    const now = new Date();

    doc.renewCount += 1;
    doc.expiresAt = new Date(now.getTime() + expiryDays * 24 * 60 * 60 * 1000);
    if (doc.status === 'Expired') {
      doc.status = doc.type === 'lost' ? 'Reported' : 'Posted';
    }
    doc.version += 1;
    doc.statusHistory.push({
      status: doc.status,
      timestamp: now,
      actorId: new Types.ObjectId(actor.userId),
      actorName: actor.displayName,
      note: `Report renewed for ${expiryDays} additional days.`,
    });
    await doc.save();

    const mediaMap = await this.itemRepo.loadMediaMap(
      actor.activeCommunityId,
      doc.mediaIds,
      this.apiPrefix
    );
    return toItemDTO(doc, mediaMap, true);
  }

  public async confirmCustody(actor: RequestContext, itemId: string): Promise<ItemDTO> {
    if (!this.isAdmin(actor)) {
      throw new ForbiddenError('Drop-off custodian (admin) permissions required');
    }

    const doc = await this.itemRepo.findByIdInCommunity(actor.activeCommunityId, itemId, true);
    if (!doc) {
      throw new NotFoundError('Item report not found in your active community');
    }
    if (doc.type !== 'found') {
      throw new BadRequestError('Custody confirmation applies only to found items');
    }

    const now = new Date();
    doc.status = 'At Drop-off Point';
    doc.adminVerified = true;
    doc.custodianId = new Types.ObjectId(actor.userId);
    doc.custodianName = actor.displayName;
    doc.custodyConfirmedAt = now;
    doc.version += 1;
    doc.statusHistory.push({
      status: 'At Drop-off Point',
      timestamp: now,
      actorId: new Types.ObjectId(actor.userId),
      actorName: actor.displayName,
      note: 'Drop-off custodian confirmed physical receipt.',
    });
    await doc.save();

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'CUSTODY_CONFIRMED',
      targetEntity: 'Item',
      targetId: doc.code,
      details: `Custodian confirmed physical receipt of ${doc.code}.`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    const mediaMap = await this.itemRepo.loadMediaMap(
      actor.activeCommunityId,
      doc.mediaIds,
      this.apiPrefix
    );
    return toItemDTO(doc, mediaMap, true);
  }

  public async deleteItem(actor: RequestContext, itemId: string, reason?: string): Promise<{ removed: true; code: string }> {
    const doc = await this.itemRepo.findByIdInCommunity(actor.activeCommunityId, itemId, false);
    if (!doc) {
      throw new NotFoundError('Item report not found in your active community');
    }

    const isOwner = doc.reporterId.toString() === actor.userId;
    const isAdmin = this.isAdmin(actor);
    if (!isOwner && !isAdmin) {
      throw new ForbiddenError('Only the item owner or an administrator can delete this report');
    }

    const openClaims = await this.itemRepo.countOpenClaimsForItem(actor.activeCommunityId, itemId);
    if (openClaims > 0) {
      throw new ConflictError(
        `Deletion blocked while ${openClaims} active claim(s) exist on this item.`,
        { openClaims },
        'ACTIVE_CLAIMS_BLOCK_DELETE'
      );
    }

    const previousStatus = doc.status;
    doc.status = 'Removed';
    doc.hiddenReason = reason?.trim() || (isOwner ? 'Removed by owner' : 'Removed by moderator');
    doc.version += 1;
    doc.statusHistory.push({
      status: 'Removed',
      timestamp: new Date(),
      actorId: new Types.ObjectId(actor.userId),
      actorName: actor.displayName,
      note: doc.hiddenReason,
    });
    await doc.save();

    await this.auditRepo.record({
      communityId: actor.activeCommunityId,
      actorId: actor.userId,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'ITEM_REMOVED',
      targetEntity: 'Item',
      targetId: doc.code,
      previousValue: { status: previousStatus },
      newValue: { status: 'Removed' },
      reason: doc.hiddenReason,
      details: `${doc.code} removed from active discovery.`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    });

    return { removed: true, code: doc.code };
  }
}
