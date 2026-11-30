import { BadRequestException, ConflictException } from '@nestjs/common';
import { MEDICATION_SEARCH_PAGE_SIZE, canonicalMedicationSearch, decodeMedicationCursor, encodeMedicationCursor, medicationSearchBinding, parseMedicationSearch } from '../../src/modules/pharmacy/medication-search';
import { PharmacyService } from '../../src/modules/pharmacy/pharmacy.service';

const raw = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const boundary = { name: 'Amoxicillin 500 mg', id: '3f2a9c1e-0000-4000-8000-000000000001' };

describe('medication search query and cursor', () => {
  it('canonicalises the search text', () => {
    expect(canonicalMedicationSearch(undefined)).toBe('');
    expect(canonicalMedicationSearch('  amox ')).toBe('amox');
    expect(canonicalMedicationSearch('')).toBe('');
    for (const bad of [5, ['a'], 'a'.repeat(81), 'a\0b', '\uD800']) expect(() => canonicalMedicationSearch(bad)).toThrow(BadRequestException);
  });
  it('rejects unknown query keys', () => {
    expect(() => parseMedicationSearch({ search: 'a', limit: '500' })).toThrow(BadRequestException);
    expect(parseMedicationSearch({})).toEqual({ search: '', after: undefined });
  });
  it('round trips, and is bound to search text and workspace', () => {
    const cursor = encodeMedicationCursor(boundary, 'amox', 'w1');
    expect(decodeMedicationCursor(cursor, 'amox', 'w1')).toEqual(boundary);
    expect(() => decodeMedicationCursor(cursor, 'other', 'w1')).toThrow(BadRequestException);
    expect(() => decodeMedicationCursor(cursor, 'amox', 'w2')).toThrow(BadRequestException);
    expect(() => decodeMedicationCursor(cursor, 'amox')).toThrow(BadRequestException);
    expect(parseMedicationSearch({ search: 'amox', cursor }, 'w1').after).toEqual(boundary);
  });
  it('rejects malformed, noncanonical, extra, wrong-version and oversized cursors', () => {
    const b = medicationSearchBinding('', 'w');
    const cases: unknown[] = ['', '!', 'a'.repeat(1025), [], {}, 5, raw({ v: 2, n: 'x', i: boundary.id, b }), raw({ v: 1, n: '', i: boundary.id, b }), raw({ v: 1, n: 'x', i: 'bad id', b }), raw({ v: 1, n: 7, i: boundary.id, b }), raw({ v: 1, n: 'x', i: boundary.id, b, x: 1 }), raw({ i: boundary.id, n: 'x', v: 1, b }), encodeMedicationCursor(boundary, '', 'w') + '='];
    for (const c of cases) expect(() => decodeMedicationCursor(c, '', 'w')).toThrow(BadRequestException);
  });
  it('a boundary name too long for a cursor is an explicit conflict, never a silent cut', () => {
    expect(() => encodeMedicationCursor({ name: 'x'.repeat(600), id: boundary.id }, '')).toThrow(ConflictException);
    expect(() => encodeMedicationCursor({ name: 'x'.repeat(500), id: boundary.id }, '', 'w')).not.toThrow();
  });
});

describe('PharmacyService.searchMedications', () => {
  function service(rows: { id: string; name: string }[], total = rows.length) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValueOnce(rows).mockResolvedValueOnce([{ n: BigInt(total) }]),
      medication: { findMany: jest.fn(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.slice().reverse().map(id => ({ id, name: 'n-' + id }))) },
    };
    return { tx, svc: new PharmacyService({ $transaction: (fn: (t: unknown) => unknown) => fn(tx) } as never) };
  }
  const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'id-' + String(i).padStart(3, '0'), name: 'Med ' + String(i).padStart(3, '0') }));
  it('final page: no cursor, reports total', async () => {
    const { svc } = service(mk(3), 3);
    const page = await svc.searchMedications('', undefined, 'w');
    expect(page).toMatchObject({ hasMore: false, nextCursor: null, matchTotal: 3 });
    expect(page.items.map((i: { id: string }) => i.id)).toEqual(['id-000', 'id-001', 'id-002']);
  });
  it('no match: empty page and zero total', async () => {
    const { svc, tx } = service([], 0);
    expect(await svc.searchMedications('zzz', undefined, 'w')).toEqual({ items: [], hasMore: false, nextCursor: null, matchTotal: 0 });
    expect(tx.medication.findMany).not.toHaveBeenCalled();
  });
  it('more than a page: exactly 20 items, cursor at the 20th row, total shows hidden matches', async () => {
    const { svc } = service(mk(MEDICATION_SEARCH_PAGE_SIZE + 1), 45);
    const page = await svc.searchMedications('med', undefined, 'w');
    expect(page.items).toHaveLength(MEDICATION_SEARCH_PAGE_SIZE);
    expect(page.hasMore).toBe(true);
    expect(page.matchTotal).toBe(45);
    expect(decodeMedicationCursor(page.nextCursor, 'med', 'w')).toEqual({ name: 'Med 019', id: 'id-019' });
  });
});
