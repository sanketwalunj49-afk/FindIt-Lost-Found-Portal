import { Router, type NextFunction, type Request, type Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { assertCommunityId } from '../../common/database/tenant-scope.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  TooManyRequestsError,
} from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/response.js';
import type { AuthMiddleware } from '../../middleware/auth.js';
import type { AuditRepository } from '../audit/audit.repository.js';
import type { CommunityRepository } from '../communities/community.repository.js';
import { ItemMediaModel } from '../items/item-media.model.js';
import { ItemModel } from '../items/item.model.js';
import { MessageThreadModel } from '../messaging/messaging.model.js';
import { ModerationCaseModel } from '../moderation/moderation.model.js';
import type { NotificationService } from '../notifications/notification.service.js';
import { ClaimModel, type ClaimDocument } from './claim.model.js';

const submitClaimSchema = z.object({
  itemId: z.string().trim().min(1),
  answerToQuestion: z.string().trim().min(2, 'Answer to verification question is required').max(1000),
  uniqueIdentifierDesc: z
    .string()
    .trim()
    .min(2, 'Description of unique identifiers is required')
    .max(1000),
  proofMediaIds: z.array(z.string().trim().min(1)).max(5).default([]),
});

const decideClaimSchema = z.object({
  decision: z.enum(['approve', 'reject', 'escalate', 'request_more']),
  reason: z.string().trim().max(500).optional(),
});

const scheduleHandoverSchema = z.object({
  place: z.string().trim().min(2, 'Handover place is required').max(200),
  dateTime: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), { message: 'Valid date/time required' }),
});

const disputeSchema = z.object({
  reason: z.string().trim().min(3, 'A reason is required to dispute a handover').max(500),
});

const deskReturnSchema = z.object({
  reason: z.string().trim().min(2, 'Verification note is required').max(300),
});

function toClaimDTO(doc: ClaimDocument, includePrivate: boolean, apiPrefix = '/api/v1') {
  const dto: Record<string, unknown> = {
    id: doc._id.toString(),
    communityId: doc.communityId.toString(),
    itemId: doc.itemId.toString(),
    itemTitle: doc.itemTitle,
    itemCode: doc.itemCode,
    finderId: doc.finderId.toString(),
    claimantId: doc.claimantId.toString(),
    claimantDisplayName: doc.claimantDisplayName,
    status: doc.status,
    resubmissionCount: doc.resubmissionCount,
    decisionReason: doc.decisionReason,
    requiresAdminApproval: doc.requiresAdminApproval,
    handoverPlace: doc.handoverPlace,
    handoverTime: doc.handoverTime ? doc.handoverTime.toISOString() : null,
    finderConfirmedHandover: doc.finderConfirmedHandover,
    ownerConfirmedHandover: doc.ownerConfirmedHandover,
    threadId: doc.threadId ? doc.threadId.toString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };

  if (includePrivate) {
    dto.answerToQuestion = doc.answerToQuestion;
    dto.uniqueIdentifierDesc = doc.uniqueIdentifierDesc;
    dto.proofMediaUrls = doc.proofMediaIds.map((id) => `${apiPrefix}/items/media/${id.toString()}`);
  }
  return dto;
}

