import { ROLES } from '../config/permissions.js';
import {
  hasLabConsumablePermission,
  LAB_CONSUMABLE_CATEGORIES,
  LAB_CONSUMABLE_PERMISSIONS,
  LAB_WAREHOUSE,
} from '../domain/labConsumablePermissions.js';
import { Exam } from '../models/Exam.js';
import { LabConsumableRequest } from '../models/LabConsumableRequest.js';
import { LabExamConsumableRecipe } from '../models/LabExamConsumableRecipe.js';
import { PharmacyProduct } from '../models/PharmacyProduct.js';
import { StockLot } from '../models/StockLot.js';
import { StockMovement } from '../models/StockMovement.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import type { AuthContext } from '../types/express.js';
import { requireOwned } from './access.service.js';
import { recordAudit } from './audit.service.js';
import { organizationCurrency } from './catalog.service.js';
import { notifyRoles } from './notification.service.js';
import { postStock } from './stock.service.js';

function assertPerm(actor: AuthContext, permission: (typeof LAB_CONSUMABLE_PERMISSIONS)[keyof typeof LAB_CONSUMABLE_PERMISSIONS]) {
  if (!hasLabConsumablePermission(actor.role, permission)) {
    throw new ApiError(403, 'Permission refusée', 'FORBIDDEN');
  }
}

async function actorLabel(actor: AuthContext) {
  const user = await User.findById(actor.id).select('firstName lastName');
  return user ? `${user.firstName} ${user.lastName}` : actor.role;
}

function labProductFilter(organizationId: string, extra: Record<string, unknown> = {}) {
  return {
    organizationId,
    kind: 'consumable',
    location: LAB_WAREHOUSE,
    archivedAt: null,
    ...extra,
  };
}

type ConservationInput = {
  temperatureMin?: number | null;
  temperatureMax?: number | null;
  temperatureUnit?: 'C' | 'F';
  lightSensitive?: boolean;
  humidityNote?: string;
  storageInstructions?: string;
};

type CatalogHistoryEntry = {
  at?: Date;
  userId?: { toString(): string } | string;
  userName?: string;
  action: string;
  detail?: string;
  changes?: Array<{ field: string; from?: unknown; to?: unknown }>;
};

function conservationDto(row?: ConservationInput | null) {
  if (!row) {
    return {
      temperatureMin: null as number | null,
      temperatureMax: null as number | null,
      temperatureUnit: 'C' as const,
      lightSensitive: false,
      humidityNote: '',
      storageInstructions: '',
    };
  }
  return {
    temperatureMin: row.temperatureMin ?? null,
    temperatureMax: row.temperatureMax ?? null,
    temperatureUnit: row.temperatureUnit === 'F' ? 'F' as const : 'C' as const,
    lightSensitive: Boolean(row.lightSensitive),
    humidityNote: row.humidityNote || '',
    storageInstructions: row.storageInstructions || '',
  };
}

function normalizeConservation(input?: ConservationInput | null) {
  if (!input) return undefined;
  const next = {
    temperatureMin: input.temperatureMin == null ? undefined : Number(input.temperatureMin),
    temperatureMax: input.temperatureMax == null ? undefined : Number(input.temperatureMax),
    temperatureUnit: (input.temperatureUnit === 'F' ? 'F' : 'C') as 'C' | 'F',
    lightSensitive: Boolean(input.lightSensitive),
    humidityNote: input.humidityNote?.trim() || '',
    storageInstructions: input.storageInstructions?.trim() || '',
  };
  if (
    next.temperatureMin != null
    && next.temperatureMax != null
    && next.temperatureMin > next.temperatureMax
  ) {
    throw new ApiError(400, 'Plage de température invalide', 'VALIDATION_ERROR');
  }
  return next;
}

function catalogHistoryDto(entries?: CatalogHistoryEntry[]) {
  return (entries || []).slice(-50).reverse().map((entry) => ({
    at: entry.at,
    userId: typeof entry.userId === 'string' ? entry.userId : entry.userId?.toString(),
    userName: entry.userName || '',
    action: entry.action,
    detail: entry.detail || '',
    changes: (entry.changes || []).map((change) => ({
      field: change.field,
      from: change.from ?? null,
      to: change.to ?? null,
    })),
  }));
}

function productDto(row: {
  id: string;
  name: string;
  sku?: string;
  category: string;
  description?: string;
  unit: string;
  saleUnit?: string;
  storageUnit?: string;
  quantity: number;
  minStock: number;
  maxStock?: number;
  alertStock?: number;
  active?: boolean;
  status: string;
  supplier?: string;
  conservation?: ConservationInput | null;
  catalogHistory?: CatalogHistoryEntry[];
  createdAt?: Date;
  updatedAt?: Date;
}, options?: { includeCosts?: boolean; purchasePrice?: number; price?: number; includeHistory?: boolean }) {
  return {
    id: row.id,
    name: row.name,
    code: row.sku || '',
    category: row.category,
    description: row.description || '',
    unit: row.unit,
    usageUnit: row.saleUnit || row.unit,
    storageUnit: row.storageUnit || row.unit,
    quantity: row.quantity,
    minStock: row.minStock,
    maxStock: row.maxStock || 0,
    alertStock: row.alertStock || 0,
    active: row.active !== false,
    status: row.status,
    supplier: row.supplier || '',
    warehouse: LAB_WAREHOUSE,
    conservation: conservationDto(row.conservation),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ...(options?.includeHistory ? { catalogHistory: catalogHistoryDto(row.catalogHistory) } : {}),
    ...(options?.includeCosts
      ? { purchasePrice: options.purchasePrice ?? 0, price: options.price ?? 0 }
      : {}),
  };
}

