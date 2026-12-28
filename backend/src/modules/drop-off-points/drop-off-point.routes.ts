import { Router } from 'express';
import type { AuthMiddleware } from '../../middleware/auth.js';
import type { DropOffPointController } from './drop-off-point.controller.js';

export function createDropOffPointsRouter(
  controller: DropOffPointController,
  authMiddleware: AuthMiddleware
): Router {
  const router = Router();

  router.use(authMiddleware.authenticate);

  router.get('/', controller.list);
  router.post('/', authMiddleware.requireRole('admin', 'super_admin'), controller.create);
  router.patch('/:pointId', authMiddleware.requireRole('admin', 'super_admin'), controller.update);

  return router;
}
