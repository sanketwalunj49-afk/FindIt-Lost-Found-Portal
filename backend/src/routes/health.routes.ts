import { Router } from 'express';
import { sendError, sendSuccess } from '../common/http/response.js';
import type { EnvConfig } from '../config/env.js';
import { getDatabaseStatus } from '../database/mongo.js';

export function createHealthRouter(config: EnvConfig): Router {
  const router = Router();

  /**
   * Liveness probe: confirms the HTTP server and runtime are responsive.
   */
  router.get('/', (_req, res) => {
    sendSuccess(res, {
      status: 'ok',
      service: 'findit-backend',
      environment: config.NODE_ENV,
      uptimeSeconds: Math.round(process.uptime() * 100) / 100,
      timestamp: new Date().toISOString(),
    });
  });

  /**
   * Readiness probe: confirms required infrastructure (MongoDB) is connected.
   */
  router.get('/ready', (_req, res) => {
    const database = getDatabaseStatus();

    if (!database.ready) {
      sendError(res, 503, {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not ready',
        details: { database },
      });
      return;
    }

    sendSuccess(res, {
      status: 'ready',
      database,
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
