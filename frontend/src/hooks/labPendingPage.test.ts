import { describe, expect, it } from 'vitest';
import { flattenLabPages, validLabPendingPage } from './labPendingPage';
const item = (id: string) => ({ id, testType: 'lab' as const, testName: 'CBC', orderedAt: '2026-11-30T00:00:00.000Z', patient: { fullName: 'Fictional', mrn: 'F-1' }, orderedByUser: { fullName: 'Dr F' } });
const many = (n: number, p = 'a') => Array.from({ length: n }, (_, i) => item(p + i));
describe('lab pending page wire guard', () => {
  it('accepts empty, partial final and full continued pages', () => {
    expect(validLabPendingPage({ items: [], hasMore: false, nextCursor: null, pendingTotal: 0 })).toBe(true);
    expect(validLabPendingPage({ items: many(3), hasMore: false, nextCursor: null, pendingTotal: 3 })).toBe(true);
    expect(validLabPendingPage({ items: many(20), hasMore: true, nextCursor: 'abc_12-X', pendingTotal: 45 })).toBe(true);
  });
  it.each([
    null, {}, [], 'x',
    { items: [], hasMore: true, nextCursor: 'x', pendingTotal: 0 },
    { items: many(20), hasMore: true, nextCursor: null, pendingTotal: 30 },
    { items: many(3), hasMore: false, nextCursor: 'x', pendingTotal: 3 },
    { items: many(21), hasMore: false, nextCursor: null, pendingTotal: 21 },
    { items: [{}], hasMore: false, nextCursor: null, pendingTotal: 1 },
    { items: [], hasMore: false, nextCursor: null },
    { items: [], hasMore: false, nextCursor: null, pendingTotal: -1 },
    { items: [], hasMore: false, nextCursor: null, pendingTotal: 0, extra: 1 },
    [{ id: 'legacy-array-shape' }],
  ])('rejects malformed page %#', value => expect(validLabPendingPage(value)).toBe(false));
  it('flattens pages in order and drops overlap duplicates', () => {
    const p1 = { items: many(20), hasMore: true, nextCursor: 'c', pendingTotal: 22 };
    const p2 = { items: [item('a19'), item('b0'), item('b1')], hasMore: false, nextCursor: null, pendingTotal: 22 };
    const flat = flattenLabPages([p1, p2]);
    expect(flat.map(r => r.id)).toEqual([...many(20).map(r => r.id), 'b0', 'b1']);
  });
});
