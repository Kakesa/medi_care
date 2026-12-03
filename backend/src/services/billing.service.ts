import { ROLES } from '../config/permissions.js';
import { resolveCategory } from '../domain/billingCategories.js';
import { BillableService } from '../models/BillableService.js';
import { Invoice } from '../models/Invoice.js';
import { Patient } from '../models/Patient.js';
import { organizationCurrency } from './catalog.service.js';
import { ApiError } from '../utils/ApiError.js';
import { dateOnly, utcDayBounds } from '../utils/dates.js';
import { paginated, readPagination } from '../utils/pagination.js';
import type { AuthContext } from '../types/express.js';
import { ownPatientId, requireOwned, requireVisiblePatient } from './access.service.js';
import { recordAudit } from './audit.service.js';
import { priceSurgicalAct } from './surgery.service.js';

interface ItemInput {
  description?: string;
  quantity: number;
  unitPrice?: number;
  type?: string;
  category?: string;
  catalogItemId?: string;
  surgicalActId?: string;
  referenceId?: string;
}

function toInvoiceDto(row: {
  id?: string;
  _id: { toString(): string };
  invoiceNumber: string;
  patientId: { toString(): string };
  patientName: string;
  date: Date;
  dueDate: Date;
  items: Array<{
    id?: string;
    _id?: { toString(): string };
    description: string;
    quantity: number;
    unitPrice: number;
    total: number;
    type?: string;
    category?: string | null;
    catalogItemId?: { toString(): string } | null;
    serviceCode?: string | null;
    unit?: string | null;
    source?: string | null;
    surgicalActId?: { toString(): string } | null;
    detail?: string | null;
    referenceId?: string | null;
    chargeId?: { toString(): string } | null;
    prescriberName?: string | null;
    prescribedAt?: Date | null;
    realizationStatus?: string | null;
    originModule?: string | null;
  }>;
  currency?: string;
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  status: string;
  paymentMethod?: string | null;
  paymentReference?: string | null;
  finalizedAt?: Date | null;
  paidAt?: Date | null;
  notes?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}, patient?: { address?: string | null; phone?: string | null }) {
  const status = row.status === 'pending' && row.dueDate < new Date() ? 'overdue' : row.status;
  return {
    id: row.id ?? row._id.toString(),
    invoiceNumber: row.invoiceNumber,
    patientId: row.patientId.toString(),
    patientName: row.patientName,
    patientAddress: patient?.address || undefined,
    patientPhone: patient?.phone || undefined,
    items: row.items.map((item, index) => ({
      id: item.id || item._id?.toString() || `item-${index}`,
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      total: item.total,
      type: item.type || 'service',
      category: resolveCategory(item),
      catalogItemId: item.catalogItemId?.toString(),
      serviceCode: item.serviceCode || undefined,
      unit: item.unit || undefined,
      source: item.source || 'manual',
      surgicalActId: item.surgicalActId?.toString(),
      detail: item.detail || undefined,
      referenceId: item.referenceId,
      chargeId: item.chargeId?.toString(),
      prescriberName: item.prescriberName || undefined,
      prescribedAt: item.prescribedAt || undefined,
      realizationStatus: item.realizationStatus || undefined,
      originModule: item.originModule || undefined,
    })),
    subtotal: row.subtotal,
    tax: row.tax,
    discount: row.discount,
    total: row.total,
    currency: row.currency || 'EUR',
    paidAmount: status === 'paid' ? row.total : 0,
    balance: status === 'paid' || status === 'cancelled' ? 0 : row.total,
    status,
    paymentMethod: row.paymentMethod || undefined,
    paymentReference: row.paymentReference || undefined,
    finalizedAt: row.finalizedAt || undefined,
    paidAt: row.paidAt,
    dueDate: dateOnly(row.dueDate),
    notes: row.notes || undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function priceItems(organizationId: string, actor: AuthContext, items: ItemInput[], ip?: string) {
  const priced = [];
  const seenActs = new Set<string>();
  for (const item of items) {
    if (item.surgicalActId && item.catalogItemId) {
      throw new ApiError(400, 'Une ligne ne peut pas être à la fois un acte chirurgical et une prestation du catalogue', 'VALIDATION_ERROR');
    }
    if (item.surgicalActId) {
      if (seenActs.has(item.surgicalActId)) {
        throw new ApiError(409, 'Cet acte chirurgical est déjà présent sur la facture', 'DUPLICATE_ACT');
      }
      seenActs.add(item.surgicalActId);
      priced.push(await priceSurgicalAct(actor, organizationId, item.surgicalActId, item.quantity, ip));
      continue;
    }
    if (item.catalogItemId) {
      const service = await requireOwned(BillableService, item.catalogItemId, organizationId, actor, 'billable_service', ip);
      if (!service.active) {
        throw new ApiError(409, `La prestation ${service.code} n'est plus active`, 'SERVICE_INACTIVE');
      }
      const currency = await organizationCurrency(organizationId);
      if (service.currency !== currency) {
        throw new ApiError(
          409,
          `La prestation ${service.code} est tarifée en ${service.currency}. Mettez à jour son prix dans la devise de l'établissement.`,
          'CURRENCY_MISMATCH'
        );
      }
      priced.push({
        description: service.name,
        quantity: item.quantity,
        unitPrice: service.unitPrice,
        total: item.quantity * service.unitPrice,
        type: 'service',
        category: service.category,
        catalogItemId: service._id,
        serviceCode: service.code,
        unit: service.unit,
        source: 'catalog',
        referenceId: item.referenceId,
      });
      continue;
    }
    const description = item.description?.trim();
    if (!description) throw new ApiError(400, 'Chaque ligne manuelle doit avoir une description', 'VALIDATION_ERROR');
    const unitPrice = item.unitPrice ?? 0;
    priced.push({
      description,
      quantity: item.quantity,
      unitPrice,
      total: item.quantity * unitPrice,
      type: item.type || 'service',
      category: resolveCategory(item),
      source: 'manual',
      referenceId: item.referenceId,
    });
  }
  const subtotal = priced.reduce((sum, item) => sum + item.total, 0);
  return { items: priced, subtotal, tax: 0, discount: 0, total: subtotal };
}

async function nextNumber(organizationId: string) {
  const year = new Date().getUTCFullYear();
  const count = await Invoice.countDocuments({
    organizationId,
    invoiceNumber: new RegExp(`^FAC-${year}-`),
  });
  return `FAC-${year}-${String(count + 1).padStart(3, '0')}`;
}

async function markOverdue(organizationId: string) {
  await Invoice.updateMany(
    { organizationId, status: 'pending', dueDate: { $lt: new Date() } },
    { status: 'overdue' }
  );
}

export async function billingPatients(organizationId: string) {
  const rows = await Patient.find({ organizationId, archivedAt: null })
    .select('firstName lastName')
    .sort({ lastName: 1, firstName: 1 })
    .limit(100);
  return rows.map((row) => ({
    id: row.id,
    firstName: row.firstName,
    lastName: row.lastName,
  }));
}

export async function listMyInvoices(actor: AuthContext, organizationId: string) {
  const patientId = await ownPatientId(actor, organizationId);
  if (!patientId) return [];
  await markOverdue(organizationId);
  const rows = await Invoice.find({
    organizationId,
    patientId,
    status: { $in: ['pending', 'overdue', 'paid'] },
  }).sort({ createdAt: -1 }).limit(100);
  return rows.map((row) => toInvoiceDto(row));
}

export async function listInvoices(
  organizationId: string,
  query: { page?: number; limit?: number; status?: string; patientId?: string; startDate?: string; endDate?: string },
  actor?: AuthContext,
) {
  await markOverdue(organizationId);
  const { page, limit, skip } = readPagination(query);
  const filter: Record<string, unknown> = { organizationId };
  if (query.status) filter.status = query.status;
  if (query.patientId) filter.patientId = query.patientId;
  if (query.startDate || query.endDate) {
    const date: Record<string, Date> = {};
    if (query.startDate) date.$gte = utcDayBounds(query.startDate).start;
    if (query.endDate) date.$lt = utcDayBounds(query.endDate).end;
    filter.date = date;
  }
  // La réception ne gère pas les factures médicaments (paiement à la pharmacie).
  if (actor?.role === ROLES.RECEPTIONIST) {
    filter.$nor = [
      { 'items.originModule': 'pharmacy' },
      { 'items.source': 'pharmacy' },
      { 'items.category': 'MEDICAMENT' },
      { notes: /ordonnance pharmaceutique/i },
    ];
  }
  const [rows, total] = await Promise.all([
    Invoice.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Invoice.countDocuments(filter),
  ]);
  return paginated(rows.map((row) => toInvoiceDto(row)), total, page, limit);
}

export async function getInvoice(actor: AuthContext, organizationId: string, id: string, ip?: string) {
  await markOverdue(organizationId);
  const row = await requireOwned(Invoice, id, organizationId, actor, 'invoice', ip);
  return toInvoiceDto(row);
}

export async function createInvoice(
  actor: AuthContext,
  organizationId: string,
  input: { patientId: string; items: ItemInput[]; dueDate?: Date; notes?: string },
  ip?: string
) {
  const patient = await requireVisiblePatient(actor, organizationId, input.patientId, ip);
  const priced = await priceItems(organizationId, actor, input.items, ip);
  const currency = await organizationCurrency(organizationId);
  const due = input.dueDate ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const row = await Invoice.create({
    organizationId,
    invoiceNumber: await nextNumber(organizationId),
    patientId: patient._id,
    patientName: `${patient.firstName} ${patient.lastName}`,
    date: new Date(),
    dueDate: due,
    ...priced,
    currency,
    status: 'draft',
    notes: input.notes?.trim(),
    createdBy: actor.id,
  });
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'INVOICE_CREATED',
    resourceType: 'invoice',
    resourceId: row.id,
    success: true,
    ip,
  });
  return toInvoiceDto(row, patient);
}

