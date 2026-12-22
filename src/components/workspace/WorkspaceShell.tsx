import type { ReactNode } from "react";
import { LayoutDashboard, List, Search, SlidersHorizontal, Columns3, Layers2, Users, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type WorkspaceView = "summary" | "list" | "board" | "reception" | "patients" | "consultations";

interface WorkspaceOption {
  value: string;
  label: string;
}

interface WorkspaceShellProps {
  title: string;
  description: string;
  view: WorkspaceView;
  onViewChange: (view: WorkspaceView) => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  searchPlaceholder: string;
  statusFilter: string;
  onStatusFilterChange: (status: string) => void;
  statusOptions: WorkspaceOption[];
  groupBy: string;
  onGroupByChange: (group: string) => void;
  groupOptions: WorkspaceOption[];
  action?: ReactNode;
  children: ReactNode;
}

const views: { id: WorkspaceView; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "summary", label: "Résumé", icon: LayoutDashboard },
  { id: "list", label: "Liste", icon: List },
  { id: "board", label: "Tableau", icon: Columns3 },
  { id: "patients", label: "Patient", icon: Users },
  { id: "consultations", label: "Consultation", icon: Stethoscope },
];

export function WorkspaceShell({
  title,
  description,
  view,
  onViewChange,
  searchQuery,
  onSearchQueryChange,
  searchPlaceholder,
  statusFilter,
  onStatusFilterChange,
  statusOptions,
  groupBy,
  onGroupByChange,
  groupOptions,
  action,
  children,
}: WorkspaceShellProps) {
  return (
    <div className="space-y-6">
      <header className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm font-medium text-primary">HopeCare · Espace de travail</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>

        <nav aria-label={`Vues de ${title}`} className="-mx-1 flex gap-1 overflow-x-auto border-b border-border px-1">
          {views.map(({ id, label, icon: Icon }) => (
            <Button
              key={id}
              type="button"
              variant="ghost"
              aria-current={view === id ? "page" : undefined}
              onClick={() => onViewChange(id)}
              className={`shrink-0 rounded-b-none border-b-2 px-3 ${
                view === id
                  ? "border-primary text-primary hover:bg-primary/5 hover:text-primary"
                  : "border-transparent text-muted-foreground"
              }`}
            >
              <Icon className="mr-2 h-4 w-4" />
              {label}
            </Button>
          ))}
        </nav>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(event) => onSearchQueryChange(event.target.value)}
              placeholder={searchPlaceholder}
              className="pl-9"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Select value={statusFilter} onValueChange={onStatusFilterChange}>
              <SelectTrigger className="w-full sm:w-40" aria-label="Filtrer par statut">
                <SlidersHorizontal className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                <SelectValue placeholder="Filtrer" />
              </SelectTrigger>
              <SelectContent>
                {statusOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={groupBy} onValueChange={onGroupByChange}>
              <SelectTrigger className="w-full sm:w-40" aria-label="Regrouper les éléments">
                <Layers2 className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                <SelectValue placeholder="Grouper" />
              </SelectTrigger>
              <SelectContent>
                {groupOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
