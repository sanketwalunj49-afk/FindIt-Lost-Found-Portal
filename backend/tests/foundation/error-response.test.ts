import { Writable } from 'node:stream';
import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  InternalServerError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
  ValidationError,
} from '../../src/common/errors/app-error.js';
import { createLogger } from '../../src/common/logging/logger.js';
import { createErrorHandler } from '../../src/middleware/error-handler.js';
import { requestIdMiddleware } from '../../src/middleware/request-id.js';

function createErrorTestApp(isProduction: boolean) {
  const logger = createLogger({
    level: 'silent',
    environment: isProduction ? 'production' : 'test',
  });
  const app = express();

  app.use(requestIdMiddleware);
  app.use(express.json());

  app.post('/json-echo', (req, res) => {
    res.json(req.body);
  });

  app.get('/app-error', (_req, _res, next) => {
    next(new BadRequestError('Invalid parameter', { field: 'communityId' }));
  });

  app.get('/zod-error', (_req, _res, next) => {
    const schema = z.object({ email: z.string().email() });
    const parsed = schema.safeParse({ email: 'not-an-email' });
    if (!parsed.success) {
      next(parsed.error);
      return;
    }
    next();
  });

  app.get('/unexpected-error', (_req, _res, next) => {
    next(new Error('Sensitive internal failure details'));
  });

  app.use(createErrorHandler(logger, isProduction));
  return app;
}

describe('Shared error handling and logging', () => {
  it('constructs standard AppError subclasses with expected HTTP statuses', () => {
    expect(new BadRequestError().statusCode).toBe(400);
    expect(new ValidationError().statusCode).toBe(400);
    expect(new UnauthorizedError().statusCode).toBe(401);
    expect(new ForbiddenError().statusCode).toBe(403);
    expect(new NotFoundError().statusCode).toBe(404);
    expect(new ConflictError().statusCode).toBe(409);
    expect(new ServiceUnavailableError().statusCode).toBe(503);

    const internal = new InternalServerError();
    expect(internal.statusCode).toBe(500);
    expect(internal.isOperational).toBe(false);
  });

  it('returns 400 INVALID_JSON for malformed JSON payloads', async () => {
    const app = createErrorTestApp(false);

    const res = await request(app)
      .post('/json-echo')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
      },
    });
  });

  it('formats operational AppError and ZodError responses consistently', async () => {
    const app = createErrorTestApp(false);

    const appErrRes = await request(app).get('/app-error');
    expect(appErrRes.status).toBe(400);
    expect(appErrRes.body).toMatchObject({
      success: false,
      error: {
        code: 'BAD_REQUEST',
        message: 'Invalid parameter',
        details: { field: 'communityId' },
      },
    });

    const zodRes = await request(app).get('/zod-error');
    expect(zodRes.status).toBe(400);
    expect(zodRes.body).toMatchObject({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: [{ path: 'email' }],
      },
    });
  });

  it('hides unexpected internal error messages in production mode', async () => {
    const prodApp = createErrorTestApp(true);
    const prodRes = await request(prodApp).get('/unexpected-error');

    expect(prodRes.status).toBe(500);
    expect(prodRes.body.error).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    });

    const devApp = createErrorTestApp(false);
    const devRes = await request(devApp).get('/unexpected-error');
    expect(devRes.status).toBe(500);
    expect(devRes.body.error.message).toBe('Sensitive internal failure details');
  });

  it('redacts sensitive fields in structured logs', () => {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(chunk.toString());
        callback();
      },
    });

    const logger = pino(
      {
        level: 'info',
        redact: {
          paths: ['password', 'token', 'privateIdentifyingDetail', 'answerToQuestion'],
          censor: '[REDACTED]',
        },
      },
      stream
    );

    logger.info(
      {
        requestId: 'req-1',
        password: 'SuperSecretPassword1',
        token: 'jwt-secret-token',
        privateIdentifyingDetail: 'Scratch under battery cover',
        answerToQuestion: 'Blue sticker',
      },
      'Sensitive test event'
    );

    const parsed = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    expect(parsed.password).toBe('[REDACTED]');
    expect(parsed.token).toBe('[REDACTED]');
    expect(parsed.privateIdentifyingDetail).toBe('[REDACTED]');
    expect(parsed.answerToQuestion).toBe('[REDACTED]');
  });
});
