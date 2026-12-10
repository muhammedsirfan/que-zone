import { STRINGS } from '@/shared/strings/en';

export type ErrorCode = `QZ_${string}`;

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(
    details?: unknown,
    code: ErrorCode = 'QZ_VALIDATION',
    message: string = STRINGS.errors.QZ_VALIDATION,
  ) {
    super(code, message, details);
  }
}
export class ForbiddenError extends AppError {
  constructor(code: ErrorCode = 'QZ_FORBIDDEN', message: string = STRINGS.errors.QZ_FORBIDDEN) {
    super(code, message);
  }
}
export class NotFoundError extends AppError {
  constructor(code: ErrorCode = 'QZ_NOT_FOUND', message: string = STRINGS.errors.QZ_NOT_FOUND) {
    super(code, message);
  }
}
export class ConflictError extends AppError {
  constructor(code: ErrorCode = 'QZ_CONFLICT', message: string = STRINGS.errors.QZ_CONFLICT) {
    super(code, message);
  }
}
export class WorkflowError extends AppError {
  constructor(
    code: ErrorCode = 'QZ_WORKFLOW',
    details?: unknown,
    message: string = STRINGS.errors.QZ_WORKFLOW,
  ) {
    super(code, message, details);
  }
}
export class RateLimitError extends AppError {
  constructor(code: ErrorCode = 'QZ_RATE_LIMIT', message: string = STRINGS.errors.QZ_RATE_LIMIT) {
    super(code, message);
  }
}
/** A missing, wrong or switched-off agent API key (HTTP 401). */
export class UnauthenticatedError extends AppError {
  constructor(code: ErrorCode = 'QZ_UNAUTHENTICATED', message: string = STRINGS.errors.QZ_UNAUTHENTICATED) {
    super(code, message);
  }
}
