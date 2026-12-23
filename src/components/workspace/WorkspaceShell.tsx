import type { ReactNode } from "react";
import { ChevronDown, Columns3, LayoutDashboard, Layers2, List, Search, SlidersHorizontal, Stethoscope, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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
            <Button
              type="button"
              variant="ghost"
              aria-current={view === "summary" ? "page" : undefined}
              onClick={() => onViewChange("summary")}
              className={`shrink-0 rounded-b-none border-b-2 px-3 ${
                view === "summary"
                  ? "border-primary text-primary hover:bg-primary/5 hover:text-primary"
                  : "border-transparent text-muted-foreground"
              }`}
            >
              <LayoutDashboard className="mr-2 h-4 w-4" />
              Résumé
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  aria-current={view === "consultations" || view === "list" || view === "board" ? "page" : undefined}
                  className={`shrink-0 rounded-b-none border-b-2 px-3 ${
                    view === "consultations" || view === "list" || view === "board"
                      ? "border-primary text-primary hover:bg-primary/5 hover:text-primary"
                      : "border-transparent text-muted-foreground"
                  }`}
                >
                  <Stethoscope className="mr-2 h-4 w-4" />
                  Consultations
                  <ChevronDown className="ml-2 h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem
                  aria-current={view === "consultations" ? "page" : undefined}
                  onSelect={() => onViewChange("consultations")}
                >
                  <LayoutDashboard className="mr-2 h-4 w-4" />
                  Résumé des consultations
                </DropdownMenuItem>
                <DropdownMenuItem
                  aria-current={view === "list" ? "page" : undefined}
                  onSelect={() => onViewChange("list")}
                >
                  <List className="mr-2 h-4 w-4" />
                  Liste
                </DropdownMenuItem>
                <DropdownMenuItem
                  aria-current={view === "board" ? "page" : undefined}
                  onSelect={() => onViewChange("board")}
                >
                  <Columns3 className="mr-2 h-4 w-4" />
                  Tableau
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              type="button"
              variant="ghost"
              aria-current={view === "patients" ? "page" : undefined}
              onClick={() => onViewChange("patients")}
              className={`shrink-0 rounded-b-none border-b-2 px-3 ${
                view === "patients"
                  ? "border-primary text-primary hover:bg-primary/5 hover:text-primary"
                  : "border-transparent text-muted-foreground"
              }`}
            >
              <Users className="mr-2 h-4 w-4" />
              Patients
            </Button>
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
