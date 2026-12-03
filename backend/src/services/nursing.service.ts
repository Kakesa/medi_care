import mongoose, { type FilterQuery } from 'mongoose';
import { ROLES } from '../config/permissions.js';
import { Bed } from '../models/Bed.js';
import { BedStay } from '../models/BedStay.js';
import { Consultation } from '../models/Consultation.js';
import { Exam } from '../models/Exam.js';
import { MedicationAdministration } from '../models/MedicationAdministration.js';
import { Organization } from '../models/Organization.js';
import { NursingCare } from '../models/NursingCare.js';
import { NursingObservation } from '../models/NursingObservation.js';
import { NursingSettings } from '../models/NursingSettings.js';
import { Patient } from '../models/Patient.js';
import { Prescription } from '../models/Prescription.js';
import { User } from '../models/User.js';
import { VitalSigns } from '../models/VitalSigns.js';
import { ApiError } from '../utils/ApiError.js';
import { paginated, readPagination } from '../utils/pagination.js';
import { escapeRegex } from '../utils/regex.js';
import type { AuthContext } from '../types/express.js';
import { linkedPatientIds, requireVisiblePatient } from './access.service.js';
import { recordAudit } from './audit.service.js';

type VitalThresholds = {
  systolicMin: number; systolicMax: number;
  diastolicMin: number; diastolicMax: number;
  temperatureMin: number; temperatureMax: number;
  heartRateMin: number; heartRateMax: number;
  respiratoryRateMin: number; respiratoryRateMax: number;
  oxygenSaturationMin: number;
  glucoseMin: number; glucoseMax: number;
};

const defaultThresholds: VitalThresholds = {
  systolicMin: 90, systolicMax: 180, diastolicMin: 60, diastolicMax: 120,
  temperatureMin: 35, temperatureMax: 38, heartRateMin: 50, heartRateMax: 120,
  respiratoryRateMin: 10, respiratoryRateMax: 24, oxygenSaturationMin: 92,
  glucoseMin: 70, glucoseMax: 180,
};

const medicationLateWindowMs = 60 * 60 * 1000;
const medicationEarlyWindowMs = 2 * 60 * 60 * 1000;
const medicationTimeZone = 'Africa/Kinshasa';
const defaultWindowStart = '06:00';
const defaultWindowEnd = '18:00';
const defaultFirstDose: Record<number, string> = { 1: '06:00', 2: '08:00', 3: '08:00', 4: '06:00' };
const clockPattern = /^([01]\d|2[0-3]):[0-5]\d$/;

type VitalValues = {
  systolic?: number; diastolic?: number; temperature?: number; heartRate?: number;
  respiratoryRate?: number; oxygenSaturation?: number; weight?: number; height?: number; glucose?: number;
};

function alertsFor(values: {
  systolic?: number | null; diastolic?: number | null; temperature?: number | null; heartRate?: number | null;
  respiratoryRate?: number | null; oxygenSaturation?: number | null; glucose?: number | null;
}, thresholds: VitalThresholds) {
  const alerts: string[] = [];
  if (values.systolic != null && (values.systolic < thresholds.systolicMin || values.systolic > thresholds.systolicMax)) alerts.push('Tension systolique hors seuil');
  if (values.diastolic != null && (values.diastolic < thresholds.diastolicMin || values.diastolic > thresholds.diastolicMax)) alerts.push('Tension diastolique hors seuil');
  if (values.temperature != null && (values.temperature < thresholds.temperatureMin || values.temperature > thresholds.temperatureMax)) alerts.push('Température hors seuil');
  if (values.heartRate != null && (values.heartRate < thresholds.heartRateMin || values.heartRate > thresholds.heartRateMax)) alerts.push('Fréquence cardiaque hors seuil');
  if (values.respiratoryRate != null && (values.respiratoryRate < thresholds.respiratoryRateMin || values.respiratoryRate > thresholds.respiratoryRateMax)) alerts.push('Fréquence respiratoire hors seuil');
  if (values.oxygenSaturation != null && values.oxygenSaturation < thresholds.oxygenSaturationMin) alerts.push('Saturation en oxygène sous le seuil');
  if (values.glucose != null && (values.glucose < thresholds.glucoseMin || values.glucose > thresholds.glucoseMax)) alerts.push('Glycémie hors seuil');
  return alerts;
}

function idOf(value: { toString(): string } | null | undefined) {
  return value?.toString();
}

function remainingTreatmentDays(start: string, end: string, today: string) {
  const startMs = Date.parse(`${start}T00:00:00.000Z`);
  const endMs = Date.parse(`${end}T00:00:00.000Z`);
  const todayMs = Date.parse(`${today}T00:00:00.000Z`);
  const totalDays = Math.floor((endMs - startMs) / 86_400_000) + 1;
  return totalDays - (Math.floor((todayMs - startMs) / 86_400_000) + 1);
}

function stayDurationDays(admissionDate: Date, endDate: Date) {
  const admissionDay = Date.UTC(admissionDate.getUTCFullYear(), admissionDate.getUTCMonth(), admissionDate.getUTCDate());
  const endDay = Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), endDate.getUTCDate());
  return Math.max(0, Math.round((endDay - admissionDay) / 86_400_000));
}

function scheduledInstant(date: string, time: string) {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const localAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: medicationTimeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(localAsUtc));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const representedAsUtc = Date.UTC(
    Number(values.year), Number(values.month) - 1, Number(values.day), Number(values.hour), Number(values.minute)
  );
  return new Date(localAsUtc - (representedAsUtc - localAsUtc));
}

function localDayBounds(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  const nextDate = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
  return { start: scheduledInstant(date, '00:00'), end: scheduledInstant(nextDate, '00:00') };
}

function treatmentStatusAt(item: {
  treatmentStatusHistory?: Array<{ status: 'active' | 'suspended' | 'completed' | 'interrupted'; changedAt: Date }>;
}, scheduledAt: Date) {
  const changes = item.treatmentStatusHistory ?? [];
  const latest = changes.filter((change) => change.changedAt <= scheduledAt).at(-1);
  return latest?.status ?? 'active';
}

function minutesOf(clock: string) {
  const [hour, minute] = clock.split(':').map(Number);
  return hour * 60 + minute;
}

