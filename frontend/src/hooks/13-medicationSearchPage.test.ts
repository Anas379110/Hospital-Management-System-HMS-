import { describe, expect, it } from 'vitest';
import { flattenMedicationPages, validMedicationSearchPage, withSelected } from './medicationSearchPage';
const med = (n: number) => ({ id: 'id-' + n, name: 'Med ' + n, unit: 'box', currentStock: n, reorderThreshold: 2 });
const items = (n: number) => Array.from({ length: n }, (_, i) => med(i));
describe('medication search page guard', () => {
  it('accepts a final page and a full page with a cursor', () => {
    expect(validMedicationSearchPage({ items: items(3), hasMore: false, nextCursor: null, matchTotal: 3 })).toBe(true);
    expect(validMedicationSearchPage({ items: items(20), hasMore: true, nextCursor: 'abc_-1', matchTotal: 45 })).toBe(true);
    expect(validMedicationSearchPage({ items: [], hasMore: false, nextCursor: null, matchTotal: 0 })).toBe(true);
  });
  it('rejects inconsistent or malformed pages', () => {
    const bad: unknown[] = [null, 5, {}, { items: items(21), hasMore: false, nextCursor: null, matchTotal: 21 },
      { items: items(3), hasMore: true, nextCursor: 'abc', matchTotal: 9 }, { items: items(20), hasMore: true, nextCursor: null, matchTotal: 9 },
      { items: items(20), hasMore: true, nextCursor: 'a b', matchTotal: 9 }, { items: items(3), hasMore: false, nextCursor: 'abc', matchTotal: 3 },
      { items: items(3), hasMore: false, nextCursor: null, matchTotal: -1 }, { items: items(3), hasMore: false, nextCursor: null },
      { items: [{ ...med(1), currentStock: 1.5 }], hasMore: false, nextCursor: null, matchTotal: 1 }, { items: [{ id: 'x' }], hasMore: false, nextCursor: null, matchTotal: 1 }];
    for (const value of bad) expect(validMedicationSearchPage(value)).toBe(false);
  });
  it('dedupes rows across pages', () => {
    const pages = [{ items: items(3), hasMore: true, nextCursor: 'a', matchTotal: 5 }, { items: [med(2), med(3)], hasMore: false, nextCursor: null, matchTotal: 5 }];
    expect(flattenMedicationPages(pages).map(m => m.id)).toEqual(['id-0', 'id-1', 'id-2', 'id-3']);
  });
  it('keeps a selected medication that the search no longer lists', () => {
    expect(withSelected(items(2), med(9)).map(m => m.id)).toEqual(['id-9', 'id-0', 'id-1']);
    expect(withSelected(items(2), med(1))).toEqual(items(2));
    expect(withSelected(items(2), null)).toEqual(items(2));
  });
});
