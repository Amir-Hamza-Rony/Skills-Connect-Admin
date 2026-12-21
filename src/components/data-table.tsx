"use client"
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"

export interface Column<T> {
  key: string
  label: string
  render?: (row: T) => ReactNode
  /** When true the header is clickable and drives client-side sorting. Default true. */
  sortable?: boolean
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
 * row hover, horizontal inner scroll (page never scrolls sideways),
 * empty state with guidance. A synced sticky horizontal scroll rail stays
 * pinned to the bottom of the viewport on tall tables so every column
 * (Notes, Entry Requirement, Bundle, Actions) is reachable without scrolling
 * back to the bottom of the table.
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
}: {
  columns: Array<Column<T>>
  rows: T[]
  emptyMessage: string
  rowLabel?: (row: T) => string
  /** When supplied, rows are clickable and keyboard-activatable. */
  onRowClick?: (row: T) => void
  sortConfig?: { key: string; dir: "asc" | "desc" } | null
  onSortChange?: (key: string) => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const railRef = useRef<HTMLDivElement>(null)
  const [scrollWidth, setScrollWidth] = useState(0)
  const [overflowing, setOverflowing] = useState(false)

  const measure = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const tableEl = el.querySelector("table")
    const width = Math.max(el.scrollWidth, tableEl?.scrollWidth ?? 0)
    setScrollWidth(width)
    setOverflowing(width > el.clientWidth + 1)
  }, [])

  useEffect(() => {
    if (rows.length === 0) return
    measure()
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => measure())
    ro.observe(el)
    const tableEl = el.querySelector("table")
    if (tableEl) ro.observe(tableEl)
    window.addEventListener("resize", measure)
    return () => {
      ro.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [measure, rows.length, columns.length])

  useEffect(() => {
    if (!overflowing) return
    const tableEl = scrollRef.current
    const railEl = railRef.current
    if (tableEl && railEl) railEl.scrollLeft = tableEl.scrollLeft
  }, [overflowing])

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border bg-card p-10 text-center">
        <p className="font-medium">No records found</p>
        <p className="mt-1 text-sm text-muted-foreground">{emptyMessage}</p>
      </div>
    )
  }
  return (
    <div>
      <div
        ref={scrollRef}
        className="overflow-x-auto rounded-xl border bg-card"
        data-scrollbar-visible
        onScroll={(e) => {
          const rail = railRef.current
          if (rail && rail.scrollLeft !== e.currentTarget.scrollLeft) {
            rail.scrollLeft = e.currentTarget.scrollLeft
          }
        }}
      >
        <table className="w-full min-w-[640px] text-sm">
          <thead className="sticky top-0 bg-muted/60">
            <tr>
              {columns.map((c) => {
                const sortable = c.sortable !== false && !!onSortChange
                const active = sortConfig?.key === c.key
                return (
                  <th
                    key={c.key}
                    scope="col"
                    className="whitespace-nowrap px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={() => onSortChange(c.key)}
                        className="flex items-center gap-1 text-inherit hover:text-primary underline-offset-4 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
            {rows.map((row) => (
              <tr
                key={row.id}
                aria-label={rowLabel?.(row)}
                className={`border-t transition-colors first:border-t-0 hover:bg-muted/40${onRowClick ? " cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" : ""}`}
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
                  const actions =
                    c.key.toLowerCase() === "actions" ||
                    c.label.toLowerCase() === "actions"
                  return (
                    <td
                      key={c.key}
                      className={`px-4 py-3 align-middle${actions ? " whitespace-nowrap" : ""}`}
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
      {overflowing && (
        <div
          ref={railRef}
          aria-hidden
          data-scrollbar-visible
          data-sticky-scroll-rail
          className="sticky bottom-0 z-20 -mt-px overflow-x-auto overflow-y-hidden rounded-b-xl border-x border-b border-t bg-card/90 shadow-[0_-2px_6px_-4px_rgba(0,0,0,0.4)] backdrop-blur-md"
          onScroll={(e) => {
            const tableEl = scrollRef.current
            if (tableEl && tableEl.scrollLeft !== e.currentTarget.scrollLeft) {
              tableEl.scrollLeft = e.currentTarget.scrollLeft
            }
          }}
        >
          <div style={{ width: Math.max(scrollWidth, 1) }} className="h-[1px]" />
        </div>
      )}
    </div>
  )
}