function recipeDto(row: {
  id: string;
  examName: string;
  catalogKind?: string;
  catalogItemId?: { toString(): string } | null;
  active?: boolean;
  lines: Array<{
    id?: string;
    _id?: { toString(): string };
    productId: { toString(): string };
    quantityPerExam: number;
    unit: string;
    active?: boolean;
  }>;
  createdAt?: Date;
  updatedAt?: Date;
}) {
  return {
    id: row.id,
    examName: row.examName,
    catalogKind: row.catalogKind || 'free',
    catalogItemId: row.catalogItemId?.toString(),
    active: row.active !== false,
    lines: row.lines.map((line) => ({
      id: line.id || line._id?.toString(),
      productId: line.productId.toString(),
      quantityPerExam: line.quantityPerExam,
      unit: line.unit,
      active: line.active !== false,
    })),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listLabConsumableMeta(actor: AuthContext) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.VIEW);
  return {
    categories: [...LAB_CONSUMABLE_CATEGORIES],
    warehouse: LAB_WAREHOUSE,
    permissions: {
      canManage: hasLabConsumablePermission(actor.role, LAB_CONSUMABLE_PERMISSIONS.MANAGE),
      canReceive: hasLabConsumablePermission(actor.role, LAB_CONSUMABLE_PERMISSIONS.RECEIVE),
      canAssociate: hasLabConsumablePermission(actor.role, LAB_CONSUMABLE_PERMISSIONS.ASSOCIATE_EXAM),
      canAdjust: hasLabConsumablePermission(actor.role, LAB_CONSUMABLE_PERMISSIONS.ADJUST_STOCK),
      canValidateAdjustment: hasLabConsumablePermission(actor.role, LAB_CONSUMABLE_PERMISSIONS.VALIDATE_ADJUSTMENT),
      canRequestRestock: hasLabConsumablePermission(actor.role, LAB_CONSUMABLE_PERMISSIONS.REQUEST_RESTOCK),
      canSubmitInventory: hasLabConsumablePermission(actor.role, LAB_CONSUMABLE_PERMISSIONS.SUBMIT_INVENTORY),
      canViewReports: hasLabConsumablePermission(actor.role, LAB_CONSUMABLE_PERMISSIONS.VIEW_REPORTS),
      canReportWaste: hasLabConsumablePermission(actor.role, LAB_CONSUMABLE_PERMISSIONS.REPORT_WASTE),
    },
  };
}

function requestDto(row: {
  id: string;
  kind: string;
  status: string;
  reason?: string;
  lines: Array<{
    id?: string;
    _id?: { toString(): string };
    productId: { toString(): string };
    productName?: string;
    lotId?: { toString(): string } | null;
    lotNumber?: string;
    theoreticalQty?: number | null;
    countedQty?: number | null;
    requestedQty?: number | null;
    unit?: string;
    note?: string;
  }>;
  submittedByName?: string;
  submittedAt?: Date;
  decidedByName?: string;
  decidedAt?: Date | null;
  decisionComment?: string;
  appliedMovementIds?: Array<{ toString(): string }>;
  createdAt?: Date;
}) {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    reason: row.reason || '',
    lines: row.lines.map((line) => ({
      id: line.id || line._id?.toString(),
      productId: line.productId.toString(),
      productName: line.productName || '',
      lotId: line.lotId?.toString(),
      lotNumber: line.lotNumber || '',
      theoreticalQty: line.theoreticalQty ?? null,
      countedQty: line.countedQty ?? null,
      requestedQty: line.requestedQty ?? null,
      variance: line.countedQty != null && line.theoreticalQty != null
        ? line.countedQty - line.theoreticalQty
        : null,
      unit: line.unit || '',
      note: line.note || '',
    })),
    submittedByName: row.submittedByName || '',
    submittedAt: row.submittedAt,
    decidedByName: row.decidedByName || '',
    decidedAt: row.decidedAt || undefined,
    decisionComment: row.decisionComment || '',
    appliedMovementIds: (row.appliedMovementIds || []).map((id) => id.toString()),
    createdAt: row.createdAt,
  };
}

export async function listLabConsumables(actor: AuthContext, organizationId: string, query?: { active?: string; category?: string }) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.VIEW);
  const filter = labProductFilter(organizationId);
  if (query?.active === 'true') Object.assign(filter, { active: true });
  if (query?.active === 'false') Object.assign(filter, { active: false });
  if (query?.category) Object.assign(filter, { category: query.category });
  const rows = await PharmacyProduct.find(filter).sort({ name: 1 }).limit(500);
  const includeCosts = actor.role === ROLES.HOSPITAL_ADMIN;
  return rows.map((row) => productDto(row, {
    includeCosts,
    purchasePrice: includeCosts ? row.purchasePrice : undefined,
    price: includeCosts ? row.price : undefined,
  }));
}

export async function getLabConsumable(actor: AuthContext, organizationId: string, id: string, ip?: string) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.VIEW);
  const row = await requireOwned(PharmacyProduct, id, organizationId, actor, 'pharmacy_product', ip);
  if (row.kind !== 'consumable' || row.location !== LAB_WAREHOUSE || row.archivedAt) {
    throw new ApiError(404, 'Consommable introuvable', 'NOT_FOUND');
  }
  const lots = await StockLot.find({
    organizationId,
    productId: row._id,
    warehouse: LAB_WAREHOUSE,
    quantityRemaining: { $gt: 0 },
  }).sort({ expiresAt: 1, receivedAt: 1 });
  const includeCosts = actor.role === ROLES.HOSPITAL_ADMIN;
  return {
    ...productDto(row, {
      includeCosts,
      includeHistory: true,
      purchasePrice: includeCosts ? row.purchasePrice : undefined,
      price: includeCosts ? row.price : undefined,
    }),
    lots: lots.map((lot) => ({
      id: lot.id,
      lotNumber: lot.lotNumber,
      quantityRemaining: lot.quantityRemaining,
      quantityReceived: lot.quantityReceived,
      expiresAt: lot.expiresAt,
      receivedAt: lot.receivedAt,
      status: lot.status,
      supplierName: lot.supplierName || '',
      receiptDocument: includeCosts ? lot.receiptDocument || '' : undefined,
    })),
  };
}

export async function createLabConsumable(
  actor: AuthContext,
  organizationId: string,
  input: {
    name: string;
    code?: string;
    category: string;
    description?: string;
    unit: string;
    usageUnit?: string;
    minStock: number;
    maxStock?: number;
    alertStock?: number;
    supplier?: string;
    active?: boolean;
    conservation?: ConservationInput;
  },
  ip?: string,
) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.MANAGE);
  const currency = await organizationCurrency(organizationId);
  const name = await actorLabel(actor);
  const conservation = normalizeConservation(input.conservation) || {
    temperatureUnit: 'C' as const,
    lightSensitive: false,
    humidityNote: '',
    storageInstructions: '',
  };
  const row = await PharmacyProduct.create({
    organizationId,
    name: input.name.trim(),
    sku: input.code?.trim().toUpperCase() || '',
    category: input.category.trim(),
    description: input.description?.trim() || '',
    unit: input.unit.trim(),
    saleUnit: input.usageUnit?.trim() || input.unit.trim(),
    storageUnit: input.unit.trim(),
    kind: 'consumable',
    location: LAB_WAREHOUSE,
    quantity: 0,
    reservedQuantity: 0,
    minStock: input.minStock,
    maxStock: input.maxStock ?? 0,
    alertStock: input.alertStock ?? input.minStock,
    price: 0,
    purchasePrice: 0,
    averageCost: 0,
    currency,
    supplier: input.supplier?.trim() || '',
    active: input.active !== false,
    status: 'out_of_stock',
    conservation,
    catalogHistory: [{
      at: new Date(),
      userId: actor.id,
      userName: name,
      action: 'CREATED',
      detail: 'Création du consommable',
      changes: [],
    }],
  });
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'LAB_CONSUMABLE_CREATED',
    resourceType: 'pharmacy_product',
    resourceId: row.id,
    success: true,
    ip,
  });
  return productDto(row, { includeCosts: true, includeHistory: true, purchasePrice: 0, price: 0 });
}

