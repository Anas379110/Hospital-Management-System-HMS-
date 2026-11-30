import type { Medication } from '../types/pharmacy';
export interface MedicationSearchPage { items: Medication[]; hasMore: boolean; nextCursor: string | null; matchTotal: number }
const row = (value: unknown): value is Medication => {
  const o = value as Medication | null;
  return !!o && typeof o === 'object' && typeof o.id === 'string' && typeof o.name === 'string' && typeof o.unit === 'string' && Number.isInteger(o.currentStock) && Number.isInteger(o.reorderThreshold);
};
/** Exact wire guard: a malformed page is an error, never a silently shortened list. */
export function validMedicationSearchPage(value: unknown): value is MedicationSearchPage {
  if (!value || typeof value !== 'object') return false;
  const page = value as MedicationSearchPage;
  if (!Array.isArray(page.items) || page.items.length > 20 || !page.items.every(row)) return false;
  if (typeof page.hasMore !== 'boolean' || !Number.isInteger(page.matchTotal) || page.matchTotal < 0) return false;
  if (!('nextCursor' in page) || !('matchTotal' in page)) return false;
  return page.hasMore ? page.items.length === 20 && typeof page.nextCursor === 'string' && /^[A-Za-z0-9_-]{1,1024}$/.test(page.nextCursor) : page.nextCursor === null;
}
/** Flatten loaded pages; a row seen twice (live refetch overlap) is shown once, first copy wins. */
export function flattenMedicationPages(pages: MedicationSearchPage[]): Medication[] {
  const seen = new Set<string>();
  return pages.flatMap(page => page.items).filter(item => (seen.has(item.id) ? false : (seen.add(item.id), true)));
}
/** The chosen medication stays selectable even when the current search no longer lists it; fresher data replaces its stale copy. */
export function withSelected(options: Medication[], selected: Medication | null): Medication[] {
  if (!selected) return options;
  return options.some(item => item.id === selected.id) ? options : [selected, ...options];
}
