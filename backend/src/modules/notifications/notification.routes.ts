import { Router, type NextFunction, type Request, type Response } from 'express';
import { NotFoundError } from '../../common/errors/app-error.js';
import { sendSuccess } from '../../common/http/response.js';
import type { AuthMiddleware } from '../../middleware/auth.js';
import type { NotificationService } from './notification.service.js';

export function createNotificationsRouter(
  notificationService: NotificationService,
  authMiddleware: AuthMiddleware
): Router {
  const router = Router();
  router.use(authMiddleware.authenticate);

  router.get('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawLimit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 50;
      const data = await notificationService.listForUser(
        req.auth!.activeCommunityId,
        req.auth!.userId,
        limit
      );
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  });

  router.post('/read-all', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const updatedCount = await notificationService.markAllRead(
        req.auth!.activeCommunityId,
        req.auth!.userId
      );
      sendSuccess(res, { updatedCount });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:notificationId/read', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const notification = await notificationService.markRead(
        req.auth!.activeCommunityId,
        req.auth!.userId,
        String(req.params.notificationId)
      );
      if (!notification) {
        throw new NotFoundError('Notification not found');
      }
      sendSuccess(res, { notification });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
