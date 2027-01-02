export interface ApiResponseMeta {
  requestId: string;
  devVerificationToken?: string;
  devResetToken?: string;
  devInviteToken?: string;
  [key: string]: unknown;
}

export interface ApiFieldIssue {
  field?: string;
  path?: string;
  message: string;
}

export function extractFieldErrors(details: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!Array.isArray(details)) return result;
  for (const item of details) {
    if (item && typeof item === 'object' && 'message' in item) {
      const issue = item as ApiFieldIssue;
      const key =
        typeof issue.field === 'string' && issue.field
          ? issue.field
          : typeof issue.path === 'string' && issue.path
            ? issue.path
            : '';
      if (key && typeof issue.message === 'string' && !result[key]) {
        result[key] = issue.message;
      }
    }
  }
  return result;
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
  meta: ApiResponseMeta;
}

export interface ApiErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta: ApiResponseMeta;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly requestId?: string;

  constructor(options: {
    status: number;
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  }) {
    super(options.message);
    this.name = 'ApiClientError';
    this.status = options.status;
    this.code = options.code;
    this.details = options.details;
    this.requestId = options.requestId;
  }
}

const API_BASE = '/api/v1';

let accessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedCallback = handler;
}

async function parseJsonSafe(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });

      if (!res.ok) {
        accessToken = null;
        return null;
      }

      const body = (await parseJsonSafe(res)) as ApiSuccessEnvelope<{ accessToken: string }> | null;
      const nextToken = body?.data?.accessToken ?? null;
      accessToken = nextToken;
      return nextToken;
    } catch {
      accessToken = null;
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    auth?: boolean;
    retryOnUnauthorized?: boolean;
    retryOnNetworkError?: boolean;
  } = {}
): Promise<ApiSuccessEnvelope<T>> {
  const {
    method = 'GET',
    body,
    auth = true,
    retryOnUnauthorized = true,
    retryOnNetworkError = true,
  } = options;

  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth && accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    if (retryOnNetworkError && method === 'GET') {
      await new Promise((r) => window.setTimeout(r, 1500));
      return apiRequest<T>(path, { ...options, retryOnNetworkError: false });
    }
    throw new ApiClientError({
      status: 0,
      code: 'NETWORK_ERROR',
      message:
        'Server could not be reached — it may be waking up from sleep (~30s on free tier). Please wait a moment and try again.',
    });
  }

  if (res.status === 401 && auth && retryOnUnauthorized && path !== '/auth/refresh') {
    const newToken = await refreshAccessToken();
    if (newToken) {
      return apiRequest<T>(path, { ...options, retryOnUnauthorized: false });
    }
    onUnauthorizedCallback?.();
  }

  const json = await parseJsonSafe(res);

  if (!res.ok) {
    const errBody = json as ApiErrorEnvelope | null;
    const isProxyGatewayError =
      !errBody?.error?.message && (res.status === 502 || res.status === 503 || res.status === 504);
    let message = isProxyGatewayError
      ? 'Backend API server is unreachable (port 4000). Start it with: cd backend && npm run dev:memory'
      : (errBody?.error?.message ?? `Request failed with status ${res.status}`);

    if (!isProxyGatewayError && message === 'Request validation failed') {
      const fieldMap = extractFieldErrors(errBody?.error?.details);
      const firstIssue = Object.values(fieldMap)[0];
      if (firstIssue) {
        message = firstIssue;
      }
    }

    throw new ApiClientError({
      status: res.status,
      code: isProxyGatewayError
        ? 'BACKEND_UNAVAILABLE'
        : (errBody?.error?.code ?? 'REQUEST_FAILED'),
      message,
      details: errBody?.error?.details,
      requestId: errBody?.meta?.requestId,
    });
  }

  return json as ApiSuccessEnvelope<T>;
}
