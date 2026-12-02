import { z } from 'zod';
import { objectIdSchema } from './common.js';

const empty = z.object({}).optional().default({});
const paramsId = z.object({ id: objectIdSchema });

function envelope(body: z.ZodTypeAny, query: z.ZodTypeAny = empty, params: z.ZodTypeAny = empty) {
  return z.object({ body, query, params });
}

export const labConsumableParamsSchema = envelope(empty, empty, paramsId);

export const listLabConsumablesSchema = envelope(empty, z.object({
  active: z.enum(['true', 'false']).optional(),
  category: z.string().trim().max(80).optional(),
}).optional().default({}));

const conservationSchema = z.object({
  temperatureMin: z.number().nullable().optional(),
  temperatureMax: z.number().nullable().optional(),
  temperatureUnit: z.enum(['C', 'F']).optional(),
  lightSensitive: z.boolean().optional(),
  humidityNote: z.string().trim().max(160).optional(),
  storageInstructions: z.string().trim().max(500).optional(),
}).optional();

export const createLabConsumableSchema = envelope(z.object({
  name: z.string().trim().min(2).max(160),
  code: z.string().trim().max(40).optional(),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional(),
  unit: z.string().trim().min(1).max(40),
  usageUnit: z.string().trim().max(40).optional(),
  minStock: z.number().int().min(0),
  maxStock: z.number().int().min(0).optional(),
  alertStock: z.number().int().min(0).optional(),
  supplier: z.string().trim().max(120).optional(),
  active: z.boolean().optional(),
  conservation: conservationSchema,
}));

export const updateLabConsumableSchema = envelope(z.object({
  name: z.string().trim().min(2).max(160).optional(),
  code: z.string().trim().max(40).optional(),
  category: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(500).optional(),
  unit: z.string().trim().min(1).max(40).optional(),
  usageUnit: z.string().trim().max(40).optional(),
  minStock: z.number().int().min(0).optional(),
  maxStock: z.number().int().min(0).optional(),
  alertStock: z.number().int().min(0).optional(),
  supplier: z.string().trim().max(120).optional(),
  active: z.boolean().optional(),
  conservation: conservationSchema,
}), empty, paramsId);

export const receiveLabConsumableSchema = envelope(z.object({
  quantity: z.number().int().min(1),
  lotNumber: z.string().trim().min(1).max(80),
  expiresAt: z.union([z.string(), z.null()]).optional(),
  supplierName: z.string().trim().max(120).optional(),
  receiptDocument: z.string().trim().max(120).optional(),
  purchasePrice: z.number().min(0).optional(),
  reason: z.string().trim().max(240).optional(),
  /** Demande de réappro approuvée à clôturer après réception. */
  requestId: objectIdSchema.optional(),
}), empty, paramsId);

export const adjustLabConsumableSchema = envelope(z.object({
  quantity: z.number().int().min(1),
  direction: z.enum(['in', 'out']),
  reason: z.string().trim().min(3).max(240),
  lotNumber: z.string().trim().max(80).optional(),
}), empty, paramsId);

export const upsertRecipeSchema = envelope(z.object({
  examName: z.string().trim().min(2).max(160),
  catalogKind: z.enum(['surgery', 'service', 'free']).optional(),
  catalogItemId: objectIdSchema.optional(),
  active: z.boolean().optional(),
  lines: z.array(z.object({
    productId: objectIdSchema,
    quantityPerExam: z.number().int().min(1),
    unit: z.string().trim().max(40).optional(),
    active: z.boolean().optional(),
  })).min(1),
}));

export const recipeActiveSchema = envelope(z.object({
  active: z.boolean(),
}), empty, paramsId);

export const wasteLabConsumableSchema = envelope(z.object({
  productId: objectIdSchema,
  quantity: z.number().int().min(1),
  reason: z.string().trim().min(3).max(240),
  examId: objectIdSchema.optional(),
  lotId: objectIdSchema.optional(),
}));

export const listLabMovementsSchema = envelope(empty, z.object({
  productId: objectIdSchema.optional(),
  limit: z.coerce.number().int().min(1).max(300).optional(),
}).optional().default({}));

export const restockRequestSchema = envelope(z.object({
  reason: z.string().trim().max(500).optional(),
  lines: z.array(z.object({
    productId: objectIdSchema,
    requestedQty: z.number().int().min(1),
    note: z.string().trim().max(240).optional(),
  })).min(1),
}));

export const inventoryRequestSchema = envelope(z.object({
  reason: z.string().trim().max(500).optional(),
  lines: z.array(z.object({
    productId: objectIdSchema,
    countedQty: z.number().int().min(0),
    lotId: objectIdSchema.optional(),
    note: z.string().trim().max(240).optional(),
  })).min(1),
}));

export const decideRequestSchema = envelope(z.object({
  decision: z.enum(['approved', 'rejected']),
  comment: z.string().trim().max(500).optional(),
}), empty, paramsId);

export const listRequestsSchema = envelope(empty, z.object({
  kind: z.enum(['restock', 'inventory']).optional(),
  status: z.enum(['pending', 'approved', 'rejected', 'applied']).optional(),
}).optional().default({}));

export const reportsSchema = envelope(empty, z.object({
  from: z.string().optional(),
  to: z.string().optional(),
}).optional().default({}));
