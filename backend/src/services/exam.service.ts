import { ROLES } from '../config/permissions.js';
import { BillableService } from '../models/BillableService.js';
import { Exam } from '../models/Exam.js';
import { SurgicalAct } from '../models/SurgicalAct.js';
import { SurgicalCategory } from '../models/SurgicalCategory.js';
import { organizationCurrency } from './catalog.service.js';
import { ensureSurgicalSeed } from './surgery.service.js';
import { fromMinorUnits } from '../utils/money.js';
import { ApiError } from '../utils/ApiError.js';
import { dateOnly, utcDayBounds } from '../utils/dates.js';
import { paginated, readPagination } from '../utils/pagination.js';
import type { AuthContext } from '../types/express.js';
import { actorPersonnel, ownPatientId, requireOwned, requireVisiblePatient } from './access.service.js';
import { recordAudit } from './audit.service.js';
import { recordCharge, syncOriginStatus } from './charge.service.js';
import { notifyRoles } from './notification.service.js';
import { resolveClinicalDoctor } from './personnel.service.js';

function toExamDto(row: {
  id?: string;
  _id: { toString(): string };
  patientId: { toString(): string };
  patientName: string;
  doctorId: { toString(): string };
  doctorName: string;
  type: string;
  category: string;
  name: string;
  date: Date;
  status: string;
  results?: string | null;
  files?: string[];
  notes?: string | null;
  labStatus?: string | null;
  createdAt?: Date;
}, actor?: AuthContext) {
  const laboratory = row.type === 'laboratory';
  const official = !laboratory
    || (!row.labStatus && Boolean(row.results))
    || (Boolean(row.results) && row.labStatus !== 'ANNULE' && row.labStatus !== 'REJETE');
  const canSeeDraft = actor && ['HOSPITAL_ADMIN', 'LABORANTIN', 'DOCTOR', 'NURSE'].includes(actor.role);
  return {
    id: row.id ?? row._id.toString(),
    patientId: row.patientId.toString(),
    patientName: row.patientName,
    doctorId: row.doctorId.toString(),
    doctorName: row.doctorName,
    type: row.type,
    category: row.category,
    name: row.name,
    date: dateOnly(row.date),
    status: row.status,
    labStatus: row.labStatus || undefined,
    official,
    results: official || canSeeDraft ? row.results || undefined : undefined,
    files: row.files ?? [],
    notes: row.notes || undefined,
    createdAt: row.createdAt,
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

export async function listExams(
  actor: AuthContext,
  organizationId: string,
  query: { page?: number; limit?: number; type?: string; status?: string; patientId?: string; doctorId?: string }
) {
  const { page, limit, skip } = readPagination(query);
  const scope = await scopeFilter(actor, organizationId);
  if (!scope) {
    return paginated([], 0, page, limit);
  }
  const filter: Record<string, unknown> = { organizationId, ...scope };
  if (query.type) filter.type = query.type;
  if (query.status) filter.status = query.status;
  if (actor.role !== ROLES.PATIENT && query.patientId) filter.patientId = query.patientId;
  if (actor.role !== ROLES.DOCTOR && query.doctorId) filter.doctorId = query.doctorId;
  const [rows, total] = await Promise.all([
    Exam.find(filter).sort({ date: -1 }).skip(skip).limit(limit),
    Exam.countDocuments(filter),
  ]);
  return paginated(rows.map((row) => toExamDto(row, actor)), total, page, limit);
}

export async function getExam(actor: AuthContext, organizationId: string, id: string, ip?: string) {
  const row = await requireOwned(Exam, id, organizationId, actor, 'exam', ip);
  await assertReadable(actor, organizationId, row, ip);
  return toExamDto(row, actor);
}

export async function createExam(
  actor: AuthContext,
  organizationId: string,
  input: {
    patientId: string;
    doctorId: string;
    type: 'laboratory' | 'imaging' | 'biopsy' | 'other';
    category: string;
    name: string;
    date: Date;
    notes?: string;
    results?: string;
    status?: 'pending' | 'in_progress' | 'completed' | 'cancelled';
    billableServiceId?: string;
  },
  ip?: string
) {
  const patient = await requireVisiblePatient(actor, organizationId, input.patientId, ip);
  const doctor = await resolveClinicalDoctor(actor, organizationId, input.doctorId, ip);
  const row = await Exam.create({
    organizationId,
    patientId: patient._id,
    patientName: `${patient.firstName} ${patient.lastName}`,
    doctorId: doctor._id,
    doctorName: `Dr. ${doctor.firstName} ${doctor.lastName}`,
    type: input.type,
    category: input.category.trim(),
    name: input.name.trim(),
    date: utcDayBounds(input.date).start,
    notes: input.notes?.trim(),
    results: input.type === 'laboratory' ? undefined : input.results?.trim(),
    status: input.status ?? 'pending',
    labStatus: input.type === 'laboratory' ? 'EN_ATTENTE_PAIEMENT' : undefined,
  });
  if (input.type === 'laboratory') {
    await notifyRoles({
      organizationId,
      roles: [ROLES.RECEPTIONIST, ROLES.HOSPITAL_ADMIN, ROLES.ACCOUNTANT],
      type: 'billing',
      relatedId: row.id,
      title: 'Examen à encaisser',
      message: `${row.name} pour ${row.patientName} attend le paiement avant le laboratoire.`,
    });
  }
  if (input.billableServiceId) {
    try {
      await recordCharge(actor, organizationId, {
        patientId: patient.id,
        originModule: 'exam',
        originId: row.id,
        catalogKind: 'service',
        catalogItemId: input.billableServiceId,
        quantity: 1,
        prescriberName: `Dr. ${doctor.firstName} ${doctor.lastName}`,
      }, ip);
      const initial = row.status === 'completed' ? 'performed' : row.status === 'in_progress' ? 'pending' : row.status === 'cancelled' ? 'cancelled' : 'recommended';
      if (initial !== 'recommended') {
        await syncOriginStatus(actor, organizationId, 'exam', row.id, initial, 'Statut initial de l\'examen', ip);
      }
    } catch (error) {
      await row.deleteOne();
      throw error;
    }
  }
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'EXAM_CREATED',
    resourceType: 'exam',
    resourceId: row.id,
    success: true,
    ip,
  });
  return toExamDto(row, actor);
}

