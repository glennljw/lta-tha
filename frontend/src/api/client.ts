import type { FaultDetail } from './types';

const STORAGE_KEY = 'faultdesk.userId';
export const DEFAULT_USER_ID = 'u-eng-01';

let userId = localStorage.getItem(STORAGE_KEY) ?? DEFAULT_USER_ID;

export function getStoredUserId(): string {
  return userId;
}

export function storeUserId(id: string): void {
  userId = id;
  localStorage.setItem(STORAGE_KEY, id);
}

export interface FieldError {
  path: string;
  message: string;
}

/** An RFC 7807 problem+json response from the API, as a thrown error. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail: string,
    readonly errors?: FieldError[],
    /** Present on 409 VERSION_CONFLICT: the latest state of the fault. */
    readonly current?: FaultDetail,
  ) {
    super(detail);
    this.name = 'ApiError';
  }
}

interface Problem {
  status?: number;
  code?: string;
  detail?: string;
  errors?: FieldError[];
  current?: FaultDetail;
}

async function toApiError(res: Response): Promise<ApiError> {
  let problem: Problem = {};
  try {
    problem = (await res.json()) as Problem;
  } catch {
    // Not JSON (e.g. a proxy error page): fall through with defaults.
  }
  return new ApiError(
    res.status,
    problem.code ?? 'UNKNOWN',
    problem.detail ?? `Request failed with HTTP ${res.status}`,
    problem.errors,
    problem.current,
  );
}

export async function apiFetch<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-User-Id': getStoredUserId() };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`/api${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as T;
}
