import { ROLES } from '../config/permissions.js';
import { User } from '../models/User.js';
import { Consultation } from '../models/Consultation.js';
import { ReceptionEntry } from '../models/ReceptionEntry.js';
import { ApiError } from '../utils/ApiError.js';
import { dateOnly, utcDayBounds } from '../utils/dates.js';
import { paginated, readPagination } from '../utils/pagination.js';
import type { AuthContext } from '../types/express.js';
import { actorPersonnel, requireOwned, requireVisiblePatient } from './access.service.js';
import { recordAudit } from './audit.service.js';
import { resolveClinicalDoctor } from './personnel.service.js';
import { notifyUser } from './notification.service.js';

function toReceptionDto(row: {
  id?: string;
  _id: { toString(): string };
  patientId: { toString(): string };
  doctorId?: { toString(): string } | null;
  patientName: string;
  source?: string;
  arrivalTime: string;
  reason: string;
  consultationType?: string | null;
  scheduledDate?: Date | null;
  scheduledTime?: string | null;
  duration?: number | null;
  serviceName?: string | null;
  priority: string;
  status: string;
  assignedDoctor?: string | null;
  notes?: string | null;
  createdAt?: Date;
}) {
  return {
    id: row.id ?? row._id.toString(),
    patientId: row.patientId.toString(),
    doctorId: row.doctorId?.toString(),
    patientName: row.patientName,
    source: row.source || 'arrival',
    arrivalTime: row.arrivalTime,
    reason: row.reason,
    consultationType: row.consultationType || undefined,
    scheduledDate: dateOnly(row.scheduledDate) || undefined,
    scheduledTime: row.scheduledTime || undefined,
    duration: row.duration ?? undefined,
    serviceName: row.serviceName || undefined,
    priority: row.priority,
    status: row.status,
    assignedDoctor: row.assignedDoctor || undefined,
    notes: row.notes || undefined,
    createdAt: row.createdAt,
    consultationStatus: undefined as string | undefined,
  };
}

async function attachConsultationStatus<T extends { id: string }>(organizationId: string, rows: T[]) {
  if (rows.length === 0) return rows;
  const consultations = await Consultation.find({
    organizationId,
    receptionEntryId: { $in: rows.map((row) => row.id) },
  }).select('receptionEntryId status');
  const statusByReception = new Map(
    consultations
      .filter((row) => row.receptionEntryId)
      .map((row) => [row.receptionEntryId!.toString(), row.status]),
  );
  return rows.map((row) => ({
    ...row,
    consultationStatus: statusByReception.get(row.id),
  }));
}

function nowTime() {
  return new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export async function listReception(organizationId: string, query: { page?: number; limit?: number }) {
  const { page, limit, skip } = readPagination(query);
  const filter = { organizationId };
  const [rows, total] = await Promise.all([
    ReceptionEntry.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    ReceptionEntry.countDocuments(filter),
  ]);
  return paginated(await attachConsultationStatus(organizationId, rows.map((row) => toReceptionDto(row))), total, page, limit);
}

export async function getReception(actor: AuthContext, organizationId: string, id: string, ip?: string) {
  const row = await requireOwned(ReceptionEntry, id, organizationId, actor, 'reception', ip);
  return toReceptionDto(row);
}

export async function createReception(
  actor: AuthContext,
  organizationId: string,
  input: { patientId: string; reason: string; priority?: 'low' | 'medium' | 'high' | 'urgent'; notes?: string },
  ip?: string
) {
  const patient = await requireVisiblePatient(actor, organizationId, input.patientId, ip);
  const row = await ReceptionEntry.create({
    organizationId,
    patientId: patient._id,
    patientName: `${patient.firstName} ${patient.lastName}`,
    arrivalTime: nowTime(),
    reason: input.reason.trim(),
    priority: input.priority ?? 'medium',
    status: 'waiting',
    notes: input.notes?.trim(),
  });
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'RECEPTION_CREATED',
    resourceType: 'reception',
    resourceId: row.id,
    success: true,
    ip,
  });
  return toReceptionDto(row);
}

