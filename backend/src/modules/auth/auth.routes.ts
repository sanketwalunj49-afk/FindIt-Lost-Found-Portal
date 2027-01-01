import { Router } from 'express';
import type { AuthMiddleware } from '../../middleware/auth.js';
import type { RateLimiterHandle } from '../../middleware/rate-limit.js';
import type { AuthController } from './auth.controller.js';

export function createAuthRouter(
  controller: AuthController,
  authMiddleware: AuthMiddleware,
  authRateLimiter: RateLimiterHandle
): Router {
  const router = Router();

  // Rate-limited public authentication endpoints (NFR-SEC-05)
  router.post('/register', authRateLimiter.middleware, controller.register);
  router.post('/verify-email', authRateLimiter.middleware, controller.verifyEmail);
  router.post('/resend-verification', authRateLimiter.middleware, controller.resendVerification);
  router.post('/login', authRateLimiter.middleware, controller.login);
  router.post('/admin/login', authRateLimiter.middleware, controller.adminLogin);
  router.post('/change-password', authMiddleware.authenticate, controller.changePassword);
  router.post('/forgot-password', authRateLimiter.middleware, controller.forgotPassword);
  router.post('/reset-password', authRateLimiter.middleware, controller.resetPassword);

  // Session refresh & logout
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.post('/logout-all', authMiddleware.authenticate, controller.logoutAll);

  // Authenticated identity & community tenancy endpoints
  router.get('/me', authMiddleware.authenticate, controller.me);
  router.post('/switch-community', authMiddleware.authenticate, controller.switchCommunity);
  router.post('/join-community', authMiddleware.authenticate, controller.joinCommunity);

  return router;
}