export async function updateLabConsumable(
  actor: AuthContext,
  organizationId: string,
  id: string,
  input: Partial<{
    name: string;
    code: string;
    category: string;
    description: string;
    unit: string;
    usageUnit: string;
    minStock: number;
    maxStock: number;
    alertStock: number;
    supplier: string;
    active: boolean;
    conservation: ConservationInput;
  }>,
  ip?: string,
) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.MANAGE);
  const row = await requireOwned(PharmacyProduct, id, organizationId, actor, 'pharmacy_product', ip);
  if (row.kind !== 'consumable' || row.location !== LAB_WAREHOUSE) {
    throw new ApiError(404, 'Consommable introuvable', 'NOT_FOUND');
  }

  const changes: Array<{ field: string; from: unknown; to: unknown }> = [];
  const track = (field: string, from: unknown, to: unknown) => {
    if (JSON.stringify(from ?? null) !== JSON.stringify(to ?? null)) {
      changes.push({ field, from: from ?? null, to: to ?? null });
    }
  };

  if (input.name != null) {
    track('name', row.name, input.name.trim());
    row.name = input.name.trim();
  }
  if (input.code != null) {
    const next = input.code.trim().toUpperCase();
    track('code', row.sku || '', next);
    row.sku = next;
  }
  if (input.category != null) {
    track('category', row.category, input.category.trim());
    row.category = input.category.trim();
  }
  if (input.description != null) {
    track('description', row.description || '', input.description.trim());
    row.description = input.description.trim();
  }
  if (input.unit != null) {
    track('unit', row.unit, input.unit.trim());
    row.unit = input.unit.trim();
  }
  if (input.usageUnit != null) {
    track('usageUnit', row.saleUnit || '', input.usageUnit.trim());
    row.saleUnit = input.usageUnit.trim();
  }
  if (input.minStock != null) {
    track('minStock', row.minStock, input.minStock);
    row.minStock = input.minStock;
  }
  if (input.maxStock != null) {
    track('maxStock', row.maxStock || 0, input.maxStock);
    row.maxStock = input.maxStock;
  }
  if (input.alertStock != null) {
    track('alertStock', row.alertStock || 0, input.alertStock);
    row.alertStock = input.alertStock;
  }
  if (input.supplier != null) {
    track('supplier', row.supplier || '', input.supplier.trim());
    row.supplier = input.supplier.trim();
  }
  if (input.active != null) {
    track('active', row.active !== false, input.active);
    row.active = input.active;
  }
  if (input.conservation != null) {
    const next = normalizeConservation(input.conservation)!;
    track('conservation', conservationDto(row.conservation as ConservationInput), conservationDto(next));
    row.conservation = next as typeof row.conservation;
  }

  if (changes.length) {
    const name = await actorLabel(actor);
    const action = input.active === false
      ? 'DEACTIVATED'
      : input.active === true && changes.some((c) => c.field === 'active')
        ? 'ACTIVATED'
        : 'UPDATED';
    row.catalogHistory = [
      ...(row.catalogHistory || []),
      {
        at: new Date(),
        userId: actor.id as never,
        userName: name,
        action,
        detail: changes.map((c) => c.field).join(', '),
        changes,
      },
    ] as typeof row.catalogHistory;
  }

  await row.save();
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'LAB_CONSUMABLE_UPDATED',
    resourceType: 'pharmacy_product',
    resourceId: row.id,
    success: true,
    ip,
    metadata: { fields: changes.map((c) => c.field) },
  });
  return productDto(row, {
    includeCosts: true,
    includeHistory: true,
    purchasePrice: row.purchasePrice,
    price: row.price,
  });
}

