import { ROLES } from '../config/permissions.js';
import { Consultation } from '../models/Consultation.js';
import { ApiError } from '../utils/ApiError.js';
import { dateOnly, utcDayBounds } from '../utils/dates.js';
import { paginated, readPagination } from '../utils/pagination.js';
import type { AuthContext } from '../types/express.js';
import { actorPersonnel, ownPatientId, requireOwned, requireVisiblePatient } from './access.service.js';
import { recordAudit } from './audit.service.js';
import { recordCharge, syncOriginStatus } from './charge.service.js';
import { releaseCompletedConsultation } from './consultationHandoff.service.js';
import { resolveClinicalDoctor } from './personnel.service.js';
import { assertReceptionCanBeClaimed, claimWaitingReception, completeOpenReception } from './reception.service.js';

function cleanDate(value?: Date | '' | null) {
  if (value == null || value === '') {
    return undefined;
  }
  return value;
}

function toConsultationDto(row: {
  id?: string;
  _id: { toString(): string };
  patientId: { toString(): string };
  patientName: string;
  doctorId: { toString(): string };
  doctorName: string;
  appointmentId?: { toString(): string } | null;
  receptionEntryId?: { toString(): string } | null;
  date: Date;
  diagnosis: string;
  symptoms?: string[];
  allergies?: string[];
  plainte?: string | null;
  histoireMaladie?: string | null;
  antecedent?: string | null;
  comportementAnamnese?: string | null;
  examenPhysique?: string | null;
  conclusion?: string | null;
  recommandationExamens?: string | null;
  treatment?: string | null;
  prescription?: string | null;
  notes?: string | null;
  followUpDate?: Date | null;
  status: string;
}) {
  return {
    id: row.id ?? row._id.toString(),
    patientId: row.patientId.toString(),
    patientName: row.patientName,
    doctorId: row.doctorId.toString(),
    doctorName: row.doctorName,
    appointmentId: row.appointmentId ? row.appointmentId.toString() : undefined,
    receptionEntryId: row.receptionEntryId ? row.receptionEntryId.toString() : undefined,
    date: dateOnly(row.date),
    diagnosis: row.diagnosis,
    symptoms: row.symptoms ?? [],
    allergies: row.allergies ?? [],
    plainte: row.plainte || undefined,
    histoireMaladie: row.histoireMaladie || undefined,
    antecedent: row.antecedent || undefined,
    comportementAnamnese: row.comportementAnamnese || undefined,
    examenPhysique: row.examenPhysique || undefined,
    conclusion: row.conclusion || undefined,
    recommandationExamens: row.recommandationExamens || undefined,
    treatment: row.treatment || '',
    prescription: row.prescription || undefined,
    notes: row.notes || undefined,
    followUpDate: dateOnly(row.followUpDate),
    status: row.status,
  };
}

async function scopeFilter(actor: AuthContext, organizationId: string) {
  if (actor.role === ROLES.DOCTOR) {
    const mine = await actorPersonnel(actor);
    return mine ? { doctorId: mine._id } : null;
  }
  if (actor.role === ROLES.PATIENT) {
    const patientId = await ownPatientId(actor, organizationId);
    return patientId ? { patientId } : null;
  }
  return {};
}

async function assertReadable(
  actor: AuthContext,
  organizationId: string,
  row: { doctorId: { toString(): string }; patientId: { toString(): string } },
  ip?: string
) {
  if (actor.role === ROLES.DOCTOR) {
    const mine = await actorPersonnel(actor);
    if (!mine || mine.id !== row.doctorId.toString()) {
      throw new ApiError(403, 'Dossier non autorisé', 'RECORD_FORBIDDEN');
    }
  }
  if (actor.role === ROLES.PATIENT) {
    await requireVisiblePatient(actor, organizationId, row.patientId.toString(), ip);
  }
}

export async function listConsultations(actor: AuthContext, organizationId: string, query: { page?: number; limit?: number }) {
  const { page, limit, skip } = readPagination(query);
  const scope = await scopeFilter(actor, organizationId);
  if (!scope) {
    return paginated([], 0, page, limit);
  }
  const filter = { organizationId, ...scope };
  const [rows, total] = await Promise.all([
    Consultation.find(filter).sort({ date: -1 }).skip(skip).limit(limit),
    Consultation.countDocuments(filter),
  ]);
  return paginated(rows.map((row) => toConsultationDto(row)), total, page, limit);
}

