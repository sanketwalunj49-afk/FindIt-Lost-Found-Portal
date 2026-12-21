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
 * Tenant-scoped request context shape established by future auth/community middleware.
 * Recorded here so shared logging and error utilities stay compatible with tenant isolation rules.
 */
export interface RequestContext {
  requestId: string;
  userId?: string;
  communityId?: string;
  membershipId?: string;
  role?: 'member' | 'admin' | 'super_admin';
}
