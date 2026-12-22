import type { NextFunction, Request, Response } from 'express';
import { TooManyRequestsError } from '../common/errors/app-error.js';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  keyPrefix?: string;
  keyGenerator?: (req: Request) => string;
  message?: string;
}

export interface RateLimiterHandle {
  middleware: (req: Request, res: Response, next: NextFunction) => void;
  reset: () => void;
}

/**
 * In-memory fixed-window rate limiter returning 429 with Retry-After header (NFR-SEC-05).
 */
export function createRateLimiter(options: RateLimiterOptions): RateLimiterHandle {
  const store = new Map<string, RateLimitEntry>();
  const PRUNE_THRESHOLD = 1000;

  const pruneExpired = (now: number) => {
    for (const [entryKey, entry] of store.entries()) {
      if (entry.resetAt <= now) {
        store.delete(entryKey);
      }
    }
  };

  const middleware = (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (store.size > PRUNE_THRESHOLD) {
      pruneExpired(now);
    }
    const rawKey = options.keyGenerator
      ? options.keyGenerator(req)
      : req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.keyPrefix ?? 'rl'}:${rawKey}`;

    const existing = store.get(key);
    if (!existing || existing.resetAt <= now) {
      store.set(key, {
        count: 1,
        resetAt: now + options.windowMs,
      });
      res.setHeader('X-RateLimit-Limit', String(options.max));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.max - 1)));
      next();
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, options.max - existing.count);
    res.setHeader('X-RateLimit-Limit', String(options.max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (existing.count > options.max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      next(
        new TooManyRequestsError(
          options.message ?? 'Too many requests, please try again later',
          retryAfterSeconds
        )
      );
      return;
    }

    next();
  };

  const reset = () => {
    store.clear();
  };

  return { middleware, reset };
}