function clockOf(totalMinutes: number) {
  const hour = Math.floor(totalMinutes / 60);
  const minute = totalMinutes % 60;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function intervalMinutes(timesPerDay: number, windowMinutes: number) {
  if (timesPerDay <= 1) return 0;
  if (windowMinutes === 12 * 60) {
    const daytime: Record<number, number> = { 2: 8 * 60, 3: 4 * 60, 4: 4 * 60 };
    return daytime[timesPerDay] ?? Math.round(windowMinutes / timesPerDay);
  }
  return Math.round(windowMinutes / timesPerDay);
}

export function computeAdministrationTimes(input: {
  timesPerDay: number;
  firstDoseTime: string;
  windowStart?: string;
  windowEnd?: string;
}) {
  const windowStart = input.windowStart || defaultWindowStart;
  const windowEnd = input.windowEnd || defaultWindowEnd;
  if (!clockPattern.test(input.firstDoseTime) || !clockPattern.test(windowStart) || !clockPattern.test(windowEnd)) {
    throw new ApiError(400, 'Indiquez des heures au format HH:mm', 'SCHEDULE_CLOCK_INVALID');
  }
  const windowMinutes = minutesOf(windowEnd) - minutesOf(windowStart);
  if (windowMinutes <= 0) throw new ApiError(400, 'La fin de la plage doit suivre son début', 'SCHEDULE_WINDOW_INVALID');
  const first = minutesOf(input.firstDoseTime);
  if (input.timesPerDay <= 1) return [clockOf(first)];
  const interval = intervalMinutes(input.timesPerDay, windowMinutes);
  if (interval <= 0) throw new ApiError(400, 'L’intervalle calculé est trop court', 'SCHEDULE_INTERVAL_INVALID');
  const times: string[] = [];
  for (let index = 0; index < input.timesPerDay; index += 1) {
    const total = first + index * interval;
    if (total >= 24 * 60) {
      throw new ApiError(400, 'Les prises calculées dépassent minuit. Avancez la première prise ou saisissez les heures du médecin.', 'SCHEDULE_OUT_OF_DAY');
    }
    times.push(clockOf(total));
  }
  if (new Set(times).size !== times.length) {
    throw new ApiError(400, 'Deux prises tombent à la même heure. Élargissez la plage ou réduisez la fréquence.', 'SCHEDULE_DUPLICATE_TIME');
  }
  return times;
}

function resolveAdministrationTimes(input: {
  timesPerDay: number;
  scheduleMode?: 'automatic' | 'custom';
  firstDoseTime?: string;
  administrationTimes?: string[];
  windowStart?: string;
  windowEnd?: string;
}) {
  if (input.scheduleMode === 'custom') {
    const times = input.administrationTimes ?? [];
    if (times.length !== input.timesPerDay) throw new ApiError(400, 'Indiquez une heure pour chaque prise prescrite.', 'SCHEDULE_TIMES_REQUIRED');
    if (times.some((time) => !clockPattern.test(time))) throw new ApiError(400, 'Indiquez des heures au format HH:mm', 'SCHEDULE_CLOCK_INVALID');
    if (new Set(times).size !== times.length) throw new ApiError(400, 'Les heures prescrites doivent être différentes.', 'SCHEDULE_DUPLICATE_TIME');
    return [...times].sort();
  }
  return computeAdministrationTimes({
    timesPerDay: input.timesPerDay,
    firstDoseTime: input.firstDoseTime || defaultFirstDose[input.timesPerDay] || defaultWindowStart,
    windowStart: input.windowStart,
    windowEnd: input.windowEnd,
  });
}

function facilityToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: medicationTimeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

function mapAdministration(row: InstanceType<typeof MedicationAdministration>, now = new Date()) {
  const overdue = row.status === 'pending' && now.getTime() > row.scheduledAt.getTime();
  return {
    id: row.id,
    patientId: row.patientId.toString(),
    prescriptionId: row.prescriptionId.toString(),
    prescriptionItemId: row.prescriptionItemId.toString(),
    medication: row.medication,
    prescribedDose: row.prescribedDose,
    administrationRoute: row.administrationRoute,
    posology: row.posology,
    instructions: row.instructions,
    scheduledAt: row.scheduledAt,
    administeredAt: row.administeredAt,
    administeredBy: idOf(row.administeredBy),
    status: row.status,
    overdue,
    observations: row.observations,
    notDoneReason: row.notDoneReason,
    history: row.history ?? [],
  };
}

function mapCare(row: InstanceType<typeof NursingCare>) {
  return {
    id: row.id,
    patientId: idOf(row.patientId),
    nurseId: idOf(row.nurseId),
    type: row.type,
    description: row.description,
    prescriptionId: idOf(row.prescriptionId),
    prescriptionItemId: idOf(row.prescriptionItemId),
    medication: row.medication,
    prescribedDose: row.prescribedDose,
    administrationRoute: row.administrationRoute,
    scheduledAt: row.scheduledAt,
    performedAt: row.performedAt,
    status: row.status,
    observations: row.observations,
    notDoneReason: row.notDoneReason,
    history: row.history ?? [],
    createdAt: row.createdAt,
  };
}

async function namesById(organizationId: string, ids: Array<string | undefined>) {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!unique.length) return new Map<string, string>();
  const users = await User.find({ _id: { $in: unique }, organizationId }).select('firstName lastName');
  return new Map(users.map((user) => [user.id, `${user.firstName} ${user.lastName}`.trim()]));
}

function mapVitals(row: InstanceType<typeof VitalSigns>, thresholds: VitalThresholds) {
  return {
    id: row.id,
    patientId: idOf(row.patientId),
    recordedBy: idOf(row.recordedBy),
    measuredAt: row.measuredAt,
    systolic: row.systolic,
    diastolic: row.diastolic,
    temperature: row.temperature,
    heartRate: row.heartRate,
    respiratoryRate: row.respiratoryRate,
    oxygenSaturation: row.oxygenSaturation,
    weight: row.weight,
    height: row.height,
    glucose: row.glucose,
    observation: row.observation,
    alerts: alertsFor(row, thresholds),
    createdAt: row.createdAt,
  };
}

async function thresholdsFor(organizationId: string): Promise<VitalThresholds> {
  const settings = await NursingSettings.findOne({ organizationId })
    .select(Object.keys(defaultThresholds).join(' '))
    .lean();
  return { ...defaultThresholds, ...(settings ?? {}) };
}

async function doctorPatientIds(actor: AuthContext, organizationId: string) {
  const [linked, assigned] = await Promise.all([
    linkedPatientIds(actor, organizationId),
    Patient.find({
      organizationId,
      archivedAt: null,
      $or: [{ primaryDoctorId: actor.id }, { careTeamIds: actor.id }],
    }).distinct('_id'),
  ]);
  return [...new Set([...linked, ...assigned].map((id) => id.toString()))];
}

async function patientFilter(actor: AuthContext, organizationId: string, search?: string): Promise<FilterQuery<unknown>> {
  const clauses: FilterQuery<unknown>[] = [
    { organizationId },
    { archivedAt: null },
    { status: { $in: ['hospitalized', 'outpatient'] } },
  ];
  if (actor.role === ROLES.DOCTOR) {
    clauses.push({ _id: { $in: await doctorPatientIds(actor, organizationId) } });
  }
  if (search?.trim()) {
    const safe = escapeRegex(search.trim());
    clauses.push({
      $or: [
        { firstName: new RegExp(safe, 'i') },
        { lastName: new RegExp(safe, 'i') },
        { room: new RegExp(safe, 'i') },
      ],
    });
  }
  return { $and: clauses };
}

async function patientDtos(patients: InstanceType<typeof Patient>[], organizationId: string, latest: Map<string, ReturnType<typeof mapVitals>>) {
  if (!patients.length) return [];
  const patientIds = patients.map((patient) => patient._id);
  const doctorIds = [...new Set(patients.map((patient) => patient.primaryDoctorId?.toString()).filter((id): id is string => Boolean(id)))];
  const [doctors, stays, nextCareRows] = await Promise.all([
    doctorIds.length ? User.find({ _id: { $in: doctorIds }, organizationId }).select('firstName lastName') : [],
    BedStay.find({ organizationId, patientId: { $in: patientIds }, status: 'active' }).sort({ admissionDate: -1 }).select('patientId wardName bedNumber'),
    NursingCare.find({ organizationId, patientId: { $in: patientIds }, status: { $in: ['pending', 'in_progress'] } })
      .sort({ scheduledAt: 1 }).select('patientId type description scheduledAt status'),
  ]);
  const doctorById = new Map(doctors.map((doctor) => [doctor.id, `${doctor.firstName} ${doctor.lastName}`]));
  const stayByPatient = new Map<string, (typeof stays)[number]>();
  for (const stay of stays) {
    const patientId = stay.patientId?.toString();
    if (patientId && !stayByPatient.has(patientId)) stayByPatient.set(patientId, stay);
  }
  const nextCareByPatient = new Map<string, (typeof nextCareRows)[number]>();
  for (const care of nextCareRows) if (!nextCareByPatient.has(care.patientId.toString())) nextCareByPatient.set(care.patientId.toString(), care);
  return patients.map((patient) => {
    const patientId = patient.id;
    const stay = stayByPatient.get(patientId);
    const nextCare = nextCareByPatient.get(patientId);
    const dateOfBirth = patient.dateOfBirth;
    const now = new Date();
    const age = dateOfBirth
      ? Math.max(0, now.getFullYear() - dateOfBirth.getFullYear() - (now < new Date(now.getFullYear(), dateOfBirth.getMonth(), dateOfBirth.getDate()) ? 1 : 0))
      : undefined;
    return {
      id: patientId,
      recordNumber: patientId,
      firstName: patient.firstName,
      lastName: patient.lastName,
      age,
      status: patient.status,
      room: stay?.bedNumber ?? patient.room,
      ward: stay?.wardName,
      doctor: patient.primaryDoctorId ? doctorById.get(patient.primaryDoctorId.toString()) : undefined,
      primaryDoctorId: idOf(patient.primaryDoctorId),
      lastVitals: latest.get(patientId) ?? (patient.temperature !== undefined || patient.tension || patient.saturation !== undefined
        ? { temperature: patient.temperature, tension: patient.tension, oxygenSaturation: patient.saturation }
        : undefined),
      nextCare: nextCare ? {
        id: nextCare.id, type: nextCare.type, description: nextCare.description,
        scheduledAt: nextCare.scheduledAt, status: nextCare.status,
      } : undefined,
    };
  });
}

async function latestVitalsForPatients(organizationId: string, patientIds: mongoose.Types.ObjectId[], thresholds: VitalThresholds) {
  const rows = await VitalSigns.find({ organizationId, patientId: { $in: patientIds } }).sort({ measuredAt: -1 });
  const latest = new Map<string, ReturnType<typeof mapVitals>>();
  for (const row of rows) {
    const key = row.patientId.toString();
    if (!latest.has(key)) latest.set(key, mapVitals(row, thresholds));
  }
  return latest;
}

