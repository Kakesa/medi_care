import type { ConsultationStatus } from "@/types";

export type ConsultationWorkflowStage = "todo" | "in_progress" | "treatment_review" | "completed";

export const consultationWorkflowStages: {
  value: ConsultationWorkflowStage;
  label: string;
  className: string;
}[] = [
  { value: "todo", label: "À traiter", className: "border-info/30 bg-info/10 text-info" },
  { value: "in_progress", label: "En cours", className: "border-warning/30 bg-warning/10 text-warning" },
  { value: "treatment_review", label: "En revue de traitement", className: "border-primary/30 bg-primary/10 text-primary" },
  { value: "completed", label: "Terminé", className: "border-success/30 bg-success/10 text-success" },
];

export function getConsultationWorkflowStage(status: ConsultationStatus): ConsultationWorkflowStage {
  return status === "completed" ? "completed" : "in_progress";
}
