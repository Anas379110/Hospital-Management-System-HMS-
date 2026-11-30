import type { PendingTestOrder } from '../types/lab';
export interface LabPendingPage { items: PendingTestOrder[]; hasMore: boolean; nextCursor: string | null; pendingTotal: number }
const row = (value: unknown): value is PendingTestOrder => {
  const o = value as PendingTestOrder | null;
  return !!o && typeof o === 'object' && typeof o.id === 'string' && typeof o.testName === 'string' && (o.testType === 'lab' || o.testType === 'radiology')
    && !!o.patient && typeof o.patient.fullName === 'string' && typeof o.patient.mrn === 'string' && !!o.orderedByUser && typeof o.orderedByUser.fullName === 'string';
};
/** Exact wire guard: a malformed page is an error, never a silently shortened queue. */
export function validLabPendingPage(value: unknown): value is LabPendingPage {
  if (!value || typeof value !== 'object') return false;
  const page = value as LabPendingPage;
  if (!Array.isArray(page.items) || page.items.length > 20 || !page.items.every(row)) return false;
  if (typeof page.hasMore !== 'boolean' || !Number.isInteger(page.pendingTotal) || page.pendingTotal < 0) return false;
  if (Object.keys(page).sort().join(',') !== 'hasMore,items,nextCursor,pendingTotal') return false;
  return page.hasMore ? page.items.length === 20 && typeof page.nextCursor === 'string' && /^[A-Za-z0-9_-]{1,1024}$/.test(page.nextCursor) : page.nextCursor === null;
}
/** Flatten loaded pages; a row seen twice (live refetch overlap) is shown once. */
export function flattenLabPages(pages: LabPendingPage[]): PendingTestOrder[] {
  const seen = new Set<string>();
  return pages.flatMap(page => page.items).filter(item => (seen.has(item.id) ? false : (seen.add(item.id), true)));
}
