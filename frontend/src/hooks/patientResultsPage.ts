import type { TestResult } from '../types/lab';
export interface PatientResultsPage { items: TestResult[]; hasMore: boolean; nextCursor: string | null; resultsTotal: number }
const row = (value: unknown): value is TestResult => {
  const o = value as TestResult | null;
  return !!o && typeof o === 'object' && typeof o.id === 'string' && typeof o.testName === 'string' && (o.testType === 'lab' || o.testType === 'radiology')
    && (o.result === null || typeof o.result === 'string')
    && (typeof o.completedAt === 'string' ? !Number.isNaN(Date.parse(o.completedAt)) : o.completedAt === null && typeof o.orderedAt === 'string' && !Number.isNaN(Date.parse(o.orderedAt)));
};
/** Exact wire guard: a malformed page is an error, never a silently shortened result list. */
export function validPatientResultsPage(value: unknown): value is PatientResultsPage {
  if (!value || typeof value !== 'object') return false;
  const page = value as PatientResultsPage;
  if (!Array.isArray(page.items) || page.items.length > 20 || !page.items.every(row)) return false;
  if (typeof page.hasMore !== 'boolean' || !Number.isInteger(page.resultsTotal) || page.resultsTotal < 0) return false;
  if (Object.keys(page).sort().join(',') !== 'hasMore,items,nextCursor,resultsTotal') return false;
  return page.hasMore ? page.items.length === 20 && typeof page.nextCursor === 'string' && /^[A-Za-z0-9_-]{1,1024}$/.test(page.nextCursor) : page.nextCursor === null;
}
/** Flatten loaded pages; a row seen twice (live refetch overlap) is shown once. */
export function flattenResultPages(pages: PatientResultsPage[]): TestResult[] {
  const seen = new Set<string>();
  return pages.flatMap(page => page.items).filter(item => (seen.has(item.id) ? false : (seen.add(item.id), true)));
}
/** Shown date: completion time, or the order time for a legacy completed row that has none (never hidden). */
export function resultDate(row: TestResult): string {
  return (row.completedAt ?? row.orderedAt) as string;
}
