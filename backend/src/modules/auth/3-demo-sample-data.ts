import { randomUUID } from 'node:crypto';
import { Gender, Prisma, PrescriptionStatus, TestOrderStatus, TestType } from '@prisma/client';

// Fictional-only sample clinical rows for one public demo workspace. No real
// names, identifiers or contact details. Fixed marker MRN makes loading idempotent.
export const SAMPLE_MARKER_MRN = 'HMS-000002';
export const SAMPLE_RESULTS_FOR_PAGING = 25;

const PATIENTS: { name: string; gender: Gender; born: string }[] = [
  { name: 'Fictional Layla Sample', gender: Gender.female, born: '1991-03-14' },
  { name: 'Fictional Omar Sample', gender: Gender.male, born: '1978-09-02' },
  { name: 'Fictional Nour Sample', gender: Gender.female, born: '2004-12-21' },
  { name: 'Fictional Karim Sample', gender: Gender.male, born: '1965-06-30' },
  { name: 'Fictional Salma Sample', gender: Gender.female, born: '1988-01-09' },
  { name: 'Fictional Yusuf Sample', gender: Gender.male, born: '2012-05-17' },
];
const MEDICATIONS: { name: string; unit: string; stock: number; threshold: number }[] = [
  { name: 'Fictional amoxicillin-like capsule', unit: 'capsule', stock: 120, threshold: 20 },
  { name: 'Fictional analgesic tablet', unit: 'tablet', stock: 8, threshold: 15 },
  { name: 'Fictional antacid syrup', unit: 'bottle', stock: 40, threshold: 10 },
  { name: 'Fictional inhaler', unit: 'unit', stock: 25, threshold: 5 },
];
const TESTS = ['Fictional blood panel', 'Fictional glucose check', 'Fictional urine screen', 'Fictional chest imaging'];

export type SampleActors = { adminId: string; doctorId: string; labTechId: string; departmentId: string; now: Date };

export async function loadSampleData(tx: Prisma.TransactionClient, a: SampleActors) {
  const existing = await tx.patient.findFirst({ where: { mrn: SAMPLE_MARKER_MRN }, select: { id: true } });
  if (existing) return { created: false as const };
  const patientIds = PATIENTS.map(() => randomUUID());
  await tx.patient.createMany({ data: PATIENTS.map((p, i) => ({
    id: patientIds[i], mrn: 'HMS-' + String(i + 2).padStart(6, '0'), fullName: p.name, dateOfBirth: new Date(p.born + 'T00:00:00.000Z'),
    gender: p.gender, phone: '0000000000', createdBy: a.adminId,
  })) });
  const meds = MEDICATIONS.map(m => ({ ...m, id: randomUUID() }));
  // Skip a name that already exists in the workspace (for example the seeded one).
  const have = new Set((await tx.medication.findMany({ select: { name: true } })).map(m => m.name));
  const newMeds = meds.filter(m => !have.has(m.name));
  if (newMeds.length) await tx.medication.createMany({ data: newMeds.map(m => ({ id: m.id, name: m.name, unit: m.unit, currentStock: m.stock, reorderThreshold: m.threshold })) });
  const day = new Date(Date.UTC(a.now.getUTCFullYear(), a.now.getUTCMonth(), a.now.getUTCDate() + 1, 9, 0, 0));
  const appointments = patientIds.slice(0, 3).map((patientId, i) => ({
    id: randomUUID(), patientId, doctorId: a.doctorId, departmentId: a.departmentId, scheduledAt: new Date(day.getTime() + i * 30 * 60_000),
  }));
  await tx.appointment.createMany({ data: appointments });
  const encounters = patientIds.map((patientId, i) => ({
    id: randomUUID(), patientId, doctorId: a.doctorId, chiefComplaint: 'Fictional sample complaint ' + (i + 1), diagnosis: 'Fictional sample diagnosis ' + (i + 1),
    encounterDate: new Date(a.now.getTime() - (i + 1) * 3_600_000),
  }));
  await tx.encounter.createMany({ data: encounters });
  const rx = newMeds.length ? encounters.slice(0, 4).map((e, i) => ({
    id: randomUUID(), encounterId: e.id, medicationName: newMeds[i % newMeds.length].name, medicationId: newMeds[i % newMeds.length].id,
    dosage: 'Fictional 1 unit twice daily', duration: '5 days', status: PrescriptionStatus.pending,
  })) : [];
  if (rx.length) await tx.prescription.createMany({ data: rx });
  const orders: Prisma.TestOrderCreateManyInput[] = [];
  // Pending lab queue for the lab technician role.
  for (let i = 0; i < 3; i++) orders.push({ id: randomUUID(), patientId: patientIds[i + 1], encounterId: encounters[i + 1].id, orderedBy: a.doctorId,
    testType: TestType.lab, testName: TESTS[i % TESTS.length], status: TestOrderStatus.pending, orderedAt: new Date(a.now.getTime() - (i + 1) * 600_000) });
  // More than one page of completed results for the first sample patient, so Load more is visible.
  for (let i = 0; i < SAMPLE_RESULTS_FOR_PAGING; i++) orders.push({ id: randomUUID(), patientId: patientIds[0], encounterId: encounters[0].id, orderedBy: a.doctorId,
    testType: i % 5 === 4 ? TestType.radiology : TestType.lab, testName: TESTS[i % TESTS.length] + ' ' + (i + 1), status: TestOrderStatus.completed,
    orderedAt: new Date(a.now.getTime() - (i + 2) * 86_400_000), completedAt: new Date(a.now.getTime() - (i + 2) * 86_400_000 + 3_600_000),
    completedBy: a.labTechId, result: 'Fictional result ' + (i + 1), resultNotes: 'Fictional sample note' });
  await tx.testOrder.createMany({ data: orders });
  const counts = { patients: patientIds.length, medications: newMeds.length, appointments: appointments.length, encounters: encounters.length, prescriptions: rx.length, testOrders: orders.length };
  await tx.auditLog.create({ data: { userId: a.adminId, action: 'demo.sample_data_loaded', entityType: 'DemoWorkspace', entityId: a.departmentId, newValue: counts } });
  return { created: true as const, counts };
}
