import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';

export const PATIENT_SEARCH_PAGE_SIZE = 20;
const invalid = (cursor = false): never => { throw new BadRequestException({ error: { code: cursor ? 'PATIENT_SEARCH_INVALID_CURSOR' : 'PATIENT_SEARCH_INVALID_QUERY', message: 'Invalid patient search request.', details: [] } }); };
export function patientSearchWhere(search: string): Prisma.PatientWhereInput {
  return { OR: [{ fullName: { contains: search, mode: 'insensitive' } }, { mrn: { contains: search, mode: 'insensitive' } }, { phone: { contains: search } }] };
}
export function canonicalPatientSearch(value: unknown): string {
  if (typeof value !== 'string') return invalid();
  const search = value.trim();
  if (search.length < 1 || search.length > 80 || search.includes('\0') || hasUnpairedSurrogate(search)) return invalid();
  return search;
}
function hasUnpairedSurrogate(value: string) {
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) { const next = value.charCodeAt(++i); if (!(next >= 0xdc00 && next <= 0xdfff)) return true; }
    else if (c >= 0xdc00 && c <= 0xdfff) return true;
  }
  return false;
}
function supportedId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && Buffer.byteLength(value, 'utf8') <= 1024 && !value.includes('\0') && !hasUnpairedSurrogate(value);
}
/** Nonsecret correctness binding only. Current authentication and RLS grant access. */
export function patientSearchBinding(search: string, workspace?: string) {
  return createHash('sha256').update(JSON.stringify(['hms.patient-search', 1, search, workspace === undefined ? ['standard'] : ['demo', workspace]])).digest('hex');
}
export function encodePatientCursor(after: string, search: string, workspace?: string) {
  if (!supportedId(after)) throw new ConflictException({ error: { code: 'PATIENT_SEARCH_UNSUPPORTED_CURSOR_BOUNDARY', message: 'This search cannot continue. Refine the search.', details: [] } });
  return Buffer.from(JSON.stringify({ v: 1, after, b: patientSearchBinding(search, workspace) }), 'utf8').toString('base64url');
}
export function decodePatientCursor(value: unknown, search: string, workspace?: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,9216}$/.test(value)) return invalid(true);
  try {
    const bytes = Buffer.from(value, 'base64url');
    if (bytes.length > 6912 || bytes.toString('base64url') !== value) return invalid(true);
    const parsed: unknown = JSON.parse(bytes.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return invalid(true);
    const row = parsed as Record<string, unknown>;
    if (row.v !== 1 || !supportedId(row.after) || typeof row.b !== 'string' || !/^[a-f0-9]{64}$/.test(row.b)) return invalid(true);
    if (Buffer.from(JSON.stringify({ v: 1, after: row.after, b: row.b }), 'utf8').toString('base64url') !== value || row.b !== patientSearchBinding(search, workspace)) return invalid(true);
    return row.after;
  } catch { return invalid(true); }
}
export function parsePatientSearch(query: Record<string, unknown>, workspace?: string) {
  if (Object.keys(query).some(key => key !== 'search' && key !== 'cursor')) return invalid();
  const search = canonicalPatientSearch(query.search);
  return { search, after: decodePatientCursor(query.cursor, search, workspace) };
}
