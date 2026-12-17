import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildSeedPlan } from '../prisma/seedData.js';

const raw: unknown = JSON.parse(
  readFileSync(new URL('../prisma/seed.json', import.meta.url), 'utf8'),
);
const now = new Date('2026-12-17T10:00:00Z');
const plan = buildSeedPlan(raw, now);
const fault = (id: string) => plan.faults.find((f) => f.id === id)!;

describe('seed plan', () => {
  it('plans all 12 faults, oldest first', () => {
    expect(plan.faults).toHaveLength(12);
    const times = plan.faults.map((f) => f.createdAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('shifts dates so the newest fault was created one hour before now', () => {
    const newest = Math.max(...plan.faults.map((f) => f.createdAt.getTime()));
    expect(newest).toBe(now.getTime() - 60 * 60 * 1000);
  });

  it('keeps the gap between faults unchanged by the shift', () => {
    // F-2001 08:05 and F-2002 08:40 on the same day: 35 minutes apart
    expect(fault('F-2002').createdAt.getTime() - fault('F-2001').createdAt.getTime()).toBe(
      35 * 60 * 1000,
    );
  });

  it('fills the missing assignee of F-2009 from its history', () => {
    expect(fault('F-2009').assignedTo).toBe('u-eng-01');
  });

  it('adds a creation history row (version 1, from null, to OPEN, by the reporter) to every fault', () => {
    for (const f of plan.faults) {
      const first = plan.history.find((h) => h.faultId === f.id && h.version === 1)!;
      expect(first).toMatchObject({
        fromStatus: null,
        toStatus: 'OPEN',
        actorId: f.reportedBy,
        at: f.createdAt,
      });
    }
  });

  it('makes every fault.version equal its number of history rows', () => {
    for (const f of plan.faults) {
      expect(plan.history.filter((h) => h.faultId === f.id)).toHaveLength(f.version);
    }
  });

  it('numbers the seed history entries from version 2', () => {
    const versions = plan.history.filter((h) => h.faultId === 'F-2009').map((h) => h.version);
    expect(versions).toEqual([1, 2, 3, 4, 5]);
  });

  it('copies stationCode from the asset', () => {
    expect(fault('F-2001').stationCode).toBe('RVP');
    expect(fault('F-2012').stationCode).toBe('CTY');
  });

  it('rejects a fault whose history count does not match its version', () => {
    const bad = JSON.parse(JSON.stringify(raw)) as { faults: { version: number }[] };
    bad.faults[0]!.version = 7;
    expect(() => buildSeedPlan(bad, now)).toThrow(/history rows/);
  });
});
