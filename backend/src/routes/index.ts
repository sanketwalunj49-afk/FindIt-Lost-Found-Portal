import { Router, type Express } from 'express';
import type { EnvConfig } from '../config/env.js';
import { createHealthRouter } from './health.routes.js';

/**
 * Central route registration for the modular monolith.
 * Future domain modules should mount their routers here under `apiRouter`
 * (for example: `apiRouter.use('/auth', authRouter)`).
 */
export function registerRoutes(app: Express, config: EnvConfig): void {
  const apiRouter = Router();

  apiRouter.use('/health', createHealthRouter(config));

  app.use(config.API_PREFIX, apiRouter);
}