export async function receiveLabConsumable(
  actor: AuthContext,
  organizationId: string,
  id: string,
  input: {
    quantity: number;
    lotNumber: string;
    expiresAt?: string | Date | null;
    supplierName?: string;
    receiptDocument?: string;
    purchasePrice?: number;
    reason?: string;
    requestId?: string;
  },
  ip?: string,
) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.RECEIVE);
  const row = await requireOwned(PharmacyProduct, id, organizationId, actor, 'pharmacy_product', ip);
  if (row.kind !== 'consumable' || row.location !== LAB_WAREHOUSE || row.active === false) {
    throw new ApiError(404, 'Consommable introuvable', 'NOT_FOUND');
  }

  let linkedRequest: InstanceType<typeof LabConsumableRequest> | null = null;
  if (input.requestId) {
    linkedRequest = await requireOwned(
      LabConsumableRequest,
      input.requestId,
      organizationId,
      actor,
      'lab_consumable_request',
      ip,
    );
    if (linkedRequest.kind !== 'restock') {
      throw new ApiError(400, 'Seule une demande de réapprovisionnement peut être liée', 'VALIDATION_ERROR');
    }
    if (linkedRequest.status !== 'approved') {
      throw new ApiError(409, 'La demande doit être approuvée avant réception', 'REQUEST_NOT_APPROVED');
    }
    const coversProduct = linkedRequest.lines.some((line) => line.productId.toString() === row.id);
    if (!coversProduct) {
      throw new ApiError(400, 'Ce consommable n\'appartient pas à la demande liée', 'VALIDATION_ERROR');
    }
  }

  const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
  if (expiresAt && Number.isNaN(expiresAt.getTime())) {
    throw new ApiError(400, 'Date de péremption invalide', 'VALIDATION_ERROR');
  }
  if (expiresAt && expiresAt.getTime() < Date.now()) {
    throw new ApiError(409, 'Un lot périmé ne peut pas entrer en stock', 'LOT_EXPIRED');
  }
  const result = await postStock(actor, organizationId, {
    productId: row.id,
    quantity: input.quantity,
    direction: 'in',
    type: 'purchase_receipt',
    lotNumber: input.lotNumber.trim(),
    expiresAt,
    warehouse: LAB_WAREHOUSE,
    supplierName: input.supplierName?.trim() || row.supplier || '',
    receiptDocument: input.receiptDocument?.trim() || '',
    purchasePrice: input.purchasePrice ?? row.purchasePrice ?? 0,
    reason: input.reason?.trim()
      || (linkedRequest ? `Réception commande fournisseur (${linkedRequest.id})` : 'Réception consommable laboratoire'),
    sourceType: linkedRequest ? 'lab_restock_receipt' : 'lab_receipt',
    sourceId: linkedRequest?.id || row.id,
    idempotencyKey: `lab-recv:${row.id}:${input.lotNumber.trim()}:${input.quantity}:${input.receiptDocument || ''}:${Date.now()}`,
  }, ip);

  if (linkedRequest) {
    const name = await actorLabel(actor);
    linkedRequest.status = 'applied';
    linkedRequest.decidedBy = linkedRequest.decidedBy || (actor.id as never);
    linkedRequest.decidedByName = linkedRequest.decidedByName || name;
    linkedRequest.decidedAt = linkedRequest.decidedAt || new Date();
    linkedRequest.decisionComment = [
      linkedRequest.decisionComment || '',
      `Réception lot ${input.lotNumber.trim()} × ${input.quantity} par ${name}`,
    ].filter(Boolean).join(' · ');
    linkedRequest.appliedMovementIds = [
      ...(linkedRequest.appliedMovementIds || []),
      result.movement.id as never,
    ];
    await linkedRequest.save();
    await recordAudit({
      actorId: actor.id,
      actorRole: actor.role,
      organizationId,
      action: 'LAB_RESTOCK_RECEIVED',
      resourceType: 'lab_consumable_request',
      resourceId: linkedRequest.id,
      success: true,
      ip,
      metadata: { productId: row.id, quantity: input.quantity, lotNumber: input.lotNumber.trim() },
    });
  }

  return {
    ...result,
    request: linkedRequest ? requestDto(linkedRequest) : undefined,
    product: await getLabConsumable(actor, organizationId, id, ip),
  };
}

export async function adjustLabConsumable(
  actor: AuthContext,
  organizationId: string,
  id: string,
  input: { quantity: number; direction: 'in' | 'out'; reason: string; lotNumber?: string },
  ip?: string,
) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.ADJUST_STOCK);
  if (!input.reason || input.reason.trim().length < 3) {
    throw new ApiError(400, 'Une justification est obligatoire', 'VALIDATION_ERROR');
  }
  const row = await requireOwned(PharmacyProduct, id, organizationId, actor, 'pharmacy_product', ip);
  if (row.kind !== 'consumable' || row.location !== LAB_WAREHOUSE) {
    throw new ApiError(404, 'Consommable introuvable', 'NOT_FOUND');
  }
  const result = await postStock(actor, organizationId, {
    productId: row.id,
    quantity: input.quantity,
    direction: input.direction,
    type: 'inventory_adjustment',
    lotNumber: input.lotNumber?.trim() || `ADJ-${Date.now()}`,
    warehouse: LAB_WAREHOUSE,
    reason: input.reason.trim(),
    sourceType: 'lab_adjustment',
    sourceId: row.id,
    idempotencyKey: `lab-adj:${row.id}:${input.direction}:${input.quantity}:${Date.now()}:${actor.id}`,
  }, ip);
  return result;
}

export async function listLabStockAlerts(actor: AuthContext, organizationId: string) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.VIEW);
  const products = await PharmacyProduct.find(labProductFilter(organizationId, { active: true }));
  const soon = new Date();
  soon.setDate(soon.getDate() + 30);
  const lots = await StockLot.find({
    organizationId,
    warehouse: LAB_WAREHOUSE,
    status: { $in: ['available', 'expired', 'blocked'] },
    productId: { $in: products.map((row) => row._id) },
  });
  const alerts: Array<{ type: string; productId: string; productName: string; message: string; lotNumber?: string; requestId?: string }> = [];
  for (const product of products) {
    if (product.quantity <= 0) {
      alerts.push({ type: 'out_of_stock', productId: product.id, productName: product.name, message: 'Stock nul' });
    } else if (product.quantity <= product.minStock) {
      alerts.push({
        type: 'low_stock',
        productId: product.id,
        productName: product.name,
        message: `Stock bas (${product.quantity} ≤ seuil ${product.minStock})`,
      });
    }
  }
  for (const lot of lots) {
    const product = products.find((row) => String(row._id) === String(lot.productId));
    if (!product) continue;
    if (lot.status === 'expired' || (lot.expiresAt && lot.expiresAt.getTime() < Date.now())) {
      alerts.push({
        type: 'expired',
        productId: product.id,
        productName: product.name,
        lotNumber: lot.lotNumber,
        message: `Lot ${lot.lotNumber} périmé`,
      });
    } else if (lot.expiresAt && lot.expiresAt.getTime() <= soon.getTime() && lot.quantityRemaining > 0) {
      alerts.push({
        type: 'expiring_soon',
        productId: product.id,
        productName: product.name,
        lotNumber: lot.lotNumber,
        message: `Lot ${lot.lotNumber} bientôt périmé`,
      });
    }
  }
  const pending = await LabConsumableRequest.find({ organizationId, status: 'pending' }).limit(50);
  for (const request of pending) {
    alerts.push({
      type: request.kind === 'inventory' ? 'inventory_pending' : 'restock_pending',
      productId: request.lines[0]?.productId?.toString() || '',
      productName: request.lines[0]?.productName || 'Demande labo',
      requestId: request.id,
      message: request.kind === 'inventory'
        ? `Inventaire en attente de validation (${request.submittedByName})`
        : `Réapprovisionnement en attente (${request.submittedByName})`,
    });
  }

  /** Commandes fournisseur validées : stock pas encore entré. */
  const awaitingReceipt = await LabConsumableRequest.find({
    organizationId,
    kind: 'restock',
    status: 'approved',
  }).limit(50);
  for (const request of awaitingReceipt) {
    for (const line of request.lines) {
      alerts.push({
        type: 'reception_pending',
        productId: line.productId?.toString() || '',
        productName: line.productName || 'Consommable',
        requestId: request.id,
        message: `Réception en attente : ${line.requestedQty || 0} ${line.unit || ''} (commande approuvée)`.trim(),
      });
    }
  }
  return alerts;
}

