import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { USERS, createFaultAs } from './helpers.js';

afterAll(() => prisma.$disconnect());

// Never cleaned up with UPDATE/DELETE/TRUNCATE: the trigger blocks them, which is the point.
describe('fault_history is append-only', () => {
  it('rejects UPDATE', async () => {
    const { fault } = await createFaultAs(USERS.aisha);
    await expect(
      prisma.$executeRaw`UPDATE fault_history SET note = 'tampered' WHERE fault_id = ${fault.id}`,
    ).rejects.toThrow(/append-only/);
  });

  it('rejects DELETE', async () => {
    const { fault } = await createFaultAs(USERS.aisha);
    await expect(
      prisma.$executeRaw`DELETE FROM fault_history WHERE fault_id = ${fault.id}`,
    ).rejects.toThrow(/append-only/);
  });

  it('rejects TRUNCATE', async () => {
    await expect(prisma.$executeRaw`TRUNCATE fault_history`).rejects.toThrow(/append-only/);
  });

  it('rejects a second history row with the same (faultId, version)', async () => {
    const { fault } = await createFaultAs(USERS.aisha);
    await expect(
      prisma.faultHistory.create({
        data: { faultId: fault.id, version: 1, toStatus: 'OPEN', actorId: USERS.aisha },
      }),
    ).rejects.toThrow(/Unique constraint/);
  });

  it('leaves the history untouched after a rejected UPDATE', async () => {
    const { fault } = await createFaultAs(USERS.aisha);
    await prisma.$executeRaw`UPDATE fault_history SET note = 'x' WHERE fault_id = ${fault.id}`.catch(
      () => undefined,
    );
    const rows = await prisma.faultHistory.findMany({ where: { faultId: fault.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.note).toBe('');
  });
});

describe('database constraints', () => {
  it('rejects a severity outside the allowed set', async () => {
    await expect(
      prisma.fault.create({
        data: {
          assetId: 'LFT-RVP-01',
          stationCode: 'RVP',
          reportedBy: USERS.aisha,
          severity: 'URGENT',
          description: 'long enough description',
        },
      }),
    ).rejects.toThrow(/severity_valid/);
  });

  it('rejects a station code that disagrees with the asset (composite foreign key)', async () => {
    await expect(
      prisma.fault.create({
        data: {
          assetId: 'LFT-RVP-01',
          stationCode: 'TCH',
          reportedBy: USERS.aisha,
          severity: 'LOW',
          description: 'long enough description',
        },
      }),
    ).rejects.toThrow(/Foreign key constraint/);
  });

  it('rejects a non-OPEN fault with neither an assignee nor a close reason', async () => {
    await expect(
      prisma.fault.create({
        data: {
          assetId: 'LFT-RVP-01',
          stationCode: 'RVP',
          reportedBy: USERS.aisha,
          severity: 'LOW',
          status: 'CLOSED',
          description: 'long enough description',
        },
      }),
    ).rejects.toThrow(/assignee_or_reason/);
  });
});
