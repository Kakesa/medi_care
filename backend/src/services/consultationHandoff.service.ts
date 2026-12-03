import { ROLES } from '../config/permissions.js';
import { Consultation } from '../models/Consultation.js';
import { Exam } from '../models/Exam.js';
import { Invoice } from '../models/Invoice.js';
import { PatientCharge } from '../models/PatientCharge.js';
import { Personnel } from '../models/Personnel.js';
import { Prescription } from '../models/Prescription.js';
import { ApiError } from '../utils/ApiError.js';
import { utcDayBounds } from '../utils/dates.js';
import type { AuthContext } from '../types/express.js';
import { recordAudit } from './audit.service.js';
import { finalizeInvoice } from './billing.service.js';
import { openDraftInvoice, quoteCatalogLine, recordCharge } from './charge.service.js';
import { listExamCatalog } from './exam.service.js';
import { notifyRoles } from './notification.service.js';

type ConsultationRow = {
  id: string;
  _id: { toString(): string };
  patientId: { toString(): string };
  patientName: string;
  doctorId: { toString(): string };
  doctorName: string;
  recommandationExamens?: string | null;
  prescription?: string | null;
  handoffAt?: Date | null;
  pharmacyReleasedAt?: Date | null;
  examInvoiceIds?: Array<{ toString(): string }>;
  set(path: string, value: unknown): unknown;
  save(): Promise<unknown>;
};

function sameName(left: string, right: string) {
  return left.localeCompare(right, 'fr', { sensitivity: 'accent' }) === 0;
}

function isUnpriced(error: unknown) {
  return error instanceof ApiError && (error.code === 'ACT_UNPRICED' || error.code === 'SERVICE_INACTIVE' || error.code === 'CURRENCY_MISMATCH');
}

async function sendPrescription(actor: AuthContext, organizationId: string, row: ConsultationRow) {
  const text = row.prescription?.trim();
  if (row.pharmacyReleasedAt) return false;
  const { applyPrescriptionQuote } = await import('./prescriptionQuote.service.js');
  const existing = await Prescription.findOne({ organizationId, consultationId: row._id });
  if (existing) {
    if (existing.status !== 'validated') {
      existing.status = 'validated';
      existing.validatedAt = new Date();
      existing.history = [...(existing.history || []), { at: new Date(), userName: row.doctorName, action: 'VALIDATION', comment: 'Transmise avec la consultation' }];
      await existing.save();
    }
    await applyPrescriptionQuote(organizationId, existing.id);
    row.set('pharmacyReleasedAt', new Date());
    await row.save();
    await notifyRoles({
      organizationId,
      roles: [ROLES.PHARMACIST],
      type: 'pharmacy',
      relatedId: existing.id,
      title: 'Ordonnance à préparer',
      message: `${row.patientName} : ordonnance de ${row.doctorName} à préparer.`,
    });
    return true;
  }
  if (!text) return false;
  const doctor = await Personnel.findById(row.doctorId).select('userId');
  const created = await Prescription.create({
    organizationId,
    patientId: row.patientId,
    patientName: row.patientName,
    prescriberId: doctor?.userId || actor.id,
    prescriberName: row.doctorName,
    items: [{
      medication: text.slice(0, 160),
      dosage: 'Selon prescription',
      posology: 'Selon prescription',
      duration: 'Selon prescription',
      instructions: text.slice(0, 2000),
      quantityPrescribed: 1,
      quantityDispensed: 0,
    }],
    status: 'validated',
    pharmacyStatus: 'new',
    validatedAt: new Date(),
    history: [{ at: new Date(), userName: row.doctorName, action: 'VALIDATION', comment: 'Transmise après paiement des examens' }],
  });
  await applyPrescriptionQuote(organizationId, created.id);
  row.set('pharmacyReleasedAt', new Date());
  await row.save();
  await notifyRoles({
    organizationId,
    roles: [ROLES.PHARMACIST],
    type: 'pharmacy',
    relatedId: created.id,
    title: 'Patient orienté vers la pharmacie',
    message: `${row.patientName} a payé les examens. Ordonnance de ${row.doctorName} à préparer.`,
  });
  await notifyRoles({
    organizationId,
    roles: [ROLES.RECEPTIONIST, ROLES.HOSPITAL_ADMIN],
    type: 'pharmacy',
    relatedId: created.id,
    title: 'Orienter vers la pharmacie',
    message: `${row.patientName} peut maintenant aller à la pharmacie.`,
  });
  return true;
}

