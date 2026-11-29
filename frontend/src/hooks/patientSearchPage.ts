import type { Patient } from '../types/api';
export interface PatientSearchPage { items: Patient[]; hasMore: boolean; nextCursor: string | null }
export function validSearchPage(value: unknown): value is PatientSearchPage {
  if (!value || typeof value !== 'object') return false;
  const page = value as PatientSearchPage;
  return Object.keys(page).sort().join(',') === 'hasMore,items,nextCursor' && Array.isArray(page.items) && page.items.length <= 20 && page.items.every(row => row && typeof row.id === 'string' && typeof row.mrn === 'string' && typeof row.fullName === 'string' && typeof row.phone === 'string') && typeof page.hasMore === 'boolean' && (page.hasMore ? page.items.length === 20 && typeof page.nextCursor === 'string' && /^[A-Za-z0-9_-]{1,9216}$/.test(page.nextCursor) : page.nextCursor === null);
}
