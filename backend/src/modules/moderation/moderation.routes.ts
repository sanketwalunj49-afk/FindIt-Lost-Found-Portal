import { Router, type NextFunction, type Request, type Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { assertCommunityId } from '../../common/database/tenant-scope.js';
import { ConflictError, NotFoundError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/response.js';
import type { AuthMiddleware } from '../../middleware/auth.js';
import type { AuditRepository } from '../audit/audit.repository.js';
import { ItemModel } from '../items/item.model.js';
import { ModerationCaseModel } from './moderation.model.js';

const createFlagSchema = z.object({
  targetType: z.enum(['item', 'claim', 'message', 'user']),
  targetId: z.string().trim().min(1),
  targetTitle: z.string().trim().min(2).max(200),
  reason: z.string().trim().min(3, 'A reason is required when submitting a flag').max(500),
});

const resolveCaseSchema = z.object({
  status: z.enum(['In Review', 'Actioned', 'Dismissed']),
  note: z.string().trim().min(2, 'A resolution note is required').max(500),
});

export function createModerationRouter(
  auditRepo: AuditRepository,
  authMiddleware: AuthMiddleware
): Router {
  const router = Router();
  router.use(authMiddleware.authenticate);

  // FR-TRUST-02: Flag item, claim, message, or user (3 distinct flags auto-hide item!)
  router.post('/flags', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = req.auth!;
      const input = createFlagSchema.parse(req.body);
      const scoped = assertCommunityId(actor.activeCommunityId);

      // Verify target item exists within active community to prevent cross-tenant probing
      let targetItem = null;
      if (input.targetType === 'item') {
        if (!Types.ObjectId.isValid(input.targetId)) {
          throw new NotFoundError('Item not found in your active community');
        }
        targetItem = await ItemModel.findOne({
          _id: new Types.ObjectId(input.targetId),
          communityId: scoped,
        });
        if (!targetItem) {
          throw new NotFoundError('Item not found in your active community');
        }
      }

      const duplicate = await ModerationCaseModel.findOne({
        reporterId: new Types.ObjectId(actor.userId),
        targetType: input.targetType,
        targetId: input.targetId,
      });
      if (duplicate) {
        throw new ConflictError('You have already flagged this object', undefined, 'DUPLICATE_FLAG');
      }

      const modCase = await ModerationCaseModel.create({
        communityId: scoped,
        targetType: input.targetType,
        targetId: input.targetId,
        targetTitle: input.targetTitle,
        reporterId: new Types.ObjectId(actor.userId),
        reporterDisplayName: actor.displayName,
        reason: input.reason,
        status: 'Open',
      });

      let autoHidden = false;
      if (targetItem) {
        if (!targetItem.flaggedBy.some((id) => id.toString() === actor.userId)) {
          targetItem.flaggedBy.push(new Types.ObjectId(actor.userId));
          targetItem.flagCount = targetItem.flaggedBy.length;
          if (
            targetItem.flagCount >= 3 &&
            targetItem.status !== 'Under Review' &&
            targetItem.status !== 'Removed'
          ) {
            targetItem.status = 'Under Review';
            targetItem.hiddenReason = 'Auto-hidden pending review after 3 distinct flags';
            autoHidden = true;
            targetItem.statusHistory.push({
              status: 'Under Review',
              timestamp: new Date(),
              actorId: null,
              actorName: 'System',
              note: targetItem.hiddenReason,
            });
          }
          await targetItem.save();
        }
      }

      await auditRepo.record({
        communityId: actor.activeCommunityId,
        actorId: actor.userId,
        actorName: actor.displayName,
        actorRole: actor.role,
        action: 'FLAG_SUBMITTED',
        targetEntity: input.targetType,
        targetId: input.targetId,
        reason: input.reason,
        details: `Moderation flag filed${autoHidden ? ' (item auto-hidden at 3 flags)' : ''}.`,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      });

      sendSuccess(
        res,
        {
          moderationCase: {
            id: modCase._id.toString(),
            targetType: modCase.targetType,
            targetId: modCase.targetId,
            targetTitle: modCase.targetTitle,
            reason: modCase.reason,
            status: modCase.status,
            createdAt: modCase.createdAt.toISOString(),
          },
          autoHidden,
        },
        201
      );
    } catch (err) {
      next(err);
    }
  });

  // FR-ADM-01: Admin moderation queue sorted by age
  router.get(
    '/cases',
    authMiddleware.requireRole('admin', 'super_admin'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const scoped = assertCommunityId(req.auth!.activeCommunityId);
        const filter: Record<string, unknown> = { communityId: scoped };
        if (typeof req.query.status === 'string') filter.status = req.query.status;
        if (typeof req.query.targetType === 'string') filter.targetType = req.query.targetType;

        const cases = await ModerationCaseModel.find(filter).sort({ createdAt: 1 }).limit(200);
        sendSuccess(res, {
          cases: cases.map((c) => ({
            id: c._id.toString(),
            communityId: c.communityId.toString(),
            targetType: c.targetType,
            targetId: c.targetId,
            targetTitle: c.targetTitle,
            reporterDisplayName: c.reporterDisplayName,
            reason: c.reason,
            status: c.status,
            resolutionNote: c.resolutionNote,
            resolvedAt: c.resolvedAt ? c.resolvedAt.toISOString() : null,
            createdAt: c.createdAt.toISOString(),
          })),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // FR-ADM-02/03: Resolve moderation case with mandatory note
  router.patch(
    '/cases/:caseId',
    authMiddleware.requireRole('admin', 'super_admin'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = req.auth!;
        const input = resolveCaseSchema.parse(req.body);
        const caseId = String(req.params.caseId);
        if (!Types.ObjectId.isValid(caseId)) throw new NotFoundError('Moderation case not found');

        const scoped = assertCommunityId(actor.activeCommunityId);
        const modCase = await ModerationCaseModel.findOne({
          _id: new Types.ObjectId(caseId),
          communityId: scoped,
        });
        if (!modCase) throw new NotFoundError('Moderation case not found');

        const previous = modCase.status;
        modCase.status = input.status;
        modCase.resolutionNote = input.note;
        modCase.resolvedBy = new Types.ObjectId(actor.userId);
        modCase.resolvedAt = new Date();
        await modCase.save();

        await auditRepo.record({
          communityId: actor.activeCommunityId,
          actorId: actor.userId,
          actorName: actor.displayName,
          actorRole: actor.role,
          action: 'MODERATION_CASE_RESOLVED',
          targetEntity: 'ModerationCase',
          targetId: modCase._id.toString(),
          previousValue: { status: previous },
          newValue: { status: input.status },
          reason: input.note,
          details: `Moderation case ${previous} -> ${input.status}.`,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        });

        sendSuccess(res, {
          moderationCase: {
            id: modCase._id.toString(),
            status: modCase.status,
            resolutionNote: modCase.resolutionNote,
            resolvedAt: modCase.resolvedAt.toISOString(),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
