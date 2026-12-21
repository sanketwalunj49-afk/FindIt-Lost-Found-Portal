export interface AppErrorOptions {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  isOperational?: boolean;
  cause?: unknown;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly isOperational: boolean;

  constructor(options: AppErrorOptions) {
    super(options.message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = new.target.name;
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.details = options.details;
    this.isOperational = options.isOperational ?? true;
    Error.captureStackTrace?.(this, new.target);
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', details?: unknown, code = 'BAD_REQUEST') {
    super({ statusCode: 400, code, message, details });
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details?: unknown) {
    super({ statusCode: 400, code: 'VALIDATION_ERROR', message, details });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', code = 'UNAUTHORIZED') {
    super({ statusCode: 401, code, message });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Access denied', code = 'FORBIDDEN') {
    super({ statusCode: 403, code, message });
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found', code = 'NOT_FOUND') {
    super({ statusCode: 404, code, message });
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict', details?: unknown, code = 'CONFLICT') {
    super({ statusCode: 409, code, message, details });
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(
    message = 'Service temporarily unavailable',
    details?: unknown,
    code = 'SERVICE_UNAVAILABLE'
  ) {
    super({ statusCode: 503, code, message, details });
  }
}

export class InternalServerError extends AppError {
  constructor(message = 'An unexpected error occurred', cause?: unknown) {
    super({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message,
      isOperational: false,
      cause,
    });
  }
}
