import { describe, expect, it } from 'vitest';
import { USERS, as, createFaultAs } from './helpers.js';

const transition = (userId: string, id: string, body: Record<string, unknown>) =>
  as(userId).post(`/api/faults/${id}/transitions`).send(body);

/** A fault assigned to Priya (version 2). */
async function assignedToPriya() {
  const { fault } = await createFaultAs(USERS.aisha);
  const res = await transition(USERS.priya, fault.id, { to: 'ASSIGNED', version: 1 });
  expect(res.status).toBe(200);
  return fault.id;
}

describe('POST /api/faults/:id/transitions: happy path', () => {
  it('assigns the fault to the acting engineer and writes a history row', async () => {
    const { fault } = await createFaultAs(USERS.aisha);
    const res = await transition(USERS.marcus, fault.id, {
      to: 'ASSIGNED',
      version: 1,
      note: 'Taking this one',
    });
    expect(res.status).toBe(200);
    expect(res.body.fault).toMatchObject({
      status: 'ASSIGNED',
      version: 2,
      assignedTo: { id: USERS.marcus },
    });
    expect(res.body.history).toHaveLength(2);
    expect(res.body.history[1]).toMatchObject({
      version: 2,
      fromStatus: 'OPEN',
      toStatus: 'ASSIGNED',
      actor: { id: USERS.marcus },
      note: 'Taking this one',
    });
  });

  it('keeps fault.version equal to the number of history rows through a full lifecycle', async () => {
    const id = await assignedToPriya();
    let version = 2;
    for (const to of ['IN_PROGRESS', 'RESOLVED', 'CLOSED']) {
      const res = await transition(USERS.priya, id, { to, version });
      expect(res.status).toBe(200);
      version += 1;
      expect(res.body.fault.version).toBe(version);
      expect(res.body.history).toHaveLength(version);
    }
  });

  it('returns the next allowed transitions for the acting user', async () => {
    const id = await assignedToPriya();
    const res = await transition(USERS.priya, id, { to: 'IN_PROGRESS', version: 2 });
    expect(res.body.allowedTransitions).toEqual([{ to: 'RESOLVED', requiresReason: false }]);
  });

  it('stores the reason as closeReason and in the history note when closing an OPEN fault', async () => {
    const { fault } = await createFaultAs(USERS.aisha);
    const res = await transition(USERS.priya, fault.id, {
      to: 'CLOSED',
      version: 1,
      reason: 'duplicate of F-2001',
    });
    expect(res.status).toBe(200);
    expect(res.body.fault).toMatchObject({ status: 'CLOSED', closeReason: 'duplicate of F-2001' });
    expect(res.body.history[1].note).toBe('duplicate of F-2001');
    expect(res.body.allowedTransitions).toEqual([]);
  });

  it('stores the reopen reason in the history note only', async () => {
    const id = await assignedToPriya();
    await transition(USERS.priya, id, { to: 'IN_PROGRESS', version: 2 });
    await transition(USERS.priya, id, { to: 'RESOLVED', version: 3 });
    const res = await transition(USERS.priya, id, {
      to: 'IN_PROGRESS',
      version: 4,
      reason: 'Fault came back after test run',
    });
    expect(res.status).toBe(200);
    expect(res.body.fault).toMatchObject({ status: 'IN_PROGRESS', closeReason: null });
    expect(res.body.history.at(-1).note).toBe('Fault came back after test run');
  });
});

describe('POST /api/faults/:id/transitions: lifecycle rules', () => {
  it('returns 422 INVALID_TRANSITION and writes nothing for a disallowed change', async () => {
    const { fault } = await createFaultAs(USERS.aisha);
    const res = await transition(USERS.priya, fault.id, { to: 'RESOLVED', version: 1 });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('INVALID_TRANSITION');

    const after = await as(USERS.priya).get(`/api/faults/${fault.id}`);
    expect(after.body.fault.version).toBe(1);
    expect(after.body.history).toHaveLength(1);
  });

  it('returns 422 REASON_REQUIRED when closing an OPEN fault without a reason', async () => {
    const { fault } = await createFaultAs(USERS.aisha);
    const res = await transition(USERS.priya, fault.id, { to: 'CLOSED', version: 1, reason: '  ' });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('REASON_REQUIRED');
  });

  it('returns 422 NOT_ASSIGNEE when another engineer works on an assigned fault', async () => {
    const id = await assignedToPriya();
    const res = await transition(USERS.marcus, id, { to: 'IN_PROGRESS', version: 2 });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('NOT_ASSIGNEE');
  });

  it('returns 422 for any change on a CLOSED fault', async () => {
    const { fault } = await createFaultAs(USERS.aisha);
    await transition(USERS.priya, fault.id, { to: 'CLOSED', version: 1, reason: 'not a fault' });
    const res = await transition(USERS.priya, fault.id, { to: 'OPEN', version: 2 });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('INVALID_TRANSITION');
  });
});

describe('POST /api/faults/:id/transitions: roles', () => {
  it('returns 403 FORBIDDEN when a reporter changes the status of their own fault', async () => {
    const { fault } = await createFaultAs(USERS.aisha);
    const res = await transition(USERS.aisha, fault.id, { to: 'ASSIGNED', version: 1 });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it("returns 404 (not 403) when a reporter targets another reporter's fault", async () => {
    const { fault } = await createFaultAs(USERS.daniel);
    const res = await transition(USERS.aisha, fault.id, { to: 'ASSIGNED', version: 1 });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('returns 404 for a fault that does not exist', async () => {
    const res = await transition(USERS.priya, 'F-999999', { to: 'ASSIGNED', version: 1 });
    expect(res.status).toBe(404);
  });

  it('returns 401 without X-User-Id', async () => {
    const res = await as().post('/api/faults/F-2001/transitions').send({ to: 'ASSIGNED', version: 1 });
    expect(res.status).toBe(401);
  });
});

describe('POST /api/faults/:id/transitions: stale version', () => {
  it('returns 409 VERSION_CONFLICT with the current fault and writes nothing', async () => {
    const id = await assignedToPriya(); // now version 2
    const res = await transition(USERS.marcus, id, { to: 'CLOSED', version: 1, reason: 'late' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('VERSION_CONFLICT');
    expect(res.body.current.fault).toMatchObject({ id, status: 'ASSIGNED', version: 2 });
    expect(res.body.current.history).toHaveLength(2);
    expect(res.body.current.allowedTransitions).toEqual([]);

    const after = await as(USERS.priya).get(`/api/faults/${id}`);
    expect(after.body.history).toHaveLength(2);
  });

  it('returns 409 for a stale version even if the transition is now invalid', async () => {
    const id = await assignedToPriya();
    await transition(USERS.priya, id, { to: 'IN_PROGRESS', version: 2 });
    const res = await transition(USERS.priya, id, { to: 'IN_PROGRESS', version: 2 });
    expect(res.status).toBe(409);
  });
});

describe('POST /api/faults/:id/transitions: validation', () => {
  it.each([
    ['a missing version', { to: 'ASSIGNED' }],
    ['a non-integer version', { to: 'ASSIGNED', version: 1.5 }],
    ['a version of 0', { to: 'ASSIGNED', version: 0 }],
    ['an unknown target status', { to: 'DONE', version: 1 }],
    ['a missing target status', { version: 1 }],
  ])('returns 400 with field errors for %s', async (_name, body) => {
    const { fault } = await createFaultAs(USERS.aisha);
    const res = await transition(USERS.priya, fault.id, body);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.errors.length).toBeGreaterThan(0);
  });
});
