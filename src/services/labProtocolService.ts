import { httpClient } from './httpClient';

export type LabResultType = 'numeric' | 'text' | 'qualitative' | 'choice';

export type LabReferenceValue = {
  id?: string;
  sex: 'all' | 'M' | 'F' | string;
  ageMin: number | null;
  ageMax: number | null;
  min: number | null;
  max: number | null;
  expected: string;
  label: string;
};

export type LabProtocolParameter = {
  id?: string;
  key: string;
  name: string;
  resultType: LabResultType | string;
  unit: string;
  choices: string[];
  expectedResult: string;
  method: string;
  active: boolean;
  references: LabReferenceValue[];
};

export type LabExamProtocol = {
  id: string;
  examName: string;
  examNameKey: string;
  aliases: string[];
  category: string;
  catalogItemId?: string;
  description: string;
  active: boolean;
  parameters: LabProtocolParameter[];
  updatedAt?: string;
};

class LabProtocolService {
  list(query?: { category?: string; examName?: string }) {
    return httpClient.get<LabExamProtocol[]>('/lab/protocols', query);
  }

  upsert(data: {
    examName: string;
    category: string;
    aliases?: string[];
    description?: string;
    catalogItemId?: string;
    active?: boolean;
    parameters: Array<{
      key: string;
      name: string;
      resultType?: LabResultType;
      unit?: string;
      choices?: string[];
      expectedResult?: string;
      method?: string;
      active?: boolean;
      references?: Array<{
        sex?: 'all' | 'M' | 'F';
        ageMin?: number;
        ageMax?: number;
        min?: number;
        max?: number;
        expected?: string;
        label?: string;
      }>;
    }>;
  }) {
    return httpClient.post<LabExamProtocol>('/lab/protocols', data);
  }

  updateParameters(id: string, parameters: LabExamProtocol['parameters']) {
    return httpClient.patch<LabExamProtocol>(`/lab/protocols/${id}`, { parameters });
  }
}

export const labProtocolService = new LabProtocolService();

export function formatReference(ref: LabReferenceValue) {
  const parts: string[] = [];
  if (ref.label) parts.push(ref.label);
  if (ref.sex === 'M') parts.push('Homme');
  if (ref.sex === 'F') parts.push('Femme');
  if (ref.ageMin != null || ref.ageMax != null) {
    parts.push(`âge ${ref.ageMin ?? '…'}–${ref.ageMax ?? '…'}`);
  }
  if (ref.min != null && ref.max != null) parts.push(`${ref.min} – ${ref.max}`);
  else if (ref.min != null) parts.push(`≥ ${ref.min}`);
  else if (ref.max != null) parts.push(`≤ ${ref.max}`);
  if (ref.expected) parts.push(ref.expected);
  return parts.join(' · ');
}
