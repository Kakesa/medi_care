import { LAB_PROTOCOL_SEED, protocolNameKey } from '../domain/labExamProtocolSeed.js';
import { surgicalNameKey } from '../domain/surgicalSeed.js';
import { ApiError } from '../utils/ApiError.js';
import { LabExamProtocol } from '../models/LabExamProtocol.js';
import { SurgicalAct } from '../models/SurgicalAct.js';
import { recordAudit } from './audit.service.js';
import { ensureSurgicalSeed } from './surgery.service.js';
import type { AuthContext } from '../types/express.js';
import { ROLES } from '../config/permissions.js';

type ReferenceInput = {
  sex?: 'all' | 'M' | 'F';
  ageMin?: number | null;
  ageMax?: number | null;
  min?: number | null;
  max?: number | null;
  expected?: string;
  label?: string;
};

type ParameterInput = {
  key: string;
  name: string;
  resultType?: 'numeric' | 'text' | 'qualitative' | 'choice';
  unit?: string;
  choices?: string[];
  expectedResult?: string;
  method?: string;
  active?: boolean;
  references?: ReferenceInput[];
};

function mapReferences(refs: ReferenceInput[] = []) {
  return refs.map((ref) => ({
    sex: ref.sex || 'all',
    ageMin: ref.ageMin == null ? undefined : ref.ageMin,
    ageMax: ref.ageMax == null ? undefined : ref.ageMax,
    min: ref.min == null ? undefined : ref.min,
    max: ref.max == null ? undefined : ref.max,
    expected: ref.expected?.trim() || '',
    label: ref.label?.trim() || '',
  }));
}

function mapParameters(parameters: ParameterInput[] = []) {
  return parameters.map((parameter) => ({
    key: parameter.key.trim(),
    name: parameter.name.trim(),
    resultType: parameter.resultType || 'numeric',
    unit: parameter.unit?.trim() || '',
    choices: parameter.choices || [],
    expectedResult: parameter.expectedResult?.trim() || '',
    method: parameter.method?.trim() || '',
    active: parameter.active !== false,
    references: mapReferences(parameter.references || []),
  }));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toDto(row: any) {
  return {
    id: row.id,
    examName: row.examName,
    examNameKey: row.examNameKey,
    aliases: row.aliases || [],
    category: row.category,
    catalogItemId: row.catalogItemId ? String(row.catalogItemId) : undefined,
    description: row.description || '',
    active: row.active,
    parameters: (row.parameters || []).map((parameter: any) => ({
      id: parameter.id || parameter._id?.toString(),
      key: parameter.key,
      name: parameter.name,
      resultType: parameter.resultType,
      unit: parameter.unit || '',
      choices: parameter.choices || [],
      expectedResult: parameter.expectedResult || '',
      method: parameter.method || '',
      active: parameter.active !== false,
      references: (parameter.references || []).map((ref: any) => ({
        id: ref.id || ref._id?.toString(),
        sex: ref.sex || 'all',
        ageMin: ref.ageMin ?? null,
        ageMax: ref.ageMax ?? null,
        min: ref.min ?? null,
        max: ref.max ?? null,
        expected: ref.expected || '',
        label: ref.label || '',
      })),
    })),
    updatedAt: row.updatedAt,
  };
}

export async function ensureLabExamProtocols(actor: AuthContext, organizationId: string) {
  await ensureSurgicalSeed(actor, organizationId);
  const acts = await SurgicalAct.find({ organizationId }).select('name nameKey _id');
  const byKey = new Map(acts.map((act) => [act.nameKey, act]));

  for (const seed of LAB_PROTOCOL_SEED) {
    const examNameKey = protocolNameKey(seed.examName);
    const act = byKey.get(examNameKey);
    const existing = await LabExamProtocol.findOne({ organizationId, examNameKey });
    if (!existing) {
      await LabExamProtocol.create({
        organizationId,
        examName: seed.examName,
        examNameKey,
        aliases: seed.aliases || [],
        category: seed.category,
        catalogItemId: act?._id,
        description: seed.description || '',
        active: true,
        parameters: mapParameters(seed.parameters),
        seeded: true,
      });
      continue;
    }
    if (!existing.seeded) continue;
    // Idempotent refresh of seed content without wiping admin-customized non-seeded protocols.
    existing.aliases = Array.from(new Set([...(seed.aliases || []), ...(existing.aliases || [])]));
    existing.category = seed.category;
    existing.description = seed.description || existing.description || '';
    if (act && !existing.catalogItemId) existing.catalogItemId = act._id as never;
    const existingKeys = new Set((existing.parameters || []).map((parameter) => parameter.key));
    for (const parameter of mapParameters(seed.parameters)) {
      if (existingKeys.has(parameter.key)) continue;
      existing.parameters.push(parameter as never);
    }
    await existing.save();
  }
}

export async function listLabExamProtocols(
  actor: AuthContext,
  organizationId: string,
  query?: { category?: string; examName?: string },
) {
  await ensureLabExamProtocols(actor, organizationId);
  const filter: Record<string, unknown> = { organizationId, active: true };
  if (query?.category) filter.category = query.category;
  const rows = await LabExamProtocol.find(filter).sort({ category: 1, examName: 1 });
  if (!query?.examName?.trim()) return rows.map((row) => toDto(row));
  const needle = protocolNameKey(query.examName);
  return rows
    .filter((row) => {
      if (row.examNameKey === needle) return true;
      return (row.aliases || []).some((alias) => protocolNameKey(alias) === needle);
    })
    .map((row) => toDto(row));
}

export async function getLabExamProtocolByExamName(
  actor: AuthContext,
  organizationId: string,
  examName: string,
) {
  await ensureLabExamProtocols(actor, organizationId);
  const needle = protocolNameKey(examName);
  const rows = await LabExamProtocol.find({ organizationId, active: true });
  const match = rows.find((row) => {
    if (row.examNameKey === needle) return true;
    return (row.aliases || []).some((alias) => protocolNameKey(alias) === needle);
  });
  return match ? toDto(match) : null;
}

export async function upsertLabExamProtocol(
  actor: AuthContext,
  organizationId: string,
  input: {
    examName: string;
    category: string;
    aliases?: string[];
    description?: string;
    catalogItemId?: string;
    active?: boolean;
    parameters: ParameterInput[];
  },
  ip?: string,
) {
  if (actor.role !== ROLES.HOSPITAL_ADMIN) {
    throw new ApiError(403, 'Seul l\'administrateur peut gérer les protocoles', 'FORBIDDEN');
  }
  const examName = input.examName.trim();
  if (!examName) throw new ApiError(400, 'Nom d\'examen requis', 'VALIDATION_ERROR');
  const examNameKey = protocolNameKey(examName);
  let row = await LabExamProtocol.findOne({ organizationId, examNameKey });
  if (!row) {
    row = await LabExamProtocol.create({
      organizationId,
      examName,
      examNameKey,
      aliases: input.aliases || [],
      category: input.category.trim(),
      description: input.description?.trim() || '',
      catalogItemId: input.catalogItemId,
      active: input.active ?? true,
      parameters: mapParameters(input.parameters),
      seeded: false,
    });
  } else {
    row.examName = examName;
    row.aliases = input.aliases || row.aliases || [];
    row.category = input.category.trim();
    row.description = input.description?.trim() || '';
    if (input.catalogItemId) row.catalogItemId = input.catalogItemId as never;
    if (input.active != null) row.active = input.active;
    row.parameters = mapParameters(input.parameters) as never;
    row.seeded = false;
    await row.save();
  }
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'LAB_PROTOCOL_UPSERTED',
    resourceType: 'lab_exam_protocol',
    resourceId: row.id,
    success: true,
    ip,
    metadata: { examName },
  });
  return toDto(row);
}

