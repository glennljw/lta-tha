import { describe, expect, it } from 'vitest';
import { USERS, as, createFaultAs } from './helpers.js';

const transition = (userId: string, id: string, body: Record<string, unknown>) =>
  as(userId).post(`/api/faults/${id}/transitions`).send(body);

describe('concurrent status changes (optimistic locking)', () => {
  it('lets exactly one of two parallel transitions with the same version win', async () => {
    const { fault } = await createFaultAs(USERS.aisha);
    const assigned = await transition(USERS.priya, fault.id, { to: 'ASSIGNED', version: 1 });
    expect(assigned.body.fault.version).toBe(2);

    const [a, b] = await Promise.all([
      transition(USERS.priya, fault.id, { to: 'IN_PROGRESS', version: 2 }),
      transition(USERS.priya, fault.id, { to: 'IN_PROGRESS', version: 2 }),
    ]);

    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 409]);

    const loser = a.status === 409 ? a : b;
    expect(loser.body.code).toBe('VERSION_CONFLICT');
    expect(loser.body.current.fault).toMatchObject({ status: 'IN_PROGRESS', version: 3 });

    // Exactly one new history row: creation, assign, and the single winning change.
    const after = await as(USERS.priya).get(`/api/faults/${fault.id}`);
    expect(after.body.fault.version).toBe(3);
    expect(after.body.history).toHaveLength(3);
    expect(after.body.history.map((h: { version: number }) => h.version)).toEqual([1, 2, 3]);
  });

  it('lets only one engineer claim an OPEN fault when two assign at once', async () => {
    const { fault } = await createFaultAs(USERS.aisha);

    const [priya, marcus] = await Promise.all([
      transition(USERS.priya, fault.id, { to: 'ASSIGNED', version: 1 }),
      transition(USERS.marcus, fault.id, { to: 'ASSIGNED', version: 1 }),
    ]);

    expect([priya.status, marcus.status].sort()).toEqual([200, 409]);
    const winner = priya.status === 200 ? USERS.priya : USERS.marcus;

    const after = await as(USERS.priya).get(`/api/faults/${fault.id}`);
    expect(after.body.fault.assignedTo.id).toBe(winner);
    expect(after.body.history).toHaveLength(2);
  });

  it('keeps history consistent when many requests race for one version', async () => {
    const { fault } = await createFaultAs(USERS.aisha);
    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        transition(USERS.priya, fault.id, { to: 'ASSIGNED', version: 1 }),
      ),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(5);

    const after = await as(USERS.priya).get(`/api/faults/${fault.id}`);
    expect(after.body.history).toHaveLength(after.body.fault.version);
  });
});
