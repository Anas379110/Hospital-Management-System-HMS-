/* eslint-disable @typescript-eslint/no-explicit-any -- test doubles for Prisma client shapes */
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { DemoService } from '../../src/modules/auth/demo.service';
import { SAMPLE_MARKER_ACTION, SAMPLE_RESULTS_FOR_PAGING } from '../../src/modules/auth/demo-sample-data';
import { PATIENT_RESULTS_PAGE_SIZE } from '../../src/modules/lab/patient-results-page';

function makeTx(opts: { existing?: boolean; nextMrn?: number; role?: string; noDoctor?: boolean; haveMeds?: string[] } = {}) {
  const calls: Record<string, any[]> = {};
  const rec = (n: string) => jest.fn(async (a: any) => { (calls[n] ||= []).push(a); return { count: a?.data?.length ?? 1 }; });
  const tx: any = {
    user: {
      findUnique: jest.fn(async () => ({ id: 'a1', role: opts.role ?? 'admin', isActive: true })),
      findFirst: jest.fn(async ({ where }: any) => (opts.noDoctor && where.role === 'doctor' ? null : { id: where.role + '-id' })),
    },
    department: { findFirst: jest.fn(async () => ({ id: 'dep-1' })) },
    $executeRaw: jest.fn(async () => 1), $queryRaw: jest.fn(async () => [{ next: BigInt(opts.nextMrn ?? 2) }]),
    patient: { createMany: rec('patient') },
    medication: { findMany: jest.fn(async () => (opts.haveMeds ?? []).map(name => ({ name }))), createMany: rec('medication') },
    appointment: { createMany: rec('appointment') }, encounter: { createMany: rec('encounter') },
    prescription: { createMany: rec('prescription') }, testOrder: { createMany: rec('testOrder') }, auditLog: { create: rec('audit'), findFirst: jest.fn(async () => (opts.existing ? { id: 'marker' } : null)) },
  };
  return { tx, calls };
}
const build = (tx: any) => new DemoService({ $transaction: (cb: any) => cb(tx) } as any, {} as any);

describe('DemoService.loadSample', () => {
  const env = process.env.HMS_PUBLIC_DEMO;
  beforeEach(() => { process.env.HMS_PUBLIC_DEMO = 'true'; });
  afterAll(() => { process.env.HMS_PUBLIC_DEMO = env; });

  it('is not found outside public demo mode', async () => {
    process.env.HMS_PUBLIC_DEMO = 'false';
    await expect(build(makeTx().tx).loadSample('a1')).rejects.toBeInstanceOf(NotFoundException);
  });
  it('only an active admin may load sample data', async () => {
    await expect(build(makeTx({ role: 'receptionist' }).tx).loadSample('a1')).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('is idempotent when this workspace already has the load marker', async () => {
    const { tx, calls } = makeTx({ existing: true });
    expect(await build(tx).loadSample('a1')).toEqual({ created: false });
    expect(calls.patient).toBeUndefined();
    expect(tx.auditLog.findFirst).toHaveBeenCalledWith({ where: { action: SAMPLE_MARKER_ACTION }, select: { id: true } });
  });
  it('takes a per-workspace lock before checking the marker', async () => {
    const { tx } = makeTx();
    await build(tx).loadSample('a1');
    expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.auditLog.findFirst.mock.invocationCallOrder[0]);
  });
  it('numbers sample patients after the highest existing MRN, so earlier registrations never block loading', async () => {
    const { tx, calls } = makeTx({ nextMrn: 5 });
    const out: any = await build(tx).loadSample('a1');
    expect(out.created).toBe(true);
    expect(calls.patient[0].data.map((p: any) => p.mrn)).toEqual(['HMS-000005', 'HMS-000006', 'HMS-000007', 'HMS-000008', 'HMS-000009', 'HMS-000010']);
  });
  it('retries once on a unique-key conflict and then reports a conflict', async () => {
    const dup = Object.assign(new Error('dup'), { code: 'P2002' });
    let n = 0;
    const ok = makeTx().tx;
    const svc = new DemoService({ $transaction: (cb: any) => (n++ === 0 ? Promise.reject(dup) : cb(ok)) } as any, {} as any);
    expect(((await svc.loadSample('a1')) as any).created).toBe(true);
    const always = new DemoService({ $transaction: () => Promise.reject(dup) } as any, {} as any);
    await expect(always.loadSample('a1')).rejects.toBe(dup);
  });
  it('creates fictional rows with more than one page of completed results for one patient', async () => {
    const { tx, calls } = makeTx();
    const out: any = await build(tx).loadSample('a1');
    expect(out.created).toBe(true);
    expect(calls.patient[0].data.every((p: any) => p.fullName.startsWith('Fictional') && p.phone === '0000000000')).toBe(true);
    const orders = calls.testOrder[0].data;
    const completed = orders.filter((o: any) => o.status === 'completed');
    expect(SAMPLE_RESULTS_FOR_PAGING).toBeGreaterThan(PATIENT_RESULTS_PAGE_SIZE);
    expect(completed).toHaveLength(SAMPLE_RESULTS_FOR_PAGING);
    expect(new Set(completed.map((o: any) => o.patientId)).size).toBe(1);
    expect(orders.filter((o: any) => o.status === 'pending').length).toBeGreaterThan(0);
    expect(calls.prescription[0].data.every((r: any) => r.status === 'pending')).toBe(true);
    const medIds = new Set(calls.medication[0].data.map((m: any) => m.id));
    expect(calls.prescription[0].data.every((r: any) => medIds.has(r.medicationId))).toBe(true);
    expect(calls.audit[0].data.action).toBe('demo.sample_data_loaded');
  });
  it('does not reference medications that already existed', async () => {
    const { tx, calls } = makeTx({ haveMeds: ['Fictional analgesic tablet'] });
    await build(tx).loadSample('a1');
    const ids = new Set(calls.medication[0].data.map((m: any) => m.id));
    expect(calls.medication[0].data.map((m: any) => m.name)).not.toContain('Fictional analgesic tablet');
    expect(calls.prescription[0].data.every((r: any) => ids.has(r.medicationId))).toBe(true);
  });
  it('fails clearly when the seed is incomplete', async () => {
    await expect(build(makeTx({ noDoctor: true }).tx).loadSample('a1')).rejects.toBeInstanceOf(NotFoundException);
  });
});
