import { ChevronDown, MoreHorizontal } from "lucide-react";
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
  showStatusLabel = false,
}: {
  patientName: string;
  currentStage: ConsultationWorkflowStage;
  onMove: (stage: ConsultationWorkflowStage) => void | Promise<void>;
  itemLabel?: string;
  showStatusLabel?: boolean;
}) {
  const stage = consultationWorkflowStages.find((item) => item.value === currentStage);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant={showStatusLabel ? "outline" : "ghost"}
          size={showStatusLabel ? "sm" : "icon"}
          aria-label={showStatusLabel
            ? `Changer le statut de ${itemLabel} de ${patientName}`
            : `Déplacer ${itemLabel} de ${patientName}`}
          className={showStatusLabel
            ? `h-8 max-w-48 shrink-0 gap-1.5 px-2 text-xs ${stage?.className ?? ""}`
            : "h-8 w-8 shrink-0"}
          onClick={(event) => event.stopPropagation()}
        >
          {showStatusLabel ? (
            <>
              <span className="truncate">{stage?.label}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            </>
          ) : (
            <MoreHorizontal className="h-4 w-4" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52" onClick={(event) => event.stopPropagation()}>
        {consultationWorkflowStages.map((stage) => (
          <DropdownMenuItem
            key={stage.value}
            onClick={() => onMove(stage.value)}
            disabled={currentStage === "completed" || currentStage === stage.value}
          >
            {stage.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
