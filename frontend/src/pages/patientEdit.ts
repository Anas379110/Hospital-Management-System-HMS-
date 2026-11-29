import type { Patient } from '../types/api';

export const editablePatientFields = ['fullName', 'phone', 'nationalId', 'address', 'emergencyContactName', 'emergencyContactPhone'] as const;
export type PatientEditField = typeof editablePatientFields[number];
export type PatientDraft = Record<PatientEditField | 'dateOfBirth' | 'gender', string>;
export type PatientPatch = Partial<Record<PatientEditField, string | null>> & { dateOfBirth?: string; gender?: string };

export function patientDraft(patient: Patient): PatientDraft {
  return { ...Object.fromEntries(editablePatientFields.map(key => [key, patient[key] ?? ''])), dateOfBirth: patient.dateOfBirth.slice(0, 10), gender: patient.gender } as PatientDraft;
}

/** Only actual changes; ordinary callers cannot project correction fields. */
export function patientPatch(patient: Patient, draft: PatientDraft, allowCorrection = false): PatientPatch {
  const patch: PatientPatch = {};
  for (const key of editablePatientFields) {
    if (draft[key] === (patient[key] ?? '')) continue;
    patch[key] = key === 'fullName' || key === 'phone' ? draft[key] : draft[key] === '' ? null : draft[key];
  }
  if (allowCorrection) {
    if (draft.dateOfBirth !== patient.dateOfBirth.slice(0, 10)) patch.dateOfBirth = draft.dateOfBirth;
    if (draft.gender !== patient.gender) patch.gender = draft.gender;
  }
  return patch;
}

export function patientPatchValid(patch: PatientPatch): boolean {
  const date = patch.dateOfBirth;
  const dateValid = date === undefined || (/^\d{4}-\d{2}-\d{2}$$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date);
  return dateValid && (patch.gender === undefined || ['male', 'female'].includes(patch.gender)) && (patch.fullName === undefined || (typeof patch.fullName === 'string' && patch.fullName.length >= 3));
}

