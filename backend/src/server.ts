import type { Server } from 'node:http';
import { createApp } from './app.js';
import { initLogger, type AppLogger } from './common/logging/logger.js';
import { ConfigurationError, loadEnv } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './database/mongo.js';

async function shutdown(
  signal: string,
  server: Server | null,
  logger: AppLogger,
  timeoutMs: number,
  exitCode = 0
): Promise<void> {
  logger.info(
    { module: 'bootstrap', operation: 'shutdown', signal },
    `Received ${signal}; shutting down gracefully`
  );

  const forceExitTimer = setTimeout(() => {
    logger.error(
      { module: 'bootstrap', operation: 'shutdown', outcome: 'timeout' },
      'Graceful shutdown timed out; forcing process exit'
    );
    process.exit(1);
  }, timeoutMs);
  forceExitTimer.unref();

  try {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) {
            reject(err);
            return;
          }
          resolve();
        });
      });
      logger.info({ module: 'bootstrap', operation: 'http-close' }, 'HTTP server closed');
    }

    await disconnectDatabase(logger);
    clearTimeout(forceExitTimer);
    process.exit(exitCode);
  } catch (err) {
    clearTimeout(forceExitTimer);
    logger.error(
      { module: 'bootstrap', operation: 'shutdown', outcome: 'error', err },
      'Error during graceful shutdown'
    );
    process.exit(1);
  }
}

async function bootstrap(): Promise<void> {
  let config;
  try {
    config = loadEnv();
  } catch (err) {
    if (err instanceof ConfigurationError) {
      console.error(err.message);
      process.exit(1);
    }
    throw err;
  }

  const logger = initLogger({
    level: config.LOG_LEVEL,
    environment: config.NODE_ENV,
  });

  logger.info(
    {
      module: 'bootstrap',
      operation: 'startup',
      environment: config.NODE_ENV,
      apiPrefix: config.API_PREFIX,
    },
    'Starting FindIt backend'
  );

  let server: Server | null = null;

  const handleSignal = (signal: string) => {
    void shutdown(signal, server, logger, config.SHUTDOWN_TIMEOUT_MS, 0);
  };

  process.once('SIGINT', () => handleSignal('SIGINT'));
  process.once('SIGTERM', () => handleSignal('SIGTERM'));

  process.on('unhandledRejection', (reason) => {
    logger.error(
      { module: 'bootstrap', operation: 'unhandledRejection', err: reason },
      'Unhandled promise rejection'
    );
  });

  process.on('uncaughtException', (err) => {
    logger.fatal(
      { module: 'bootstrap', operation: 'uncaughtException', err },
      'Uncaught exception; shutting down'
    );
    void shutdown('uncaughtException', server, logger, config.SHUTDOWN_TIMEOUT_MS, 1);
  });

  try {
    await connectDatabase(config, logger);
  } catch (err) {
    logger.fatal(
      { module: 'bootstrap', operation: 'startup', outcome: 'db_connect_failed', err },
      'Failed to connect to MongoDB during startup'
    );
    process.exit(1);
  }

  const app = createApp({ config, logger });

  server = app.listen(config.PORT, config.HOST, () => {
    logger.info(
      {
        module: 'bootstrap',
        operation: 'listen',
        outcome: 'success',
        host: config.HOST,
        port: config.PORT,
        healthEndpoint: `${config.API_PREFIX}/health`,
      },
      `FindIt backend listening on http://${config.HOST}:${config.PORT}${config.API_PREFIX}`
    );
  });

  server.on('error', (err) => {
    logger.fatal(
      { module: 'bootstrap', operation: 'listen', outcome: 'error', err },
      'HTTP server failed to start'
    );
    void shutdown('serverError', server, logger, config.SHUTDOWN_TIMEOUT_MS, 1);
  });
}

void bootstrap();
