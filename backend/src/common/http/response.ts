import type { Request, Response } from 'express';
import type { ApiErrorPayload, ApiErrorResponse, ApiSuccessResponse } from '../types/api.js';

export function getRequestId(req: Request, res: Response): string {
  const localId = res.locals.requestId;
  if (typeof localId === 'string' && localId.length > 0) {
    return localId;
  }

  const headerId = req.header('x-request-id');
  if (typeof headerId === 'string' && headerId.trim().length > 0) {
    return headerId.trim();
  }

  return 'unknown';
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  statusCode = 200,
  extraMeta?: Record<string, unknown>
): Response<ApiSuccessResponse<T>> {
  const requestId = typeof res.locals.requestId === 'string' ? res.locals.requestId : 'unknown';

  const body: ApiSuccessResponse<T> = {
    success: true,
    data,
    meta: {
      requestId,
      ...extraMeta,
    },
  };

  return res.status(statusCode).json(body);
}

export function sendError(
  res: Response,
  statusCode: number,
  error: ApiErrorPayload,
  extraMeta?: Record<string, unknown>
): Response<ApiErrorResponse> {
  const requestId = typeof res.locals.requestId === 'string' ? res.locals.requestId : 'unknown';

  const body: ApiErrorResponse = {
    success: false,
    error: error.details !== undefined ? error : { code: error.code, message: error.message },
    meta: {
      requestId,
      ...extraMeta,
    },
  };

  return res.status(statusCode).json(body);
}
