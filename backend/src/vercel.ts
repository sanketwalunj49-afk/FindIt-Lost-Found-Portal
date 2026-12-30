import express, { type NextFunction, type Request, type Response } from 'express';
import { createApp } from './app.js';
import { initLogger } from './common/logging/logger.js';
import { loadEnv } from './config/env.js';
import { connectDatabase } from './database/mongo.js';

const config = loadEnv();
const logger = initLogger({
  level: config.LOG_LEVEL,
  environment: config.NODE_ENV,
});

const innerApp = createApp({ config, logger });
const app = express();

app.set('trust proxy', 1);

// Ensure MongoDB connection is established on serverless cold starts before handling API routes
// (skip blocking on the pure liveness probe so platform health checks stay fast).
app.use(async (req: Request, res: Response, next: NextFunction) => {
  if (req.path === `${config.API_PREFIX}/health`) {
    next();
    return;
  }

  try {
    await connectDatabase(config, logger);
    next();
  } catch (err) {
    logger.error(
      { module: 'vercel', operation: 'db_connect', outcome: 'error', err },
      'Failed to connect to MongoDB during serverless request'
    );
    res.status(503).json({
      success: false,
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Database connection is currently unavailable.',
      },
      meta: {
        requestId: req.header('x-request-id') ?? 'unavailable',
      },
    });
  }
});

app.use(innerApp);

export default app;
