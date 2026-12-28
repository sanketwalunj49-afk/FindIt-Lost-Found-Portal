import { Router } from 'express';
import type { AuthMiddleware } from '../../middleware/auth.js';
import type { ItemController } from './item.controller.js';

export function createItemsRouter(
  controller: ItemController,
  authMiddleware: AuthMiddleware
): Router {
  const router = Router();

  router.use(authMiddleware.authenticate);

  // Media endpoints (defined BEFORE /:itemId to prevent route shadowing)
  router.post('/media', controller.uploadMedia);
  router.get('/media/:mediaId', controller.getMediaBinary);
  router.post('/media/:mediaId/flag', controller.flagMedia);
  router.delete(
    '/media/:mediaId',
    authMiddleware.requireRole('admin', 'super_admin'),
    controller.removeMedia
  );

  // Lost & Found Item Reporting endpoints
  router.post('/', controller.create);
  router.get('/', controller.list);
  router.get('/:itemId', controller.getById);
  router.patch('/:itemId', controller.update);
  router.post('/:itemId/status', controller.updateStatus);
  router.post('/:itemId/renew', controller.renew);
  router.post(
    '/:itemId/confirm-custody',
    authMiddleware.requireRole('admin', 'super_admin'),
    controller.confirmCustody
  );
  router.delete('/:itemId', controller.remove);

  return router;
}