export async function listNursingPatients(actor: AuthContext, organizationId: string, query: { page?: number; limit?: number; search?: string }) {
  const { page, limit, skip } = readPagination(query);
  const filter = await patientFilter(actor, organizationId, query.search);
  const [patients, total, thresholds] = await Promise.all([
    Patient.find(filter).sort({ status: 1, lastName: 1, firstName: 1 }).skip(skip).limit(limit),
    Patient.countDocuments(filter),
    thresholdsFor(organizationId),
  ]);
  const latest = await latestVitalsForPatients(organizationId, patients.map((patient) => patient._id), thresholds);
  const rows = await patientDtos(patients, organizationId, latest);
  return paginated(rows, total, page, limit);
}

export async function listActiveTreatments(actor: AuthContext, organizationId: string) {
  const today = facilityToday();
  const patients = await Patient.find(await patientFilter(actor, organizationId)).select('firstName lastName room');
  if (!patients.length) return { patients: [] };
  const ids = patients.map((patient) => patient._id);
  const [prescriptions, stays] = await Promise.all([
    Prescription.find({ organizationId, patientId: { $in: ids }, status: 'validated' }).select('patientId prescriberName consultationId items'),
    BedStay.find({ organizationId, patientId: { $in: ids }, status: 'active' }).select('patientId wardName bedNumber'),
  ]);
  const stayByPatient = new Map(stays.map((stay) => [stay.patientId.toString(), stay]));
  const patientById = new Map(patients.map((patient) => [patient._id.toString(), patient]));
  const grouped = new Map<string, {
    patientId: string;
    firstName: string;
    lastName: string;
    room: string;
    ward: string;
    treatments: Array<{
      prescriptionId: string;
      itemId: string;
      medication: string;
      dosage: string;
      posology: string;
      prescriberName: string;
      consultationId: string;
      treatmentStartDate: string;
      treatmentEndDate: string;
      remainingDays: number;
    }>;
  }>();
  for (const prescription of prescriptions) {
    const patientId = prescription.patientId.toString();
    const patient = patientById.get(patientId);
    if (!patient) continue;
    for (const item of prescription.items) {
      const status = item.treatmentStatus || 'active';
      if (status !== 'active' || !item.treatmentStartDate || !item.treatmentEndDate) continue;
      if (today < item.treatmentStartDate || today > item.treatmentEndDate) continue;
      const stay = stayByPatient.get(patientId);
      const row = grouped.get(patientId) ?? {
        patientId,
        firstName: patient.firstName,
        lastName: patient.lastName,
        room: stay?.bedNumber || patient.room || '',
        ward: stay?.wardName || '',
        treatments: [],
      };
      row.treatments.push({
        prescriptionId: prescription.id,
        itemId: item.id,
        medication: item.medication,
        dosage: item.dosage,
        posology: item.posology,
        prescriberName: prescription.prescriberName,
        consultationId: prescription.consultationId?.toString() || '',
        treatmentStartDate: item.treatmentStartDate,
        treatmentEndDate: item.treatmentEndDate,
        remainingDays: Math.max(0, remainingTreatmentDays(item.treatmentStartDate, item.treatmentEndDate, today)),
      });
      grouped.set(patientId, row);
    }
  }
  const lines = [...grouped.values()].flatMap((row) => row.treatments.map((line) => ({ ...line, patientId: row.patientId, patientName: `${row.lastName} ${row.firstName}`.trim() })));
  if (!lines.length) return { rows: [] };
  const patientIds = [...new Set(lines.map((line) => line.patientId))];
  const consultationIds = [...new Set(lines.map((line) => line.consultationId).filter((id): id is string => Boolean(id)))];
  const [linkedConsultations, patientConsultations, exams, administrations] = await Promise.all([
    consultationIds.length
      ? Consultation.find({ _id: { $in: consultationIds }, organizationId }).select('conclusion')
      : [],
    Consultation.find({ organizationId, patientId: { $in: patientIds }, conclusion: { $nin: [null, ''] } }).sort({ date: -1 }).select('patientId conclusion'),
    Exam.find({ organizationId, patientId: { $in: patientIds }, type: 'laboratory', results: { $nin: [null, ''] } }).sort({ date: -1 }).select('patientId name results'),
    MedicationAdministration.find({
      organizationId,
      prescriptionItemId: { $in: lines.map((line) => line.itemId) },
      status: { $in: ['administered_on_time', 'administered_late'] },
    }).sort({ administeredAt: -1 }).select('prescriptionItemId administeredAt administeredBy'),
  ]);
  const conclusionByConsultation = new Map(linkedConsultations.map((row) => [row.id, (row.conclusion || '').trim()]));
  const conclusionByPatient = new Map<string, string>();
  for (const row of patientConsultations) {
    const patientId = row.patientId.toString();
    if (!conclusionByPatient.has(patientId) && row.conclusion?.trim()) conclusionByPatient.set(patientId, row.conclusion.trim());
  }
  const analysisByPatient = new Map<string, string>();
  for (const exam of exams) {
    const patientId = exam.patientId.toString();
    if (analysisByPatient.has(patientId) || !exam.results?.trim()) continue;
    analysisByPatient.set(patientId, `${exam.name} : ${exam.results.trim()}`);
  }
  const careByItem = new Map<string, { at: Date; nurseId: string }>();
  for (const dose of administrations) {
    const itemId = dose.prescriptionItemId.toString();
    if (careByItem.has(itemId) || !dose.administeredAt || !dose.administeredBy) continue;
    careByItem.set(itemId, { at: dose.administeredAt, nurseId: dose.administeredBy.toString() });
  }
  const nurses = await User.find({ _id: { $in: [...new Set([...careByItem.values()].map((care) => care.nurseId))] }, organizationId }).select('firstName lastName');
  const nurseById = new Map(nurses.map((nurse) => [nurse.id, `${nurse.firstName} ${nurse.lastName}`.trim()]));
  const byPatient = new Map<string, {
    patientId: string;
    at: string;
    patientName: string;
    products: string[];
    conclusion: string;
    analysis: string;
    nurseName: string;
  }>();
  for (const line of lines) {
    const care = careByItem.get(line.itemId);
    const at = care?.at.toISOString() || line.treatmentStartDate;
    const nurseName = care ? nurseById.get(care.nurseId) || '' : '';
    const product = [line.medication, line.dosage].filter(Boolean).join(' · ');
    const current = byPatient.get(line.patientId);
    if (!current) {
      const linked = line.consultationId ? conclusionByConsultation.get(line.consultationId) : '';
      byPatient.set(line.patientId, {
        patientId: line.patientId,
        at,
        patientName: line.patientName,
        products: [product],
        conclusion: linked || conclusionByPatient.get(line.patientId) || '',
        analysis: analysisByPatient.get(line.patientId) || '',
        nurseName,
      });
      continue;
    }
    if (!current.products.includes(product)) current.products.push(product);
    if (at > current.at) current.at = at;
    if (nurseName && !current.nurseName.split(', ').includes(nurseName)) {
      current.nurseName = [current.nurseName, nurseName].filter(Boolean).join(', ');
    }
    if (!current.conclusion && line.consultationId) {
      current.conclusion = conclusionByConsultation.get(line.consultationId) || current.conclusion;
    }
  }
  const rows = [...byPatient.values()].sort((left, right) => right.at.localeCompare(left.at) || left.patientName.localeCompare(right.patientName, 'fr'));
  return { rows };
}