export async function createConsultationRequest(
  actor: AuthContext,
  organizationId: string,
  input: {
    patientId: string;
    doctorId: string;
    consultationType: string;
    date: Date;
    time: string;
    duration: number;
    priority?: 'low' | 'medium' | 'high' | 'urgent';
    notes?: string;
  },
  ip?: string
) {
  const patient = await requireVisiblePatient(actor, organizationId, input.patientId, ip);
  const doctor = await resolveClinicalDoctor(actor, organizationId, input.doctorId, ip);
  const doctorAccount = doctor.userId
    ? await User.findOne({
      _id: doctor.userId,
      organizationId,
      role: ROLES.DOCTOR,
      isActive: true,
    }).select('_id')
    : null;
  if (!doctorAccount) {
    throw new ApiError(400, 'Le médecin sélectionné ne dispose pas d’un compte actif.', 'DOCTOR_UNAVAILABLE');
  }

  const row = await ReceptionEntry.create({
    organizationId,
    patientId: patient._id,
    patientName: `${patient.firstName} ${patient.lastName}`,
    source: 'consultation_request',
    arrivalTime: nowTime(),
    reason: input.consultationType,
    consultationType: input.consultationType,
    scheduledDate: utcDayBounds(input.date).start,
    scheduledTime: input.time,
    duration: input.duration,
    serviceName: doctor.department,
    priority: input.priority ?? 'medium',
    status: 'to_process',
    assignedDoctor: `Dr. ${doctor.firstName} ${doctor.lastName}`,
    doctorId: doctor._id,
    notes: input.notes?.trim(),
  });
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'RECEPTION_CONSULTATION_REQUEST_CREATED',
    resourceType: 'reception',
    resourceId: row.id,
    success: true,
    ip,
    metadata: { patientId: patient.id, doctorId: doctor.id },
  });
  await notifyUser({
    organizationId,
    userId: doctorAccount.id,
    title: 'Nouvelle demande de consultation',
    message: `${patient.firstName} ${patient.lastName} · ${input.consultationType} · ${dateOnly(input.date)} à ${input.time}`,
    type: 'appointment',
    relatedId: row.id,
  });
  return toReceptionDto(row);
}

export async function updateReception(
  actor: AuthContext,
  organizationId: string,
  id: string,
  input: Partial<{ reason: string; priority: 'low' | 'medium' | 'high' | 'urgent'; notes: string; status: 'to_process' | 'waiting' | 'in_consultation' | 'completed' | 'cancelled'; assignedDoctor: string }>,
  ip?: string
) {
  const row = await requireOwned(ReceptionEntry, id, organizationId, actor, 'reception', ip);
  if (
    row.source === 'consultation_request'
    && actor.role !== ROLES.HOSPITAL_ADMIN
    && (input.status === 'in_consultation' || input.status === 'completed')
  ) {
    throw new ApiError(403, 'Seul le circuit médical peut faire avancer cette demande vers une consultation.', 'CLINICAL_ACTION_REQUIRED');
  }
  if (actor.role === ROLES.RECEPTIONIST && input.status === 'completed') {
    throw new ApiError(403, 'Seul le médecin peut terminer une consultation.', 'CLINICAL_ACTION_REQUIRED');
  }
  if (input.reason !== undefined) row.reason = input.reason.trim();
  if (input.priority) row.priority = input.priority;
  if (input.notes !== undefined) row.notes = input.notes.trim();
  if (input.status) row.status = input.status;
  if (input.assignedDoctor !== undefined) row.assignedDoctor = input.assignedDoctor.trim();
  await row.save();
  return toReceptionDto(row);
}

export async function updateReceptionStatus(
  actor: AuthContext,
  organizationId: string,
  id: string,
  status: 'to_process' | 'waiting' | 'in_consultation' | 'completed' | 'cancelled',
  assignedDoctor: string | undefined,
  ip?: string
) {
  return updateReception(actor, organizationId, id, { status, assignedDoctor }, ip);
}

export async function assignReceptionDoctor(
  actor: AuthContext,
  organizationId: string,
  id: string,
  doctorId: string,
  ip?: string
) {
  const row = await requireOwned(ReceptionEntry, id, organizationId, actor, 'reception', ip);
  const doctor = await resolveClinicalDoctor(actor, organizationId, doctorId, ip);
  if (row.source === 'consultation_request') {
    if (actor.role === ROLES.DOCTOR && row.doctorId && String(row.doctorId) !== String(doctor._id)) {
      throw new ApiError(403, 'Vous ne pouvez pas réorienter une demande attribuée à un autre médecin.', 'RECEPTION_REQUEST_FORBIDDEN');
    }
    const account = doctor.userId
      ? await User.findOne({
        _id: doctor.userId,
        organizationId,
        role: ROLES.DOCTOR,
        isActive: true,
      }).select('_id')
      : null;
    if (!account) {
      throw new ApiError(400, 'Le médecin sélectionné ne dispose pas d’un compte actif.', 'DOCTOR_UNAVAILABLE');
    }
    const changedDoctor = !row.doctorId || String(row.doctorId) !== String(doctor._id);
    row.doctorId = doctor._id;
    row.assignedDoctor = `Dr. ${doctor.firstName} ${doctor.lastName}`;
    await row.save();
    if (changedDoctor) {
      await notifyUser({
        organizationId,
        userId: account.id,
        title: 'Demande de consultation réorientée',
        message: `${row.patientName} · ${row.consultationType || row.reason}`,
        type: 'appointment',
        relatedId: row.id,
      });
    }
    return toReceptionDto(row);
  }
  row.doctorId = doctor._id;
  row.assignedDoctor = `Dr. ${doctor.firstName} ${doctor.lastName}`;
  row.status = 'in_consultation';
  await row.save();
  return toReceptionDto(row);
}