export async function getConsultation(actor: AuthContext, organizationId: string, id: string, ip?: string) {
  const row = await requireOwned(Consultation, id, organizationId, actor, 'consultation', ip);
  await assertReadable(actor, organizationId, row, ip);
  return toConsultationDto(row);
}

export async function createConsultation(
  actor: AuthContext,
  organizationId: string,
  input: {
    patientId: string;
    doctorId: string;
    appointmentId?: string;
    receptionId?: string;
    diagnosis?: string;
    symptoms?: string[];
    allergies?: string[];
    plainte?: string;
    histoireMaladie?: string;
    antecedent?: string;
    comportementAnamnese?: string;
    examenPhysique?: string;
    conclusion?: string;
    recommandationExamens?: string;
    treatment?: string;
    prescription?: string;
    notes?: string;
    followUpDate?: Date | '';
    date?: Date;
    status?: 'todo' | 'in_progress' | 'treatment_review';
    billableServiceId?: string;
  },
  ip?: string
) {
  const patient = await requireVisiblePatient(actor, organizationId, input.patientId, ip);
  const doctor = await resolveClinicalDoctor(actor, organizationId, input.doctorId, ip);
  if (input.receptionId) {
    await assertReceptionCanBeClaimed(organizationId, input.receptionId, patient.id, String(doctor._id));
    if (await Consultation.exists({ organizationId, receptionEntryId: input.receptionId })) {
      throw new ApiError(409, 'Une consultation médicale existe déjà pour cette demande.', 'CONSULTATION_ALREADY_CREATED');
    }
  }
  const row = await Consultation.create({
    organizationId,
    patientId: patient._id,
    patientName: `${patient.firstName} ${patient.lastName}`,
    doctorId: doctor._id,
    doctorName: `Dr. ${doctor.firstName} ${doctor.lastName}`,
    appointmentId: input.appointmentId,
    receptionEntryId: input.receptionId,
    date: input.date ? utcDayBounds(input.date).start : utcDayBounds(new Date()).start,
    diagnosis: input.diagnosis?.trim() || '',
    symptoms: (input.symptoms ?? []).map((item) => item.trim()).filter(Boolean),
    allergies: (input.allergies ?? []).map((item) => item.trim()).filter(Boolean),
    plainte: input.plainte?.trim(),
    histoireMaladie: input.histoireMaladie?.trim(),
    antecedent: input.antecedent?.trim(),
    comportementAnamnese: input.comportementAnamnese?.trim(),
    examenPhysique: input.examenPhysique?.trim(),
    conclusion: input.conclusion?.trim(),
    recommandationExamens: input.recommandationExamens?.trim(),
    treatment: input.treatment?.trim() || '',
    prescription: input.prescription?.trim(),
    notes: input.notes?.trim(),
    followUpDate: cleanDate(input.followUpDate),
    status: input.status ?? 'in_progress',
  });
  if (input.billableServiceId) {
    try {
      await recordCharge(actor, organizationId, {
        patientId: patient.id,
        originModule: 'consultation',
        originId: row.id,
        catalogKind: 'service',
        catalogItemId: input.billableServiceId,
        quantity: 1,
        prescriberName: `Dr. ${doctor.firstName} ${doctor.lastName}`,
      }, ip);
    } catch (error) {
      await row.deleteOne();
      throw error;
    }
  }
  await claimWaitingReception(organizationId, patient.id, doctor, input.receptionId);
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'CONSULTATION_CREATED',
    resourceType: 'consultation',
    resourceId: row.id,
    success: true,
    ip,
    metadata: { patientId: patient.id },
  });
  return toConsultationDto(row);
}

