"use client"
import { type ReactNode } from "react"
import { Archive } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export interface Column<T> {
  key: string
  label: string
  render?: (row: T) => ReactNode
  /** When true the header is clickable and drives client-side sorting. Default true. */
  sortable?: boolean
  /** Minimum width for the column (applied to header + cells). */
  minWidth?: string
  /** Extra tailwind classes applied to both header and cell. */
  className?: string
  /** Pin the column to the left (identity column: Applicant/Qualification/Code). */
  sticky?: "left" | "right"
  /** Hide the column below this breakpoint (mobile-first): "sm" | "md" | "lg". */
  hideBelow?: "sm" | "md" | "lg"
}

interface EmptyAction {
  label: string
  onClick: () => void
}

function SortIndicator({ dir }: { dir: "asc" | "desc" }) {
  return (
    <span className="ml-1 text-xs text-muted-foreground">
      {dir === "asc" ? "▲" : "▼"}
    </span>
  )
}

/**
 * Consistent data-table pattern for every module: sticky header,
 * sticky identity (left) and sticky Actions (right) columns,
 * row hover; the surrounding page-level scroll container handles
 * horizontal overflow and shows the scrollbar.
 *
 * Optional client-side sorting: columns flagged `sortable` render clickable
 * headers; the parent supplies `sortConfig` and `onSortChange` and is
 * responsible for sorting `rows` before passing them in.
 */
export function DataTable<T extends { id: string }>({
  columns,
  rows,
  emptyMessage,
  rowLabel,
  onRowClick,
  sortConfig,
  onSortChange,
  emptyAction,
}: {
  columns: Array<Column<T>>
  rows: T[]
  emptyMessage: string
  rowLabel?: (row: T) => string
  /** When supplied, rows are clickable and keyboard-activatable. */
  onRowClick?: (row: T) => void
  sortConfig?: { key: string; dir: "asc" | "desc" } | null
  onSortChange?: (key: string) => void
  /** Optional primary action rendered in the empty state. */
  emptyAction?: EmptyAction
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border bg-card p-8 sm:p-12 text-center animate-sc-fade-in">
        <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary mx-auto mb-3">
          <Archive className="size-5" aria-hidden />
        </div>
        <p className="font-medium text-foreground">No records found</p>
        <p className="mt-1 text-sm text-muted-foreground">{emptyMessage}</p>
        {emptyAction && (
          <Button size="sm" onClick={emptyAction.onClick} className="mt-4">
            {emptyAction.label}
          </Button>
        )}
      </div>
    )
  }
  return (
    <div className="rounded-xl border bg-card">
      <table className="w-full min-w-[640px] text-sm">
          <thead className="sticky top-0 z-20 bg-card border-b border-border">
            <tr>
              {columns.map((c) => {
                const sortable = c.sortable !== false && !!onSortChange
                const active = sortConfig?.key === c.key
                const hideClass = c.hideBelow === "sm" ? "hidden sm:block" : c.hideBelow === "md" ? "hidden md:block" : c.hideBelow === "lg" ? "hidden lg:block" : ""
                // Sticky handling: explicit "left"/"right", plus the Actions
                // column is always pinned right so it stays visible while
                // the horizontal scrollbar is used.
                const isActions = c.key.toLowerCase() === "actions" || c.label.toLowerCase() === "actions"
                const stickySide = c.sticky === "left" || c.sticky === "right" ? c.sticky : isActions ? "right" : undefined
                const stickyClass = stickySide === "left"
                  ? "sticky left-0 z-20 border-r border-border/60"
                  : stickySide === "right"
                    ? "sticky right-0 z-20 border-l border-border/60"
                    : ""
                const thClass = cn(
                  "whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-foreground border-b border-t-0 bg-card",
                  stickyClass,
                  hideClass,
                  c.className ?? "",
                )
                return (
                  <th
                    key={c.key}
                    scope="col"
                    className={thClass}
                    style={{ minWidth: c.minWidth ?? (isActions ? "150px" : undefined) }}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={() => onSortChange(c.key)}
                        className="flex items-center gap-1 text-inherit hover:text-primary underline-offset-4 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors duration-200"
                        aria-sort={active ? (sortConfig.dir === "asc" ? "ascending" : "descending") : "none"}
                      >
                        {c.label}
                        {active && <SortIndicator dir={sortConfig.dir} />}
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr
                key={row.id}
                aria-label={rowLabel?.(row)}
                className={`border-t border-border/40 transition-colors duration-200 first:border-t-0 hover:bg-accent${onRowClick ? " cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" : ""}`}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={
                  onRowClick
                    ? (event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault()
                          onRowClick(row)
                        }
                      }
                    : undefined
                }
                tabIndex={onRowClick ? 0 : undefined}
                role={onRowClick ? "button" : undefined}
              >
                {columns.map((c) => {
                  const hideClass = c.hideBelow === "sm" ? "hidden sm:block" : c.hideBelow === "md" ? "hidden md:block" : c.hideBelow === "lg" ? "hidden lg:block" : ""
                  const isActions = c.key.toLowerCase() === "actions" || c.label.toLowerCase() === "actions"
                  const stickySide = c.sticky === "left" || c.sticky === "right" ? c.sticky : isActions ? "right" : undefined
                  const tdSticky =
                    stickySide === "left"
                      ? "sticky left-0 z-20 bg-card border-r border-border/60"
                      : stickySide === "right"
                        ? "sticky right-0 z-20 bg-card border-l border-border/60"
                        : ""
                  const tdClass = cn(
                    "px-4 py-3.5 align-middle",
                    tdSticky,
                    hideClass,
                    c.className ?? "",
                  )
                  return (
                    <td
                      key={c.key}
                      className={tdClass}
                      style={{ minWidth: c.minWidth ?? (isActions ? "150px" : undefined) }}
                    >
                      {c.render
                        ? c.render(row)
                        : (row as unknown as Record<string, ReactNode>)[c.key]}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
      </table>
    </div>
  )
}