export async function updateExam(
  actor: AuthContext,
  organizationId: string,
  id: string,
  input: Partial<{
    patientId: string;
    doctorId: string;
    type: 'laboratory' | 'imaging' | 'biopsy' | 'other';
    category: string;
    name: string;
    date: Date;
    notes: string;
    results: string;
    files: string[];
    status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
  }>,
  ip?: string
) {
  const row = await requireOwned(Exam, id, organizationId, actor, 'exam', ip);
  await assertReadable(actor, organizationId, row, ip);
  if (input.patientId) {
    const patient = await requireVisiblePatient(actor, organizationId, input.patientId, ip);
    row.patientId = patient._id;
    row.patientName = `${patient.firstName} ${patient.lastName}`;
  }
  if (input.doctorId || actor.role === ROLES.DOCTOR) {
    const doctor = await resolveClinicalDoctor(actor, organizationId, input.doctorId ?? row.doctorId.toString(), ip);
    row.doctorId = doctor._id;
    row.doctorName = `Dr. ${doctor.firstName} ${doctor.lastName}`;
  }
  if (input.type) row.type = input.type;
  if (input.category !== undefined) row.category = input.category.trim();
  if (input.name !== undefined) row.name = input.name.trim();
  if (input.date) row.date = utcDayBounds(input.date).start;
  if (row.type === 'laboratory' && (input.results !== undefined || input.status === 'completed')) {
    throw new ApiError(409, 'Les résultats de laboratoire sont saisis par le laborantin et validés par l\'administration', 'LAB_VALIDATION_REQUIRED');
  }
  if (input.notes !== undefined) row.notes = input.notes.trim();
  if (input.results !== undefined) row.results = input.results.trim();
  if (input.files) row.files = input.files;
  if (input.status) row.status = input.status;
  if (row.type === 'laboratory' && input.status === 'cancelled') row.labStatus = 'ANNULE';
  if (row.type === 'laboratory' && input.status === 'in_progress' && (!row.labStatus || row.labStatus === 'EN_ATTENTE')) {
    row.labStatus = 'EN_COURS';
  }
  await row.save();
  if (input.status) {
    const realization = input.status === 'completed'
      ? 'performed'
      : input.status === 'in_progress'
        ? 'pending'
        : input.status === 'cancelled'
          ? 'cancelled'
          : 'recommended';
    await syncOriginStatus(actor, organizationId, 'exam', row.id, realization, 'Statut de l\'examen mis à jour', ip);
  }
  return toExamDto(row, actor);
}

