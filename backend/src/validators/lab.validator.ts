import { z } from 'zod';
import { objectIdSchema } from './common.js';

const empty = z.object({}).optional().default({});
const paramsId = z.object({ id: objectIdSchema });
const attachment = z.object({
  name: z.string().trim().min(1).max(120),
  mimeType: z.enum(['application/pdf', 'image/png', 'image/jpeg']),
  data: z.string().min(20).max(1_800_000),
});

function envelope(body: z.ZodTypeAny, query: z.ZodTypeAny = empty, params: z.ZodTypeAny = empty) {
  return z.object({ body, query, params });
}

export const listLabSchema = envelope(empty, z.object({
  labStatus: z.enum(['EN_ATTENTE_PAIEMENT', 'EN_ATTENTE', 'EN_COURS', 'BROUILLON', 'EN_ATTENTE_VALIDATION', 'CORRECTION_DEMANDEE', 'VALIDE', 'REJETE', 'ANNULE']).optional(),
}).optional().default({}));

export const labParamsSchema = envelope(empty, empty, paramsId);

export const orderLabSchema = envelope(z.object({
  patientId: objectIdSchema,
  doctorId: objectIdSchema,
  instructions: z.string().trim().max(2000).optional(),
  items: z.array(z.object({
    kind: z.enum(['surgery', 'service']),
    catalogItemId: objectIdSchema,
    name: z.string().trim().min(1).max(160),
    category: z.string().trim().min(1).max(80),
  })).min(1).max(20),
}));

const parameterResult = z.object({
  parameterKey: z.string().trim().min(1).max(80),
  parameterName: z.string().trim().min(1).max(160),
  value: z.string().trim().max(500),
  unit: z.string().trim().max(40).optional(),
  referenceMin: z.number().nullable().optional(),
  referenceMax: z.number().nullable().optional(),
  referenceText: z.string().trim().max(200).optional(),
});

export const labDraftSchema = envelope(z.object({
  results: z.string().trim().max(8000).optional(),
  technicalNotes: z.string().trim().max(4000).optional(),
  attachments: z.array(attachment).max(2).optional(),
  parameterResults: z.array(parameterResult).max(40).optional(),
}).refine((body) => Boolean(body.results?.trim()) || Boolean(body.parameterResults?.some((line) => line.value.trim())), {
  message: 'Le résultat est vide',
}), empty, paramsId);

export const labSubmitSchema = envelope(z.object({
  results: z.string().trim().max(8000).optional(),
  technicalNotes: z.string().trim().max(4000).optional(),
  attachments: z.array(attachment).max(2).optional(),
  parameterResults: z.array(parameterResult).max(40).optional(),
}), empty, paramsId);

export const labDecisionSchema = envelope(z.object({
  comment: z.string().trim().max(2000).optional(),
}), empty, paramsId);
