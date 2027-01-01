import { useMemo, useState, type DragEvent, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface WorkspaceColumn<T> {
  id: string;
  title: string;
  items: T[];
}

interface WorkspaceKanbanProps<T> {
  columns: WorkspaceColumn<T>[];
  getKey: (item: T) => string;
  renderCard: (item: T) => ReactNode;
  canDrag?: (item: T) => boolean;
  onMove?: (item: T, columnId: string) => void | Promise<void>;
}

export function WorkspaceKanban<T>({ columns, getKey, renderCard, canDrag, onMove }: WorkspaceKanbanProps<T>) {
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [overColumn, setOverColumn] = useState<string | null>(null);
  const itemsByKey = useMemo(() => {
    const map = new Map<string, { item: T; columnId: string }>();
    for (const column of columns) {
      for (const item of column.items) map.set(getKey(item), { item, columnId: column.id });
    }
    return map;
  }, [columns, getKey]);

  const handleDrop = (columnId: string, event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    const key = event.dataTransfer.getData("text/plain") || draggingKey;
    setDraggingKey(null);
    setOverColumn(null);
    if (!key || !onMove) return;
    const found = itemsByKey.get(key);
    if (!found || found.columnId === columnId) return;
    void onMove(found.item, columnId);
  };

  return (
    <div className="-mx-1 flex min-h-[32rem] gap-3 overflow-x-auto px-1 pb-3">
      {columns.map((column) => (
        <section
          key={column.id}
          aria-label={`${column.title}, ${column.items.length} éléments`}
          className={cn(
            "flex w-[min(82vw,18.5rem)] shrink-0 flex-col rounded-xl bg-muted/50 p-2",
            overColumn === column.id && "ring-2 ring-primary/50",
          )}
          onDragOver={(event) => {
            if (!onMove) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setOverColumn(column.id);
          }}
          onDragLeave={() => setOverColumn((current) => current === column.id ? null : current)}
          onDrop={(event) => handleDrop(column.id, event)}
        >
          <div className="mb-2 flex items-center gap-2 px-1 py-1">
            <h2 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{column.title}</h2>
            <span className="text-xs tabular-nums text-muted-foreground">{column.items.length}</span>
            {column.id === "completed" && <Check className="ml-auto h-3.5 w-3.5 text-success" />}
          </div>
          <div className="flex min-h-56 flex-1 flex-col gap-2">
            {column.items.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border/80 px-3 py-8 text-center text-xs text-muted-foreground">
                {onMove ? "Déposez une consultation ici" : "Aucune consultation"}
              </div>
            ) : column.items.map((item) => {
              const key = getKey(item);
              const draggable = Boolean(onMove && (canDrag ? canDrag(item) : true));
              return (
                <div
                  key={key}
                  draggable={draggable}
                  onDragStart={(event) => {
                    if (!draggable) return;
                    event.dataTransfer.setData("text/plain", key);
                    event.dataTransfer.effectAllowed = "move";
                    setDraggingKey(key);
                  }}
                  onDragEnd={() => {
                    setDraggingKey(null);
                    setOverColumn(null);
                  }}
                  className={cn(draggable && "cursor-grab active:cursor-grabbing", draggingKey === key && "opacity-50")}
                >
                  {renderCard(item)}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

interface WorkspaceTableColumn {
  label: string;
  className?: string;
}

interface WorkspaceTableRow {
  key: string;
  cells: ReactNode[];
  onClick?: () => void;
  ariaLabel?: string;
}

interface WorkspaceTableProps {
  columns: WorkspaceTableColumn[];
  rows: WorkspaceTableRow[];
  emptyMessage: string;
  grouped?: { label: string; rows: WorkspaceTableRow[] }[];
}

export function WorkspaceTable({ columns, rows, emptyMessage, grouped }: WorkspaceTableProps) {
  const groups = grouped ?? [{ label: "", rows }];
  const hasRows = groups.some((group) => group.rows.length > 0);

  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <tr>
              {columns.map((column) => (
                <th key={column.label} scope="col" className={`px-4 py-3 ${column.className ?? ""}`}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          {hasRows ? groups.map((group, groupIndex) => (
            <tbody key={`${group.label}-${groupIndex}`} className="divide-y divide-border">
              {group.label && (
                <tr className="bg-muted/30">
                  <th scope="rowgroup" colSpan={columns.length} className="px-4 py-2 text-xs font-semibold text-foreground">
                    {group.label} <span className="font-normal text-muted-foreground">· {group.rows.length}</span>
                  </th>
                </tr>
              )}
              {group.rows.map((row) => (
                <tr
                  key={row.key}
                  onClick={row.onClick}
                  onKeyDown={(event) => {
                    if (row.onClick && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      row.onClick();
                    }
                  }}
                  tabIndex={row.onClick ? 0 : undefined}
                  aria-label={row.ariaLabel}
                  className={row.onClick ? "cursor-pointer transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" : ""}
                >
                  {row.cells.map((cell, index) => (
                    <td key={`${row.key}-${index}`} className="px-4 py-3 align-middle">{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          )) : (
            <tbody>
              <tr>
                <td colSpan={columns.length} className="px-4 py-12 text-center text-muted-foreground">
                  {emptyMessage}
                </td>
              </tr>
            </tbody>
          )}
        </table>
      </div>
    </Card>
  );
}
