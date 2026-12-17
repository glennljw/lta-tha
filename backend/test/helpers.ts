import request from 'supertest';
import { createApp } from '../src/app.js';

// Seeded users (see prisma/seed.json).
export const USERS = {
  aisha: 'u-rep-01', // reporter
  daniel: 'u-rep-02', // reporter
  priya: 'u-eng-01', // engineer
  marcus: 'u-eng-02', // engineer
} as const;

const app = createApp();

/** A supertest client that sends X-User-Id (or none, to test 401). */
export function as(userId?: string) {
  const withUser = (r: request.Test) => (userId ? r.set('X-User-Id', userId) : r);
  return {
    get: (url: string) => withUser(request(app).get(url)),
    post: (url: string) => withUser(request(app).post(url)),
  };
}

export const validReport = {
  assetId: 'LFT-RVP-01',
  description: 'Lift doors keep reopening on level 2',
  severity: 'MEDIUM',
};

/** Each test creates its own fault rather than sharing seeded ones. */
export async function createFaultAs(userId: string, overrides: Record<string, unknown> = {}) {
  const res = await as(userId).post('/api/faults').send({ ...validReport, ...overrides });
  if (res.status !== 201) throw new Error(`createFaultAs failed: ${res.status} ${res.text}`);
  return res.body as {
    fault: { id: string; version: number };
    history: unknown[];
    allowedTransitions: unknown[];
  };
}
