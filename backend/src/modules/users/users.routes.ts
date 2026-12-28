import { Router } from 'express';
import type { AuthMiddleware } from '../../middleware/auth.js';
import type { UsersController } from './users.controller.js';

export function createUsersRouter(
  controller: UsersController,
  authMiddleware: AuthMiddleware
): Router {
  const router = Router();

  // All Module 2 profile, preference, consent, blocking & data-rights endpoints require auth
  router.use(authMiddleware.authenticate);

  // Own profile, preferences & consent
  router.get('/me', controller.getMe);
  router.patch('/me/profile', controller.updateProfile);
  router.patch('/me/preferences', controller.updatePreferences);
  router.get('/me/consent', controller.getConsent);
  router.post('/me/consent', controller.recordConsent);

  // Own history, data export & deletion request
  router.get('/me/history', controller.getMyHistory);
  router.get('/me/export', controller.exportMyData);
  router.post('/me/deletion-request', controller.requestDeletion);
  router.delete('/me/deletion-request', controller.cancelDeletion);

  // Messaging block list (reversible, public identity only)
  router.get('/me/blocked', controller.listBlocked);
  router.post('/me/blocked', controller.blockUser);
  router.delete('/me/blocked/:targetUserId', controller.unblockUser);

  // Tenant-scoped public identity directory & lookup (NEVER returns email/phone — FR-USER-02)
  router.get('/community-members', controller.listDirectory);
  router.get('/:userId/public', controller.getPublicProfile);

  return router;
}
