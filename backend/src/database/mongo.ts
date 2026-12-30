import mongoose from 'mongoose';
import type { AppLogger } from '../common/logging/logger.js';
import type { EnvConfig } from '../config/env.js';

export type DatabaseConnectionState = 'disconnected' | 'connected' | 'connecting' | 'disconnecting';

export interface DatabaseStatus {
  state: DatabaseConnectionState;
  ready: boolean;
  dbName: string | null;
}

const READY_STATE_MAP: Record<number, DatabaseConnectionState> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersRegistered = false;
let connectPromise: Promise<void> | null = null;

/**
 * Redacts userinfo credentials from a MongoDB URI before logging.
 */
export function sanitizeMongoUri(uri: string): string {
  return uri.replace(/\/\/([^/@]+)@/, '//[REDACTED]@');
}

export function getDatabaseStatus(): DatabaseStatus {
  const readyState = mongoose.connection.readyState;
  const state = READY_STATE_MAP[readyState] ?? 'disconnected';

  return {
    state,
    ready: state === 'connected',
    dbName: state === 'connected' ? mongoose.connection.name || null : null,
  };
}

export function isDatabaseReady(): boolean {
  return mongoose.connection.readyState === 1;
}

function registerConnectionListeners(logger: AppLogger): void {
  if (listenersRegistered) {
    return;
  }

  mongoose.connection.on('connected', () => {
    logger.info(
      {
        module: 'database',
        operation: 'connect',
        outcome: 'success',
        dbName: mongoose.connection.name,
      },
      'MongoDB connected'
    );
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn(
      { module: 'database', operation: 'disconnect', outcome: 'disconnected' },
      'MongoDB disconnected'
    );
  });

  mongoose.connection.on('error', (err) => {
    logger.error(
      { module: 'database', operation: 'connection', outcome: 'error', err },
      'MongoDB connection error'
    );
  });

  listenersRegistered = true;
}

export async function connectDatabase(config: EnvConfig, logger: AppLogger): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }

  if (connectPromise) {
    await connectPromise;
    return;
  }

  registerConnectionListeners(logger);

  const safeUri = sanitizeMongoUri(config.MONGODB_URI);
  logger.info(
    {
      module: 'database',
      operation: 'connect',
      uri: safeUri,
      dbName: config.MONGODB_DB_NAME,
    },
    'Connecting to MongoDB'
  );

  connectPromise = mongoose
    .connect(config.MONGODB_URI, {
      dbName: config.MONGODB_DB_NAME,
      maxPoolSize: config.MONGODB_MAX_POOL_SIZE,
      serverSelectionTimeoutMS: config.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
    })
    .then(() => undefined)
    .finally(() => {
      connectPromise = null;
    });

  await connectPromise;
}

export async function disconnectDatabase(logger?: AppLogger): Promise<void> {
  connectPromise = null;
  if (mongoose.connection.readyState === 0) {
    return;
  }

  await mongoose.disconnect();
  logger?.info(
    { module: 'database', operation: 'disconnect', outcome: 'success' },
    'MongoDB connection closed'
  );
}
