import mongoose from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { createLogger } from '../../src/common/logging/logger.js';
import { parseEnv } from '../../src/config/env.js';
import {
  connectDatabase,
  getDatabaseStatus,
  isDatabaseReady,
  sanitizeMongoUri,
} from '../../src/database/mongo.js';

describe('Database foundation', () => {
  it('sanitizes MongoDB credentials before logging', () => {
    expect(sanitizeMongoUri('mongodb://appuser:s3cr3t@db.example.com:27017/findit')).toBe(
      'mongodb://[REDACTED]@db.example.com:27017/findit'
    );
    expect(sanitizeMongoUri('mongodb://127.0.0.1:27017/findit_dev')).toBe(
      'mongodb://127.0.0.1:27017/findit_dev'
    );
  });

  it('reports disconnected state initially when no database is connected', () => {
    expect(isDatabaseReady()).toBe(false);
    expect(getDatabaseStatus()).toEqual({
      state: 'disconnected',
      ready: false,
      dbName: null,
    });
  });

  it('passes configured pool, timeout, and dbName options to mongoose.connect', async () => {
    const config = parseEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/findit_test',
      MONGODB_DB_NAME: 'findit_test',
      MONGODB_MAX_POOL_SIZE: '15',
      MONGODB_SERVER_SELECTION_TIMEOUT_MS: '2500',
    });
    const logger = createLogger({ level: 'silent', environment: 'test' });
    const connectSpy = vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose);

    await connectDatabase(config, logger);

    expect(connectSpy).toHaveBeenCalledWith('mongodb://127.0.0.1:27017/findit_test', {
      dbName: 'findit_test',
      maxPoolSize: 15,
      serverSelectionTimeoutMS: 2500,
    });
  });

  it('propagates database connection failures', async () => {
    const config = parseEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/findit_test',
    });
    const logger = createLogger({ level: 'silent', environment: 'test' });
    vi.spyOn(mongoose, 'connect').mockRejectedValue(new Error('ECONNREFUSED 127.0.0.1:27017'));

    await expect(connectDatabase(config, logger)).rejects.toThrow('ECONNREFUSED');
  });
});
