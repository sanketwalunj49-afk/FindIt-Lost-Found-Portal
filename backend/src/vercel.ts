import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { createApp } from './app.js';
import { initLogger, type AppLogger } from './common/logging/logger.js';
import { ConfigurationError, loadEnv, type EnvConfig } from './config/env.js';
import { connectDatabase } from './database/mongo.js';

let cachedRuntime: {
  config: EnvConfig;
  logger: AppLogger;
  innerApp: Express;
} | null = null;

function getRuntime(): {
  config: EnvConfig;
  logger: AppLogger;
  innerApp: Express;
} {
  if (cachedRuntime) {
    return cachedRuntime;
  }

  const config = loadEnv();
  const logger = initLogger({
    level: config.LOG_LEVEL,
    environment: config.NODE_ENV,
  });
  const innerApp = createApp({ config, logger });

  cachedRuntime = { config, logger, innerApp };
  return cachedRuntime;
}

const app = express();
app.set('trust proxy', 1);

// Lazily initialize env/logger/app and MongoDB so missing environment variables
// return a clear JSON error instead of crashing the serverless module with a raw 500.
app.use(async (req: Request, res: Response, next: NextFunction) => {
  let runtime: ReturnType<typeof getRuntime>;
  try {
    runtime = getRuntime();
  } catch (err) {
    if (err instanceof ConfigurationError) {
      res.status(500).json({
        success: false,
        error: {
          code: 'CONFIG_ERROR',
          message:
            'Backend is missing required environment variables in Vercel. Set MONGODB_URI and JWT_ACCESS_SECRET, or point vercel.json /api/* rewrites to your Render backend URL.',
          details: err.issues,
        },
        meta: {
          requestId: req.header('x-request-id') ?? 'unavailable',
        },
      });
      return;
    }

    res.status(500).json({
      success: false,
      error: {
        code: 'BOOTSTRAP_ERROR',
        message: 'Backend failed to initialize.',
      },
      meta: {
        requestId: req.header('x-request-id') ?? 'unavailable',
      },
    });
    return;
  }

  const { config, logger, innerApp } = runtime;

  if (req.path === `${config.API_PREFIX}/health`) {
    innerApp(req, res, next);
    return;
  }

  try {
    await connectDatabase(config, logger);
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
    return;
  }

  innerApp(req, res, next);
});

export default app;
