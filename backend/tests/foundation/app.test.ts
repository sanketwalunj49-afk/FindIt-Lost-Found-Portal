import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/common/logging/logger.js';
import { parseEnv } from '../../src/config/env.js';

function createTestConfig(overrides?: Record<string, string>) {
  return parseEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/findit_test',
    CORS_ORIGINS: 'http://localhost:3000',
    ...overrides,
  });
}

describe('Application HTTP foundation', () => {
  it('responds on GET /api/v1/health with standard envelope and security headers', async () => {
    const config = createTestConfig();
    const logger = createLogger({ level: 'silent', environment: 'test' });
    const app = createApp({ config, logger });

    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(typeof res.headers['x-request-id']).toBe('string');
    expect(res.body).toMatchObject({
      success: true,
      data: {
        status: 'ok',
        service: 'findit-backend',
        environment: 'test',
      },
      meta: {
        requestId: res.headers['x-request-id'],
      },
    });
    expect(typeof res.body.data.uptimeSeconds).toBe('number');
    expect(typeof res.body.data.timestamp).toBe('string');
  });

  it('preserves valid X-Request-Id and replaces unsafe values', async () => {
    const config = createTestConfig();
    const logger = createLogger({ level: 'silent', environment: 'test' });
    const app = createApp({ config, logger });

    const validRes = await request(app).get('/api/v1/health').set('X-Request-Id', 'req-trace-123');

    expect(validRes.headers['x-request-id']).toBe('req-trace-123');
    expect(validRes.body.meta.requestId).toBe('req-trace-123');

    const invalidRes = await request(app)
      .get('/api/v1/health')
      .set('X-Request-Id', 'bad id with spaces!');

    expect(invalidRes.headers['x-request-id']).not.toBe('bad id with spaces!');
    expect(invalidRes.body.meta.requestId).toBe(invalidRes.headers['x-request-id']);
  });

  it('returns 503 on GET /api/v1/health/ready when database is disconnected', async () => {
    const config = createTestConfig();
    const logger = createLogger({ level: 'silent', environment: 'test' });
    const app = createApp({ config, logger });

    const res = await request(app).get('/api/v1/health/ready');

    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({
      success: false,
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not ready',
        details: {
          database: {
            state: 'disconnected',
            ready: false,
          },
        },
      },
    });
  });

  it('returns 200 on GET /api/v1/health/ready when database is connected', async () => {
    const readySpy = vi.spyOn(mongoose.connection, 'readyState', 'get').mockReturnValue(1);
    const originalNameDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'name');
    Object.defineProperty(mongoose.connection, 'name', {
      value: 'findit_test',
      configurable: true,
    });

    try {
      const config = createTestConfig();
      const logger = createLogger({ level: 'silent', environment: 'test' });
      const app = createApp({ config, logger });

      const res = await request(app).get('/api/v1/health/ready');

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        success: true,
        data: {
          status: 'ready',
          database: {
            state: 'connected',
            ready: true,
            dbName: 'findit_test',
          },
        },
      });
    } finally {
      readySpy.mockRestore();
      if (originalNameDescriptor) {
        Object.defineProperty(mongoose.connection, 'name', originalNameDescriptor);
      } else {
        delete (mongoose.connection as { name?: string }).name;
      }
    }
  });

  it('returns standardized 404 JSON for unknown routes', async () => {
    const config = createTestConfig();
    const logger = createLogger({ level: 'silent', environment: 'test' });
    const app = createApp({ config, logger });

    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({
      success: false,
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: 'Route GET /api/v1/does-not-exist not found',
      },
      meta: {
        requestId: res.headers['x-request-id'],
      },
    });
  });

  it('enforces configured CORS origin allowlist', async () => {
    const config = createTestConfig({ CORS_ORIGINS: 'http://localhost:3000' });
    const logger = createLogger({ level: 'silent', environment: 'test' });
    const app = createApp({ config, logger });

    const allowed = await request(app).get('/api/v1/health').set('Origin', 'http://localhost:3000');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');

    const disallowed = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://evil.example.com');
    expect(disallowed.headers['access-control-allow-origin']).toBeUndefined();
  });
});
