import { BadRequestException } from '@nestjs/common';
import { PATIENT_RESULTS_PAGE_SIZE, decodePatientResultsCursor, encodePatientResultsCursor, patientResultsBinding } from '../../src/modules/lab/patient-results-page';
import { LabService } from '../../src/modules/lab/lab.service';

const P = 'patient-1';
const raw = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const boundary = { completedAt: '2026-11-30T05:10:53.123', id: '3f2a9c1e-0000-4000-8000-000000000001' };

describe('patient results cursor', () => {
  it('round trips the compound boundary', () => {
    const cursor = encodePatientResultsCursor(boundary, P, 'ws-1');
    expect(cursor.length).toBeLessThanOrEqual(1024);
    expect(decodePatientResultsCursor(cursor, P, 'ws-1')).toEqual(boundary);
    expect(decodePatientResultsCursor(undefined, P, 'ws-1')).toBeUndefined();
  });
  it('is bound to the workspace context', () => {
    const cursor = encodePatientResultsCursor(boundary, P, 'ws-1');
    expect(() => decodePatientResultsCursor(cursor, P, 'ws-2')).toThrow(BadRequestException);
    expect(() => decodePatientResultsCursor(cursor, P)).toThrow(BadRequestException);
    expect(patientResultsBinding(P, 'a')).not.toBe(patientResultsBinding(P, 'b'));
    expect(patientResultsBinding('p1', 'a')).not.toBe(patientResultsBinding('p2', 'a'));
  });
  it('rejects malformed, noncanonical, extra, wrong-version, bad-type and oversized cursors', () => {
    const b = patientResultsBinding(P, 'w');
    const cases: unknown[] = ['', '!', 'a'.repeat(1025), [], {}, 5, raw({ v: 2, t: boundary.completedAt, i: boundary.id, b }), raw({ v: 1, t: 'nope', i: boundary.id, b }), raw({ v: 1, t: '2026-02-31T00:00:00.000', i: boundary.id, b }), raw({ v: 1, t: boundary.completedAt, i: 7, b }), raw({ v: 1, t: boundary.completedAt, i: 'bad id', b }), raw({ v: 1, t: boundary.completedAt, i: boundary.id, b, x: 1 }), raw({ i: boundary.id, t: boundary.completedAt, v: 1, b }), encodePatientResultsCursor(boundary, P, 'w') + '='];
    for (const c of cases) expect(() => decodePatientResultsCursor(c, P, 'w')).toThrow(BadRequestException);
  });
  it('refuses to encode an invalid boundary', () => {
    expect(() => encodePatientResultsCursor({ completedAt: 'x', id: boundary.id }, P)).toThrow(BadRequestException);
    expect(() => encodePatientResultsCursor({ completedAt: boundary.completedAt, id: '' }, P)).toThrow(BadRequestException);
  });
});

describe('LabService.getPatientResultsPage', () => {
  function service(rows: { id: string; ts: string }[], total = rows.length) {
    const order = (id: string) => ({ id, status: 'completed' });
    const tx = {
      $queryRaw: jest.fn().mockResolvedValueOnce(rows).mockResolvedValueOnce([{ n: BigInt(total) }]),
      testOrder: { findMany: jest.fn(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.slice().reverse().map(order)) },
    };
    return { tx, svc: new LabService({ $transaction: (fn: (t: unknown) => unknown) => fn(tx) } as never) };
  }
  const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'id-' + String(i).padStart(3, '0'), ts: '2026-11-30T05:10:53.123' }));
  it('returns the final page without a cursor and reports the total', async () => {
    const { svc } = service(mk(3), 3);
    const page = await svc.getPatientResultsPage(P, undefined, 'w');
    expect(page).toMatchObject({ hasMore: false, nextCursor: null, resultsTotal: 3 });
    expect(page.items.map(i => i.id)).toEqual(['id-000', 'id-001', 'id-002']);
  });
  it('empty queue', async () => {
    const { svc, tx } = service([], 0);
    expect(await svc.getPatientResultsPage(P, undefined, 'w')).toEqual({ items: [], hasMore: false, nextCursor: null, resultsTotal: 0 });
    expect(tx.testOrder.findMany).not.toHaveBeenCalled();
  });
  it('more than a page: exactly 20 items, cursor at the 20th row, equal timestamps keep id order', async () => {
    const { svc } = service(mk(PATIENT_RESULTS_PAGE_SIZE + 1), 45);
    const page = await svc.getPatientResultsPage(P, undefined, 'w');
    expect(page.items).toHaveLength(PATIENT_RESULTS_PAGE_SIZE);
    expect(page.items[0].id).toBe('id-000');
    expect(page.items[19].id).toBe('id-019');
    expect(page.hasMore).toBe(true);
    expect(page.resultsTotal).toBe(45);
    expect(decodePatientResultsCursor(page.nextCursor, P, 'w')).toEqual({ completedAt: '2026-11-30T05:10:53.123', id: 'id-019' });
  });
});