export async function updateInvoice(
  actor: AuthContext,
  organizationId: string,
  id: string,
  input: Partial<{ items: ItemInput[]; dueDate: Date; notes: string }>,
  ip?: string
) {
  const row = await requireOwned(Invoice, id, organizationId, actor, 'invoice', ip);
  if (row.status !== 'draft') {
    throw new ApiError(409, 'Une facture finalisée ne peut plus être modifiée', 'INVOICE_LOCKED');
  }
  if (input.items) {
    const priced = await priceItems(organizationId, actor, input.items, ip);
    row.items = priced.items;
    row.subtotal = priced.subtotal;
    row.tax = 0;
    row.discount = 0;
    row.total = priced.total;
  }
  if (input.dueDate) row.dueDate = input.dueDate;
  if (input.notes !== undefined) row.notes = input.notes.trim();
  await row.save();
  return toInvoiceDto(row);
}

export async function payInvoice(
  actor: AuthContext,
  organizationId: string,
  id: string,
  paymentMethod: 'cash' | 'card' | 'transfer' | 'insurance',
  ip?: string,
  paymentReference?: string
) {
  await markOverdue(organizationId);
  const row = await requireOwned(Invoice, id, organizationId, actor, 'invoice', ip);
  if (row.status === 'paid') {
    return toInvoiceDto(row);
  }
  if (row.status === 'draft') {
    throw new ApiError(409, 'Finalisez la facture avant de l\'encaisser', 'INVOICE_NOT_FINALIZED');
  }
  if (row.status === 'cancelled') {
    throw new ApiError(409, 'Une facture annulée ne peut pas être encaissée', 'INVOICE_LOCKED');
  }
  // Les médicaments se paient à la pharmacie, pas à la réception.
  if (actor.role === ROLES.RECEPTIONIST) {
    const { isPharmacyOnlyInvoice } = await import('./prescriptionBilling.service.js');
    if (isPharmacyOnlyInvoice(row)) {
      throw new ApiError(403, 'Cette facture de médicaments doit être encaissée à la pharmacie', 'PAY_AT_PHARMACY');
    }
  }
  row.status = 'paid';
  row.paymentMethod = paymentMethod;
  row.paymentReference = paymentReference?.trim() || undefined;
  row.paidAt = new Date();
  row.paidBy = actor.id;
  await row.save();
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'INVOICE_PAID',
    resourceType: 'invoice',
    resourceId: id,
    success: true,
    ip,
    metadata: { paymentMethod },
  });
  return toInvoiceDto(row);
}

