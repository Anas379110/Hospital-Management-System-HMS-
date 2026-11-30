import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';

export const LAB_PENDING_PAGE_SIZE = 20;
export interface LabPendingBoundary { orderedAt: string; id: string }

const TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}$/;
const invalid = (): never => { throw new BadRequestException({ error: { code: 'LAB_PENDING_INVALID_CURSOR', message: 'Invalid pending lab queue cursor.', details: [] } }); };
function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && Buffer.byteLength(value, 'utf8') <= 128 && /^[A-Za-z0-9_-]+$/.test(value);
}
function validTimestamp(value: unknown): value is string {
  return typeof value === 'string' && TS.test(value) && !Number.isNaN(Date.parse(value + 'Z')) && new Date(value + 'Z').toISOString().slice(0, 23) === value;
}
/** Nonsecret correctness binding only. Current authentication and RLS grant access. */
export function labPendingBinding(workspace?: string) {
  return createHash('sha256').update(JSON.stringify(['hms.lab-pending', 1, workspace === undefined ? ['standard'] : ['demo', workspace]])).digest('hex');
}
export function encodeLabPendingCursor(boundary: LabPendingBoundary, workspace?: string) {
  if (!validTimestamp(boundary.orderedAt) || !validId(boundary.id)) return invalid();
  return Buffer.from(JSON.stringify({ v: 1, t: boundary.orderedAt, i: boundary.id, b: labPendingBinding(workspace) }), 'utf8').toString('base64url');
}
export function decodeLabPendingCursor(value: unknown, workspace?: string): LabPendingBoundary | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,1024}$/.test(value)) return invalid();
  try {
    const bytes = Buffer.from(value, 'base64url');
    if (bytes.toString('base64url') !== value) return invalid();
    const parsed: unknown = JSON.parse(bytes.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return invalid();
    const row = parsed as Record<string, unknown>;
    if (row.v !== 1 || !validTimestamp(row.t) || !validId(row.i) || typeof row.b !== 'string' || row.b !== labPendingBinding(workspace)) return invalid();
    const boundary = { orderedAt: row.t as string, id: row.i as string };
    if (encodeLabPendingCursor(boundary, workspace) !== value) return invalid();
    return boundary;
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    return invalid();
  }
}
