import { BadRequestException } from '@nestjs/common';
import { LAB_PENDING_PAGE_SIZE, decodeLabPendingCursor, encodeLabPendingCursor, labPendingBinding } from '../../src/modules/lab/lab-pending-page';
import { LabService } from '../../src/modules/lab/lab.service';

const raw = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const boundary = { orderedAt: '2026-11-30T05:10:53.123', id: '3f2a9c1e-0000-4000-8000-000000000001' };

describe('lab pending queue cursor', () => {
  it('round trips the compound boundary', () => {
    const cursor = encodeLabPendingCursor(boundary, 'ws-1');
    expect(cursor.length).toBeLessThanOrEqual(1024);
    expect(decodeLabPendingCursor(cursor, 'ws-1')).toEqual(boundary);
    expect(decodeLabPendingCursor(undefined, 'ws-1')).toBeUndefined();
  });
  it('is bound to the workspace context', () => {
    const cursor = encodeLabPendingCursor(boundary, 'ws-1');
    expect(() => decodeLabPendingCursor(cursor, 'ws-2')).toThrow(BadRequestException);
    expect(() => decodeLabPendingCursor(cursor)).toThrow(BadRequestException);
    expect(labPendingBinding('a')).not.toBe(labPendingBinding('b'));
  });
  it('rejects malformed, noncanonical, extra, wrong-version, bad-type and oversized cursors', () => {
    const b = labPendingBinding('w');
    const cases: unknown[] = ['', '!', 'a'.repeat(1025), [], {}, 5, raw({ v: 2, t: boundary.orderedAt, i: boundary.id, b }), raw({ v: 1, t: 'nope', i: boundary.id, b }), raw({ v: 1, t: '2026-02-31T00:00:00.000', i: boundary.id, b }), raw({ v: 1, t: boundary.orderedAt, i: 7, b }), raw({ v: 1, t: boundary.orderedAt, i: 'bad id', b }), raw({ v: 1, t: boundary.orderedAt, i: boundary.id, b, x: 1 }), raw({ i: boundary.id, t: boundary.orderedAt, v: 1, b }), encodeLabPendingCursor(boundary, 'w') + '='];
    for (const c of cases) expect(() => decodeLabPendingCursor(c, 'w')).toThrow(BadRequestException);
  });
  it('refuses to encode an invalid boundary', () => {
    expect(() => encodeLabPendingCursor({ orderedAt: 'x', id: boundary.id })).toThrow(BadRequestException);
    expect(() => encodeLabPendingCursor({ orderedAt: boundary.orderedAt, id: '' })).toThrow(BadRequestException);
  });
});

describe('LabService.pendingOrdersPage', () => {
  function service(rows: { id: string; ts: string }[], total = rows.length) {
    const order = (id: string) => ({ id, patient: { fullName: 'p', mrn: 'm' }, orderedByUser: { fullName: 'd' } });
    const tx = {
      $queryRaw: jest.fn().mockResolvedValueOnce(rows).mockResolvedValueOnce([{ n: BigInt(total) }]),
      testOrder: { findMany: jest.fn(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.slice().reverse().map(order)) },
    };
    return { tx, svc: new LabService({ $transaction: (fn: (t: unknown) => unknown) => fn(tx) } as never) };
  }
  const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'id-' + String(i).padStart(3, '0'), ts: '2026-11-30T05:10:53.123' }));
  it('returns the final page without a cursor and reports the total', async () => {
    const { svc } = service(mk(3), 3);
    const page = await svc.pendingOrdersPage(undefined, 'w');
    expect(page).toMatchObject({ hasMore: false, nextCursor: null, pendingTotal: 3 });
    expect(page.items.map(i => i.id)).toEqual(['id-000', 'id-001', 'id-002']);
  });
  it('empty queue', async () => {
    const { svc, tx } = service([], 0);
    expect(await svc.pendingOrdersPage(undefined, 'w')).toEqual({ items: [], hasMore: false, nextCursor: null, pendingTotal: 0 });
    expect(tx.testOrder.findMany).not.toHaveBeenCalled();
  });
  it('more than a page: exactly 20 items, cursor at the 20th row, equal timestamps keep id order', async () => {
    const { svc } = service(mk(LAB_PENDING_PAGE_SIZE + 1), 45);
    const page = await svc.pendingOrdersPage(undefined, 'w');
    expect(page.items).toHaveLength(LAB_PENDING_PAGE_SIZE);
    expect(page.items[0].id).toBe('id-000');
    expect(page.items[19].id).toBe('id-019');
    expect(page.hasMore).toBe(true);
    expect(page.pendingTotal).toBe(45);
    expect(decodeLabPendingCursor(page.nextCursor, 'w')).toEqual({ orderedAt: '2026-11-30T05:10:53.123', id: 'id-019' });
  });
});
