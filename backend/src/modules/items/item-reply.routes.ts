import { Router, type NextFunction, type Request, type Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { assertCommunityId } from '../../common/database/tenant-scope.js';
import { ForbiddenError, NotFoundError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/response.js';
import type { AuthMiddleware } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import type { NotificationService } from '../notifications/notification.service.js';
import { ItemReplyModel, type ItemReplyDocument } from './item-reply.model.js';
import { ItemModel } from './item.model.js';

const createReplySchema = z.object({
  message: z
    .string()
    .trim()
    .min(2, 'Reply must be at least 2 characters')
    .max(1000, 'Reply cannot exceed 1,000 characters'),
});

function detectSafetyPattern(text: string): 'phone' | 'link' | null {
  if (/https?:\/\/|www\./i.test(text)) return 'link';
  if (/(?:\+?\d[\d\s\-()]{7,}\d)/.test(text)) return 'phone';
  return null;
}

function toReplyDTO(doc: ItemReplyDocument) {
  return {
    id: doc._id.toString(),
    communityId: doc.communityId.toString(),
    itemId: doc.itemId.toString(),
    authorId: doc.authorId.toString(),
    authorDisplayName: doc.authorDisplayName,
    authorIsOwner: doc.authorIsOwner,
    message: doc.message,
    flaggedPattern: doc.flaggedPattern,
    createdAt: doc.createdAt.toISOString(),
  };
}

export function createItemRepliesRouter(
  notificationService: NotificationService,
  authMiddleware: AuthMiddleware
): Router {
  const router = Router();
  router.use(authMiddleware.authenticate);

  const replyRateLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 30,
    keyPrefix: 'item-reply',
    keyGenerator: (req) => req.auth?.userId ?? req.ip ?? 'unknown',
    message: 'Reply rate limit reached (max 30 replies per 10 minutes).',
  });

  // List all replies on a report (tenant-scoped, display names only)
  router.get('/:itemId/replies', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const scoped = assertCommunityId(req.auth!.activeCommunityId);
      const itemId = String(req.params.itemId);
      if (!Types.ObjectId.isValid(itemId)) {
        throw new NotFoundError('Item not found');
      }

      const item = await ItemModel.findOne({ _id: new Types.ObjectId(itemId), communityId: scoped })
        .select('_id')
        .lean();
      if (!item) {
        throw new NotFoundError('Item not found in your active community');
      }

      const docs = await ItemReplyModel.find({
        communityId: scoped,
        itemId: item._id,
      })
        .sort({ createdAt: 1 })
        .limit(200);

      sendSuccess(res, { replies: docs.map(toReplyDTO) });
    } catch (err) {
      next(err);
    }
  });

  // Post a reply on any Lost or Found report & notify the report owner
  router.post(
    '/:itemId/replies',
    replyRateLimiter.middleware,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = req.auth!;
        const scoped = assertCommunityId(actor.activeCommunityId);
        const itemId = String(req.params.itemId);
        if (!Types.ObjectId.isValid(itemId)) {
          throw new NotFoundError('Item not found');
        }

        const input = createReplySchema.parse(req.body);
        const item = await ItemModel.findOne({
          _id: new Types.ObjectId(itemId),
          communityId: scoped,
        });
        if (!item) {
          throw new NotFoundError('Item not found in your active community');
        }

        const flaggedPattern = detectSafetyPattern(input.message);
        const authorIsOwner = item.reporterId.toString() === actor.userId;

        const reply = await ItemReplyModel.create({
          communityId: scoped,
          itemId: item._id,
          authorId: new Types.ObjectId(actor.userId),
          authorDisplayName: actor.displayName,
          authorIsOwner,
          message: input.message,
          flaggedPattern,
        });

        // Notify the report owner when someone else replies
        if (!authorIsOwner) {
          await notificationService.notify({
            communityId: scoped,
            userId: item.reporterId,
            category: 'messages',
            title: `New reply on ${item.title} (${item.code})`,
            body: `${actor.displayName} replied to your ${item.type} report.`,
            itemId: item._id,
          });
        }

        const warning =
          flaggedPattern === 'phone'
            ? 'Safety tip: phone number detected. Avoid sharing personal phone numbers publicly.'
            : flaggedPattern === 'link'
              ? 'Safety tip: external link detected. Avoid clicking unverified URLs.'
              : null;

        sendSuccess(res, { reply: toReplyDTO(reply), warning }, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  // Author or Admin can delete a reply
  router.delete(
    '/:itemId/replies/:replyId',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = req.auth!;
        const scoped = assertCommunityId(actor.activeCommunityId);
        const replyId = String(req.params.replyId);
        if (!Types.ObjectId.isValid(replyId)) {
          throw new NotFoundError('Reply not found');
        }

        const reply = await ItemReplyModel.findOne({
          _id: new Types.ObjectId(replyId),
          communityId: scoped,
        });
        if (!reply) {
          throw new NotFoundError('Reply not found');
        }

        const isAdmin = actor.role === 'admin' || actor.role === 'super_admin';
        if (reply.authorId.toString() !== actor.userId && !isAdmin) {
          throw new ForbiddenError('Only the reply author or an administrator can delete this reply');
        }

        await reply.deleteOne();
        sendSuccess(res, { deleted: true });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
