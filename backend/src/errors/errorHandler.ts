import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError, ValidationError, type FieldError } from './AppError.js';

const TITLES: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  422: 'Unprocessable Entity',
  500: 'Internal Server Error',
};

export function zodToFieldErrors(err: ZodError): FieldError[] {
  return err.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message }));
}

function isMalformedJson(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { type?: unknown }).type === 'entity.parse.failed';
}

function normalise(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) return new ValidationError(zodToFieldErrors(err));
  if (isMalformedJson(err)) {
    return new ValidationError([{ path: 'body', message: 'Malformed JSON' }]);
  }
  // Unknown error: log it, but never leak details or a stack trace to the client.
  console.error(err);
  return new AppError(500, 'INTERNAL_ERROR', 'Something went wrong');
}

/** Every error leaves the API as RFC 7807 application/problem+json. */
export const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
  const e = normalise(err);
  res
    .status(e.status)
    .type('application/problem+json')
    .json({
      type: `urn:faultdesk:error:${e.code}`,
      title: TITLES[e.status] ?? 'Error',
      status: e.status,
      detail: e.message,
      code: e.code,
      ...e.extra,
    });
};
