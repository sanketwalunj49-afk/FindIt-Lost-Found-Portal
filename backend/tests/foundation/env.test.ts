import { describe, expect, it } from 'vitest';
import { ConfigurationError, parseEnv } from '../../src/config/env.js';

describe('Environment configuration', () => {
  it('parses required settings and applies foundation defaults', () => {
    const config = parseEnv({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/findit_test',
    });

    expect(config.NODE_ENV).toBe('development');
    expect(config.PORT).toBe(4000);
    expect(config.HOST).toBe('0.0.0.0');
    expect(config.API_PREFIX).toBe('/api/v1');
    expect(config.LOG_LEVEL).toBe('info');
    expect(config.CORS_ORIGINS).toEqual(['http://localhost:3000']);
    expect(config.MONGODB_DB_NAME).toBe('findit_dev');
    expect(config.MONGODB_MAX_POOL_SIZE).toBe(10);
    expect(config.MONGODB_SERVER_SELECTION_TIMEOUT_MS).toBe(5000);
  });

  it('normalizes API_PREFIX trailing slash and parses multiple CORS origins', () => {
    const config = parseEnv({
      NODE_ENV: 'production',
      PORT: '8080',
      API_PREFIX: '/api/v2/',
      CORS_ORIGINS: 'https://app.findit.local, https://admin.findit.local ',
      MONGODB_URI: 'mongodb+srv://cluster.example.net/findit',
      MONGODB_DB_NAME: 'findit_prod',
      JWT_ACCESS_SECRET: 'production-jwt-secret-at-least-32-chars',
      LOG_LEVEL: 'warn',
    });

    expect(config.NODE_ENV).toBe('production');
    expect(config.PORT).toBe(8080);
    expect(config.API_PREFIX).toBe('/api/v2');
    expect(config.CORS_ORIGINS).toEqual(['https://app.findit.local', 'https://admin.findit.local']);
    expect(config.LOG_LEVEL).toBe('warn');
  });

  it('throws ConfigurationError when MONGODB_URI is missing', () => {
    expect(() => parseEnv({})).toThrowError(ConfigurationError);

    try {
      parseEnv({});
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigurationError);
      const configErr = err as ConfigurationError;
      expect(configErr.issues.some((issue) => issue.includes('MONGODB_URI'))).toBe(true);
    }
  });

  it('rejects invalid MONGODB_URI, PORT, and API_PREFIX values', () => {
    try {
      parseEnv({
        MONGODB_URI: 'postgres://localhost:5432/findit',
        PORT: '99999',
        API_PREFIX: 'api/v1',
      });
      expect.unreachable('Expected parseEnv to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigurationError);
      const configErr = err as ConfigurationError;
      expect(configErr.issues.length).toBeGreaterThanOrEqual(3);
      expect(configErr.message).toContain('MONGODB_URI');
      expect(configErr.message).toContain('PORT');
      expect(configErr.message).toContain('API_PREFIX');
    }
  });
});
