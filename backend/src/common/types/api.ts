export type UserRole = 'member' | 'admin' | 'super_admin';

export interface ResponseMeta {
  requestId: string;
  [key: string]: unknown;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta: ResponseMeta;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorPayload;
  meta: ResponseMeta;
}

/**
 * Immutable tenant-scoped request context attached by auth middleware.
 */
export interface RequestContext {
  requestId: string;
  userId: string;
  sessionId: string;
  activeCommunityId: string;
  membershipId?: string;
  globalRole: UserRole;
  role: UserRole;
  displayName: string;
  email: string;
  ipAddress: string;
  userAgent: string;
}
