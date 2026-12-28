import type { Server } from 'node:http';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { initLogger } from '../src/common/logging/logger.js';
import { loadEnv } from '../src/config/env.js';
import { runMigrations } from '../src/database/migrate.js';
import { connectDatabase, disconnectDatabase } from '../src/database/mongo.js';
import { DEFAULT_SEED_PASSWORD, seedModuleOneData } from '../src/database/seed.js';

async function startDevMemoryServer(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('dev:memory is strictly for local development and cannot run in production.');
  }

  const mongod = await MongoMemoryServer.create({
    binary: { version: '6.0.15' },
    instance: { dbName: 'findit_dev' },
  });

  const uri = mongod.getUri('findit_dev');
  process.env.MONGODB_URI = uri;
  process.env.MONGODB_DB_NAME = 'findit_dev';

  const config = loadEnv();
  const logger = initLogger({
    level: config.LOG_LEVEL,
    environment: config.NODE_ENV,
  });

  logger.info(
    { module: 'dev-memory', uri },
    'Started temporary in-memory MongoDB for local development (data resets on exit)'
  );

  // Run all registered migrations (001–004)
  await runMigrations();

  // Reconnect for app runtime and seed pilot communities, users, and drop-off points
  await connectDatabase(config, logger);
  const seeded = await seedModuleOneData();
  logger.info(
    { module: 'dev-memory', ...seeded },
    `Seeded ${seeded.communitiesCount} communities and ${seeded.usersCount} users (demo password: ${DEFAULT_SEED_PASSWORD})`
  );

  const app = createApp({ config, logger });
  let server: Server | null = null;
  let shuttingDown = false;

  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ module: 'dev-memory', signal }, `Received ${signal}; stopping dev server`);
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await disconnectDatabase(logger);
    await mongod.stop();
    process.exit(0);
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  server = app.listen(config.PORT, config.HOST, () => {
    logger.info(
      {
        module: 'dev-memory',
        host: config.HOST,
        port: config.PORT,
        apiPrefix: config.API_PREFIX,
      },
      `FindIt backend (in-memory DB) listening on http://localhost:${config.PORT}${config.API_PREFIX}`
    );
    console.log('\nDemo accounts (password: ' + DEFAULT_SEED_PASSWORD + '):');
    console.log('  - Super Admin: jordan.davis@findit.portal');
    console.log('  - Admin:       meera.rao@university.edu');
    console.log('  - Member:      aarav.sharma@university.edu');
    console.log('  - Member:      priya.nair@university.edu\n');
  });
}

startDevMemoryServer().catch((err) => {
  console.error('Failed to start dev-memory server:', err instanceof Error ? err.message : err);
  process.exit(1);
});
