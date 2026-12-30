import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { getLogger, type AppLogger } from './common/logging/logger.js';
import { getEnv, type EnvConfig } from './config/env.js';
import { createErrorHandler } from './middleware/error-handler.js';
import { notFoundMiddleware } from './middleware/not-found.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { createRequestLoggerMiddleware } from './middleware/request-logger.js';
import { registerRoutes } from './routes/index.js';

export interface CreateAppOptions {
  config?: EnvConfig;
  logger?: AppLogger;
}

/**
 * Constructs and configures the Express application without binding a network port,
 * allowing deterministic HTTP testing and clean separation from process lifecycle.
 */
export function createApp(options?: CreateAppOptions): Express {
  const config = options?.config ?? getEnv();
  const logger = options?.logger ?? getLogger();

  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(
    cors({
      origin: config.CORS_ORIGINS.includes('*') ? true : config.CORS_ORIGINS,
      credentials: true,
    })
  );
  app.use(cookieParser());
  // Route-scoped higher limit strictly for single image upload (<= 5 MB binary -> ~6.7 MB base64)
  app.use(`${config.API_PREFIX}/items/media`, express.json({ limit: '8mb' }));
  app.use(express.json({ limit: config.REQUEST_BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: config.REQUEST_BODY_LIMIT }));
  app.use(createRequestLoggerMiddleware(logger));

  const { authRateLimiter, emailService } = registerRoutes(app, config, logger);
  app.locals.authRateLimiter = authRateLimiter;
  app.locals.emailService = emailService;

  app.use(notFoundMiddleware);
  app.use(createErrorHandler(logger, config.NODE_ENV === 'production'));

  return app;
}