export async function getNursingDashboard(actor: AuthContext, organizationId: string) {
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const filter = await patientFilter(actor, organizationId);
  const patientIds = actor.role === ROLES.DOCTOR ? await doctorPatientIds(actor, organizationId) : undefined;
  const careScope = patientIds ? { organizationId, patientId: { $in: patientIds } } : { organizationId };
  const [patients, patientCount, scheduled, overdueCare, completedToday, thresholds, deliveredPrescriptions] = await Promise.all([
    Patient.find(filter).sort({ status: 1, lastName: 1 }).limit(100),
    Patient.countDocuments(filter),
    NursingCare.countDocuments({ ...careScope, status: { $in: ['pending', 'in_progress'] }, scheduledAt: { $gte: start, $lt: end } }),
    NursingCare.countDocuments({ ...careScope, status: { $in: ['pending', 'in_progress'] }, scheduledAt: { $lt: now } }),
    NursingCare.countDocuments({ ...careScope, status: 'completed', performedAt: { $gte: start, $lt: end } }),
    thresholdsFor(organizationId),
    Prescription.find({
      organizationId, status: 'validated', pharmacyStatus: 'delivered',
      ...(patientIds ? { patientId: { $in: patientIds } } : {}),
    }).select('_id'),
  ]);
  const completedPrescriptionIds = await NursingCare.distinct('prescriptionId', {
    ...careScope, status: 'completed', prescriptionId: { $in: deliveredPrescriptions.map((row) => row._id) },
  });
  const latest = await latestVitalsForPatients(organizationId, patients.map((patient) => patient._id), thresholds);
  const patientRows = await patientDtos(patients, organizationId, latest);
  const monitoringPatients = await NursingCare.distinct('patientId', {
    ...careScope, type: 'monitoring', status: { $in: ['pending', 'in_progress'] },
  });
  const attentionPatientIds = new Set([
    ...[...latest.entries()].filter(([, row]) => row.alerts.length > 0).map(([id]) => id),
    ...monitoringPatients.map((id) => id.toString()),
  ]);
  const attentionPatientCount = attentionPatientIds.size;
  const dueItems = await NursingCare.find({
    ...careScope, status: { $in: ['pending', 'in_progress'] }, scheduledAt: { $lt: end },
  }).sort({ scheduledAt: 1 }).limit(10);
  return {
    stats: {
      patientsUnderSurveillance: patientCount,
      careToPerform: scheduled,
      careCompletedToday: completedToday,
      overdueCare,
      prescriptionsWaiting: Math.max(0, deliveredPrescriptions.length - completedPrescriptionIds.length),
      patientsRequiringAttention: attentionPatientCount,
    },
    patients: patientRows,
    dueItems: dueItems.map(mapCare),
    alertDisclaimer: 'Les alertes signalent un dépassement des seuils configurés et ne constituent pas un diagnostic.',
  };
}

