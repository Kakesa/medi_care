import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

interface WorkspaceColumn<T> {
  id: string;
  title: string;
  items: T[];
}

interface WorkspaceKanbanProps<T> {
  columns: WorkspaceColumn<T>[];
  getKey: (item: T) => string;
  renderCard: (item: T) => ReactNode;
}

export function WorkspaceKanban<T>({ columns, getKey, renderCard }: WorkspaceKanbanProps<T>) {
  return (
    <div className="-mx-1 flex min-h-72 gap-4 overflow-x-auto px-1 pb-3">
      {columns.map((column) => (
        <section key={column.id} aria-label={`${column.title}, ${column.items.length} éléments`} className="w-[min(82vw,19rem)] shrink-0">
          <div className="mb-3 flex items-center justify-between rounded-xl bg-muted/60 px-3 py-2">
            <h2 className="text-sm font-semibold">{column.title}</h2>
            <span className="rounded-full bg-background px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
              {column.items.length}
            </span>
          </div>
          <div className="space-y-3">
            {column.items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
                Aucun élément
              </div>
            ) : column.items.map((item) => (
              <div key={getKey(item)}>{renderCard(item)}</div>
            ))}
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
