import type { ErrorRequestHandler } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { AppError, LockedError, TooManyRequestsError } from '../common/errors/app-error.js';
import { getRequestId, sendError } from '../common/http/response.js';
import type { AppLogger } from '../common/logging/logger.js';

function isJsonSyntaxError(err: unknown): err is SyntaxError & { status: number } {
  return (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status?: unknown }).status === 400 &&
    'body' in err
  );
}

export function createErrorHandler(logger: AppLogger, isProduction: boolean): ErrorRequestHandler {
  return (err, req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const requestId = getRequestId(req, res);

    if (err instanceof AppError) {
      if (
        (err instanceof TooManyRequestsError || err instanceof LockedError) &&
        err.retryAfterSeconds !== undefined
      ) {
        res.setHeader('Retry-After', String(err.retryAfterSeconds));
      }

      const logMethod = err.statusCode >= 500 ? 'error' : 'warn';
      logger[logMethod](
        {
          module: 'error-handler',
          requestId,
          code: err.code,
          statusCode: err.statusCode,
          method: req.method,
          path: req.originalUrl,
          err: err.isOperational ? undefined : err,
        },
        err.message
      );

      sendError(res, err.statusCode, {
        code: err.code,
        message: err.message,
        details: err.details,
      });
      return;
    }

    if (err instanceof ZodError) {
      const issues = err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));

      logger.warn(
        {
          module: 'error-handler',
          requestId,
          code: 'VALIDATION_ERROR',
          statusCode: 400,
          method: req.method,
          path: req.originalUrl,
        },
        'Request validation failed'
      );

      sendError(res, 400, {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: issues,
      });
      return;
    }

    if (isJsonSyntaxError(err)) {
      logger.warn(
        {
          module: 'error-handler',
          requestId,
          code: 'INVALID_JSON',
          statusCode: 400,
          method: req.method,
          path: req.originalUrl,
        },
        'Malformed JSON request body'
      );

      sendError(res, 400, {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
      });
      return;
    }

    if (err instanceof mongoose.Error.ValidationError) {
      const details = Object.values(err.errors).map((fieldError) => ({
        path: fieldError.path,
        message: fieldError.message,
      }));

      logger.warn(
        {
          module: 'error-handler',
          requestId,
          code: 'DATABASE_VALIDATION_ERROR',
          statusCode: 400,
        },
        'Database validation failed'
      );

      sendError(res, 400, {
        code: 'VALIDATION_ERROR',
        message: 'Database validation failed',
        details,
      });
      return;
    }

    if (err instanceof mongoose.Error.CastError) {
      logger.warn(
        {
          module: 'error-handler',
          requestId,
          code: 'INVALID_IDENTIFIER',
          statusCode: 400,
        },
        'Invalid identifier format'
      );

      sendError(res, 400, {
        code: 'INVALID_IDENTIFIER',
        message: `Invalid value for ${err.path}`,
      });
      return;
    }

    if (err instanceof mongoose.Error) {
      logger.error(
        {
          module: 'error-handler',
          requestId,
          code: 'DATABASE_ERROR',
          statusCode: 503,
          err,
        },
        'Database operation failed'
      );

      sendError(res, 503, {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database service is unavailable',
      });
      return;
    }

    logger.error(
      {
        module: 'error-handler',
        requestId,
        code: 'INTERNAL_ERROR',
        statusCode: 500,
        method: req.method,
        path: req.originalUrl,
        err,
      },
      'Unhandled application error'
    );

    sendError(res, 500, {
      code: 'INTERNAL_ERROR',
      message:
        isProduction || !(err instanceof Error)
          ? 'An unexpected error occurred'
          : err.message || 'An unexpected error occurred',
    });
  };
}