export async function updateConsultation(
  actor: AuthContext,
  organizationId: string,
  id: string,
  input: Partial<{
    patientId: string;
    doctorId: string;
    diagnosis: string;
    symptoms: string[];
    allergies: string[];
    plainte: string;
    histoireMaladie: string;
    antecedent: string;
    comportementAnamnese: string;
    examenPhysique: string;
    conclusion: string;
    recommandationExamens: string;
    treatment: string;
    prescription: string;
    notes: string;
    followUpDate: Date | '';
    status: 'todo' | 'in_progress' | 'treatment_review' | 'completed';
  }>,
  ip?: string
) {
  const row = await requireOwned(Consultation, id, organizationId, actor, 'consultation', ip);
  await assertReadable(actor, organizationId, row, ip);
  if (actor.role === ROLES.DOCTOR) {
    const mine = await actorPersonnel(actor);
    if (!mine || mine.id !== row.doctorId.toString()) {
      throw new ApiError(403, 'Dossier non autorisé', 'RECORD_FORBIDDEN');
    }
  }
  if (row.status === 'completed' && input.status && input.status !== 'completed') {
    throw new ApiError(409, 'Une consultation terminée ne peut pas être rouverte', 'CONSULTATION_ALREADY_COMPLETED');
  }
  if (input.patientId) {
    const patient = await requireVisiblePatient(actor, organizationId, input.patientId, ip);
    row.patientId = patient._id;
    row.patientName = `${patient.firstName} ${patient.lastName}`;
  }
  if (input.doctorId) {
    const doctor = await resolveClinicalDoctor(actor, organizationId, input.doctorId, ip);
    row.doctorId = doctor._id;
    row.doctorName = `Dr. ${doctor.firstName} ${doctor.lastName}`;
  }
  if (input.diagnosis !== undefined) row.diagnosis = input.diagnosis.trim();
  if (input.symptoms) row.symptoms = input.symptoms.map((item) => item.trim()).filter(Boolean);
  if (input.allergies) row.allergies = input.allergies.map((item) => item.trim()).filter(Boolean);
  if (input.plainte !== undefined) row.plainte = input.plainte.trim();
  if (input.histoireMaladie !== undefined) row.histoireMaladie = input.histoireMaladie.trim();
  if (input.antecedent !== undefined) row.antecedent = input.antecedent.trim();
  if (input.comportementAnamnese !== undefined) row.comportementAnamnese = input.comportementAnamnese.trim();
  if (input.examenPhysique !== undefined) row.examenPhysique = input.examenPhysique.trim();
  if (input.conclusion !== undefined) row.conclusion = input.conclusion.trim();
  if (input.recommandationExamens !== undefined) row.recommandationExamens = input.recommandationExamens.trim();
  if (input.treatment !== undefined) row.treatment = input.treatment.trim();
  if (input.prescription !== undefined) row.prescription = input.prescription.trim();
  if (input.notes !== undefined) row.notes = input.notes.trim();
  if (input.followUpDate !== undefined) row.set('followUpDate', cleanDate(input.followUpDate) ?? null);
  const becomingComplete = input.status === 'completed' && row.status !== 'completed';
  if (input.status) row.status = input.status;
  await row.save();
  if (row.status === 'completed') {
    await syncOriginStatus(actor, organizationId, 'consultation', row.id, 'performed', 'Consultation terminée', ip);
  }
  if (becomingComplete) {
    await completeOpenReception(organizationId, row.patientId.toString(), row.receptionEntryId?.toString());
  }
  const handoff = becomingComplete || (row.status === 'completed' && !row.handoffAt)
    ? await releaseCompletedConsultation(actor, organizationId, row, ip)
    : undefined;
  return handoff ? { ...toConsultationDto(row), handoff } : toConsultationDto(row);
}

export async function completeConsultation(actor: AuthContext, organizationId: string, id: string, ip?: string) {
  return updateConsultation(actor, organizationId, id, { status: 'completed' }, ip);
}

export async function deleteConsultation(actor: AuthContext, organizationId: string, id: string, ip?: string) {
  const row = await requireOwned(Consultation, id, organizationId, actor, 'consultation', ip);
  await assertReadable(actor, organizationId, row, ip);
  await syncOriginStatus(actor, organizationId, 'consultation', row.id, 'cancelled', 'Consultation supprimée', ip);
  await row.deleteOne();
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'CONSULTATION_DELETED',
    resourceType: 'consultation',
    resourceId: id,
    success: true,
    ip,
  });
}

export async function consultationsByDoctor(actor: AuthContext, organizationId: string, doctorId: string) {
  const result = await listConsultations(actor, organizationId, { page: 1, limit: 100 });
  if (actor.role === ROLES.DOCTOR) {
    return result.data;
  }
  return result.data.filter((row) => row.doctorId === doctorId);
}

export async function consultationsByPatient(actor: AuthContext, organizationId: string, patientId: string, ip?: string) {
  await requireVisiblePatient(actor, organizationId, patientId, ip);
  const rows = await Consultation.find({ organizationId, patientId }).sort({ date: -1 });
  const visible = [];
  for (const row of rows) {
    try {
      await assertReadable(actor, organizationId, row, ip);
      visible.push(toConsultationDto(row));
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        continue;
      }
      throw error;
    }
  }
  return visible;
}