export function createClaimsRouter(
  deps: {
    communityRepo: CommunityRepository;
    auditRepo: AuditRepository;
    notificationService: NotificationService;
    apiPrefix?: string;
  },
  authMiddleware: AuthMiddleware
): Router {
  const router = Router();
  const apiPrefix = deps.apiPrefix ?? '/api/v1';
  router.use(authMiddleware.authenticate);

  const isAdmin = (role: string) => role === 'admin' || role === 'super_admin';

  // List claims (own claims, claims on own found items, or all escalated/community claims for admin)
  router.get('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = req.auth!;
      const scoped = assertCommunityId(actor.activeCommunityId);
      const userObjId = new Types.ObjectId(actor.userId);
      const filter: Record<string, unknown> = { communityId: scoped };

      if (!isAdmin(actor.role)) {
        filter.$or = [{ claimantId: userObjId }, { finderId: userObjId }];
      }
      if (typeof req.query.itemId === 'string' && Types.ObjectId.isValid(req.query.itemId)) {
        filter.itemId = new Types.ObjectId(req.query.itemId);
      }
      if (typeof req.query.status === 'string') {
        filter.status = req.query.status;
      }

      const docs = await ClaimModel.find(filter)
        .select('+answerToQuestion +uniqueIdentifierDesc')
        .sort({ updatedAt: -1 })
        .limit(100);

      sendSuccess(res, {
        claims: docs.map((d) => {
          const canSeePrivate =
            d.claimantId.toString() === actor.userId ||
            d.finderId.toString() === actor.userId ||
            isAdmin(actor.role);
          return toClaimDTO(d, canSeePrivate, apiPrefix);
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  // FR-CLAIM-01..03, FR-MSG-01: Submit ownership claim & auto-create masked thread
  router.post('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = req.auth!;
      const input = submitClaimSchema.parse(req.body);
      const scoped = assertCommunityId(actor.activeCommunityId);

      if (!Types.ObjectId.isValid(input.itemId)) {
        throw new NotFoundError('Item not found');
      }

      const item = await ItemModel.findOne({ _id: new Types.ObjectId(input.itemId), communityId: scoped });
      if (!item) {
        throw new NotFoundError('Item not found in your active community');
      }
      if (item.type !== 'found') {
        throw new BadRequestError('Ownership claims can only be submitted on found items');
      }
      if (['Returned', 'Closed', 'Removed', 'Expired'].includes(item.status)) {
        throw new BadRequestError('This item is no longer available for claims');
      }
      if (item.reporterId.toString() === actor.userId) {
        throw new BadRequestError('You cannot claim your own found item report');
      }

      const community = await deps.communityRepo.findById(actor.activeCommunityId);
      const maxOpenClaims = community?.settings.maxOpenClaims ?? 5;
      const openClaimCount = await ClaimModel.countDocuments({
        communityId: scoped,
        claimantId: new Types.ObjectId(actor.userId),
        status: { $in: ['Requested', 'Needs More Proof', 'On Hold', 'Verified', 'Escalated'] },
      });
      if (openClaimCount >= maxOpenClaims) {
        throw new TooManyRequestsError(
          `Maximum open claims limit reached (${maxOpenClaims} active claims).`,
          3600,
          'CLAIM_LIMIT_EXCEEDED'
        );
      }

      // Validate proof media belongs to claimant & community (used for both new claims and resubmissions)
      const proofIds: Types.ObjectId[] = [];
      for (const mid of input.proofMediaIds) {
        if (!Types.ObjectId.isValid(mid)) {
          throw new BadRequestError('Invalid proof media ID');
        }
        proofIds.push(new Types.ObjectId(mid));
      }
      if (proofIds.length > 0) {
        const count = await ItemMediaModel.countDocuments({
          _id: { $in: proofIds },
          communityId: scoped,
          uploaderId: new Types.ObjectId(actor.userId),
          removed: false,
        });
        if (count !== proofIds.length) {
          throw new BadRequestError('One or more proof photos are invalid');
        }
      }

      // Check existing claim by same user on same item
      const existing = await ClaimModel.findOne({
        communityId: scoped,
        itemId: item._id,
        claimantId: new Types.ObjectId(actor.userId),
      }).select('+answerToQuestion +uniqueIdentifierDesc');

      if (existing) {
        if (existing.status === 'Rejected' && existing.resubmissionCount < 1) {
          // FR-CLAIM-02: Allow ONE resubmission with new proof
          existing.answerToQuestion = input.answerToQuestion;
          existing.uniqueIdentifierDesc = input.uniqueIdentifierDesc;
          existing.proofMediaIds = proofIds;
          existing.status = 'Requested';
          existing.resubmissionCount += 1;
          existing.decisionReason = null;
          await existing.save();

          await deps.notificationService.notify({
            communityId: scoped,
            userId: item.reporterId,
            category: 'claims',
            title: `Claim resubmitted for ${item.title}`,
            body: `${actor.displayName} submitted updated proof for ${item.code}.`,
            itemId: item._id,
            claimId: existing._id,
            threadId: existing.threadId,
          });

          sendSuccess(res, { claim: toClaimDTO(existing, true, apiPrefix) }, 200);
          return;
        }
        throw new ConflictError(
          'You already have an active or finalized claim on this item.',
          { claimId: existing._id.toString(), status: existing.status },
          'DUPLICATE_CLAIM'
        );
      }

      // FR-CLAIM-05: Sensitive category or public community mandates admin approval
      const requiresAdminApproval = item.isSensitive || community?.type === 'public';

      const claim = await ClaimModel.create({
        communityId: scoped,
        itemId: item._id,
        itemTitle: item.title,
        itemCode: item.code,
        finderId: item.reporterId,
        claimantId: new Types.ObjectId(actor.userId),
        claimantDisplayName: actor.displayName,
        answerToQuestion: input.answerToQuestion,
        uniqueIdentifierDesc: input.uniqueIdentifierDesc,
        proofMediaIds: proofIds,
        status: 'Requested',
        requiresAdminApproval,
      });

      const thread = await MessageThreadModel.create({
        communityId: scoped,
        itemId: item._id,
        itemCode: item.code,
        itemTitle: item.title,
        claimId: claim._id,
        finderId: item.reporterId,
        finderDisplayName: item.reporterDisplayName,
        claimantId: new Types.ObjectId(actor.userId),
        claimantDisplayName: actor.displayName,
      });

      claim.threadId = thread._id;
      await claim.save();

      if (item.status === 'Posted' || item.status === 'At Drop-off Point') {
        item.status = 'Claim Requested';
        item.version += 1;
        item.statusHistory.push({
          status: 'Claim Requested',
          timestamp: new Date(),
          actorId: new Types.ObjectId(actor.userId),
          actorName: actor.displayName,
          note: 'Ownership claim submitted.',
        });
        await item.save();
      }

      await deps.notificationService.notify({
        communityId: scoped,
        userId: item.reporterId,
        category: 'claims',
        title: `New claim on ${item.title}`,
        body: `${actor.displayName} requested to claim ${item.code}. Review their verification answers.`,
        itemId: item._id,
        claimId: claim._id,
        threadId: thread._id,
      });

      await deps.auditRepo.record({
        communityId: actor.activeCommunityId,
        actorId: actor.userId,
        actorName: actor.displayName,
        actorRole: actor.role,
        action: 'CLAIM_SUBMITTED',
        targetEntity: 'Claim',
        targetId: claim._id.toString(),
        details: `Claim submitted on ${item.code} (adminApprovalRequired: ${requiresAdminApproval}).`,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });

      sendSuccess(
        res,
        { claim: toClaimDTO(claim, true, apiPrefix), threadId: thread._id.toString() },
        201
      );
    } catch (err) {
      next(err);
    }
  });

  // FR-CLAIM-02, 04, 05, 06: Approve / Reject / Escalate / Request more proof
  router.post('/:claimId/decide', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = req.auth!;
      const input = decideClaimSchema.parse(req.body);
      const scoped = assertCommunityId(actor.activeCommunityId);
      const claimId = String(req.params.claimId);

      if (!Types.ObjectId.isValid(claimId)) throw new NotFoundError('Claim not found');

      const claim = await ClaimModel.findOne({ _id: new Types.ObjectId(claimId), communityId: scoped }).select(
        '+answerToQuestion +uniqueIdentifierDesc'
      );
      if (!claim) throw new NotFoundError('Claim not found in your active community');

      const isFinder = claim.finderId.toString() === actor.userId;
      const isClaimant = claim.claimantId.toString() === actor.userId;
      const admin = isAdmin(actor.role);

      if (!isFinder && !isClaimant && !admin) {
        throw new ForbiddenError('You do not have permission to act on this claim');
      }

      if (input.decision === 'escalate') {
        claim.status = 'Escalated';
        claim.decisionReason = input.reason?.trim() || 'Escalated for administrator review';
        await claim.save();

        if (claim.threadId) {
          await MessageThreadModel.updateOne(
            { _id: claim.threadId },
            { $set: { adminEscalated: true } }
          );
        }

        await ModerationCaseModel.updateOne(
          {
            reporterId: new Types.ObjectId(actor.userId),
            targetType: 'claim',
            targetId: claim._id.toString(),
          },
          {
            $setOnInsert: {
              communityId: scoped,
              targetType: 'claim',
              targetId: claim._id.toString(),
              targetTitle: `Escalated Claim on ${claim.itemCode} (${claim.itemTitle})`,
              reporterId: new Types.ObjectId(actor.userId),
              reporterDisplayName: actor.displayName,
              reason: claim.decisionReason,
              status: 'Open',
            },
          },
          { upsert: true }
        );
      } else {
        if (!isFinder && !admin) {
          throw new ForbiddenError('Only the finder or an administrator can decide this claim');
        }
        if (admin && !input.reason?.trim()) {
          throw new BadRequestError('Administrators must provide a reason for claim decisions');
        }

        if (input.decision === 'approve') {
          if (claim.requiresAdminApproval && !admin) {
            throw new ForbiddenError(
              'Sensitive categories and public-community items require administrator approval before handover.',
              'ADMIN_APPROVAL_REQUIRED'
            );
          }

          claim.status = 'Verified';
          claim.decisionReason = input.reason?.trim() || 'Ownership proof verified';
          await claim.save();

          // FR-CLAIM-06: Atomically place competing active claims On Hold
          const others = await ClaimModel.find({
            communityId: scoped,
            itemId: claim.itemId,
            _id: { $ne: claim._id },
            status: { $in: ['Requested', 'Needs More Proof', 'Escalated'] },
          });
          if (others.length > 0) {
            await ClaimModel.updateMany(
              { _id: { $in: others.map((o) => o._id) } },
              { $set: { status: 'On Hold', decisionReason: 'Another claim was verified.' } }
            );
            for (const other of others) {
              await deps.notificationService.notify({
                communityId: scoped,
                userId: other.claimantId,
                category: 'claims',
                title: `Claim placed On Hold (${claim.itemCode})`,
                body: `Another claimant was verified for ${claim.itemTitle}. Your claim is on hold.`,
                itemId: claim.itemId,
                claimId: other._id,
              });
            }
          }

          await ItemModel.updateOne(
            { _id: claim.itemId, communityId: scoped },
            {
              $set: { status: 'Claim Verified' },
              $inc: { version: 1 },
              $push: {
                statusHistory: {
                  status: 'Claim Verified',
                  timestamp: new Date(),
                  actorId: new Types.ObjectId(actor.userId),
                  actorName: actor.displayName,
                  note: admin
                    ? `Admin approved claim: ${claim.decisionReason}`
                    : 'Finder verified ownership claim.',
                },
              },
            }
          );
        } else if (input.decision === 'reject') {
          claim.status = 'Rejected';
          claim.decisionReason = input.reason?.trim() || 'Insufficient proof provided';
          await claim.save();

          const remainingActive = await ClaimModel.countDocuments({
            communityId: scoped,
            itemId: claim.itemId,
            status: { $in: ['Requested', 'Verified', 'Escalated'] },
          });
          if (remainingActive === 0) {
            await ItemModel.updateOne(
              { _id: claim.itemId, communityId: scoped, status: 'Claim Requested' },
              { $set: { status: 'Posted' } }
            );
          }
        } else if (input.decision === 'request_more') {
          claim.status = 'Needs More Proof';
          claim.decisionReason = input.reason?.trim() || 'Please share additional identifying proof.';
          await claim.save();
        }
      }

      await deps.notificationService.notify({
        communityId: scoped,
        userId: claim.claimantId,
        category: 'claims',
        title: `Claim update: ${claim.status} (${claim.itemCode})`,
        body: claim.decisionReason ?? `Claim status updated to ${claim.status}.`,
        itemId: claim.itemId,
        claimId: claim._id,
        threadId: claim.threadId,
      });

      await deps.auditRepo.record({
        communityId: actor.activeCommunityId,
        actorId: actor.userId,
        actorName: actor.displayName,
        actorRole: actor.role,
        action: `CLAIM_${input.decision.toUpperCase()}`,
        targetEntity: 'Claim',
        targetId: claim._id.toString(),
        reason: claim.decisionReason ?? undefined,
        details: `Claim on ${claim.itemCode} moved to ${claim.status}.`,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });

      sendSuccess(res, { claim: toClaimDTO(claim, true, apiPrefix) });
    } catch (err) {
      next(err);
    }
  });

  // Claimant cancels their claim
  router.post('/:claimId/cancel', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = req.auth!;
      const scoped = assertCommunityId(actor.activeCommunityId);
      const claimId = String(req.params.claimId);
      if (!Types.ObjectId.isValid(claimId)) throw new NotFoundError('Claim not found');

      const claim = await ClaimModel.findOne({ _id: new Types.ObjectId(claimId), communityId: scoped }).select(
        '+answerToQuestion +uniqueIdentifierDesc'
      );
      if (!claim) throw new NotFoundError('Claim not found');
      if (claim.claimantId.toString() !== actor.userId) {
        throw new ForbiddenError('Only the claimant can cancel this claim');
      }
      if (['Completed', 'Rejected', 'Cancelled'].includes(claim.status)) {
        throw new BadRequestError(`Cannot cancel a claim that is already ${claim.status}`);
      }

      claim.status = 'Cancelled';
      claim.decisionReason = 'Cancelled by claimant';
      await claim.save();

      const remaining = await ClaimModel.countDocuments({
        communityId: scoped,
        itemId: claim.itemId,
        status: { $in: ['Requested', 'Verified', 'Escalated'] },
      });
      if (remaining === 0) {
        await ItemModel.updateOne(
          { _id: claim.itemId, communityId: scoped },
          { $set: { status: 'Posted' } }
        );
      }

      await deps.notificationService.notify({
        communityId: scoped,
        userId: claim.finderId,
        category: 'claims',
        title: `Claim cancelled (${claim.itemCode})`,
        body: `${actor.displayName} cancelled their claim on ${claim.itemTitle}.`,
        itemId: claim.itemId,
        claimId: claim._id,
      });

      sendSuccess(res, { claim: toClaimDTO(claim, true, apiPrefix) });
    } catch (err) {
      next(err);
    }
  });

  // FR-TRACK-03: Schedule handover place & time
  router.post(
    '/:claimId/schedule-handover',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = req.auth!;
        const input = scheduleHandoverSchema.parse(req.body);
        const scoped = assertCommunityId(actor.activeCommunityId);
        const claimId = String(req.params.claimId);
        if (!Types.ObjectId.isValid(claimId)) throw new NotFoundError('Claim not found');
        const claim = await ClaimModel.findOne({
          _id: new Types.ObjectId(claimId),
          communityId: scoped,
        }).select('+answerToQuestion +uniqueIdentifierDesc');
        if (!claim) throw new NotFoundError('Claim not found');
        if (
          claim.finderId.toString() !== actor.userId &&
          claim.claimantId.toString() !== actor.userId &&
          !isAdmin(actor.role)
        ) {
          throw new ForbiddenError('Not authorized to schedule handover for this claim');
        }
        if (claim.status !== 'Verified') {
          throw new BadRequestError('Handover can only be scheduled once a claim is Verified');
        }

        claim.handoverPlace = input.place;
        claim.handoverTime = new Date(input.dateTime);
        await claim.save();

        await ItemModel.updateOne(
          { _id: claim.itemId, communityId: scoped },
          {
            $set: { status: 'Handover Scheduled' },
            $inc: { version: 1 },
            $push: {
              statusHistory: {
                status: 'Handover Scheduled',
                timestamp: new Date(),
                actorId: new Types.ObjectId(actor.userId),
                actorName: actor.displayName,
                note: `Scheduled at ${input.place}`,
              },
            },
          }
        );

        const recipientId =
          claim.finderId.toString() === actor.userId ? claim.claimantId : claim.finderId;
        await deps.notificationService.notify({
          communityId: scoped,
          userId: recipientId,
          category: 'status',
          title: `Handover scheduled (${claim.itemCode})`,
          body: `Suggested pickup at ${input.place} on ${claim.handoverTime.toISOString()}.`,
          itemId: claim.itemId,
          claimId: claim._id,
          threadId: claim.threadId,
        });

        sendSuccess(res, { claim: toClaimDTO(claim, true, apiPrefix) });
      } catch (err) {
        next(err);
      }
    }
  );

  // FR-TRACK-02: Mutual handover confirmation (single -> Awaiting Confirmation, both -> Returned)
  router.post(
    '/:claimId/confirm-handover',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = req.auth!;
        const scoped = assertCommunityId(actor.activeCommunityId);
        const claimId = String(req.params.claimId);
        if (!Types.ObjectId.isValid(claimId)) throw new NotFoundError('Claim not found');
        const claim = await ClaimModel.findOne({
          _id: new Types.ObjectId(claimId),
          communityId: scoped,
        }).select('+answerToQuestion +uniqueIdentifierDesc');
        if (!claim) throw new NotFoundError('Claim not found');

        const isFinder = claim.finderId.toString() === actor.userId;
        const isClaimant = claim.claimantId.toString() === actor.userId;
        if (!isFinder && !isClaimant) {
          throw new ForbiddenError('Only the finder or claimant can confirm handover');
        }
        if (claim.status !== 'Verified') {
          throw new BadRequestError('Only verified claims can confirm handover');
        }

        if (isFinder) claim.finderConfirmedHandover = true;
        if (isClaimant) claim.ownerConfirmedHandover = true;

        const bothConfirmed = claim.finderConfirmedHandover && claim.ownerConfirmedHandover;
        const nextItemStatus = bothConfirmed ? 'Returned' : 'Awaiting Confirmation';
        if (bothConfirmed) {
          claim.status = 'Completed';
        }
        await claim.save();

        await ItemModel.updateOne(
          { _id: claim.itemId, communityId: scoped },
          {
            $set: { status: nextItemStatus },
            $inc: { version: 1 },
            $push: {
              statusHistory: {
                status: nextItemStatus,
                timestamp: new Date(),
                actorId: new Types.ObjectId(actor.userId),
                actorName: actor.displayName,
                note: bothConfirmed
                  ? 'Both parties confirmed handover — item marked Returned.'
                  : `${actor.displayName} confirmed handover; awaiting other party.`,
              },
            },
          }
        );

        await deps.auditRepo.record({
          communityId: actor.activeCommunityId,
          actorId: actor.userId,
          actorName: actor.displayName,
          actorRole: actor.role,
          action: bothConfirmed ? 'ITEM_RETURNED' : 'HANDOVER_CONFIRMED_PARTIAL',
          targetEntity: 'Claim',
          targetId: claim._id.toString(),
          details: `Handover confirmation by ${isFinder ? 'finder' : 'owner'} (${nextItemStatus}).`,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        });

        sendSuccess(res, { claim: toClaimDTO(claim, true, apiPrefix), itemStatus: nextItemStatus });
      } catch (err) {
        next(err);
      }
    }
  );

  // FR-TRACK-04: Dispute a handover
  router.post('/:claimId/dispute', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = req.auth!;
      const input = disputeSchema.parse(req.body);
      const scoped = assertCommunityId(actor.activeCommunityId);
      const claimId = String(req.params.claimId);
      if (!Types.ObjectId.isValid(claimId)) throw new NotFoundError('Claim not found');
      const claim = await ClaimModel.findOne({
        _id: new Types.ObjectId(claimId),
        communityId: scoped,
      }).select('+answerToQuestion +uniqueIdentifierDesc');
      if (!claim) throw new NotFoundError('Claim not found');

      if (claim.claimantId.toString() !== actor.userId && claim.finderId.toString() !== actor.userId) {
        throw new ForbiddenError('Only participants can dispute this handover');
      }
      if (['Cancelled', 'Rejected'].includes(claim.status)) {
        throw new BadRequestError(`Cannot dispute a claim that is ${claim.status}`);
      }

      claim.status = 'Escalated';
      claim.decisionReason = `Disputed: ${input.reason}`;
      await claim.save();

      await ItemModel.updateOne(
        { _id: claim.itemId, communityId: scoped },
        {
          $set: { status: 'Under Review', hiddenReason: input.reason },
          $inc: { version: 1 },
          $push: {
            statusHistory: {
              status: 'Under Review',
              timestamp: new Date(),
              actorId: new Types.ObjectId(actor.userId),
              actorName: actor.displayName,
              note: `Handover disputed: ${input.reason}`,
            },
          },
        }
      );

      if (claim.threadId) {
        await MessageThreadModel.updateOne(
          { _id: claim.threadId },
          { $set: { adminEscalated: true } }
        );
      }

      await ModerationCaseModel.updateOne(
        {
          reporterId: new Types.ObjectId(actor.userId),
          targetType: 'item',
          targetId: claim.itemId.toString(),
        },
        {
          $setOnInsert: {
            communityId: scoped,
            targetType: 'item',
            targetId: claim.itemId.toString(),
            targetTitle: `Disputed Handover (${claim.itemCode})`,
            reporterId: new Types.ObjectId(actor.userId),
            reporterDisplayName: actor.displayName,
            reason: input.reason,
            status: 'Open',
          },
        },
        { upsert: true }
      );

      await deps.auditRepo.record({
        communityId: actor.activeCommunityId,
        actorId: actor.userId,
        actorName: actor.displayName,
        actorRole: actor.role,
        action: 'HANDOVER_DISPUTED',
        targetEntity: 'Claim',
        targetId: claim._id.toString(),
        reason: input.reason,
        details: `Handover disputed for ${claim.itemCode}; reopened to Under Review.`,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });

      sendSuccess(res, { claim: toClaimDTO(claim, true, apiPrefix) });
    } catch (err) {
      next(err);
    }
  });

  // FR-ADM-05: Admin verifies identity at drop-off desk & marks Returned (no ID numbers stored)
  router.post(
    '/:claimId/desk-return',
    authMiddleware.requireRole('admin', 'super_admin'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = req.auth!;
        const input = deskReturnSchema.parse(req.body);
        const scoped = assertCommunityId(actor.activeCommunityId);
        const claimId = String(req.params.claimId);
        if (!Types.ObjectId.isValid(claimId)) throw new NotFoundError('Claim not found');
        const claim = await ClaimModel.findOne({
          _id: new Types.ObjectId(claimId),
          communityId: scoped,
        }).select('+answerToQuestion +uniqueIdentifierDesc');
        if (!claim) throw new NotFoundError('Claim not found');

        claim.status = 'Completed';
        claim.finderConfirmedHandover = true;
        claim.ownerConfirmedHandover = true;
        claim.decisionReason = `Identity matched at desk (${input.reason})`;
        await claim.save();

        await ItemModel.updateOne(
          { _id: claim.itemId, communityId: scoped },
          {
            $set: { status: 'Returned', adminVerified: true },
            $inc: { version: 1 },
            $push: {
              statusHistory: {
                status: 'Returned',
                timestamp: new Date(),
                actorId: new Types.ObjectId(actor.userId),
                actorName: actor.displayName,
                note: 'Identity matched at desk by custodian (no ID numbers stored).',
              },
            },
          }
        );

        await deps.auditRepo.record({
          communityId: actor.activeCommunityId,
          actorId: actor.userId,
          actorName: actor.displayName,
          actorRole: actor.role,
          action: 'DESK_IDENTITY_RETURNED',
          targetEntity: 'Claim',
          targetId: claim._id.toString(),
          reason: input.reason,
          details: `Desk handover completed for ${claim.itemCode}.`,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        });

        sendSuccess(res, { claim: toClaimDTO(claim, true, apiPrefix), itemStatus: 'Returned' });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
