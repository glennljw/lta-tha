import { describe, expect, it } from 'vitest';
import { USERS, as, createFaultAs, validReport } from './helpers.js';

describe('POST /api/faults', () => {
  it('creates a fault and returns 201 with FaultDetail', async () => {
    const res = await as(USERS.aisha).post('/api/faults').send(validReport);
    expect(res.status).toBe(201);
    expect(res.body.fault).toMatchObject({
      assetId: 'LFT-RVP-01',
      status: 'OPEN',
      severity: 'MEDIUM',
      version: 1,
      assignedTo: null,
      reportedBy: { id: USERS.aisha },
    });
    expect(res.body.fault.id).toMatch(/^F-\d+$/);
  });

  it('copies stationCode from the asset', async () => {
    const { fault } = await createFaultAs(USERS.aisha, { assetId: 'GATE-TCH-04' });
    const res = await as(USERS.aisha).get(`/api/faults/${fault.id}`);
    expect(res.body.fault).toMatchObject({ stationCode: 'TCH', stationName: 'Tech Hub' });
  });

  it('writes creation as history row 1 so version equals the number of history rows', async () => {
    const created = await createFaultAs(USERS.aisha);
    expect(created.history).toHaveLength(1);
    expect(created.history[0]).toMatchObject({
      version: 1,
      fromStatus: null,
      toStatus: 'OPEN',
      actor: { id: USERS.aisha },
    });
    expect(created.fault.version).toBe(created.history.length);
  });

  it('trims the description before storing it', async () => {
    const res = await as(USERS.aisha)
      .post('/api/faults')
      .send({ ...validReport, description: '   padded description here   ' });
    expect(res.body.fault.description).toBe('padded description here');
  });

  it('gives no allowed transitions to the reporter', async () => {
    const created = await createFaultAs(USERS.aisha);
    expect(created.allowedTransitions).toEqual([]);
  });
});

describe('GET /api/faults/:id', () => {
  it('offers an engineer assign and close on an OPEN fault', async () => {
    const { fault } = await createFaultAs(USERS.aisha);
    const res = await as(USERS.priya).get(`/api/faults/${fault.id}`);
    expect(res.body.allowedTransitions).toEqual([
      { to: 'ASSIGNED', requiresReason: false },
      { to: 'CLOSED', requiresReason: true },
    ]);
  });

  it('returns history ordered by version for a seeded fault', async () => {
    const res = await as(USERS.priya).get('/api/faults/F-2009');
    const versions = res.body.history.map((h: { version: number }) => h.version);
    expect(versions).toEqual([1, 2, 3, 4, 5]);
    expect(res.body.fault.version).toBe(5);
    expect(res.body.fault.assignedTo.id).toBe(USERS.priya);
  });
});

describe('GET /api/faults', () => {
  it('sorts newest first with seq as tie-breaker', async () => {
    const first = await createFaultAs(USERS.aisha);
    const second = await createFaultAs(USERS.aisha);
    const res = await as(USERS.priya).get('/api/faults?pageSize=100');
    const ids = res.body.items.map((f: { id: string }) => f.id);
    expect(ids.indexOf(second.fault.id)).toBeLessThan(ids.indexOf(first.fault.id));
    expect(res.body.items[0].id).toBe(second.fault.id);
  });

  it('pages without overlap and reports the total', async () => {
    const p1 = await as(USERS.priya).get('/api/faults?page=1&pageSize=5');
    const p2 = await as(USERS.priya).get('/api/faults?page=2&pageSize=5');
    expect(p1.body.items).toHaveLength(5);
    expect(p2.body.total).toBe(p1.body.total);
    const ids1 = p1.body.items.map((f: { id: string }) => f.id);
    const ids2 = p2.body.items.map((f: { id: string }) => f.id);
    expect(ids1.some((id: string) => ids2.includes(id))).toBe(false);
  });

  it('filters by status, severity and station together', async () => {
    const res = await as(USERS.priya).get('/api/faults?status=OPEN&severity=LOW&station=RVP');
    expect(res.body.items.length).toBeGreaterThan(0);
    for (const f of res.body.items) {
      expect(f).toMatchObject({ status: 'OPEN', severity: 'LOW', stationCode: 'RVP' });
    }
  });
});

describe('reference data', () => {
  it('lists the 10 seeded stations', async () => {
    const res = await as(USERS.aisha).get('/api/stations');
    expect(res.body).toHaveLength(10);
  });

  it('lists the 14 seeded assets with their station code', async () => {
    const res = await as(USERS.aisha).get('/api/assets');
    expect(res.body).toHaveLength(14);
    expect(res.body[0]).toHaveProperty('stationCode');
  });
});
