import type { DenyCode } from '../domain/lifecycle.js';

export interface FieldError {
  path: string;
  message: string;
}

/** An error that maps to an HTTP status and a stable `code` from DESIGN.md. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** Extra members merged into the problem+json body (e.g. `errors`, `current`). */
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(errors: FieldError[], message = 'Request validation failed') {
    super(400, 'VALIDATION_FAILED', message, { errors });
  }
}

export class UnauthenticatedError extends AppError {
  constructor(message = 'Missing or unknown X-User-Id') {
    super(401, 'UNAUTHENTICATED', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Your role cannot do this') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found') {
    super(404, 'NOT_FOUND', message);
  }
}

export class VersionConflictError extends AppError {
  constructor(readonly current: unknown) {
    super(409, 'VERSION_CONFLICT', 'The fault was changed by someone else', { current });
  }
}

const TRANSITION_MESSAGES: Record<Exclude<DenyCode, 'FORBIDDEN'>, string> = {
  INVALID_TRANSITION: 'That status change is not allowed from the current status',
  REASON_REQUIRED: 'A reason is required for this status change',
  NOT_ASSIGNEE: 'Only the assignee can make this status change',
};

/** 422: a lifecycle rule was broken (INVALID_TRANSITION, REASON_REQUIRED, NOT_ASSIGNEE). */
export class TransitionError extends AppError {
  constructor(code: Exclude<DenyCode, 'FORBIDDEN'>) {
    super(422, code, TRANSITION_MESSAGES[code]);
  }
}