export async function updateExamStatus(
  actor: AuthContext,
  organizationId: string,
  id: string,
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled',
  ip?: string
) {
  return updateExam(actor, organizationId, id, { status }, ip);
}

export async function addExamResults(
  actor: AuthContext,
  organizationId: string,
  id: string,
  results: string,
  files: string[] | undefined,
  ip?: string
) {
  return updateExam(actor, organizationId, id, { results, files, status: 'completed' }, ip);
}

export async function deleteExam(actor: AuthContext, organizationId: string, id: string, ip?: string) {
  const row = await requireOwned(Exam, id, organizationId, actor, 'exam', ip);
  await assertReadable(actor, organizationId, row, ip);
  await syncOriginStatus(actor, organizationId, 'exam', row.id, 'cancelled', 'Examen supprimé', ip);
  await row.deleteOne();
}

export async function examsByPatient(actor: AuthContext, organizationId: string, patientId: string, ip?: string) {
  await requireVisiblePatient(actor, organizationId, patientId, ip);
  const result = await listExams(actor, organizationId, { patientId, page: 1, limit: 100 });
  return result.data;
}

const labCategoryNames = new Set([
  'Hématologie',
  'Parasitologie',
  'Urine complète',
  'LCR et liquides de ponction',
  'Biochimie',
  'Ionogramme',
  'Sérologie',
  'Immunohématologie',
  'Hormonologie',
  'Bactériologie',
  'Histopathologie',
]);

function catalogType(billingCategory: string | undefined, categoryName: string) {
  if (billingCategory === 'IMAGERIE') return 'imaging' as const;
  if (billingCategory === 'LABORATOIRE' || labCategoryNames.has(categoryName)) return 'laboratory' as const;
  return null;
}

export async function listExamCatalog(actor: AuthContext, organizationId: string) {
  await ensureSurgicalSeed(actor, organizationId);
  const currency = await organizationCurrency(organizationId);
  const [acts, categories, services] = await Promise.all([
    SurgicalAct.find({ organizationId, active: true }).sort({ name: 1 }),
    SurgicalCategory.find({ organizationId }),
    BillableService.find({ organizationId, active: true, category: { $in: ['LABORATOIRE', 'IMAGERIE'] } }).sort({ name: 1 }),
  ]);
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  const items = [
    ...acts.flatMap((act) => {
      const categoryName = categoryNames.get(String(act.categoryId)) || '';
      const type = catalogType(act.billingCategory, categoryName);
      if (!type) return [];
      return [{
        id: act.id,
        kind: 'surgery' as const,
        name: act.name,
        description: act.description || '',
        categoryName,
        type,
        unitPrice: act.priceMinor == null ? null : fromMinorUnits(act.priceMinor),
        currency: act.currency || null,
        createdAt: act.createdAt,
      }];
    }),
    ...services.map((service) => ({
      id: service.id,
      kind: 'service' as const,
      name: service.name,
      description: service.description || '',
      categoryName: service.category === 'IMAGERIE' ? 'Imagerie' : 'Laboratoire',
      type: service.category === 'IMAGERIE' ? 'imaging' as const : 'laboratory' as const,
      unitPrice: service.unitPrice,
      currency: service.currency,
      createdAt: service.createdAt,
    })),
  ].sort((left, right) => left.name.localeCompare(right.name, 'fr'));
  return { currency, items };
}

export async function pendingExams(actor: AuthContext, organizationId: string) {
  const result = await listExams(actor, organizationId, { status: 'pending', page: 1, limit: 100 });
  return result.data;
}
