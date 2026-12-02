import { z } from 'zod';
import { objectIdSchema } from './common.js';

const empty = z.object({}).optional().default({});

function envelope(body: z.ZodTypeAny, query: z.ZodTypeAny = empty, params: z.ZodTypeAny = empty) {
  return z.object({ body, query, params });
}

const referenceSchema = z.object({
  sex: z.enum(['all', 'M', 'F']).optional(),
  ageMin: z.number().min(0).nullable().optional(),
  ageMax: z.number().min(0).nullable().optional(),
  min: z.number().nullable().optional(),
  max: z.number().nullable().optional(),
  expected: z.string().trim().max(200).optional(),
  label: z.string().trim().max(120).optional(),
});

const parameterSchema = z.object({
  key: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(160),
  resultType: z.enum(['numeric', 'text', 'qualitative', 'choice']).optional(),
  unit: z.string().trim().max(40).optional(),
  choices: z.array(z.string().trim().max(80)).max(30).optional(),
  expectedResult: z.string().trim().max(200).optional(),
  method: z.string().trim().max(160).optional(),
  active: z.boolean().optional(),
  references: z.array(referenceSchema).max(20).optional(),
});

export const listLabProtocolsSchema = envelope(
  empty,
  z.object({
    category: z.string().trim().max(80).optional(),
    examName: z.string().trim().max(160).optional(),
  }).optional().default({}),
);

export const upsertLabProtocolSchema = envelope(z.object({
  examName: z.string().trim().min(1).max(160),
  category: z.string().trim().min(1).max(80),
  aliases: z.array(z.string().trim().max(160)).max(20).optional(),
  description: z.string().trim().max(2000).optional(),
  catalogItemId: objectIdSchema.optional(),
  active: z.boolean().optional(),
  parameters: z.array(parameterSchema).max(40),
}));

export const updateLabProtocolParametersSchema = envelope(
  z.object({
    parameters: z.array(parameterSchema).max(40),
  }),
  empty,
  z.object({ id: objectIdSchema }),
);

export const labProtocolParamsSchema = envelope(empty, empty, z.object({ id: objectIdSchema }));
