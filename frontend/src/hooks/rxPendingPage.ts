import type { PendingPrescription } from '../types/pharmacy';
export interface RxPendingPage { items: PendingPrescription[]; hasMore: boolean; nextCursor: string | null; pendingTotal: number }
const row = (value: unknown): value is PendingPrescription => {
  const o = value as PendingPrescription | null;
  return !!o && typeof o === 'object' && typeof o.id === 'string' && typeof o.medicationName === 'string' && typeof o.dosage === 'string' && typeof o.duration === 'string'
    && !!o.encounter && !!o.encounter.patient && typeof o.encounter.patient.fullName === 'string' && typeof o.encounter.patient.mrn === 'string' && !!o.encounter.doctor && typeof o.encounter.doctor.fullName === 'string';
};
/** Exact wire guard: a malformed page is an error, never a silently shortened queue. */
export function validRxPendingPage(value: unknown): value is RxPendingPage {
  if (!value || typeof value !== 'object') return false;
  const page = value as RxPendingPage;
  if (!Array.isArray(page.items) || page.items.length > 20 || !page.items.every(row)) return false;
  if (typeof page.hasMore !== 'boolean' || !Number.isInteger(page.pendingTotal) || page.pendingTotal < 0) return false;
  if (Object.keys(page).sort().join(',') !== 'hasMore,items,nextCursor,pendingTotal') return false;
  return page.hasMore ? page.items.length === 20 && typeof page.nextCursor === 'string' && /^[A-Za-z0-9_-]{1,1024}$/.test(page.nextCursor) : page.nextCursor === null;
}
/** Flatten loaded pages; a row seen twice (live refetch overlap) is shown once. */
export function flattenRxPages(pages: RxPendingPage[]): PendingPrescription[] {
  const seen = new Set<string>();
  return pages.flatMap(page => page.items).filter(item => (seen.has(item.id) ? false : (seen.add(item.id), true)));
}