export async function releaseCompletedConsultation(actor: AuthContext, organizationId: string, row: ConsultationRow, ip?: string) {
  if (row.handoffAt) {
    return { examCount: 0, invoiceNumbers: [] as string[], unpriced: 0, pharmacyAfterPayment: false, pharmacyNow: false };
  }
  const names = (row.recommandationExamens || '').split('\n').map((name) => name.trim()).filter(Boolean);
  const catalog = names.length ? await listExamCatalog(actor, organizationId) : { items: [] as Array<{ id: string; kind: 'surgery' | 'service'; name: string; categoryName: string; type: 'laboratory' | 'imaging' }> };
  const used = new Set<string>();
  const matched = names.flatMap((name) => {
    const item = catalog.items.find((entry) => !used.has(`${entry.kind}:${entry.id}`) && sameName(entry.name, name));
    if (!item) return [];
    used.add(`${item.kind}:${item.id}`);
    return [item];
  });
  const marker = `Consultation ${row.id}`;
  let exams = await Exam.find({ organizationId, patientId: row.patientId, notes: marker });
  if (!exams.length) {
    exams = [];
    for (const item of matched) {
      const created = await Exam.create({
        organizationId,
        patientId: row.patientId,
        patientName: row.patientName,
        doctorId: row.doctorId,
        doctorName: row.doctorName,
        type: item.type === 'imaging' ? 'imaging' : 'laboratory',
        category: item.categoryName || (item.type === 'imaging' ? 'Imagerie' : 'Laboratoire'),
        name: item.name,
        date: utcDayBounds(new Date()).start,
        notes: marker,
        status: 'pending',
        labStatus: item.type === 'laboratory' ? 'EN_ATTENTE_PAIEMENT' : undefined,
        history: [{
          at: new Date(),
          userId: actor.id,
          userName: row.doctorName,
          action: 'PRESCRIPTION',
          from: '',
          to: 'EN_ATTENTE_PAIEMENT',
          comment: 'Examen prescrit avec la consultation — en attente de paiement',
        }],
      });
      exams.push(created);
    }
  }
  const billable: Array<{ examId: string; kind: 'surgery' | 'service'; catalogItemId: string; currency: string }> = [];
  let unpriced = 0;
  for (const exam of exams) {
    const item = matched.find((entry) => sameName(entry.name, exam.name));
    if (!item) continue;
    try {
      const quote = await quoteCatalogLine(actor, organizationId, item.kind, item.id, ip);
      billable.push({ examId: exam.id, kind: item.kind, catalogItemId: item.id, currency: quote.currency });
    } catch (error) {
      if (!isUnpriced(error)) throw error;
      unpriced += 1;
    }
  }
  const invoiceIds = new Set<string>((row.examInvoiceIds ?? []).map((id) => id.toString()));
  const fresh: typeof billable = [];
  for (const line of billable) {
    const existing = await PatientCharge.findOne({ organizationId, originModule: 'exam', originId: line.examId }).select('invoiceId');
    if (existing?.invoiceId) {
      invoiceIds.add(String(existing.invoiceId));
    } else {
      fresh.push(line);
    }
  }
  const byCurrency = new Map<string, typeof billable>();
  for (const line of fresh) {
    const group = byCurrency.get(line.currency) ?? [];
    group.push(line);
    byCurrency.set(line.currency, group);
  }
  for (const [currency, group] of byCurrency) {
    const invoice = await openDraftInvoice(
      actor,
      organizationId,
      row.patientId.toString(),
      currency,
      'Examens prescrits en consultation. Après paiement, transmission automatique au laboratoire.',
      ip
    );
    for (const line of group) {
      await recordCharge(actor, organizationId, {
        patientId: row.patientId.toString(),
        originModule: 'exam',
        originId: line.examId,
        catalogKind: line.kind,
        catalogItemId: line.catalogItemId,
        quantity: 1,
        prescriberName: row.doctorName,
        invoiceId: invoice.id,
      }, ip);
    }
    invoiceIds.add(invoice.id);
  }
  const invoiceNumbers: string[] = [];
  for (const invoiceId of invoiceIds) {
    const current = await Invoice.findById(invoiceId).select('status items invoiceNumber');
    if (!current || !current.items.length) continue;
    const finalized = current.status === 'draft'
      ? await finalizeInvoice(actor, organizationId, invoiceId, ip)
      : { id: invoiceId, invoiceNumber: current.invoiceNumber };
    if (!invoiceNumbers.includes(finalized.invoiceNumber)) invoiceNumbers.push(finalized.invoiceNumber);
  }
  row.set('examInvoiceIds', [...invoiceIds]);
  row.set('handoffAt', new Date());
  await row.save();
  const ordonnance = Boolean(row.prescription?.trim()) || Boolean(await Prescription.exists({ organizationId, consultationId: row._id }));
  if (invoiceNumbers.length) {
    await notifyRoles({
      organizationId,
      roles: [ROLES.RECEPTIONIST, ROLES.HOSPITAL_ADMIN, ROLES.ACCOUNTANT],
      type: 'billing',
      title: 'Facture d\'examens à encaisser',
      message: `${row.patientName} : facture ${invoiceNumbers.join(', ')} envoyée à la réception.`,
    });
  } else if (ordonnance) {
    await sendPrescription(actor, organizationId, row);
  }
  return {
    examCount: exams.length,
    invoiceNumbers,
    unpriced,
    pharmacyAfterPayment: ordonnance && invoiceNumbers.length > 0,
    pharmacyNow: ordonnance && invoiceNumbers.length === 0,
  };
}