export async function listNursingCare(actor: AuthContext, organizationId: string, query: { page?: number; limit?: number; patientId?: string; status?: string; date?: Date }) {
  const { page, limit, skip } = readPagination(query);
  const filter: Record<string, unknown> = { organizationId };
  if (query.patientId) {
    await requireVisiblePatient(actor, organizationId, query.patientId);
    filter.patientId = query.patientId;
  } else if (actor.role === ROLES.DOCTOR) {
    filter.patientId = { $in: await doctorPatientIds(actor, organizationId) };
  }
  if (query.status) filter.status = query.status;
  if (query.date) {
    const start = new Date(query.date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    filter.scheduledAt = { $gte: start, $lt: end };
  }
  const [rows, total] = await Promise.all([
    NursingCare.find(filter).sort({ scheduledAt: -1 }).skip(skip).limit(limit),
    NursingCare.countDocuments(filter),
  ]);
  return paginated(rows.map(mapCare), total, page, limit);
}

export async function createNursingCare(
  actor: AuthContext,
  organizationId: string,
  input: {
    patientId: string; type: string; description: string; prescriptionId?: string; prescriptionItemId?: string;
    scheduledAt: Date;
  },
  ip?: string
) {
  const patient = await requireVisiblePatient(actor, organizationId, input.patientId, ip);
  let prescriptionFields: Record<string, unknown> = {};
  if (input.type === 'medication') {
    const prescription = await Prescription.findOne({
      _id: input.prescriptionId, organizationId, patientId: patient._id, status: 'validated',
    });
    if (!prescription) throw new ApiError(404, 'Prescription validée introuvable', 'PRESCRIPTION_NOT_FOUND');
    const item = prescription.items.find((candidate) => candidate.id === input.prescriptionItemId);
    if (!item) throw new ApiError(400, 'Ligne de prescription introuvable', 'PRESCRIPTION_ITEM_NOT_FOUND');
    if (!item.administrationRoute) {
      throw new ApiError(409, 'La voie d’administration doit être définie par le prescripteur', 'PRESCRIPTION_ROUTE_MISSING');
    }
    prescriptionFields = {
      prescriptionId: prescription._id,
      prescriptionItemId: item._id,
      medication: item.medication,
      prescribedDose: item.dosage,
      administrationRoute: item.administrationRoute,
    };
  }
  const row = await NursingCare.create({
    organizationId, patientId: patient._id, nurseId: actor.id,
    type: input.type, description: input.description,
    ...prescriptionFields,
    scheduledAt: input.scheduledAt,
    status: 'pending',
    history: [{ actorId: actor.id, action: 'CREATED', at: new Date() }],
  });
  await recordAudit({
    actorId: actor.id, actorRole: actor.role, organizationId, action: 'NURSING_CARE_CREATED',
    resourceType: 'nursing-care', resourceId: row.id, success: true, ip,
    metadata: { patientId: patient.id, careType: input.type },
  });
  return mapCare(row);
}

export async function getMedicationAdministrationSheet(
  actor: AuthContext,
  organizationId: string,
  query: { patientId: string; date: string }
) {
  await requireVisiblePatient(actor, organizationId, query.patientId);
  const { start, end } = localDayBounds(query.date);
  const prescriptions = await Prescription.find({
    organizationId,
    patientId: query.patientId,
    status: 'validated',
  }).select('items');
  const scheduled = [] as Array<{
    prescriptionId: mongoose.Types.ObjectId;
    prescriptionItemId: mongoose.Types.ObjectId;
    medication: string;
    prescribedDose: string;
    administrationRoute: string;
    posology: string;
    instructions: string;
    scheduledAt: Date;
    status: 'pending' | 'suspended' | 'treatment_completed' | 'treatment_interrupted';
  }>;
  const unconfiguredItems: Array<{ prescriptionId: string; medication: string; reason: string }> = [];

  for (const prescription of prescriptions) {
    for (const item of prescription.items) {
      if (!item.treatmentStartDate || !item.treatmentEndDate || !item.administrationTimes?.length) {
        unconfiguredItems.push({ prescriptionId: prescription.id, medication: item.medication, reason: 'Dates ou heures quotidiennes non définies par le prescripteur' });
        continue;
      }
      if (query.date < item.treatmentStartDate || query.date > item.treatmentEndDate) continue;
      if (!item.administrationRoute) {
        unconfiguredItems.push({ prescriptionId: prescription.id, medication: item.medication, reason: 'Voie d’administration non définie par le prescripteur' });
        continue;
      }
      for (const time of item.administrationTimes) {
        const scheduledAt = scheduledInstant(query.date, time);
        const treatmentStatus = treatmentStatusAt(item, scheduledAt);
        scheduled.push({
          prescriptionId: prescription._id,
          prescriptionItemId: item._id,
          medication: item.medication,
          prescribedDose: item.dosage,
          administrationRoute: item.administrationRoute,
          posology: item.posology,
          instructions: item.instructions ?? '',
          scheduledAt,
          status: treatmentStatus === 'suspended' ? 'suspended'
            : treatmentStatus === 'completed' ? 'treatment_completed'
              : treatmentStatus === 'interrupted' ? 'treatment_interrupted'
                : 'pending',
        });
      }
    }
  }

  let dosesToCreate = scheduled;
  if (scheduled.length && query.date < facilityToday()) {
    const existing = await MedicationAdministration.find({
      organizationId,
      patientId: query.patientId,
      scheduledAt: { $gte: start, $lt: end },
    }).select('prescriptionItemId');
    const alreadyTracked = new Set(existing.map((row) => row.prescriptionItemId.toString()));
    dosesToCreate = scheduled.filter((dose) => !alreadyTracked.has(dose.prescriptionItemId.toString()));
  }
  if (dosesToCreate.length) {
    await MedicationAdministration.bulkWrite(dosesToCreate.map((dose) => ({
      updateOne: {
        filter: {
          organizationId,
          prescriptionId: dose.prescriptionId,
          prescriptionItemId: dose.prescriptionItemId,
          scheduledAt: dose.scheduledAt,
        },
        update: {
          $setOnInsert: {
            organizationId,
            patientId: query.patientId,
            ...dose,
            status: dose.status,
          },
        },
        upsert: true,
      },
    })));
  }

  const rows = await MedicationAdministration.find({
    organizationId,
    patientId: query.patientId,
    scheduledAt: { $gte: start, $lt: end },
  }).sort({ scheduledAt: 1 });
  const nurseIds = [...new Set(rows.map((row) => row.administeredBy?.toString()).filter((id): id is string => Boolean(id)))];
  const nurses = nurseIds.length
    ? await User.find({ _id: { $in: nurseIds }, organizationId }).select('firstName lastName')
    : [];
  const nurseNameById = new Map(nurses.map((nurse) => [nurse.id, `${nurse.firstName} ${nurse.lastName}`]));
  return {
    patientId: query.patientId,
    date: query.date,
    timeZone: medicationTimeZone,
    lateWindowMinutes: medicationLateWindowMs / 60_000,
    doses: rows.map((row) => ({
      ...mapAdministration(row),
      administeredByName: row.administeredBy ? nurseNameById.get(row.administeredBy.toString()) : undefined,
    })),
    unconfiguredItems,
  };
}

export async function addTreatmentLine(
  actor: AuthContext,
  organizationId: string,
  input: {
    patientId: string;
    medication: string;
    timesPerDay: number;
    administrationRoute: string;
    treatmentStartDate: string;
    treatmentEndDate: string;
    scheduleMode?: 'automatic' | 'custom';
    firstDoseTime?: string;
    administrationTimes?: string[];
    windowStart?: string;
    windowEnd?: string;
  },
  ip?: string
) {
  await requireVisiblePatient(actor, organizationId, input.patientId, ip);
  const prescription = await Prescription.findOne({
    organizationId,
    patientId: input.patientId,
    status: 'validated',
  }).sort({ createdAt: -1 });
  if (!prescription) throw new ApiError(404, 'Aucune prescription validée pour ce patient', 'PRESCRIPTION_NOT_FOUND');
  const medication = input.medication.trim();
  prescription.items.push({
    medication,
    dosage: 'Selon prescription',
    posology: `${input.timesPerDay} fois / jour`,
    administrationRoute: input.administrationRoute,
    duration: '7 jours',
    treatmentStartDate: input.treatmentStartDate,
    treatmentEndDate: input.treatmentEndDate,
    administrationTimes: resolveAdministrationTimes(input),
    instructions: '',
    quantityPrescribed: 1,
    quantityDispensed: 0,
  });
  await prescription.save();
  const item = prescription.items[prescription.items.length - 1];
  await recordAudit({
    actorId: actor.id, actorRole: actor.role, organizationId, action: 'NURSING_TREATMENT_LINE_ADDED',
    resourceType: 'prescription', resourceId: prescription.id, success: true, ip,
    metadata: { patientId: input.patientId, prescriptionItemId: item.id, medication },
  });
  return {
    prescriptionId: prescription.id,
    prescriptionItemId: item.id,
    medication: item.medication,
    administrationTimes: item.administrationTimes,
    administrationRoute: item.administrationRoute,
  };
}

export async function scheduleMedicationAdministrations(
  actor: AuthContext,
  organizationId: string,
  input: {
    patientId: string;
    prescriptionId: string;
    prescriptionItemId: string;
    timesPerDay: number;
    administrationRoute: string;
    treatmentStartDate: string;
    treatmentEndDate: string;
    scheduleMode?: 'automatic' | 'custom';
    firstDoseTime?: string;
    administrationTimes?: string[];
    windowStart?: string;
    windowEnd?: string;
  },
  ip?: string
) {
  await requireVisiblePatient(actor, organizationId, input.patientId, ip);
  const prescription = await Prescription.findOne({
    _id: input.prescriptionId,
    organizationId,
    patientId: input.patientId,
    status: 'validated',
  });
  if (!prescription) throw new ApiError(404, 'Prescription validée introuvable', 'PRESCRIPTION_NOT_FOUND');
  const item = prescription.items.id(input.prescriptionItemId);
  if (!item) throw new ApiError(404, 'Ligne de prescription introuvable', 'PRESCRIPTION_ITEM_NOT_FOUND');
  await MedicationAdministration.deleteMany({
    organizationId,
    prescriptionItemId: item._id,
    status: 'pending',
    scheduledAt: { $gte: localDayBounds(facilityToday()).start },
  });
  item.administrationTimes = resolveAdministrationTimes(input);
  if (/^\d+ fois \/ jour$/.test(item.posology)) item.posology = `${input.timesPerDay} fois / jour`;
  item.administrationRoute = input.administrationRoute;
  item.treatmentStartDate = input.treatmentStartDate;
  item.treatmentEndDate = input.treatmentEndDate;
  await prescription.save();
  await recordAudit({
    actorId: actor.id, actorRole: actor.role, organizationId, action: 'MEDICATION_SCHEDULE_SET',
    resourceType: 'prescription', resourceId: prescription.id, success: true, ip,
    metadata: { patientId: input.patientId, prescriptionItemId: item.id, timesPerDay: input.timesPerDay },
  });
  return {
    prescriptionItemId: item.id,
    administrationTimes: item.administrationTimes,
    administrationRoute: item.administrationRoute,
    treatmentStartDate: item.treatmentStartDate,
    treatmentEndDate: item.treatmentEndDate,
  };
}

export async function confirmMedicationAdministration(
  actor: AuthContext,
  organizationId: string,
  id: string,
  input: { observations?: string; reason?: string },
  ip?: string
) {
  const row = await MedicationAdministration.findOne({ _id: id, organizationId });
  if (!row) throw new ApiError(404, 'Prise planifiée introuvable', 'NOT_FOUND');
  await requireVisiblePatient(actor, organizationId, row.patientId.toString(), ip);
  if (row.status !== 'pending') throw new ApiError(409, 'Cette prise a déjà été clôturée', 'ADMINISTRATION_CLOSED');
  const administeredAt = new Date();
  if (administeredAt.getTime() + medicationEarlyWindowMs < row.scheduledAt.getTime()) {
    throw new ApiError(409, 'Cette prise est prévue ultérieurement', 'ADMINISTRATION_NOT_DUE');
  }
  const status = administeredAt.getTime() <= row.scheduledAt.getTime()
    ? 'administered_on_time'
    : 'administered_late';
  const motif = input.reason?.trim();
  if (status === 'administered_late' && (!motif || motif.length < 3)) {
    throw new ApiError(400, 'Le motif du retard est obligatoire', 'LATE_REASON_REQUIRED');
  }
  const updated = await MedicationAdministration.findOneAndUpdate(
    { _id: id, organizationId, status: 'pending' },
    {
      $set: {
        status,
        administeredAt,
        administeredBy: actor.id,
        observations: status === 'administered_late' ? motif : input.observations,
      },
      $push: {
        history: {
          actorId: actor.id,
          action: 'ADMINISTERED',
          at: administeredAt,
          reason: motif,
          changes: { status: { from: 'pending', to: status } },
        },
      },
    },
    { new: true, runValidators: true }
  );
  if (!updated) throw new ApiError(409, 'Cette prise a déjà été clôturée', 'ADMINISTRATION_CLOSED');
  await recordAudit({
    actorId: actor.id, actorRole: actor.role, organizationId, action: 'MEDICATION_ADMINISTERED',
    resourceType: 'medication-administration', resourceId: updated.id, success: true, ip,
    metadata: { patientId: updated.patientId.toString(), status },
  });
  return mapAdministration(updated);
}

export async function markMedicationAdministrationMissed(
  actor: AuthContext,
  organizationId: string,
  id: string,
  input: { reasonType: 'patient_absent' | 'patient_refused' | 'unavailable' | 'other'; reason: string; observations?: string },
  ip?: string
) {
  const row = await MedicationAdministration.findOne({ _id: id, organizationId });
  if (!row) throw new ApiError(404, 'Prise planifiée introuvable', 'NOT_FOUND');
  await requireVisiblePatient(actor, organizationId, row.patientId.toString(), ip);
  if (row.status !== 'pending') throw new ApiError(409, 'Cette prise a déjà été clôturée', 'ADMINISTRATION_CLOSED');
  if (Date.now() < row.scheduledAt.getTime()) {
    throw new ApiError(409, 'Cette prise est prévue ultérieurement', 'ADMINISTRATION_NOT_DUE');
  }
  if (input.reasonType !== 'patient_refused' && Date.now() <= row.scheduledAt.getTime() + medicationLateWindowMs) {
    throw new ApiError(409, 'Le délai autorisé n’est pas encore écoulé', 'ADMINISTRATION_GRACE_PERIOD');
  }
  const status = input.reasonType === 'patient_refused' ? 'patient_refused' : 'not_administered';
  const at = new Date();
  const updated = await MedicationAdministration.findOneAndUpdate(
    { _id: id, organizationId, status: 'pending' },
    {
      $set: { status, notDoneReason: input.reason, observations: input.observations },
      $push: { history: { actorId: actor.id, action: 'NOT_ADMINISTERED', at, reason: input.reason, changes: { status: { from: 'pending', to: status }, reasonType: input.reasonType } } },
    },
    { new: true, runValidators: true }
  );
  if (!updated) throw new ApiError(409, 'Cette prise a déjà été clôturée', 'ADMINISTRATION_CLOSED');
  await recordAudit({
    actorId: actor.id, actorRole: actor.role, organizationId, action: 'MEDICATION_NOT_ADMINISTERED',
    resourceType: 'medication-administration', resourceId: updated.id, success: true, ip,
    metadata: { patientId: updated.patientId.toString(), status, reasonType: input.reasonType },
  });
  return mapAdministration(updated);
}

export async function correctMedicationAdministration(
  actor: AuthContext,
  organizationId: string,
  id: string,
  input: { reason: string; administeredAt?: Date; observations?: string; notDoneReason?: string },
  ip?: string
) {
  const row = await MedicationAdministration.findOne({ _id: id, organizationId });
  if (!row) throw new ApiError(404, 'Prise planifiée introuvable', 'NOT_FOUND');
  await requireVisiblePatient(actor, organizationId, row.patientId.toString(), ip);
  if (row.status === 'pending') throw new ApiError(409, 'Une prise en attente ne peut pas être corrigée', 'ADMINISTRATION_PENDING');
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  if (input.administeredAt && input.administeredAt.getTime() !== row.administeredAt?.getTime()) {
    if (input.administeredAt > new Date()) throw new ApiError(400, 'L’heure réelle ne peut pas être dans le futur', 'INVALID_ADMINISTRATION_TIME');
    const previousStatus = row.status;
    changes.administeredAt = { from: row.administeredAt, to: input.administeredAt };
    row.administeredAt = input.administeredAt;
    if (!row.administeredBy) {
      changes.administeredBy = { from: undefined, to: actor.id };
      row.administeredBy = new mongoose.Types.ObjectId(actor.id);
    }
    row.status = input.administeredAt.getTime() <= row.scheduledAt.getTime()
      ? 'administered_on_time'
      : 'administered_late';
    changes.status = { from: previousStatus, to: row.status };
  }
  if (input.observations !== undefined && input.observations !== row.observations) {
    changes.observations = { from: row.observations, to: input.observations };
    row.observations = input.observations;
  }
  if (input.notDoneReason !== undefined && input.notDoneReason !== row.notDoneReason) {
    changes.notDoneReason = { from: row.notDoneReason, to: input.notDoneReason };
    row.notDoneReason = input.notDoneReason;
  }
  if (!Object.keys(changes).length) throw new ApiError(400, 'La correction ne modifie aucune donnée', 'NO_CORRECTION');
  row.history.push({ actorId: new mongoose.Types.ObjectId(actor.id), action: 'CORRECTED', at: new Date(), reason: input.reason, changes });
  await row.save();
  await recordAudit({
    actorId: actor.id, actorRole: actor.role, organizationId, action: 'MEDICATION_ADMINISTRATION_CORRECTED',
    resourceType: 'medication-administration', resourceId: row.id, success: true, ip,
    metadata: { patientId: row.patientId.toString(), fields: Object.keys(changes) },
  });
  return mapAdministration(row);
}

export async function updateNursingCare(
  actor: AuthContext, organizationId: string, id: string,
  input: { status: string; observations?: string; notDoneReason?: string }, ip?: string
) {
  const row = await NursingCare.findOne({ _id: id, organizationId });
  if (!row) throw new ApiError(404, 'Soin introuvable', 'NOT_FOUND');
  if (row.status === 'completed' || row.status === 'not_done' || row.status === 'cancelled') {
    throw new ApiError(409, 'Un soin clôturé ne peut pas être modifié ; utilisez une correction justifiée', 'CARE_CLOSED');
  }
  const allowed: Record<string, string[]> = {
    pending: ['in_progress', 'completed', 'not_done', 'cancelled'],
    in_progress: ['completed', 'not_done', 'cancelled'],
  };
  if (!allowed[row.status]?.includes(input.status)) {
    throw new ApiError(409, 'Transition de statut invalide', 'INVALID_CARE_TRANSITION');
  }
  const previousStatus = row.status;
  row.status = input.status as typeof row.status;
  if (input.observations !== undefined) row.observations = input.observations;
  if (input.status === 'not_done') row.notDoneReason = input.notDoneReason;
  if (input.status === 'completed') row.performedAt = new Date();
  row.history.push({
    actorId: new mongoose.Types.ObjectId(actor.id),
    action: `STATUS_${input.status.toUpperCase()}`,
    at: new Date(),
    reason: input.notDoneReason,
    changes: { status: { from: previousStatus, to: input.status } },
  });
  await row.save();
  await recordAudit({
    actorId: actor.id, actorRole: actor.role, organizationId, action: 'NURSING_CARE_STATUS_CHANGED',
    resourceType: 'nursing-care', resourceId: row.id, success: true, ip,
    metadata: { patientId: row.patientId.toString(), from: previousStatus, to: input.status },
  });
  return mapCare(row);
}

export async function correctNursingCare(
  actor: AuthContext, organizationId: string, id: string,
  input: { reason: string; description?: string; scheduledAt?: Date; observations?: string }, ip?: string
) {
  const row = await NursingCare.findOne({ _id: id, organizationId });
  if (!row) throw new ApiError(404, 'Soin introuvable', 'NOT_FOUND');
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  if (input.description !== undefined && input.description !== row.description) {
    changes.description = { from: row.description, to: input.description };
    row.description = input.description;
  }
  if (input.scheduledAt !== undefined && input.scheduledAt.getTime() !== row.scheduledAt.getTime()) {
    changes.scheduledAt = { from: row.scheduledAt, to: input.scheduledAt };
    row.scheduledAt = input.scheduledAt;
  }
  if (input.observations !== undefined && input.observations !== row.observations) {
    changes.observations = { from: row.observations, to: input.observations };
    row.observations = input.observations;
  }
  if (!Object.keys(changes).length) throw new ApiError(400, 'La correction ne modifie aucune donnée', 'NO_CORRECTION');
  row.history.push({
    actorId: new mongoose.Types.ObjectId(actor.id), action: 'CORRECTED', at: new Date(),
    reason: input.reason, changes,
  });
  await row.save();
  await recordAudit({
    actorId: actor.id, actorRole: actor.role, organizationId, action: 'NURSING_CARE_CORRECTED',
    resourceType: 'nursing-care', resourceId: row.id, success: true, ip,
    metadata: { patientId: row.patientId.toString(), fields: Object.keys(changes) },
  });
  return mapCare(row);
}

export async function createVitalSigns(
  actor: AuthContext, organizationId: string,
  input: { patientId: string; measuredAt?: Date } & VitalValues & { observation?: string }, ip?: string
) {
  const patient = await requireVisiblePatient(actor, organizationId, input.patientId, ip);
  const { patientId: _patientId, ...values } = input;
  const row = await VitalSigns.create({
    organizationId, patientId: patient._id, recordedBy: actor.id,
    measuredAt: input.measuredAt ?? new Date(), ...values,
  });
  await recordAudit({
    actorId: actor.id, actorRole: actor.role, organizationId, action: 'NURSING_VITALS_RECORDED',
    resourceType: 'vital-signs', resourceId: row.id, success: true, ip,
    metadata: { patientId: patient.id },
  });
  const names = await namesById(organizationId, [actor.id]);
  return { ...mapVitals(row, await thresholdsFor(organizationId)), recordedByName: names.get(actor.id) };
}

export async function listVitalSigns(actor: AuthContext, organizationId: string, query: { patientId: string; page?: number; limit?: number }) {
  await requireVisiblePatient(actor, organizationId, query.patientId);
  const { page, limit, skip } = readPagination(query);
  const filter = { organizationId, patientId: query.patientId };
  const [rows, total, thresholds] = await Promise.all([
    VitalSigns.find(filter).sort({ measuredAt: -1 }).skip(skip).limit(limit),
    VitalSigns.countDocuments(filter),
    thresholdsFor(organizationId),
  ]);
  const mapped = rows.map((row) => mapVitals(row, thresholds));
  const names = await namesById(organizationId, mapped.map((row) => row.recordedBy));
  return paginated(mapped.map((row) => ({
    ...row,
    recordedByName: row.recordedBy ? names.get(row.recordedBy) : undefined,
  })), total, page, limit);
}

export async function createNursingObservation(
  actor: AuthContext, organizationId: string,
  input: { patientId: string; observedAt?: Date; content: string }, ip?: string
) {
  const patient = await requireVisiblePatient(actor, organizationId, input.patientId, ip);
  const row = await NursingObservation.create({
    organizationId, patientId: patient._id, nurseId: actor.id,
    observedAt: input.observedAt ?? new Date(), content: input.content,
  });
  await recordAudit({
    actorId: actor.id, actorRole: actor.role, organizationId, action: 'NURSING_OBSERVATION_CREATED',
    resourceType: 'nursing-observation', resourceId: row.id, success: true, ip,
    metadata: { patientId: patient.id },
  });
  return { id: row.id, patientId: row.patientId.toString(), nurseId: row.nurseId.toString(), observedAt: row.observedAt, content: row.content };
}

export async function getNursingPatient(actor: AuthContext, organizationId: string, patientId: string, ip?: string) {
  const patient = await requireVisiblePatient(actor, organizationId, patientId, ip);
  const [consultations, prescriptions, exams, care, observations, vitals, thresholds, stay, doctor] = await Promise.all([
    Consultation.find({ organizationId, patientId }).sort({ date: -1 }).limit(20).select('date doctorName diagnosis status'),
    Prescription.find({ organizationId, patientId, status: 'validated' }).sort({ createdAt: -1 }).limit(50)
      .select('prescriberName items status pharmacyStatus validatedAt createdAt'),
    Exam.find({ organizationId, patientId }).sort({ date: -1 }).limit(50).select('name type date status'),
    NursingCare.find({ organizationId, patientId }).sort({ scheduledAt: -1 }).limit(100),
    NursingObservation.find({ organizationId, patientId }).sort({ observedAt: -1 }).limit(100),
    VitalSigns.find({ organizationId, patientId }).sort({ measuredAt: -1 }).limit(100),
    thresholdsFor(organizationId),
    BedStay.findOne({ organizationId, patientId }).sort({ admissionDate: -1 })
      .select('bedId wardName bedNumber admissionDate dischargeDate status'),
    patient.primaryDoctorId ? User.findById(patient.primaryDoctorId).select('firstName lastName') : null,
  ]);
  const activeBed = stay?.status === 'active'
    ? await Bed.findOne({ _id: stay.bedId, organizationId }).select('expectedDischarge')
    : null;
  const stayEnd = stay?.dischargeDate ?? new Date();
  const mappedVitals = vitals.map((row) => mapVitals(row, thresholds));
  const mappedPrescriptions = prescriptions.map((row) => ({
    id: row.id,
    prescriberName: row.prescriberName,
    status: row.status,
    pharmacyStatus: row.pharmacyStatus,
    validatedAt: row.validatedAt,
    items: row.items.map((item) => {
      const closing = [...(item.treatmentStatusHistory ?? [])].reverse()
        .find((change) => change.status === 'completed' || change.status === 'interrupted');
      return {
        id: item.id,
        medication: item.medication,
        dosage: item.dosage,
        posology: item.posology,
        administrationRoute: item.administrationRoute,
        duration: item.duration,
        treatmentStartDate: item.treatmentStartDate,
        treatmentEndDate: item.treatmentEndDate,
        administrationTimes: item.administrationTimes ?? [],
        instructions: item.instructions ?? '',
        treatmentStatus: item.treatmentStatus,
        actualTreatmentEndAt: closing?.changedAt,
      };
    }),
  }));
    const names = await namesById(organizationId, [
      ...mappedVitals.map((row) => row.recordedBy),
      ...observations.map((row) => row.nurseId.toString()),
    ]);
    return {
    patient: {
      id: patient.id, recordNumber: patient.id,
      firstName: patient.firstName, lastName: patient.lastName,
      dateOfBirth: patient.dateOfBirth, gender: patient.gender, allergies: patient.allergies,
      bloodType: patient.bloodType, status: patient.status, room: stay?.bedNumber ?? patient.room,
      ward: stay?.wardName, doctor: doctor ? `${doctor.firstName} ${doctor.lastName}` : undefined,
    },
    hospitalization: stay ? {
      status: stay.status,
      admittedAt: stay.admissionDate,
      dischargedAt: stay.dischargeDate,
      expectedDischargeAt: activeBed?.expectedDischarge,
      durationDays: stayDurationDays(stay.admissionDate, stayEnd),
      ward: stay.wardName,
      room: stay.bedNumber,
    } : patient.admissionDate ? {
      status: patient.status === 'discharged' ? 'completed' : 'active',
      admittedAt: patient.admissionDate,
      dischargedAt: patient.dischargeDate,
      durationDays: stayDurationDays(patient.admissionDate, patient.dischargeDate ?? new Date()),
      ward: undefined,
      room: patient.room,
    } : undefined,
    consultations,
    prescriptions: mappedPrescriptions,
    exams,
    care: care.map(mapCare),
    observations: observations.map((row) => ({
      id: row.id,
      nurseId: row.nurseId.toString(),
      nurseName: names.get(row.nurseId.toString()),
      observedAt: row.observedAt,
      content: row.content,
    })),
    vitals: mappedVitals.map((row) => ({
      ...row,
      recordedByName: row.recordedBy ? names.get(row.recordedBy) : undefined,
    })),
  };
}

export async function getNursingSettings(organizationId: string) {
  return thresholdsFor(organizationId);
}

export async function updateNursingSettings(
  actor: AuthContext, organizationId: string, thresholds: VitalThresholds, ip?: string
) {
  await NursingSettings.findOneAndUpdate(
    { organizationId },
    { $set: thresholds, $setOnInsert: { organizationId } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );
  await recordAudit({
    actorId: actor.id, actorRole: actor.role, organizationId, action: 'NURSING_THRESHOLDS_UPDATED',
    resourceType: 'nursing-settings', resourceId: organizationId, success: true, ip,
  });
  return thresholdsFor(organizationId);
}

export async function getNursingReport(actor: AuthContext, organizationId: string, query: { from?: Date; to?: Date }) {
  const patientScope: Record<string, unknown> = { organizationId };
  if (actor.role === ROLES.DOCTOR) {
    patientScope.patientId = { $in: await doctorPatientIds(actor, organizationId) };
  }
  const scheduledAt: Record<string, Date> = {};
  if (query.from) scheduledAt.$gte = query.from;
  if (query.to) scheduledAt.$lte = query.to;
  const careFilter = { ...patientScope, ...(Object.keys(scheduledAt).length ? { scheduledAt } : {}) };
  const observedAt: Record<string, Date> = {};
  if (query.from) observedAt.$gte = query.from;
  if (query.to) observedAt.$lte = query.to;
  const eventFilter = { ...patientScope, ...(Object.keys(observedAt).length ? { observedAt } : {}) };
  const measuredAt: Record<string, Date> = {};
  if (query.from) measuredAt.$gte = query.from;
  if (query.to) measuredAt.$lte = query.to;
  const vitalsFilter = { ...patientScope, ...(Object.keys(measuredAt).length ? { measuredAt } : {}) };
  const [total, byStatus, byType, observations, vitals] = await Promise.all([
    NursingCare.countDocuments(careFilter),
    NursingCare.aggregate([{ $match: careFilter }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    NursingCare.aggregate([{ $match: careFilter }, { $group: { _id: '$type', count: { $sum: 1 } } }]),
    NursingObservation.countDocuments(eventFilter),
    VitalSigns.countDocuments(vitalsFilter),
  ]);
  return {
    totalCare: total,
    byStatus: Object.fromEntries(byStatus.map((row: { _id: string; count: number }) => [row._id, row.count])),
    byType: Object.fromEntries(byType.map((row: { _id: string; count: number }) => [row._id, row.count])),
    observations,
    vitalMeasurements: vitals,
    period: { from: query.from, to: query.to },
  };
}

function ageYears(birth: Date | null | undefined, today: string) {
  if (!birth) return undefined;
  const day = birth.toISOString().slice(0, 10);
  let years = Number(today.slice(0, 4)) - Number(day.slice(0, 4));
  if (today.slice(5) < day.slice(5)) years -= 1;
  return years >= 0 ? years : undefined;
}

function treatmentOutcome(item: {
  treatmentStatus?: string | null;
  treatmentEndDate?: string | null;
}, today: string): 'completed' | 'interrupted' | 'active' | 'suspended' {
  if (item.treatmentStatus === 'interrupted') return 'interrupted';
  if (item.treatmentStatus === 'completed') return 'completed';
  if (item.treatmentEndDate && item.treatmentEndDate < today) return 'completed';
  if (item.treatmentStatus === 'suspended') return 'suspended';
  return 'active';
}

function administrationNote(row: { status: string; observations?: string | null; notDoneReason?: string | null }) {
  if (row.status === 'administered_late') return row.observations?.trim() || '';
  if (row.status === 'not_administered' || row.status === 'patient_refused') return row.notDoneReason?.trim() || '';
  return '';
}

export async function listTreatmentRecords(
  actor: AuthContext,
  organizationId: string,
  query: { patientId?: string; prescriptionItemId?: string },
  ip?: string,
) {
  let patient;
  if (actor.role === ROLES.PATIENT) {
    patient = await Patient.findOne({ organizationId, linkedUserId: actor.id, archivedAt: null });
    if (!patient) throw new ApiError(404, 'Ressource introuvable', 'NOT_FOUND');
    if (query.patientId && query.patientId !== patient.id) {
      throw new ApiError(403, 'Dossier non autorisé', 'RECORD_FORBIDDEN');
    }
  } else {
    if (!query.patientId) throw new ApiError(400, 'Le patient est requis', 'PATIENT_REQUIRED');
    patient = await requireVisiblePatient(actor, organizationId, query.patientId, ip);
  }

  const today = facilityToday();
  const [organization, prescriptions, stay, doctor] = await Promise.all([
    Organization.findById(organizationId).select('name address city phone email'),
    Prescription.find({ organizationId, patientId: patient._id, status: 'validated' }),
    BedStay.findOne({ organizationId, patientId: patient._id }).sort({ admissionDate: -1 }).select('wardName bedNumber'),
    patient.primaryDoctorId ? User.findById(patient.primaryDoctorId).select('firstName lastName') : null,
  ]);
  const { autoCompleteExpiredTreatments } = await import('./prescription.service.js');
  await autoCompleteExpiredTreatments(organizationId, prescriptions);

  const finished = prescriptions.flatMap((prescription) => prescription.items.flatMap((item) => {
    const scheduled = Boolean(item.treatmentStartDate || item.treatmentEndDate || item.administrationTimes?.length);
    if (!scheduled) return [];
    const outcome = treatmentOutcome(item, today);
    if (query.prescriptionItemId && item.id !== query.prescriptionItemId) return [];
    const closing = [...(item.treatmentStatusHistory ?? [])].reverse()
      .find((change) => change.status === 'completed' || change.status === 'interrupted');
    return [{
      id: item.id,
      medication: item.medication,
      dosage: item.dosage,
      route: item.administrationRoute || '',
      posology: item.posology,
      instructions: item.instructions || '',
      prescriberName: prescription.prescriberName,
      startDate: item.treatmentStartDate || undefined,
      endDate: item.treatmentEndDate || undefined,
      outcome,
      endedAt: closing?.changedAt,
      closingReason: closing?.reason || '',
    }];
  }));

  if (query.prescriptionItemId && finished.length === 0) {
    throw new ApiError(404, 'Traitement introuvable', 'TREATMENT_NOT_FOUND');
  }

  const itemIds = finished.map((item) => item.id);
  const doses = itemIds.length
    ? await MedicationAdministration.find({
      organizationId,
      patientId: patient._id,
      prescriptionItemId: { $in: itemIds },
    }).sort({ scheduledAt: 1 })
    : [];
  const names = await namesById(organizationId, doses.map((row) => idOf(row.administeredBy)));
  const byItem = new Map<string, typeof doses>();
  for (const dose of doses) {
    const key = dose.prescriptionItemId.toString();
    const list = byItem.get(key) ?? [];
    list.push(dose);
    byItem.set(key, list);
  }

  return {
    organization: {
      name: organization?.name || 'HopeCare',
      address: organization?.address,
      city: organization?.city,
      phone: organization?.phone,
      email: organization?.email,
    },
    patient: {
      firstName: patient.firstName,
      lastName: patient.lastName,
      age: ageYears(patient.dateOfBirth, today),
      gender: patient.gender === 'M' || patient.gender === 'F' ? patient.gender : undefined,
      allergies: patient.allergies ?? [],
      room: stay?.bedNumber || patient.room || undefined,
      ward: stay?.wardName || undefined,
      doctor: doctor ? `${doctor.firstName} ${doctor.lastName}`.trim() : undefined,
    },
    treatments: finished.map((item) => ({
      ...item,
      doses: (byItem.get(item.id) ?? []).map((row) => ({
        scheduledAt: row.scheduledAt,
        administeredAt: row.administeredAt,
        status: row.status,
        nurseName: names.get(idOf(row.administeredBy) || '') || undefined,
        note: administrationNote(row),
      })),
    })),
  };
}

function facilityDay(date: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: medicationTimeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date);
}

export async function listTreatmentJournal(organizationId: string, from: string, to: string) {
  const start = localDayBounds(from).start;
  const end = localDayBounds(to).end;
  const span = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
  if (span > 92) throw new ApiError(400, 'La période ne peut pas dépasser 3 mois', 'PERIOD_TOO_LONG');
  const rows = await MedicationAdministration.find({
    organizationId,
    status: { $in: ['administered_on_time', 'administered_late'] },
    administeredAt: { $gte: start, $lt: end },
  }).sort({ administeredAt: 1 }).limit(2000);
  const patientIds = [...new Set(rows.map((row) => row.patientId.toString()))];
  const nurseIds = [...new Set(rows.map((row) => row.administeredBy?.toString()).filter((id): id is string => Boolean(id)))];
  const [patients, nurses, consultations, exams] = await Promise.all([
    Patient.find({ _id: { $in: patientIds }, organizationId }).select('firstName lastName room'),
    User.find({ _id: { $in: nurseIds }, organizationId }).select('firstName lastName'),
    patientIds.length ? Consultation.find({ organizationId, patientId: { $in: patientIds }, conclusion: { $nin: [null, ''] } }).sort({ date: -1 }).select('patientId conclusion') : [],
    patientIds.length ? Exam.find({ organizationId, patientId: { $in: patientIds }, type: 'laboratory', results: { $nin: [null, ''] } }).sort({ date: -1 }).select('patientId name results') : [],
  ]);
  const patientById = new Map(patients.map((patient) => [patient.id, patient]));
  const nurseById = new Map(nurses.map((nurse) => [nurse.id, `${nurse.firstName} ${nurse.lastName}`]));
  const conclusionByPatient = new Map<string, string>();
  for (const row of consultations) {
    const patientId = row.patientId.toString();
    if (!conclusionByPatient.has(patientId) && row.conclusion?.trim()) conclusionByPatient.set(patientId, row.conclusion.trim());
  }
  const analysisByPatient = new Map<string, string>();
  for (const exam of exams) {
    const patientId = exam.patientId.toString();
    if (analysisByPatient.has(patientId) || !exam.results?.trim()) continue;
    analysisByPatient.set(patientId, `${exam.name} : ${exam.results.trim()}`);
  }
  const days = new Map<string, Map<string, {
    patientId: string; firstName: string; lastName: string; room: string; conclusion: string; analysis: string;
    doses: Array<{ medication: string; route: string; status: string; scheduledAt: Date; administeredAt: Date; nurseName: string }>;
  }>>();
  for (const row of rows) {
    if (!row.administeredAt) continue;
    const patient = patientById.get(row.patientId.toString());
    if (!patient) continue;
    const day = facilityDay(row.administeredAt);
    const group = days.get(day) ?? new Map();
    const current = group.get(patient.id) ?? {
      patientId: patient.id,
      firstName: patient.firstName,
      lastName: patient.lastName,
      room: patient.room ?? '',
      conclusion: conclusionByPatient.get(patient.id) || '',
      analysis: analysisByPatient.get(patient.id) || '',
      doses: [],
    };
    current.doses.push({
      medication: row.medication,
      route: row.administrationRoute,
      status: row.status,
      scheduledAt: row.scheduledAt,
      administeredAt: row.administeredAt,
      nurseName: row.administeredBy ? nurseById.get(row.administeredBy.toString()) ?? '' : '',
    });
    group.set(patient.id, current);
    days.set(day, group);
  }
  return {
    from,
    to,
    patientCount: patientIds.length,
    doseCount: rows.length,
    days: [...days.entries()].sort((left, right) => right[0].localeCompare(left[0])).map(([date, group]) => ({
      date,
      patients: [...group.values()].sort((left, right) => left.lastName.localeCompare(right.lastName, 'fr') || left.firstName.localeCompare(right.firstName, 'fr')),
    })),
  };
}