export async function finalizeInvoice(actor: AuthContext, organizationId: string, id: string, ip?: string) {
  const row = await requireOwned(Invoice, id, organizationId, actor, 'invoice', ip);
  if (row.status === 'pending' || row.status === 'overdue') {
    return toInvoiceDto(row);
  }
  if (row.status !== 'draft') {
    throw new ApiError(409, 'Cette facture ne peut plus être finalisée', 'INVOICE_LOCKED');
  }
  if (!row.items.length) {
    throw new ApiError(400, 'La facture doit contenir au moins une ligne', 'VALIDATION_ERROR');
  }
  row.status = 'pending';
  row.finalizedAt = new Date();
  await row.save();
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'INVOICE_FINALIZED',
    resourceType: 'invoice',
    resourceId: id,
    success: true,
    ip,
  });
  return toInvoiceDto(row);
}

export async function cancelInvoice(actor: AuthContext, organizationId: string, id: string, ip?: string) {
  const row = await requireOwned(Invoice, id, organizationId, actor, 'invoice', ip);
  if (row.status === 'paid') {
    throw new ApiError(409, 'Une facture payée ne peut pas être annulée', 'INVOICE_LOCKED');
  }
  row.status = 'cancelled';
  await row.save();
  return toInvoiceDto(row);
}

export async function deleteInvoice(actor: AuthContext, organizationId: string, id: string, ip?: string) {
  await cancelInvoice(actor, organizationId, id, ip);
}

export async function invoicesByPatient(actor: AuthContext, organizationId: string, patientId: string, ip?: string) {
  await requireVisiblePatient(actor, organizationId, patientId, ip);
  await markOverdue(organizationId);
  const rows = await Invoice.find({ organizationId, patientId }).sort({ createdAt: -1 });
  return rows.map((row) => toInvoiceDto(row));
}

export async function overdueInvoices(organizationId: string) {
  await markOverdue(organizationId);
  const rows = await Invoice.find({ organizationId, status: 'overdue' }).sort({ dueDate: 1 });
  return rows.map((row) => toInvoiceDto(row));
}

export async function invoiceStats(organizationId: string) {
  await markOverdue(organizationId);
  const rows = await Invoice.find({ organizationId, status: { $ne: 'cancelled' } });
  return {
    totalRevenue: rows.filter((row) => row.status === 'paid').reduce((sum, row) => sum + row.total, 0),
    pendingAmount: rows.filter((row) => row.status === 'pending').reduce((sum, row) => sum + row.total, 0),
    overdueAmount: rows.filter((row) => row.status === 'overdue').reduce((sum, row) => sum + row.total, 0),
    invoiceCount: rows.length,
  };
}

export async function generateInvoiceNumber(organizationId: string) {
  return { invoiceNumber: await nextNumber(organizationId) };
}
