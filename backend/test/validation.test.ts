import { describe, expect, it } from 'vitest';
import { USERS, as, validReport } from './helpers.js';

const post = (body: unknown) => as(USERS.aisha).post('/api/faults').send(body as object);

describe('POST /api/faults validation', () => {
  it('returns 400 VALIDATION_FAILED with a field error for a missing assetId', async () => {
    const { assetId: _omit, ...body } = validReport;
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'assetId' })]),
    );
  });

  it('rejects a description shorter than 10 characters', async () => {
    const res = await post({ ...validReport, description: 'too short' });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((e: { path: string }) => e.path)).toContain('description');
  });

  it('rejects a description that is only whitespace padding', async () => {
    const res = await post({ ...validReport, description: '   short    ' });
    expect(res.status).toBe(400);
  });

  it('rejects a description longer than 2000 characters', async () => {
    const res = await post({ ...validReport, description: 'x'.repeat(2001) });
    expect(res.status).toBe(400);
  });

  it('rejects an unknown severity', async () => {
    const res = await post({ ...validReport, severity: 'URGENT' });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((e: { path: string }) => e.path)).toContain('severity');
  });

  it('reports every invalid field at once', async () => {
    const res = await post({ assetId: '', description: 'x', severity: 'NOPE' });
    const paths = res.body.errors.map((e: { path: string }) => e.path).sort();
    expect(paths).toEqual(['assetId', 'description', 'severity']);
  });

  it('returns 400 on the assetId field (not a 500) for an unknown asset', async () => {
    const res = await post({ ...validReport, assetId: 'NO-SUCH-ASSET' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.errors).toEqual([{ path: 'assetId', message: 'Unknown asset' }]);
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await as(USERS.aisha)
      .post('/api/faults')
      .set('Content-Type', 'application/json')
      .send('{"assetId": ');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  it('serves validation errors as application/problem+json', async () => {
    const res = await post({});
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body).toMatchObject({ status: 400, title: 'Bad Request' });
  });
});

describe('GET /api/faults query validation', () => {
  it.each([
    ['pageSize above 100', 'pageSize=101'],
    ['pageSize of 0', 'pageSize=0'],
    ['page of 0', 'page=0'],
    ['a non-numeric page', 'page=abc'],
    ['an unknown status', 'status=DONE'],
    ['an unknown severity', 'severity=URGENT'],
  ])('rejects %s', async (_name, qs) => {
    const res = await as(USERS.priya).get(`/api/faults?${qs}`);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  it('defaults to page 1 and pageSize 20', async () => {
    const res = await as(USERS.priya).get('/api/faults');
    expect(res.body).toMatchObject({ page: 1, pageSize: 20 });
  });
});
