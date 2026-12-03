import { httpClient } from './httpClient';
import type { LabExamProtocol } from './labProtocolService';

export type LabStatus =
  | 'EN_ATTENTE_PAIEMENT'
  | 'EN_ATTENTE'
  | 'EN_COURS'
  | 'BROUILLON'
  | 'EN_ATTENTE_VALIDATION'
  | 'CORRECTION_DEMANDEE'
  | 'VALIDE'
  | 'REJETE'
  | 'ANNULE';

export interface LabAttachment {
  name: string;
  mimeType: string;
  data?: string;
}

export interface LabParameterResult {
  parameterKey: string;
  parameterName: string;
  value: string;
  unit: string;
  referenceMin: number | null;
  referenceMax: number | null;
  referenceText: string;
}

export interface LabExam {
  id: string;
  patientId: string;
  patientName: string;
  doctorName: string;
  name: string;
  category: string;
  instructions: string;
  date: string;
  labStatus: LabStatus;
  official: boolean;
  results: string;
  draftResults: string;
  parameterResults?: LabParameterResult[];
  draftParameterResults?: LabParameterResult[];
  technicalNotes: string;
  attachments: LabAttachment[];
  versions: Array<{
    version: number;
    results: string;
    technicalNotes: string;
    submittedByName: string;
    submittedAt?: string;
    decision: string;
    decisionByName: string;
    comment: string;
  }>;
  history: Array<{ at?: string; userName: string; action: string; from: string; to: string; comment: string }>;
  paymentStatus: string;
  invoiceId?: string;
  invoiceNumber?: string;
  total?: number;
  currency?: string;
  protocol?: LabExamProtocol | null;
  patient?: {
    firstName: string;
    lastName: string;
    dateOfBirth?: string;
    gender?: string;
    phone?: string;
    allergies: string[];
  };
  consumablesDeductedAt?: string;
  consumableUsages?: Array<{
    productId?: string;
    productName: string;
    lotId?: string;
    lotNumber: string;
    quantity: number;
    unit: string;
    reason: string;
    at?: string;
    actorName: string;
  }>;
}

export function consultationReference(notes: string) {
  const match = notes.trim().match(/^Consultation ([a-f0-9]{24})$/i);
  if (!match) return notes;
  return `Consultation n° ${match[1].slice(-8).toUpperCase()}`;
}

export function labOriginLabel(exam: { instructions: string; date?: string; doctorName?: string }) {
  const reference = consultationReference(exam.instructions);
  if (!reference) return "Aucune instruction";
  if (reference === exam.instructions) return exam.instructions;
  const date = exam.date ? new Date(`${exam.date}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "";
  return [reference, date, exam.doctorName].filter(Boolean).join(" · ");
}

export function labActionLabel(action: string) {
  const labels: Record<string, string> = {
    DEMANDE: "Demande",
    DEMARRAGE: "Démarrage",
    BROUILLON: "Enregistrement",
    SOUMISSION: "Soumission",
    VALIDATION: "Validation",
    VALIDE: "Validation",
    CORRECTION: "Correction",
    CORRECTION_DEMANDEE: "Correction demandée",
    REJETE: "Rejet",
    REJET_VERSION: "Rejet de la version",
    ANNULE: "Annulation",
  };
  return labels[action] || action;
}

export const labStatusLabels: Record<LabStatus, string> = {
  EN_ATTENTE_PAIEMENT: 'En attente de paiement',
  EN_ATTENTE: 'Payé — en attente au laboratoire',
  EN_COURS: 'En cours de réalisation',
  BROUILLON: 'Brouillon',
  EN_ATTENTE_VALIDATION: 'Résultats à valider',
  CORRECTION_DEMANDEE: 'Correction demandée',
  VALIDE: 'Résultats validés',
  REJETE: 'Rejeté',
  ANNULE: 'Annulé',
};

class LabService {
  list(labStatus?: LabStatus) {
    return httpClient.get<LabExam[]>('/lab', labStatus ? { labStatus } : undefined);
  }

  get(id: string) {
    return httpClient.get<LabExam>(`/lab/${id}`);
  }

  order(data: {
    patientId: string;
    doctorId: string;
    instructions?: string;
    items: Array<{ kind: 'surgery' | 'service'; catalogItemId: string; name: string; category: string }>;
  }) {
    return httpClient.post<{ exams: Array<LabExam & { billed: boolean }>; invoiceId?: string; invoiceNumber?: string }>('/lab/orders', data);
  }

  start(id: string) {
    return httpClient.post<LabExam>(`/lab/${id}/start`, {});
  }

  draft(id: string, data: {
    results?: string;
    technicalNotes?: string;
    attachments?: LabAttachment[];
    parameterResults?: LabParameterResult[];
  }) {
    return httpClient.post<LabExam>(`/lab/${id}/draft`, data);
  }

  submit(id: string, data?: {
    results?: string;
    technicalNotes?: string;
    attachments?: LabAttachment[];
    parameterResults?: LabParameterResult[];
  }) {
    return httpClient.post<LabExam>(`/lab/${id}/submit`, data ?? {});
  }

  validate(id: string, comment?: string) {
    return httpClient.post<LabExam>(`/lab/${id}/validate`, { comment });
  }

  correction(id: string, comment: string) {
    return httpClient.post<LabExam>(`/lab/${id}/correction`, { comment });
  }

  reject(id: string, comment: string) {
    return httpClient.post<LabExam>(`/lab/${id}/reject`, { comment });
  }

  cancel(id: string) {
    return httpClient.post<LabExam>(`/lab/${id}/cancel`, {});
  }
}

export const labService = new LabService();
