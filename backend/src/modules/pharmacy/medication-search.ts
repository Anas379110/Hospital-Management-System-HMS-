import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';

export const MEDICATION_SEARCH_PAGE_SIZE = 20;
export interface MedicationSearchBoundary { name: string; id: string }

const invalid = (cursor = false): never => { throw new BadRequestException({ error: { code: cursor ? 'MEDICATION_SEARCH_INVALID_CURSOR' : 'MEDICATION_SEARCH_INVALID_QUERY', message: cursor ? 'Invalid medication search cursor.' : 'Invalid medication search request.', details: [] } }); };
const hasUnpairedSurrogate = (value: string) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(value);
const validId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && Buffer.byteLength(value, 'utf8') <= 128 && /^[A-Za-z0-9_-]+$/.test(value);
const validName = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && !value.includes('\0') && !hasUnpairedSurrogate(value) && Buffer.byteLength(value, 'utf8') <= 512;

/** Absent or blank search lists everything, alphabetically. */
export function canonicalMedicationSearch(value: unknown): string {
  if (value === undefined) return '';
  if (typeof value !== 'string') return invalid();
  const search = value.trim();
  if (search.length > 80 || search.includes('\0') || hasUnpairedSurrogate(search)) return invalid();
  return search;
}
/** Nonsecret correctness binding only. Current authentication and RLS grant access. */
export function medicationSearchBinding(search: string, workspace?: string) {
  return createHash('sha256').update(JSON.stringify(['hms.medication-search', 1, search, workspace === undefined ? ['standard'] : ['demo', workspace]])).digest('hex');
}
export function encodeMedicationCursor(boundary: MedicationSearchBoundary, search: string, workspace?: string) {
  if (!validName(boundary.name) || !validId(boundary.id)) throw new ConflictException({ error: { code: 'MEDICATION_SEARCH_UNSUPPORTED_CURSOR_BOUNDARY', message: 'This search cannot continue. Refine the search.', details: [] } });
  const cursor = Buffer.from(JSON.stringify({ v: 1, n: boundary.name, i: boundary.id, b: medicationSearchBinding(search, workspace) }), 'utf8').toString('base64url');
  if (cursor.length > 1024) throw new ConflictException({ error: { code: 'MEDICATION_SEARCH_UNSUPPORTED_CURSOR_BOUNDARY', message: 'This search cannot continue. Refine the search.', details: [] } });
  return cursor;
}
export function decodeMedicationCursor(value: unknown, search: string, workspace?: string): MedicationSearchBoundary | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,1024}$/.test(value)) return invalid(true);
  try {
    const bytes = Buffer.from(value, 'base64url');
    if (bytes.toString('base64url') !== value) return invalid(true);
    const parsed: unknown = JSON.parse(bytes.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return invalid(true);
    const row = parsed as Record<string, unknown>;
    if (row.v !== 1 || !validName(row.n) || !validId(row.i) || row.b !== medicationSearchBinding(search, workspace)) return invalid(true);
    const boundary = { name: row.n as string, id: row.i as string };
    if (encodeMedicationCursor(boundary, search, workspace) !== value) return invalid(true);
    return boundary;
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    return invalid(true);
  }
}
export function parseMedicationSearch(query: Record<string, unknown>, workspace?: string) {
  if (Object.keys(query).some(key => key !== 'search' && key !== 'cursor')) return invalid();
  const search = canonicalMedicationSearch(query.search);
  return { search, after: decodeMedicationCursor(query.cursor, search, workspace) };
}
