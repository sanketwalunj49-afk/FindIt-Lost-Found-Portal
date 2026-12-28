import { Router, type NextFunction, type Request, type Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { assertCommunityId } from '../../common/database/tenant-scope.js';
import { ForbiddenError, NotFoundError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/response.js';
import type { AuthMiddleware } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { UserModel } from '../auth/user.model.js';
import { ModerationCaseModel } from '../moderation/moderation.model.js';
import type { NotificationService } from '../notifications/notification.service.js';
import { ChatMessageModel, MessageThreadModel } from './messaging.model.js';

const sendMessageSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(1000, 'Message cannot exceed 1,000 characters'),
});

const reportMessageSchema = z.object({
  reason: z.string().trim().min(3, 'Please explain why you are reporting this message').max(300),
});

function detectSafetyPattern(text: string): 'phone' | 'link' | null {
  if (/https?:\/\/|www\./i.test(text)) return 'link';
  if (/(?:\+?\d[\d\s\-()]{7,}\d)/.test(text)) return 'phone';
  return null;
}

export function createMessagingRouter(
  notificationService: NotificationService,
  authMiddleware: AuthMiddleware
): Router {
  const router = Router();
  router.use(authMiddleware.authenticate);

  // NFR-SEC-05: <= 30 messages / 10 min / user returning 429 Retry-After
  const messageRateLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 30,
    keyPrefix: 'msg',
    keyGenerator: (req) => req.auth?.userId ?? req.ip ?? 'unknown',
    message: 'Messaging rate limit reached (max 30 messages per 10 minutes).',
  });

  const isAdmin = (role: string) => role === 'admin' || role === 'super_admin';

  // List accessible masked threads (participants only + admins on escalated threads)
  router.get('/threads', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = req.auth!;
      const scoped = assertCommunityId(actor.activeCommunityId);
      const userObjId = new Types.ObjectId(actor.userId);

      const filter: Record<string, unknown> = { communityId: scoped };
      if (isAdmin(actor.role)) {
        filter.$or = [{ finderId: userObjId }, { claimantId: userObjId }, { adminEscalated: true }];
      } else {
        filter.$or = [{ finderId: userObjId }, { claimantId: userObjId }];
      }

      const threads = await MessageThreadModel.find(filter).sort({ lastMessageAt: -1 }).limit(100);
      sendSuccess(res, {
        threads: threads.map((t) => ({
          id: t._id.toString(),
          communityId: t.communityId.toString(),
          itemId: t.itemId.toString(),
          itemCode: t.itemCode,
          itemTitle: t.itemTitle,
          claimId: t.claimId.toString(),
          finderId: t.finderId.toString(),
          finderDisplayName: t.finderDisplayName,
          claimantId: t.claimantId.toString(),
          claimantDisplayName: t.claimantDisplayName,
          adminEscalated: t.adminEscalated,
          closed: t.closed,
          lastMessageAt: t.lastMessageAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // Read messages in a thread (FR-MSG-01/02: display names ONLY, 403 for non-participants)
  router.get('/threads/:threadId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = req.auth!;
      const threadId = String(req.params.threadId);
      if (!Types.ObjectId.isValid(threadId)) throw new NotFoundError('Thread not found');

      const scoped = assertCommunityId(actor.activeCommunityId);
      const thread = await MessageThreadModel.findOne({
        _id: new Types.ObjectId(threadId),
        communityId: scoped,
      });
      if (!thread) throw new NotFoundError('Thread not found in your active community');

      const isParticipant =
        thread.finderId.toString() === actor.userId ||
        thread.claimantId.toString() === actor.userId;
      const canAccess = isParticipant || (isAdmin(actor.role) && thread.adminEscalated);
      if (!canAccess) {
        throw new ForbiddenError('You do not have access to this private message thread');
      }

      const messages = await ChatMessageModel.find({
        communityId: scoped,
        threadId: thread._id,
      }).sort({ createdAt: 1 });

      sendSuccess(res, {
        thread: {
          id: thread._id.toString(),
          itemCode: thread.itemCode,
          itemTitle: thread.itemTitle,
          finderDisplayName: thread.finderDisplayName,
          claimantDisplayName: thread.claimantDisplayName,
          adminEscalated: thread.adminEscalated,
          closed: thread.closed,
          safeHandoverGuidance:
            'Always meet in a well-lit public place during daylight or use an official drop-off desk. Never share passwords, ID photos, or bank details.',
        },
        messages: messages.map((m) => ({
          id: m._id.toString(),
          senderId: m.senderId.toString(),
          senderDisplayName: m.senderDisplayName,
          text: m.text,
          flaggedPattern: m.flaggedPattern,
          reported: m.reported,
          createdAt: m.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // Send message (FR-MSG-03/04, FR-USER-05 bidirectional block check)
  router.post(
    '/threads/:threadId',
    messageRateLimiter.middleware,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const actor = req.auth!;
        const input = sendMessageSchema.parse(req.body);
        const threadId = String(req.params.threadId);
        if (!Types.ObjectId.isValid(threadId)) throw new NotFoundError('Thread not found');

        const scoped = assertCommunityId(actor.activeCommunityId);
        const thread = await MessageThreadModel.findOne({
          _id: new Types.ObjectId(threadId),
          communityId: scoped,
        });
        if (!thread) throw new NotFoundError('Thread not found in your active community');

        const isFinder = thread.finderId.toString() === actor.userId;
        const isClaimant = thread.claimantId.toString() === actor.userId;
        if (!isFinder && !isClaimant) {
          throw new ForbiddenError('Only thread participants can send messages');
        }
        if (thread.closed) {
          throw new ForbiddenError('This message thread is closed');
        }

        const recipientId = isFinder ? thread.claimantId : thread.finderId;
        const [senderDoc, recipientDoc] = await Promise.all([
          UserModel.findById(actor.userId).select('blockedUserIds status').lean(),
          UserModel.findById(recipientId).select('blockedUserIds status').lean(),
        ]);

        if (!senderDoc || senderDoc.status !== 'active') {
          throw new ForbiddenError('Your account cannot send messages');
        }
        const blockedEitherWay =
          senderDoc.blockedUserIds.some((id) => id.toString() === recipientId.toString()) ||
          recipientDoc?.blockedUserIds.some((id) => id.toString() === actor.userId);
        if (blockedEitherWay) {
          throw new ForbiddenError('Messaging is blocked between these users', 'USER_BLOCKED');
        }

        const flaggedPattern = detectSafetyPattern(input.text);
        const msg = await ChatMessageModel.create({
          communityId: scoped,
          threadId: thread._id,
          senderId: new Types.ObjectId(actor.userId),
          senderDisplayName: actor.displayName,
          text: input.text,
          flaggedPattern,
          reported: false,
        });

        thread.lastMessageAt = new Date();
        await thread.save();

        await notificationService.notify({
          communityId: scoped,
          userId: recipientId,
          category: 'messages',
          title: `New message on ${thread.itemCode}`,
          body: `${actor.displayName} sent a message regarding ${thread.itemTitle}.`,
          itemId: thread.itemId,
          threadId: thread._id,
        });

        const warning =
          flaggedPattern === 'phone'
            ? 'Safety warning: phone numbers detected. Keep handovers inside FindIt masked chat.'
            : flaggedPattern === 'link'
              ? 'Safety warning: external link detected. Avoid clicking unverified URLs.'
              : null;

        sendSuccess(
          res,
          {
            message: {
              id: msg._id.toString(),
              senderId: msg.senderId.toString(),
              senderDisplayName: msg.senderDisplayName,
              text: msg.text,
              flaggedPattern: msg.flaggedPattern,
              reported: msg.reported,
              createdAt: msg.createdAt.toISOString(),
            },
            warning,
          },
          201
        );
      } catch (err) {
        next(err);
      }
    }
  );

  // FR-MSG-04: Report abusive message -> creates moderation case
  router.post('/:messageId/report', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = req.auth!;
      const input = reportMessageSchema.parse(req.body);
      const messageId = String(req.params.messageId);
      if (!Types.ObjectId.isValid(messageId)) throw new NotFoundError('Message not found');

      const scoped = assertCommunityId(actor.activeCommunityId);
      const msg = await ChatMessageModel.findOne({
        _id: new Types.ObjectId(messageId),
        communityId: scoped,
      });
      if (!msg) throw new NotFoundError('Message not found');

      const thread = await MessageThreadModel.findOne({
        _id: msg.threadId,
        communityId: scoped,
      });
      if (!thread) throw new NotFoundError('Thread not found');
      const isParticipant =
        thread.finderId.toString() === actor.userId ||
        thread.claimantId.toString() === actor.userId;
      if (!isParticipant && !(isAdmin(actor.role) && thread.adminEscalated)) {
        throw new ForbiddenError('You do not have permission to report messages in this thread');
      }

      msg.reported = true;
      await msg.save();

      await ModerationCaseModel.updateOne(
        {
          reporterId: new Types.ObjectId(actor.userId),
          targetType: 'message',
          targetId: msg._id.toString(),
        },
        {
          $setOnInsert: {
            communityId: scoped,
            targetType: 'message',
            targetId: msg._id.toString(),
            targetTitle: `Reported message from ${msg.senderDisplayName}`,
            reporterId: new Types.ObjectId(actor.userId),
            reporterDisplayName: actor.displayName,
            reason: input.reason,
            status: 'Open',
          },
        },
        { upsert: true }
      );

      sendSuccess(res, { reported: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
