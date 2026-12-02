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
  createdAt?: Date;
  updatedAt?: Date;
}, options?: { includeCosts?: boolean; purchasePrice?: number; price?: number }) {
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
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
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
      canReportWaste: hasLabConsumablePermission(actor.role, LAB_CONSUMABLE_PERMISSIONS.REPORT_WASTE),
    },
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
  },
  ip?: string,
) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.MANAGE);
  const currency = await organizationCurrency(organizationId);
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
  return productDto(row, { includeCosts: true, purchasePrice: 0, price: 0 });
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
  }>,
  ip?: string,
) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.MANAGE);
  const row = await requireOwned(PharmacyProduct, id, organizationId, actor, 'pharmacy_product', ip);
  if (row.kind !== 'consumable' || row.location !== LAB_WAREHOUSE) {
    throw new ApiError(404, 'Consommable introuvable', 'NOT_FOUND');
  }
  if (input.name != null) row.name = input.name.trim();
  if (input.code != null) row.sku = input.code.trim().toUpperCase();
  if (input.category != null) row.category = input.category.trim();
  if (input.description != null) row.description = input.description.trim();
  if (input.unit != null) row.unit = input.unit.trim();
  if (input.usageUnit != null) row.saleUnit = input.usageUnit.trim();
  if (input.minStock != null) row.minStock = input.minStock;
  if (input.maxStock != null) row.maxStock = input.maxStock;
  if (input.alertStock != null) row.alertStock = input.alertStock;
  if (input.supplier != null) row.supplier = input.supplier.trim();
  if (input.active != null) row.active = input.active;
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
  });
  return productDto(row, { includeCosts: true, purchasePrice: row.purchasePrice, price: row.price });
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
  },
  ip?: string,
) {
  assertPerm(actor, LAB_CONSUMABLE_PERMISSIONS.RECEIVE);
  const row = await requireOwned(PharmacyProduct, id, organizationId, actor, 'pharmacy_product', ip);
  if (row.kind !== 'consumable' || row.location !== LAB_WAREHOUSE || row.active === false) {
    throw new ApiError(404, 'Consommable introuvable', 'NOT_FOUND');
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
    reason: input.reason?.trim() || 'Réception consommable laboratoire',
    sourceType: 'lab_receipt',
    sourceId: row.id,
    idempotencyKey: `lab-recv:${row.id}:${input.lotNumber.trim()}:${input.quantity}:${input.receiptDocument || ''}:${Date.now()}`,
  }, ip);
  return {
    ...result,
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
  const alerts: Array<{ type: string; productId: string; productName: string; message: string; lotNumber?: string }> = [];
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
  return rows.map((row) => ({
    id: row.id,
    productId: row.productId.toString(),
    productName: names.get(row.productId.toString()) || '',
    lotId: row.lotId?.toString(),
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