export async function listLabMovements(actor: AuthContext, organizationId: string, query?: { productId?: string; limit?: number }) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.VIEW_MOVEMENTS);
  const products = await PharmacyProduct.find(labProductFilter(organizationId)).select('_id name');
  const ids = products.map((row) => row._id);
  const filter: Record<string, unknown> = { organizationId, productId: { $in: ids } };
  if (query?.productId) filter.productId = query.productId;
  const rows = await StockMovement.find(filter).sort({ occurredAt: -1 }).limit(Math.min(query?.limit || 100, 300));
  const names = new Map(products.map((row) => [row.id, row.name]));
  const lotIds = [...new Set(rows.map((row) => row.lotId?.toString()).filter(Boolean))] as string[];
  const lots = lotIds.length
    ? await StockLot.find({ _id: { $in: lotIds }, organizationId }).select('lotNumber')
    : [];
  const lotNumbers = new Map(lots.map((lot) => [lot.id, lot.lotNumber]));
  return rows.map((row) => ({
    id: row.id,
    productId: row.productId.toString(),
    productName: names.get(row.productId.toString()) || '',
    lotId: row.lotId?.toString(),
    lotNumber: row.lotId ? lotNumbers.get(row.lotId.toString()) || '' : '',
    type: row.type,
    direction: row.direction,
    quantity: row.quantity,
    unit: row.unit,
    reason: row.reason || '',
    sourceType: row.sourceType || '',
    sourceId: row.sourceId || '',
    quantityBefore: row.quantityBefore,
    quantityAfter: row.quantityAfter,
    occurredAt: row.occurredAt,
    status: row.status,
  }));
}

export async function listRecipes(actor: AuthContext, organizationId: string) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.VIEW);
  const rows = await LabExamConsumableRecipe.find({ organizationId }).sort({ examName: 1 });
  return rows.map((row) => recipeDto(row));
}

export async function upsertRecipe(
  actor: AuthContext,
  organizationId: string,
  input: {
    examName: string;
    catalogKind?: 'surgery' | 'service' | 'free';
    catalogItemId?: string;
    active?: boolean;
    lines: Array<{ productId: string; quantityPerExam: number; unit?: string; active?: boolean }>;
  },
  ip?: string,
) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.ASSOCIATE_EXAM);
  const examName = input.examName.trim();
  if (!examName) throw new ApiError(400, 'Nom d\'examen requis', 'VALIDATION_ERROR');
  if (!input.lines?.length) throw new ApiError(400, 'Au moins un consommable est requis', 'VALIDATION_ERROR');

  const productIds = input.lines.map((line) => line.productId);
  const products = await PharmacyProduct.find({
    ...labProductFilter(organizationId),
    _id: { $in: productIds },
    active: true,
  });
  if (products.length !== new Set(productIds).size) {
    throw new ApiError(400, 'Un ou plusieurs consommables sont invalides', 'VALIDATION_ERROR');
  }
  const byId = new Map(products.map((row) => [row.id, row]));
  const lines = input.lines.map((line) => {
    const product = byId.get(line.productId);
    if (!product) throw new ApiError(400, 'Consommable invalide', 'VALIDATION_ERROR');
    if (!Number.isInteger(line.quantityPerExam) || line.quantityPerExam < 1) {
      throw new ApiError(400, 'Quantité par examen invalide', 'VALIDATION_ERROR');
    }
    return {
      productId: product._id,
      quantityPerExam: line.quantityPerExam,
      unit: line.unit?.trim() || product.saleUnit || product.unit,
      active: line.active !== false,
    };
  });

  const name = await actorLabel(actor);
  let row = await LabExamConsumableRecipe.findOne({ organizationId, examName });
  if (!row) {
    row = await LabExamConsumableRecipe.create({
      organizationId,
      examName,
      catalogKind: input.catalogKind || 'free',
      catalogItemId: input.catalogItemId || undefined,
      active: input.active !== false,
      lines,
      history: [{ at: new Date(), userId: actor.id, userName: name, action: 'CREATED', detail: `${lines.length} ligne(s)` }],
    });
  } else {
    row.catalogKind = input.catalogKind || row.catalogKind || 'free';
    row.catalogItemId = input.catalogItemId || row.catalogItemId;
    row.active = input.active !== false;
    row.lines = lines as typeof row.lines;
    row.history = [
      ...(row.history || []),
      { at: new Date(), userId: actor.id, userName: name, action: 'UPDATED', detail: `${lines.length} ligne(s)` },
    ];
    await row.save();
  }
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'LAB_CONSUMABLE_RECIPE_UPSERTED',
    resourceType: 'lab_exam_recipe',
    resourceId: row.id,
    success: true,
    ip,
    metadata: { examName },
  });
  return recipeDto(row);
}

export async function setRecipeActive(
  actor: AuthContext,
  organizationId: string,
  id: string,
  active: boolean,
  ip?: string,
) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.ASSOCIATE_EXAM);
  const row = await requireOwned(LabExamConsumableRecipe, id, organizationId, actor, 'lab_exam_recipe', ip);
  row.active = active;
  row.history = [
    ...(row.history || []),
    { at: new Date(), userId: actor.id, userName: await actorLabel(actor), action: active ? 'ACTIVATED' : 'DEACTIVATED', detail: '' },
  ];
  await row.save();
  return recipeDto(row);
}