export async function updateLabExamProtocolParameters(
  actor: AuthContext,
  organizationId: string,
  id: string,
  parameters: ParameterInput[],
  ip?: string,
) {
  if (actor.role !== ROLES.HOSPITAL_ADMIN) {
    throw new ApiError(403, 'Seul l\'administrateur peut modifier les valeurs de référence', 'FORBIDDEN');
  }
  const row = await LabExamProtocol.findOne({ _id: id, organizationId });
  if (!row) throw new ApiError(404, 'Protocole introuvable', 'NOT_FOUND');
  row.parameters = mapParameters(parameters) as never;
  row.seeded = false;
  await row.save();
  await recordAudit({
    actorId: actor.id,
    actorRole: actor.role,
    organizationId,
    action: 'LAB_PROTOCOL_PARAMETERS_UPDATED',
    resourceType: 'lab_exam_protocol',
    resourceId: row.id,
    success: true,
    ip,
    metadata: { examName: row.examName },
  });
  return toDto(row);
}

export function formatParameterResults(
  lines: Array<{ parameterName: string; value: string; unit?: string }>,
) {
  return lines
    .filter((line) => line.value.trim())
    .map((line) => `${line.parameterName}: ${line.value.trim()}${line.unit ? ` ${line.unit}` : ''}`)
    .join('\n');
}

export function normalizeParameterResults(
  lines: Array<{
    parameterKey: string;
    parameterName: string;
    value: string;
    unit?: string;
    referenceMin?: number | null;
    referenceMax?: number | null;
    referenceText?: string;
  }> | undefined,
) {
  if (!lines?.length) return [];
  return lines.map((line) => ({
    parameterKey: line.parameterKey.trim(),
    parameterName: line.parameterName.trim(),
    value: String(line.value ?? '').trim(),
    unit: line.unit?.trim() || '',
    referenceMin: line.referenceMin ?? undefined,
    referenceMax: line.referenceMax ?? undefined,
    referenceText: line.referenceText?.trim() || '',
  }));
}

export { surgicalNameKey };
