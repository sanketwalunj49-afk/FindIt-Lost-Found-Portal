import type { RequestContext } from '../common/types/api.js';

declare global {
  namespace Express {
    interface Request {
      auth?: RequestContext;
    }
  }
}

export {};