export async function consumeForLabExam(
  actor: AuthContext,
  organizationId: string,
  exam: {
    id: string;
    name: string;
    patientId?: { toString(): string } | string;
    patientName?: string;
    consumablesDeductedAt?: Date | null;
    consumableUsages?: unknown[];
  },
  ip?: string,
) {
  if (exam.consumablesDeductedAt) {
    return { skipped: true as const, reason: 'already_deducted', usages: exam.consumableUsages || [] };
  }

  const recipe = await LabExamConsumableRecipe.findOne({
    organizationId,
    examName: exam.name,
    active: true,
  });
  if (!recipe || !recipe.lines?.length) {
    return { skipped: true as const, reason: 'no_recipe', usages: [] };
  }

  const activeLines = recipe.lines.filter((line) => line.active !== false);
  if (!activeLines.length) {
    return { skipped: true as const, reason: 'no_active_lines', usages: [] };
  }

  const name = await actorLabel(actor);
  const usages: Array<{
    productId: string;
    productName: string;
    lotId?: string;
    lotNumber: string;
    quantity: number;
    unit: string;
    movementId?: string;
    reason: string;
    at: Date;
    actorId: string;
    actorName: string;
  }> = [];

  for (const line of activeLines) {
    const product = await PharmacyProduct.findOne({
      _id: line.productId,
      ...labProductFilter(organizationId),
      active: true,
    });
    if (!product) {
      throw new ApiError(409, `Consommable introuvable pour l'examen « ${exam.name} »`, 'LAB_CONSUMABLE_MISSING');
    }
    const result = await postStock(actor, organizationId, {
      productId: product.id,
      quantity: line.quantityPerExam,
      direction: 'out',
      type: 'lab_consume',
      warehouse: LAB_WAREHOUSE,
      reason: `Examen labo ${exam.name} — ${exam.patientName || ''}`.trim(),
      sourceType: 'lab_exam',
      sourceId: exam.id,
      idempotencyKey: `lab:${exam.id}:${product.id}:${line.quantityPerExam}`,
    }, ip);

    usages.push({
      productId: product.id,
      productName: product.name,
      lotId: result.lotId,
      lotNumber: (result as { lotNumber?: string }).lotNumber || '',
      quantity: line.quantityPerExam,
      unit: line.unit || product.unit,
      movementId: result.movement.id,
      reason: 'exam',
      at: new Date(),
      actorId: actor.id,
      actorName: name,
    });
  }

  await Exam.updateOne(
    { _id: exam.id, organizationId, consumablesDeductedAt: null },
    {
      $set: {
        consumablesDeductedAt: new Date(),
        consumableUsages: usages,
      },
    },
  );

  return { skipped: false as const, usages };
}

export async function reportLabWaste(
  actor: AuthContext,
  organizationId: string,
  input: {
    productId: string;
    quantity: number;
    reason: string;
    examId?: string;
    lotId?: string;
  },
  ip?: string,
) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.REPORT_WASTE);
  if (!input.reason || input.reason.trim().length < 3) {
    throw new ApiError(400, 'Motif obligatoire', 'VALIDATION_ERROR');
  }
  const product = await requireOwned(PharmacyProduct, input.productId, organizationId, actor, 'pharmacy_product', ip);
  if (product.kind !== 'consumable' || product.location !== LAB_WAREHOUSE) {
    throw new ApiError(404, 'Consommable introuvable', 'NOT_FOUND');
  }
  const result = await postStock(actor, organizationId, {
    productId: product.id,
    quantity: input.quantity,
    direction: 'out',
    type: 'loss',
    lotId: input.lotId,
    warehouse: LAB_WAREHOUSE,
    reason: input.reason.trim(),
    sourceType: input.examId ? 'lab_exam_waste' : 'lab_waste',
    sourceId: input.examId || product.id,
    idempotencyKey: `lab-waste:${product.id}:${input.quantity}:${input.examId || 'none'}:${Date.now()}:${actor.id}`,
  }, ip);

  if (input.examId) {
    const exam = await Exam.findOne({ _id: input.examId, organizationId });
    if (exam) {
      exam.consumableUsages = [
        ...(exam.consumableUsages || []),
        {
          productId: product._id,
          productName: product.name,
          lotId: result.lotId,
          lotNumber: (result as { lotNumber?: string }).lotNumber || '',
          quantity: input.quantity,
          unit: product.unit,
          movementId: result.movement.id,
          reason: input.reason.trim(),
          at: new Date(),
          actorId: actor.id,
          actorName: await actorLabel(actor),
        },
      ];
      await exam.save();
    }
  }

  return result;
}

export async function submitRestockRequest(
  actor: AuthContext,
  organizationId: string,
  input: {
    reason?: string;
    lines: Array<{ productId: string; requestedQty: number; note?: string }>;
  },
  ip?: string,
) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.REQUEST_RESTOCK);
  if (!input.lines?.length) throw new ApiError(400, 'Au moins une ligne est requise', 'VALIDATION_ERROR');
  const name = await actorLabel(actor);
  const lines = [];
  for (const line of input.lines) {
    if (!Number.isInteger(line.requestedQty) || line.requestedQty < 1) {
      throw new ApiError(400, 'Quantité demandée invalide', 'VALIDATION_ERROR');
    }
    const product = await requireOwned(PharmacyProduct, line.productId, organizationId, actor, 'pharmacy_product', ip);
    if (product.kind !== 'consumable' || product.location !== LAB_WAREHOUSE) {
      throw new ApiError(404, 'Consommable introuvable', 'NOT_FOUND');
    }
    lines.push({
      productId: product._id,
      productName: product.name,
      requestedQty: line.requestedQty,
      theoreticalQty: product.quantity,
      unit: product.unit,
      note: line.note?.trim() || '',
    });
  }
  const row = await LabConsumableRequest.create({
    organizationId,
    kind: 'restock',
    status: 'pending',
    reason: input.reason?.trim() || 'Demande de réapprovisionnement',
    lines,
    submittedBy: actor.id,
    submittedByName: name,
    submittedAt: new Date(),
  });
  await notifyRoles({
    organizationId,
    roles: [ROLES.HOSPITAL_ADMIN],
    type: 'pharmacy',
    relatedId: row.id,
    title: 'Réapprovisionnement labo demandé',
    message: `${name} demande un réapprovisionnement (${lines.length} article(s)).`,
  });
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'LAB_RESTOCK_REQUESTED',
    resourceType: 'lab_consumable_request',
    resourceId: row.id,
    success: true,
    ip,
  });
  return requestDto(row);
}