export async function cancelReception(actor: AuthContext, organizationId: string, id: string, ip?: string) {
  const row = await requireOwned(ReceptionEntry, id, organizationId, actor, 'reception', ip);
  row.status = 'cancelled';
  await row.save();
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'RECEPTION_CANCELLED',
    resourceType: 'reception',
    resourceId: id,
    success: true,
    ip,
  });
}

export async function waitingReception(actor: AuthContext, organizationId: string) {
  let filter: Record<string, unknown> = {
    organizationId,
    status: { $in: ['waiting', 'to_process'] },
  };
  if (actor.role === ROLES.DOCTOR) {
    const doctor = await actorPersonnel(actor);
    if (!doctor || doctor.role !== 'doctor' || doctor.status !== 'active') return [];
    filter = {
      organizationId,
      $or: [
        { status: 'waiting', source: { $ne: 'consultation_request' } },
        {
          source: 'consultation_request',
          doctorId: doctor._id,
          status: { $in: ['waiting', 'to_process'] },
        },
      ],
    };
  }
  const rows = await ReceptionEntry.find(filter).sort({ createdAt: 1 });
  return rows.map((row) => toReceptionDto(row));
}

export async function assertReceptionCanBeClaimed(
  organizationId: string,
  receptionId: string,
  patientId: string,
  doctorId: string
) {
  const row = await ReceptionEntry.findOne({
    _id: receptionId,
    organizationId,
    patientId,
    status: { $in: ['waiting', 'to_process'] },
  });
  if (!row || (row.doctorId && String(row.doctorId) !== doctorId)) {
    throw new ApiError(409, 'Cette demande n’est plus disponible pour ce médecin.', 'RECEPTION_REQUEST_UNAVAILABLE');
  }
}

export async function claimWaitingReception(
  organizationId: string,
  patientId: string,
  doctor: { _id: unknown; firstName: string; lastName: string },
  receptionId?: string
) {
  const row = receptionId
    ? await ReceptionEntry.findOne({
      _id: receptionId,
      organizationId,
      patientId,
      status: { $in: ['waiting', 'to_process'] },
    })
    : await ReceptionEntry.findOne({
      organizationId,
      patientId,
      source: { $ne: 'consultation_request' },
      status: 'waiting',
    }).sort({ createdAt: 1 });
  if (!row) {
    if (receptionId) {
      throw new ApiError(409, 'Cette demande a déjà été prise en charge.', 'RECEPTION_REQUEST_UNAVAILABLE');
    }
    return null;
  }
  if (row.doctorId && String(row.doctorId) !== String(doctor._id)) {
    throw new ApiError(409, 'Cette demande est attribuée à un autre médecin.', 'RECEPTION_REQUEST_UNAVAILABLE');
  }
  row.set('doctorId', doctor._id);
  row.assignedDoctor = `Dr. ${doctor.firstName} ${doctor.lastName}`;
  row.status = 'in_consultation';
  await row.save();
  return toReceptionDto(row);
}

export async function completeOpenReception(organizationId: string, patientId: string, receptionId?: string) {
  const row = await ReceptionEntry.findOne({
    organizationId,
    patientId,
    status: { $in: ['waiting', 'to_process', 'in_consultation'] },
    ...(receptionId ? { _id: receptionId } : { source: { $ne: 'consultation_request' } }),
  }).sort({ createdAt: -1 });
  if (!row) return null;
  row.status = 'completed';
  await row.save();
  return toReceptionDto(row);
}

export async function todayReceptionStats(organizationId: string) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const rows = await ReceptionEntry.find({ organizationId, createdAt: { $gte: start } });
  return {
    waiting: rows.filter((row) => row.status === 'waiting' || row.status === 'to_process').length,
    inConsultation: rows.filter((row) => row.status === 'in_consultation').length,
    completed: rows.filter((row) => row.status === 'completed').length,
    cancelled: rows.filter((row) => row.status === 'cancelled').length,
  };
}
