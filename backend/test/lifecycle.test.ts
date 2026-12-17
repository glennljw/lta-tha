import { describe, expect, it } from 'vitest';
import {
  STATUSES,
  TRANSITIONS,
  allowedTransitions,
  canTransition,
  type Actor,
  type FaultState,
  type Status,
} from '../src/domain/lifecycle.js';

const assignee: Actor = { id: 'u-eng-01', role: 'ENGINEER' };
const otherEngineer: Actor = { id: 'u-eng-02', role: 'ENGINEER' };
const reporter: Actor = { id: 'u-rep-01', role: 'REPORTER' };

const fault = (status: Status, assignedTo: string | null = assignee.id): FaultState => ({
  status,
  assignedTo: status === 'OPEN' ? null : assignedTo,
});

const isAllowedPair = (from: Status, to: Status) =>
  TRANSITIONS.some((r) => r.from === from && r.to === to);

const reasonFor = (from: Status, to: Status) =>
  TRANSITIONS.find((r) => r.from === from && r.to === to)?.requiresReason ? 'because' : undefined;

describe('lifecycle: every (from, to) pair', () => {
  const pairs = STATUSES.flatMap((from) => STATUSES.map((to) => [from, to] as const));

  it.each(pairs.filter(([f, t]) => isAllowedPair(f, t)))(
    'allows %s -> %s for the assignee (any engineer from OPEN)',
    (from, to) => {
      const result = canTransition(fault(from), to, assignee, reasonFor(from, to));
      expect(result.ok).toBe(true);
    },
  );

  it.each(pairs.filter(([f, t]) => !isAllowedPair(f, t)))(
    'rejects %s -> %s as INVALID_TRANSITION',
    (from, to) => {
      expect(canTransition(fault(from), to, assignee, 'because')).toEqual({
        ok: false,
        code: 'INVALID_TRANSITION',
      });
    },
  );
});

describe('lifecycle: roles', () => {
  it.each(STATUSES.flatMap((f) => STATUSES.map((t) => [f, t] as const)))(
    'a reporter is FORBIDDEN for %s -> %s',
    (from, to) => {
      expect(canTransition(fault(from), to, reporter, 'because')).toEqual({
        ok: false,
        code: 'FORBIDDEN',
      });
    },
  );

  it('lets any engineer move OPEN -> ASSIGNED', () => {
    expect(canTransition(fault('OPEN'), 'ASSIGNED', otherEngineer).ok).toBe(true);
  });

  it('lets any engineer move OPEN -> CLOSED with a reason', () => {
    expect(canTransition(fault('OPEN'), 'CLOSED', otherEngineer, 'duplicate of F-2001').ok).toBe(
      true,
    );
  });

  it.each([
    ['ASSIGNED', 'IN_PROGRESS'],
    ['IN_PROGRESS', 'RESOLVED'],
    ['RESOLVED', 'CLOSED'],
    ['RESOLVED', 'IN_PROGRESS'],
  ] as const)('gives a non-assignee engineer NOT_ASSIGNEE for %s -> %s', (from, to) => {
    expect(canTransition(fault(from), to, otherEngineer, 'because')).toEqual({
      ok: false,
      code: 'NOT_ASSIGNEE',
    });
  });
});

describe('lifecycle: reasons', () => {
  it.each([
    ['OPEN', 'CLOSED'],
    ['RESOLVED', 'IN_PROGRESS'],
  ] as const)('requires a reason for %s -> %s', (from, to) => {
    expect(canTransition(fault(from), to, assignee)).toEqual({ ok: false, code: 'REASON_REQUIRED' });
    expect(canTransition(fault(from), to, assignee, '')).toEqual({
      ok: false,
      code: 'REASON_REQUIRED',
    });
  });

  it.each([
    ['OPEN', 'CLOSED'],
    ['RESOLVED', 'IN_PROGRESS'],
  ] as const)('treats a whitespace-only reason as missing for %s -> %s', (from, to) => {
    expect(canTransition(fault(from), to, assignee, '   \n\t ')).toEqual({
      ok: false,
      code: 'REASON_REQUIRED',
    });
  });

  it('does not require a reason for the other transitions', () => {
    expect(canTransition(fault('OPEN'), 'ASSIGNED', assignee).ok).toBe(true);
    expect(canTransition(fault('IN_PROGRESS'), 'RESOLVED', assignee).ok).toBe(true);
  });
});

describe('lifecycle: effects declared in the table', () => {
  it('marks OPEN -> ASSIGNED as assigning the actor', () => {
    const r = canTransition(fault('OPEN'), 'ASSIGNED', assignee);
    expect(r.ok && r.rule.assignsActor).toBe(true);
  });

  it('marks only OPEN -> CLOSED as storing a close reason', () => {
    const stores = TRANSITIONS.filter((t) => t.storesCloseReason).map((t) => `${t.from}>${t.to}`);
    expect(stores).toEqual(['OPEN>CLOSED']);
  });
});

describe('lifecycle: allowedTransitions', () => {
  it('is empty for a reporter in every status', () => {
    for (const s of STATUSES) expect(allowedTransitions(fault(s), reporter)).toEqual([]);
  });

  it('is empty for CLOSED', () => {
    expect(allowedTransitions(fault('CLOSED'), assignee)).toEqual([]);
  });

  it('offers ASSIGNED and CLOSED (with reason) to any engineer on an OPEN fault', () => {
    expect(allowedTransitions(fault('OPEN'), otherEngineer)).toEqual([
      { to: 'ASSIGNED', requiresReason: false },
      { to: 'CLOSED', requiresReason: true },
    ]);
  });

  it('offers a non-assignee engineer nothing on an ASSIGNED fault', () => {
    expect(allowedTransitions(fault('ASSIGNED'), otherEngineer)).toEqual([]);
  });

  it('offers the assignee CLOSED and a reopen (with reason) on a RESOLVED fault', () => {
    expect(allowedTransitions(fault('RESOLVED'), assignee)).toEqual([
      { to: 'CLOSED', requiresReason: false },
      { to: 'IN_PROGRESS', requiresReason: true },
    ]);
  });

  it('agrees with canTransition for every status and actor', () => {
    for (const status of STATUSES) {
      for (const user of [assignee, otherEngineer, reporter]) {
        const allowed = allowedTransitions(fault(status), user).map((a) => a.to);
        for (const to of STATUSES) {
          const ok = canTransition(fault(status), to, user, 'because').ok;
          expect(allowed.includes(to)).toBe(ok);
        }
      }
    }
  });
});