/** Transmet au laboratoire les examens liés à une facture dès confirmation du paiement (idempotent). */
export async function releaseLabExamsForPaidInvoice(actor: AuthContext, organizationId: string, invoiceId: string) {
  const charges = await PatientCharge.find({
    organizationId,
    invoiceId,
    originModule: 'exam',
    realizationStatus: { $ne: 'cancelled' },
  }).select('originId');
  if (!charges.length) return { released: 0, examIds: [] as string[] };

  const examIds = [...new Set(charges.map((charge) => String(charge.originId)))];
  const exams = await Exam.find({
    _id: { $in: examIds },
    organizationId,
    type: 'laboratory',
    labStatus: 'EN_ATTENTE_PAIEMENT',
  });
  if (!exams.length) return { released: 0, examIds: [] as string[] };

  const now = new Date();
  const releasedIds: string[] = [];
  for (const exam of exams) {
    exam.set('labStatus', 'EN_ATTENTE');
    exam.set('status', 'pending');
    exam.history = [
      ...(exam.history || []),
      {
        at: now,
        userId: actor.id,
        userName: 'Réception',
        action: 'PAIEMENT',
        from: 'EN_ATTENTE_PAIEMENT',
        to: 'EN_ATTENTE',
        comment: 'Paiement confirmé — transmis au laboratoire',
      },
    ];
    await exam.save();
    releasedIds.push(exam.id);
    await notifyRoles({
      organizationId,
      roles: [ROLES.LABORANTIN],
      type: 'exam_result',
      relatedId: exam.id,
      title: 'Nouvelle demande d\'examen',
      message: `${exam.name} pour ${exam.patientName} est payé et attend le laboratoire.`,
    });
  }
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'LAB_RELEASED_AFTER_PAYMENT',
    resourceType: 'invoice',
    resourceId: invoiceId,
    success: true,
    metadata: { examIds: releasedIds, count: releasedIds.length },
  });
  return { released: releasedIds.length, examIds: releasedIds };
}

const LAB_DONE = new Set(['VALIDE', 'ANNULE', 'REJETE']);

/**
 * Libère l'ordonnance vers la pharmacie quand :
 * - toutes les factures d'examens de la consultation sont payées ou annulées
 * - et tous les examens de laboratoire de la consultation sont terminés (validés / annulés / rejetés)
 * S'il n'y a aucun examen labo, la pharmacie peut partir dès que les factures sont soldées.
 */
export async function releasePharmacyForPaidInvoice(actor: AuthContext, organizationId: string, invoiceId: string) {
  const row = await Consultation.findOne({
    organizationId,
    examInvoiceIds: invoiceId,
    pharmacyReleasedAt: null,
  });
  if (!row) return false;
  return tryReleasePharmacyForConsultation(actor, organizationId, row as unknown as ConsultationRow);
}

export async function tryReleasePharmacyForConsultation(
  actor: AuthContext,
  organizationId: string,
  row: ConsultationRow,
) {
  if (row.pharmacyReleasedAt) return false;
  const invoiceIds = (row.examInvoiceIds ?? []).map((id) => id.toString());
  if (invoiceIds.length) {
    const invoices = await Invoice.find({ _id: { $in: invoiceIds } }).select('status');
    if (invoices.some((invoice) => invoice.status !== 'paid' && invoice.status !== 'cancelled')) {
      return false;
    }
  }
  const marker = `Consultation ${row.id}`;
  const labExams = await Exam.find({
    organizationId,
    patientId: row.patientId,
    notes: marker,
    type: 'laboratory',
  }).select('labStatus');
  if (labExams.some((exam) => !LAB_DONE.has(exam.labStatus || ''))) {
    return false;
  }
  const sent = await sendPrescription(actor, organizationId, row);
  if (!sent && !row.pharmacyReleasedAt) {
    row.set('pharmacyReleasedAt', new Date());
    await row.save();
  }
  return sent;
}

export async function tryReleasePharmacyAfterLabValidation(
  actor: AuthContext,
  organizationId: string,
  exam: { id: string; patientId: { toString(): string }; notes?: string | null },
) {
  const match = exam.notes?.trim().match(/^Consultation ([a-f0-9]{24})$/i);
  if (!match) return false;
  const row = await Consultation.findOne({
    _id: match[1],
    organizationId,
    pharmacyReleasedAt: null,
  });
  if (!row) return false;
  return tryReleasePharmacyForConsultation(actor, organizationId, row as unknown as ConsultationRow);
}
