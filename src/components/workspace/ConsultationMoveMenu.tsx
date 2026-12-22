import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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

export function ConsultationMoveSubmenu({
  currentStage,
  onMove,
  itemLabel = "la consultation",
}: {
  currentStage: ConsultationWorkflowStage;
  onMove: (stage: ConsultationWorkflowStage) => void;
  itemLabel?: string;
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>Déplacer {itemLabel}</DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        {consultationWorkflowStages.map((stage) => (
          <DropdownMenuItem
            key={stage.value}
            onClick={() => onMove(stage.value)}
            disabled={currentStage === stage.value}
          >
            {stage.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

export function ConsultationMoveMenu({
  patientName,
  currentStage,
  onMove,
  itemLabel = "la consultation",
}: {
  patientName: string;
  currentStage: ConsultationWorkflowStage;
  onMove: (stage: ConsultationWorkflowStage) => void;
  itemLabel?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Déplacer ${itemLabel} de ${patientName}`}
          className="h-8 w-8 shrink-0"
          onClick={(event) => event.stopPropagation()}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52" onClick={(event) => event.stopPropagation()}>
        <ConsultationMoveSubmenu currentStage={currentStage} onMove={onMove} itemLabel={itemLabel} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
