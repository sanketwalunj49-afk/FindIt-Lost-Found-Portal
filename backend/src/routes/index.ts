import { Router, type Express } from 'express';
import type { AppLogger } from '../common/logging/logger.js';
import { EmailService } from '../common/services/email.service.js';
import type { EnvConfig } from '../config/env.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { createRateLimiter, type RateLimiterHandle } from '../middleware/rate-limit.js';
import { AuditRepository } from '../modules/audit/audit.repository.js';
import { AuthController } from '../modules/auth/auth.controller.js';
import { AuthRepository } from '../modules/auth/auth.repository.js';
import { createAuthRouter } from '../modules/auth/auth.routes.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { createClaimsRouter } from '../modules/claims/claim.routes.js';
import { CommunityController } from '../modules/communities/community.controller.js';
import { CommunityRepository } from '../modules/communities/community.repository.js';
import { createCommunityRouter } from '../modules/communities/community.routes.js';
import { CommunityService } from '../modules/communities/community.service.js';
import { createDiscoveryRouter } from '../modules/discovery/discovery.routes.js';
import { DropOffPointController } from '../modules/drop-off-points/drop-off-point.controller.js';
import { DropOffPointRepository } from '../modules/drop-off-points/drop-off-point.repository.js';
import { createDropOffPointsRouter } from '../modules/drop-off-points/drop-off-point.routes.js';
import { DropOffPointService } from '../modules/drop-off-points/drop-off-point.service.js';
import { ItemController } from '../modules/items/item.controller.js';
import { createItemRepliesRouter } from '../modules/items/item-reply.routes.js';
import { ItemRepository } from '../modules/items/item.repository.js';
import { createItemsRouter } from '../modules/items/item.routes.js';
import { ItemService } from '../modules/items/item.service.js';
import { createMessagingRouter } from '../modules/messaging/messaging.routes.js';
import { createModerationRouter } from '../modules/moderation/moderation.routes.js';
import { createNotificationsRouter } from '../modules/notifications/notification.routes.js';
import { NotificationService } from '../modules/notifications/notification.service.js';
import { createReportingRouter } from '../modules/reporting/reporting.routes.js';
import { UsersController } from '../modules/users/users.controller.js';
import { UsersRepository } from '../modules/users/users.repository.js';
import { createUsersRouter } from '../modules/users/users.routes.js';
import { UsersService } from '../modules/users/users.service.js';
import { createHealthRouter } from './health.routes.js';

export interface RouteRegistrationResult {
  authRateLimiter: RateLimiterHandle;
  emailService: EmailService;
}

/**
 * Central route registration for the modular monolith.
 * Mounts foundation health routes and Module 1 (auth + communities) under `API_PREFIX`.
 */
export function registerRoutes(
  app: Express,
  config: EnvConfig,
  logger: AppLogger
): RouteRegistrationResult {
  const apiRouter = Router();

  const emailService = new EmailService(config, logger);
  const auditRepo = new AuditRepository();
  const communityRepo = new CommunityRepository();
  const authRepo = new AuthRepository();
  const usersRepo = new UsersRepository();
  const dropOffRepo = new DropOffPointRepository();
  const itemRepo = new ItemRepository();

  const authService = new AuthService(authRepo, communityRepo, auditRepo, emailService, config);
  const communityService = new CommunityService(communityRepo, auditRepo, emailService, config);
  const usersService = new UsersService(usersRepo, authRepo, communityRepo, auditRepo, emailService);
  const notificationService = new NotificationService(emailService);
  const dropOffService = new DropOffPointService(dropOffRepo, auditRepo);
  const itemService = new ItemService(
    itemRepo,
    communityRepo,
    dropOffRepo,
    auditRepo,
    config.API_PREFIX
  );

  const authController = new AuthController(authService, config);
  const communityController = new CommunityController(communityService);
  const usersController = new UsersController(usersService);
  const dropOffController = new DropOffPointController(dropOffService);
  const itemController = new ItemController(itemService);

  const authMiddleware = createAuthMiddleware(config);
  const authRateLimiter = createRateLimiter({
    windowMs: config.AUTH_RATE_LIMIT_WINDOW_MS,
    max: config.AUTH_RATE_LIMIT_MAX,
    keyPrefix: 'auth',
    message: 'Too many authentication attempts. Please wait a minute and try again.',
  });

  apiRouter.use('/health', createHealthRouter(config));
  apiRouter.use('/auth', createAuthRouter(authController, authMiddleware, authRateLimiter));
  apiRouter.use('/communities', createCommunityRouter(communityController, authMiddleware));
  apiRouter.use('/users', createUsersRouter(usersController, authMiddleware));
  apiRouter.use('/drop-off-points', createDropOffPointsRouter(dropOffController, authMiddleware));
  apiRouter.use('/items', createItemRepliesRouter(notificationService, authMiddleware));
  apiRouter.use('/items', createItemsRouter(itemController, authMiddleware));
  apiRouter.use('/discovery', createDiscoveryRouter(itemRepo, authMiddleware, config.API_PREFIX));
  apiRouter.use(
    '/claims',
    createClaimsRouter(
      { communityRepo, auditRepo, notificationService, apiPrefix: config.API_PREFIX },
      authMiddleware
    )
  );
  apiRouter.use('/messages', createMessagingRouter(notificationService, authMiddleware));
  apiRouter.use('/notifications', createNotificationsRouter(notificationService, authMiddleware));
  apiRouter.use('/moderation', createModerationRouter(auditRepo, authMiddleware));
  apiRouter.use('/reports', createReportingRouter(auditRepo, authMiddleware));

  app.use(config.API_PREFIX, apiRouter);

  return {
    authRateLimiter,
    emailService,
  };
}
