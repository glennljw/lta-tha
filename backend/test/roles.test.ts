import { describe, expect, it } from 'vitest';
import { USERS, as, createFaultAs } from './helpers.js';

type ListBody = { items: { id: string; reportedBy: { id: string }; stationCode: string }[]; total: number };

describe('authentication (stub)', () => {
  it('returns 401 UNAUTHENTICATED when X-User-Id is missing', async () => {
    const res = await as().get('/api/faults');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHENTICATED');
  });

  it('returns 401 UNAUTHENTICATED when X-User-Id is unknown', async () => {
    const res = await as('u-nobody').get('/api/faults');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHENTICATED');
  });

  it('leaves /api/health public', async () => {
    const res = await as().get('/api/health');
    expect(res.status).toBe(200);
  });

  it('returns the current user from /api/me', async () => {
    const res = await as(USERS.priya).get('/api/me');
    expect(res.body).toMatchObject({ id: 'u-eng-01', role: 'ENGINEER' });
  });
});

describe('reporter visibility', () => {
  it("lists only the reporter's own faults", async () => {
    const res = await as(USERS.aisha).get('/api/faults?pageSize=100');
    const body = res.body as ListBody;
    expect(res.status).toBe(200);
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.items.every((f) => f.reportedBy.id === USERS.aisha)).toBe(true);
  });

  it("counts only the reporter's own faults in total", async () => {
    const res = await as(USERS.daniel).get('/api/faults?pageSize=100');
    const body = res.body as ListBody;
    expect(body.total).toBe(body.items.length);
    expect(body.items.every((f) => f.reportedBy.id === USERS.daniel)).toBe(true);
  });

  it('still hides other reporters when filters are applied', async () => {
    // Seeded TCH faults belong to Daniel; Aisha may only ever see her own.
    const res = await as(USERS.aisha).get('/api/faults?station=TCH&pageSize=100');
    const items = (res.body as ListBody).items;
    expect(items.every((f) => f.reportedBy.id === USERS.aisha)).toBe(true);
    expect(items.map((f) => f.id)).not.toContain('F-2006');
  });

  it('shows a reporter a fault they created', async () => {
    const { fault } = await createFaultAs(USERS.aisha);
    const res = await as(USERS.aisha).get(`/api/faults/${fault.id}`);
    expect(res.status).toBe(200);
    expect(res.body.fault.id).toBe(fault.id);
  });

  it("returns 404 NOT_FOUND for another reporter's fault", async () => {
    const { fault } = await createFaultAs(USERS.daniel);
    const res = await as(USERS.aisha).get(`/api/faults/${fault.id}`);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('answers a hidden fault exactly like a fault that does not exist', async () => {
    const { fault } = await createFaultAs(USERS.daniel);
    const hidden = await as(USERS.aisha).get(`/api/faults/${fault.id}`);
    const missing = await as(USERS.aisha).get('/api/faults/F-999999');
    expect(hidden.status).toBe(missing.status);
    expect(hidden.body).toEqual(missing.body);
  });

  it('serves errors as application/problem+json', async () => {
    const res = await as(USERS.aisha).get('/api/faults/F-999999');
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body).toMatchObject({ status: 404, title: 'Not Found', code: 'NOT_FOUND' });
  });
});

describe('engineer visibility', () => {
  it('lists faults from every reporter', async () => {
    const res = await as(USERS.priya).get('/api/faults?pageSize=100');
    const reporters = new Set((res.body as ListBody).items.map((f) => f.reportedBy.id));
    expect(reporters).toContain(USERS.aisha);
    expect(reporters).toContain(USERS.daniel);
  });

  it("can view any reporter's fault", async () => {
    const { fault } = await createFaultAs(USERS.daniel);
    const res = await as(USERS.marcus).get(`/api/faults/${fault.id}`);
    expect(res.status).toBe(200);
  });
});
