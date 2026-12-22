import { Router } from 'express';
import type { AuthMiddleware } from '../../middleware/auth.js';
import type { CommunityController } from './community.controller.js';

export function createCommunityRouter(
  controller: CommunityController,
  authMiddleware: AuthMiddleware
): Router {
  const router = Router();

  // Public community discovery & email domain resolution for registration
  router.get('/', controller.listPublic);
  router.get('/resolve-domain', controller.resolveByEmail);

  // Super Admin platform community governance
  router.get(
    '/all',
    authMiddleware.authenticate,
    authMiddleware.requireRole('super_admin'),
    controller.listAll
  );
  router.post(
    '/',
    authMiddleware.authenticate,
    authMiddleware.requireRole('super_admin'),
    controller.create
  );
  router.patch(
    '/:communityId',
    authMiddleware.authenticate,
    authMiddleware.requireRole('super_admin'),
    controller.update
  );

  // Tenant-scoped admin endpoints (require admin membership in :communityId or super_admin)
  router.patch(
    '/:communityId/settings',
    authMiddleware.authenticate,
    authMiddleware.requireCommunityAccess({ requireAdmin: true }),
    controller.updateSettings
  );
  router.get(
    '/:communityId/members',
    authMiddleware.authenticate,
    authMiddleware.requireCommunityAccess({ requireAdmin: true }),
    controller.listMembers
  );
  router.patch(
    '/:communityId/members/:userId/role',
    authMiddleware.authenticate,
    authMiddleware.requireRole('super_admin'),
    controller.updateMemberRole
  );
  router.patch(
    '/:communityId/members/:userId/status',
    authMiddleware.authenticate,
    authMiddleware.requireCommunityAccess({ requireAdmin: true }),
    controller.updateMemberStatus
  );
  router.post(
    '/:communityId/members/:userId/warn',
    authMiddleware.authenticate,
    authMiddleware.requireCommunityAccess({ requireAdmin: true }),
    controller.warnMember
  );
  router.post(
    '/:communityId/members/:userId/lock',
    authMiddleware.authenticate,
    authMiddleware.requireRole('super_admin'),
    controller.lockMemberAccount
  );
  router.get(
    '/:communityId/audit-logs',
    authMiddleware.authenticate,
    authMiddleware.requireCommunityAccess({ requireAdmin: true }),
    controller.listAuditLogs
  );

  return router;
}
