import { describe, expect, it } from 'vitest';
import { flattenResultPages, resultDate, validPatientResultsPage } from './patientResultsPage';
const item = (id: string) => ({ id, testType: 'lab' as const, testName: 'CBC', result: 'Fictional normal', resultNotes: null, completedAt: '2026-11-01T10:00:00.000Z' });
const many = (n: number, p = 'a') => Array.from({ length: n }, (_, i) => item(p + i));
describe('patient results page wire guard', () => {
  it('accepts empty, partial final and full continued pages', () => {
    expect(validPatientResultsPage({ items: [], hasMore: false, nextCursor: null, resultsTotal: 0 })).toBe(true);
    expect(validPatientResultsPage({ items: many(3), hasMore: false, nextCursor: null, resultsTotal: 3 })).toBe(true);
    expect(validPatientResultsPage({ items: many(20), hasMore: true, nextCursor: 'abc_12-X', resultsTotal: 45 })).toBe(true);
  });
  it.each([
    null, {}, [], 'x',
    { items: [], hasMore: true, nextCursor: 'x', resultsTotal: 0 },
    { items: many(20), hasMore: true, nextCursor: null, resultsTotal: 30 },
    { items: many(3), hasMore: false, nextCursor: 'x', resultsTotal: 3 },
    { items: many(21), hasMore: false, nextCursor: null, resultsTotal: 21 },
    { items: [{}], hasMore: false, nextCursor: null, resultsTotal: 1 },
    { items: [], hasMore: false, nextCursor: null },
    { items: [], hasMore: false, nextCursor: null, resultsTotal: -1 },
    { items: [], hasMore: false, nextCursor: null, resultsTotal: 0, extra: 1 },
    [{ id: 'legacy-array-shape' }],
  ])('rejects malformed page %#', value => expect(validPatientResultsPage(value)).toBe(false));
  it('accepts a legacy completed row without completedAt only when orderedAt is valid, and shows the order date', () => {
    const legacy = { ...item('l1'), completedAt: null, orderedAt: '2026-10-01T00:00:00.000Z' };
    expect(validPatientResultsPage({ items: [legacy], hasMore: false, nextCursor: null, resultsTotal: 1 })).toBe(true);
    expect(resultDate(legacy)).toBe('2026-10-01T00:00:00.000Z');
    expect(validPatientResultsPage({ items: [{ ...legacy, orderedAt: undefined }], hasMore: false, nextCursor: null, resultsTotal: 1 })).toBe(false);
    expect(validPatientResultsPage({ items: [{ ...legacy, orderedAt: 'nope' }], hasMore: false, nextCursor: null, resultsTotal: 1 })).toBe(false);
  });
  it('flattens pages in order and drops overlap duplicates', () => {
    const p1 = { items: many(20), hasMore: true, nextCursor: 'c', resultsTotal: 22 };
    const p2 = { items: [item('a19'), item('b0'), item('b1')], hasMore: false, nextCursor: null, resultsTotal: 22 };
    expect(flattenResultPages([p1, p2]).map(r => r.id)).toEqual([...many(20).map(r => r.id), 'b0', 'b1']);
  });
});
