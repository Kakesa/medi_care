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
import { consultationWorkflowStages, type ConsultationWorkflowStage } from "@/lib/consultationWorkflow";

export function ConsultationMoveSubmenu({
  currentStage,
  onMove,
  itemLabel = "la consultation",
}: {
  currentStage: ConsultationWorkflowStage;
  onMove: (stage: ConsultationWorkflowStage) => void | Promise<void>;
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
            disabled={currentStage === "completed" || currentStage === stage.value}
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
  onMove: (stage: ConsultationWorkflowStage) => void | Promise<void>;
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