export async function submitInventoryCount(
  actor: AuthContext,
  organizationId: string,
  input: {
    reason?: string;
    lines: Array<{ productId: string; countedQty: number; lotId?: string; note?: string }>;
  },
  ip?: string,
) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.SUBMIT_INVENTORY);
  if (!input.lines?.length) throw new ApiError(400, 'Au moins une ligne est requise', 'VALIDATION_ERROR');
  const name = await actorLabel(actor);
  const lines = [];
  for (const line of input.lines) {
    if (!Number.isInteger(line.countedQty) || line.countedQty < 0) {
      throw new ApiError(400, 'Quantité comptée invalide', 'VALIDATION_ERROR');
    }
    const product = await requireOwned(PharmacyProduct, line.productId, organizationId, actor, 'pharmacy_product', ip);
    if (product.kind !== 'consumable' || product.location !== LAB_WAREHOUSE) {
      throw new ApiError(404, 'Consommable introuvable', 'NOT_FOUND');
    }
    let lotNumber = '';
    let theoreticalQty = product.quantity;
    if (line.lotId) {
      const lot = await StockLot.findOne({ _id: line.lotId, organizationId, productId: product._id, warehouse: LAB_WAREHOUSE });
      if (!lot) throw new ApiError(404, 'Lot introuvable', 'NOT_FOUND');
      lotNumber = lot.lotNumber;
      theoreticalQty = lot.quantityRemaining;
    }
    lines.push({
      productId: product._id,
      productName: product.name,
      lotId: line.lotId || undefined,
      lotNumber,
      theoreticalQty,
      countedQty: line.countedQty,
      unit: product.unit,
      note: line.note?.trim() || '',
    });
  }
  const row = await LabConsumableRequest.create({
    organizationId,
    kind: 'inventory',
    status: 'pending',
    reason: input.reason?.trim() || 'Inventaire physique laboratoire',
    lines,
    submittedBy: actor.id,
    submittedByName: name,
    submittedAt: new Date(),
  });
  await notifyRoles({
    organizationId,
    roles: [ROLES.HOSPITAL_ADMIN],
    type: 'pharmacy',
    relatedId: row.id,
    title: 'Inventaire labo à valider',
    message: `${name} a soumis un inventaire (${lines.length} ligne(s)).`,
  });
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'LAB_INVENTORY_SUBMITTED',
    resourceType: 'lab_consumable_request',
    resourceId: row.id,
    success: true,
    ip,
  });
  return requestDto(row);
}

export async function listLabConsumableRequests(
  actor: AuthContext,
  organizationId: string,
  query?: { kind?: string; status?: string },
) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.VIEW);
  const filter: Record<string, unknown> = { organizationId };
  if (query?.kind) filter.kind = query.kind;
  if (query?.status) filter.status = query.status;
  const rows = await LabConsumableRequest.find(filter).sort({ createdAt: -1 }).limit(200);
  return rows.map((row) => requestDto(row));
}

export async function decideLabConsumableRequest(
  actor: AuthContext,
  organizationId: string,
  id: string,
  input: { decision: 'approved' | 'rejected'; comment?: string },
  ip?: string,
) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.VALIDATE_ADJUSTMENT);
  const row = await requireOwned(LabConsumableRequest, id, organizationId, actor, 'lab_consumable_request', ip);
  if (row.status !== 'pending') throw new ApiError(409, 'Cette demande a déjà été traitée', 'REQUEST_CLOSED');

  const name = await actorLabel(actor);
  if (input.decision === 'rejected') {
    row.status = 'rejected';
    row.decidedBy = actor.id as never;
    row.decidedByName = name;
    row.decidedAt = new Date();
    row.decisionComment = input.comment?.trim() || 'Refusé';
    await row.save();
    await recordAudit({
      actorId: actor.id,
      actorRole: actor.role,
      organizationId,
      action: 'LAB_REQUEST_REJECTED',
      resourceType: 'lab_consumable_request',
      resourceId: row.id,
      success: true,
      ip,
    });
    return requestDto(row);
  }

  if (row.kind === 'restock') {
    row.status = 'approved';
    row.decidedBy = actor.id as never;
    row.decidedByName = name;
    row.decidedAt = new Date();
    row.decisionComment = input.comment?.trim() || 'Approuvé — réception à planifier';
    await row.save();
    await recordAudit({
      actorId: actor.id,
      actorRole: actor.role,
      organizationId,
      action: 'LAB_RESTOCK_APPROVED',
      resourceType: 'lab_consumable_request',
      resourceId: row.id,
      success: true,
      ip,
    });
    return requestDto(row);
  }

  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.ADJUST_STOCK);
  if (!input.comment || input.comment.trim().length < 3) {
    throw new ApiError(400, 'Une justification est obligatoire pour valider un inventaire', 'VALIDATION_ERROR');
  }
  const movementIds: string[] = [];
  for (const line of row.lines) {
    const theoretical = line.theoreticalQty ?? 0;
    const counted = line.countedQty ?? 0;
    const delta = counted - theoretical;
    if (delta === 0) continue;
    const productId = line.productId.toString();
    const result = await postStock(actor, organizationId, {
      productId,
      quantity: Math.abs(delta),
      direction: delta > 0 ? 'in' : 'out',
      type: 'inventory_adjustment',
      lotId: line.lotId ? String(line.lotId) : undefined,
      lotNumber: line.lotNumber || `INV-${row.id.slice(-6)}`,
      warehouse: LAB_WAREHOUSE,
      reason: `Inventaire ${row.id} : ${input.comment.trim()}`,
      sourceType: 'lab_inventory',
      sourceId: row.id,
      idempotencyKey: `lab-inv:${row.id}:${productId}:${line.lotId || 'prod'}:${delta}`,
    }, ip);
    movementIds.push(result.movement.id);
  }
  row.status = 'applied';
  row.decidedBy = actor.id as never;
  row.decidedByName = name;
  row.decidedAt = new Date();
  row.decisionComment = input.comment.trim();
  row.appliedMovementIds = movementIds as never;
  await row.save();
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'LAB_INVENTORY_APPLIED',
    resourceType: 'lab_consumable_request',
    resourceId: row.id,
    success: true,
    ip,
    metadata: { movements: movementIds.length },
  });
  return requestDto(row);
}

