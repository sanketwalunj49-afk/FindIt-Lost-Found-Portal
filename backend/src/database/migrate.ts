import mongoose from 'mongoose';
import { initLogger } from '../common/logging/logger.js';
import { loadEnv } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from './mongo.js';

export interface DatabaseMigration {
  id: string;
  description: string;
  up: (db: mongoose.mongo.Db) => Promise<void>;
}

/**
 * Business schema and index migrations will be registered here as modules are added.
 */
const migrations: DatabaseMigration[] = [];

const MIGRATIONS_COLLECTION = '_migrations';

export async function runMigrations(): Promise<void> {
  const config = loadEnv();
  const logger = initLogger({
    level: config.LOG_LEVEL,
    environment: config.NODE_ENV,
  });

  try {
    await connectDatabase(config, logger);

    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('MongoDB connection established without an active database handle.');
    }

    if (migrations.length === 0) {
      logger.info(
        { module: 'database', operation: 'migrate', outcome: 'noop', count: 0 },
        'No migrations registered yet; database migration check complete'
      );
      return;
    }

    const collection = db.collection<{ _id: string; description: string; appliedAt: Date }>(
      MIGRATIONS_COLLECTION
    );

    let appliedCount = 0;
    for (const migration of migrations) {
      const existing = await collection.findOne({ _id: migration.id });
      if (existing) {
        continue;
      }

      logger.info(
        { module: 'database', operation: 'migrate', migrationId: migration.id },
        `Applying migration: ${migration.description}`
      );
      await migration.up(db);
      await collection.insertOne({
        _id: migration.id,
        description: migration.description,
        appliedAt: new Date(),
      });
      appliedCount += 1;
    }

    logger.info(
      { module: 'database', operation: 'migrate', outcome: 'success', appliedCount },
      'Database migrations complete'
    );
  } finally {
    await disconnectDatabase(logger);
  }
}

const isDirectExecution =
  process.argv[1] !== undefined && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isDirectExecution) {
  runMigrations().catch((err) => {
    console.error('Database migration failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
