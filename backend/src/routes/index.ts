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
import { CommunityController } from '../modules/communities/community.controller.js';
import { CommunityRepository } from '../modules/communities/community.repository.js';
import { createCommunityRouter } from '../modules/communities/community.routes.js';
import { CommunityService } from '../modules/communities/community.service.js';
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

  const authService = new AuthService(authRepo, communityRepo, auditRepo, emailService, config);
  const communityService = new CommunityService(communityRepo, auditRepo, emailService, config);

  const authController = new AuthController(authService, config);
  const communityController = new CommunityController(communityService);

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

  app.use(config.API_PREFIX, apiRouter);

  return {
    authRateLimiter,
    emailService,
  };
}