export async function labConsumableReports(
  actor: AuthContext,
  organizationId: string,
  query?: { from?: string; to?: string },
) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.VIEW_REPORTS);
  const from = query?.from ? new Date(query.from) : new Date(Date.now() - 30 * 24 * 3600 * 1000);
  const to = query?.to ? new Date(query.to) : new Date();
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw new ApiError(400, 'Période invalide', 'VALIDATION_ERROR');
  }

  const products = await PharmacyProduct.find(labProductFilter(organizationId));
  const productIds = products.map((row) => row._id);
  const names = new Map(products.map((row) => [row.id, row.name]));

  const movements = await StockMovement.find({
    organizationId,
    productId: { $in: productIds },
    occurredAt: { $gte: from, $lte: to },
    status: 'validated',
    type: { $in: ['lab_consume', 'loss', 'inventory_adjustment', 'purchase_receipt'] },
  }).sort({ occurredAt: -1 });

  const consumptionByProduct = new Map<string, number>();
  const consumptionByUser = new Map<string, number>();
  const exams = await Exam.find({
    organizationId,
    consumablesDeductedAt: { $gte: from, $lte: to },
  }).select('name consumableUsages consumablesDeductedAt');

  for (const movement of movements) {
    if (movement.type === 'lab_consume' || movement.type === 'loss') {
      const key = movement.productId.toString();
      consumptionByProduct.set(key, (consumptionByProduct.get(key) || 0) + movement.quantity);
    }
  }
  for (const exam of exams) {
    for (const usage of exam.consumableUsages || []) {
      const actorName = usage.actorName || 'Inconnu';
      consumptionByUser.set(actorName, (consumptionByUser.get(actorName) || 0) + (usage.quantity || 0));
    }
  }

  const byExam = exams.map((exam) => ({
    examName: exam.name,
    at: exam.consumablesDeductedAt,
    totalQty: (exam.consumableUsages || []).reduce((sum, usage) => sum + (usage.quantity || 0), 0),
    lines: (exam.consumableUsages || []).map((usage) => ({
      productName: usage.productName,
      quantity: usage.quantity,
      lotNumber: usage.lotNumber,
      actorName: usage.actorName,
    })),
  }));

  const topUsed = [...consumptionByProduct.entries()]
    .map(([productId, quantity]) => ({ productId, productName: names.get(productId) || productId, quantity }))
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 20);

  const outOfStock = products.filter((row) => row.quantity <= 0).map((row) => ({
    productId: row.id,
    productName: row.name,
    quantity: row.quantity,
    minStock: row.minStock,
  }));
  const lowStock = products.filter((row) => row.quantity > 0 && row.quantity <= row.minStock).map((row) => ({
    productId: row.id,
    productName: row.name,
    quantity: row.quantity,
    minStock: row.minStock,
  }));

  const soon = new Date();
  soon.setDate(soon.getDate() + 30);
  const lots = await StockLot.find({
    organizationId,
    warehouse: LAB_WAREHOUSE,
    productId: { $in: productIds },
    quantityRemaining: { $gt: 0 },
    expiresAt: { $ne: null, $lte: soon },
  }).sort({ expiresAt: 1 });
  const expiring = lots.map((lot) => ({
    productId: lot.productId.toString(),
    productName: names.get(lot.productId.toString()) || '',
    lotNumber: lot.lotNumber,
    quantityRemaining: lot.quantityRemaining,
    expiresAt: lot.expiresAt,
  }));

  const pendingRequests = await LabConsumableRequest.countDocuments({ organizationId, status: 'pending' });
  const receptionPending = await LabConsumableRequest.countDocuments({
    organizationId,
    kind: 'restock',
    status: 'approved',
  });

  const lotIds = [...new Set(
    movements.map((row) => row.lotId?.toString()).filter(Boolean),
  )] as string[];
  const lotsById = new Map(
    (lotIds.length
      ? await StockLot.find({ _id: { $in: lotIds }, organizationId })
      : []
    ).map((lot) => [lot.id, lot]),
  );

  type LotAgg = {
    productId: string;
    productName: string;
    lotId: string;
    lotNumber: string;
    quantity: number;
    movementCount: number;
    examIds: Set<string>;
    reasons: Map<string, number>;
    remaining: number | null;
    expiresAt: Date | null;
    status: string;
  };
  const byLot = new Map<string, LotAgg>();
  for (const movement of movements) {
    if (movement.type !== 'lab_consume' && movement.type !== 'loss') continue;
    const lotId = movement.lotId?.toString() || 'unknown';
    const lot = lotsById.get(lotId);
    const key = `${movement.productId.toString()}:${lotId}`;
    let entry = byLot.get(key);
    if (!entry) {
      entry = {
        productId: movement.productId.toString(),
        productName: names.get(movement.productId.toString()) || '',
        lotId,
        lotNumber: lot?.lotNumber || (lotId === 'unknown' ? 'Sans lot' : lotId),
        quantity: 0,
        movementCount: 0,
        examIds: new Set(),
        reasons: new Map(),
        remaining: lot?.quantityRemaining ?? null,
        expiresAt: lot?.expiresAt ?? null,
        status: lot?.status || 'unknown',
      };
      byLot.set(key, entry);
    }
    entry.quantity += movement.quantity;
    entry.movementCount += 1;
    if (movement.sourceType === 'lab_exam' && movement.sourceId) {
      entry.examIds.add(movement.sourceId);
    }
    const reasonKey = movement.type === 'loss' ? 'perte' : 'examen';
    entry.reasons.set(reasonKey, (entry.reasons.get(reasonKey) || 0) + movement.quantity);
  }

  const consumptionByLot = [...byLot.values()]
    .map((entry) => ({
      productId: entry.productId,
      productName: entry.productName,
      lotId: entry.lotId === 'unknown' ? undefined : entry.lotId,
      lotNumber: entry.lotNumber,
      quantity: entry.quantity,
      movementCount: entry.movementCount,
      examCount: entry.examIds.size,
      byReason: [...entry.reasons.entries()].map(([reason, quantity]) => ({ reason, quantity })),
      quantityRemaining: entry.remaining,
      expiresAt: entry.expiresAt || undefined,
      lotStatus: entry.status,
    }))
    .sort((a, b) => b.quantity - a.quantity);

  return {
    period: { from, to },
    totals: {
      movements: movements.length,
      consumedUnits: [...consumptionByProduct.values()].reduce((sum, value) => sum + value, 0),
      examsWithConsumption: exams.length,
      pendingRequests,
      receptionPending,
      lotsConsumed: consumptionByLot.length,
    },
    topUsed,
    consumptionByUser: [...consumptionByUser.entries()].map(([userName, quantity]) => ({ userName, quantity })),
    consumptionByLot: consumptionByLot.slice(0, 100),
    byExam: byExam.slice(0, 100),
    outOfStock,
    lowStock,
    expiring,
    recentMovements: movements.slice(0, 50).map((row) => {
      const lot = row.lotId ? lotsById.get(row.lotId.toString()) : undefined;
      return {
        id: row.id,
        productId: row.productId.toString(),
        productName: names.get(row.productId.toString()) || '',
        lotId: row.lotId?.toString(),
        lotNumber: lot?.lotNumber || '',
        type: row.type,
        direction: row.direction,
        quantity: row.quantity,
        reason: row.reason || '',
        sourceType: row.sourceType || '',
        sourceId: row.sourceId || '',
        occurredAt: row.occurredAt,
        quantityBefore: row.quantityBefore,
        quantityAfter: row.quantityAfter,
      };
    }),
  };
}
