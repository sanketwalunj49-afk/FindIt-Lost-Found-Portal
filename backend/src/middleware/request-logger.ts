import type { NextFunction, Request, Response } from 'express';
import type { AppLogger } from '../common/logging/logger.js';

export function createRequestLoggerMiddleware(logger: AppLogger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const startNs = process.hrtime.bigint();

    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      const requestId = typeof res.locals.requestId === 'string' ? res.locals.requestId : 'unknown';

      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';

      logger[level](
        {
          module: 'http',
          operation: 'request',
          requestId,
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          durationMs: Math.round(durationMs * 100) / 100,
        },
        `${req.method} ${req.originalUrl} -> ${res.statusCode}`
      );
    });

    next();
  };
}
