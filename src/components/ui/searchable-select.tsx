"use client"
import { createPortal } from "react-dom"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { ChevronDown, Search, X, Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"

interface SearchableSelectOption<T = string> {
  id: T
  label: string
  /** Optional muted secondary line shown beneath the label (e.g. email). */
  secondaryText?: string
}

interface SearchableSelectProps<T = string> {
  id?: string
  multiple?: boolean
  value: T | T[]
  options: SearchableSelectOption<T>[]
  onChange: (next: T | T[]) => void
  placeholder?: string
  disabled?: boolean
  emptyMessage?: string
  maxVisibleChips?: number
  className?: string
  "aria-label"?: string
}

export function SearchableSelect<T = string>({
  id,
  multiple = false,
  value,
  options,
  onChange,
  placeholder = "Select…",
  disabled = false,
  emptyMessage = "No qualifications match your search",
  maxVisibleChips = 3,
  className,
  "aria-label": ariaLabel,
}: SearchableSelectProps<T>) {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState("")
  const [panelRect, setPanelRect] = useState<{
    top: number
    left: number
    width: number
  } | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const labelById = useMemo(
    () => new Map(options.map((o) => [String(o.id), o.label])),
    [options],
  )

  const selected: T[] = Array.isArray(value) ? value : value ? [value] : []
  const selectedSet = new Set(selected.map(String))

const filtered = useMemo(() => {
    const f = filter.trim().toLowerCase()
    if (!f) return [...options].sort((a, b) => a.label.localeCompare(b.label))
    // Deduplicate by id (keep first occurrence) so React keys are never duplicated
    const seen = new Set()
    return [...options]
      .filter(
        (o) => {
          const idStr = String(o.id)
          if (seen.has(idStr)) return false
          seen.add(idStr)
          return o.label.toLowerCase().includes(f) ||
            idStr.toLowerCase().includes(f) ||
            o.secondaryText?.toLowerCase().includes(f)
        }
      )
      .sort((a, b) => a.label.localeCompare(b.label))
}, [options, filter])

// Deduplicate filtered options by id (keep first occurrence) so React keys are never duplicated
const dedupedFilter = useMemo(() => {
  const seen = new Set<string>()
  return filtered.filter((o) => {
    const idStr = String(o.id)
    if (seen.has(idStr)) return false
    seen.add(idStr)
    return true
  })
}, [filtered])

// Deduplicate options by id (keep first occurrence) so React keys are never duplicated
const dedupedOptions = useMemo(() => {
  const seen = new Set<string>()
  return options.filter((o) => {
    const idStr = String(o.id)
    if (seen.has(idStr)) return false
    seen.add(idStr)
    return true
  })
}, [options])

  const isSelected = (id: string) => selectedSet.has(id)

  const onSelect = (id: string) => {
    const idVal = id as unknown as T
    if (multiple) {
      if (selectedSet.has(id)) {
        onChange(selected.filter((x) => String(x) !== id))
      } else {
        onChange([...selected, idVal])
      }
    } else {
      onChange(idVal)
      close()
    }
  }

  const handleClear = () => {
    onChange(multiple ? [] : (null as unknown as T))
    setFilter("")
    close()
  }

  const openPanel = useCallback(() => {
    setFilter("")
    setOpen(true)
  }, [])

  const close = useCallback(() => setOpen(false), [])

  const toggle = useCallback(() => (open ? close() : openPanel()), [open, close, openPanel])

  // Position the panel directly below (or above when there is no room below)
  // the trigger element, with width exactly equal to the trigger width.
  // The panel height is measured from the rendered panel and kept current with
  // a ResizeObserver so a short filtered list never reserves 340px and the
  // popover never jumps over preceding fields.
  const updatePosition = useCallback(() => {
    const btn = buttonRef.current
    if (!btn) return
    const rect = btn.getBoundingClientRect()
    const vpH = window.innerHeight
    const vpW = window.innerWidth
    const measured = panelRef.current?.offsetHeight ?? 0
    const panelH = measured > 0 ? measured : 340
    const panelW = Math.min(Math.max(rect.width, 240), Math.max(220, vpW - 16))
    const left = Math.min(
      Math.max(8, rect.left),
      Math.max(8, vpW - panelW - 8),
    )
    const belowTop = rect.bottom + 4
    const aboveTop = rect.top - panelH - 4
    const spaceBelow = vpH - rect.bottom - 8
    const spaceAbove = rect.top - 8
    // Strongly prefer opening below the trigger so the popover never slides up
    // over preceding form fields (Services, Compliance, price entries, ...).
    // The panel is scrollable (max-h-300), so a partial fit below is enough;
    // only flip above when there is clearly no room below and more room above.
    const placeBelow = spaceBelow >= 60 || spaceBelow >= spaceAbove
    const rawTop = placeBelow ? belowTop : aboveTop
    // When opening below, never push the panel up over fields above the trigger.
    // Only clamp vertically when opening above so it stays in the viewport.
    const top = placeBelow
      ? Math.max(8, rawTop)
      : Math.min(Math.max(8, rawTop), Math.max(8, vpH - panelH - 8))
    setPanelRect({ top, left, width: panelW })
  }, [])

  useEffect(() => {
    if (!open) return
    updatePosition()
    window.addEventListener("resize", updatePosition)
    window.addEventListener("scroll", updatePosition, true)
    return () => {
      window.removeEventListener("resize", updatePosition)
      window.removeEventListener("scroll", updatePosition, true)
    }
  }, [open, updatePosition])

  // Re-measure the rendered panel (initial mount + any content/filter height
  // change) and recompute flip/clamp against its real height.
  const panelMounted = open && panelRect !== null
  useEffect(() => {
    if (!panelMounted) return
    const el = panelRef.current
    if (!el) return
    const ro = new ResizeObserver(() => updatePosition())
    ro.observe(el)
    updatePosition()
    return () => ro.disconnect()
  }, [panelMounted, filtered.length, updatePosition])

  // Close on outside click and Escape.
  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node
      if (buttonRef.current && !buttonRef.current.contains(target)) {
        if (panelRef.current && !panelRef.current.contains(target)) close()
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close()
    }
    document.addEventListener("mousedown", onClick)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onClick)
      document.removeEventListener("keydown", onKey)
    }
  }, [open, close])

  const visibleChips = selected.slice(0, maxVisibleChips)
  const more = selected.length - maxVisibleChips

  return (
    <div className="relative inline-block w-full">
      {/* Closed trigger — rendered like a form input. */}
      <button
        ref={buttonRef}
        id={id}
        aria-label={ariaLabel}
        type="button"
        disabled={disabled}
        onClick={disabled ? undefined : toggle}
        className={cn(
          "relative w-full flex flex-wrap items-start gap-1.5 pt-2.5 pb-2.5 pl-3 pr-10 text-sm",
          "border border-input rounded-md bg-background shadow-sm",
          "transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
          disabled && "cursor-not-allowed opacity-50",
          className,
        )}
      >
        {multiple ? (
          <>
            {visibleChips.map((id) => {
              const label = labelById.get(String(id)) ?? String(id)
              return (
                <span
                  key={String(id)}
                  className="flex items-center gap-1 px-2 py-1.5 border border-input rounded-md bg-background text-sm select-none"
                >
                  {label}
                  <span
                    role="button"
                    className="ml-1 text-xs hover:cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation()
                      onSelect(String(id))
                    }}
                  >
                    X
                  </span>
                </span>
              )
            })}
            {more > 0 && (
              <span
                className="ml-2 text-xs text-muted-foreground select-none"
              >
                +{more} more
              </span>
            )}
            {!selected.length && (
              <span className="text-muted-foreground text-sm italic">
                {placeholder}
              </span>
            )}
            <ChevronDown
              className="ml-auto mt-0.5 size-4 text-muted-foreground shrink-0"
              aria-hidden
            />
          </>
        ) : (
          <>
            <span className="truncate flex-1 pr-2">
              {selected.length
                ? labelById.get(String(selected[0])) ?? String(selected[0])
                : placeholder}
            </span>
            <ChevronDown
              className={`ml-auto size-4 text-muted-foreground shrink-0 ${
                open ? "rotate-180" : ""
              }`}
              aria-hidden
            />
          </>
        )}
      </button>

      {/* Dropdown panel (portal so it is never clipped by ancestor overflow). */}
      {open && panelRect && (
        createPortal(
          <div
            ref={panelRef}
            style={{
              position: "fixed",
              top: panelRect.top,
              left: panelRect.left,
              width: panelRect.width,
              zIndex: 100,
            }}
            className="rounded-xl border border-input bg-background shadow-lg flex flex-col"
          >
            <div className="px-3 py-2 border-b border-input">
              <Search className="size-4 text-muted-foreground mr-2" />
              <input
                className="w-full text-sm bg-transparent border-none outline-none placeholder:text-muted-foreground"
                placeholder="Search…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                autoFocus
              />
            </div>
            <div className="max-h-[300px] overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="px-3 py-3 text-sm text-muted-foreground italic">
                  {emptyMessage}
                </div>
              ) : (
                <ul>
                  {dedupedFilter.map((opt) => {
                    const sel = isSelected(String(opt.id))
                    return (
                      <li key={String(opt.id)}>
                        <button
                          type="button"
                          className={cn(
                            "flex items-center gap-3 px-3 py-2 text-sm w-full text-left transition-colors",
                            sel ? "bg-accent text-accent-foreground" : "text-foreground hover:bg-accent",
                            disabled && "cursor-not-allowed opacity-50",
                          )}
                          onClick={(e) => {
                            e.stopPropagation()
                            onSelect(String(opt.id))
                          }}
                          disabled={disabled}
                        >
                          {multiple ? (
                            <div
                              className={cn(
                                "size-4 shrink-0 rounded border border-input flex items-center justify-center",
                                sel
                                  ? "bg-accent text-accent-foreground border-transparent"
                                  : "bg-transparent text-muted-foreground",
                              )}
                            >
                              {sel && (
                                <Check className="size-3" strokeWidth={2.5} />
                              )}
                            </div>
                          ) : (
                            <div
                              className={cn(
                                "size-4 shrink-0 rounded-full border flex items-center justify-center",
                                sel
                                  ? "bg-accent border-accent text-accent-foreground"
                                  : "border-input text-muted-foreground",
                              )}
                            >
                              {sel && (
                                <div className="size-1.5 bg-accent rounded-full" />
                              )}
                            </div>
                          )}
                          <div className="truncate flex-1">
                            <span className="block">{opt.label}</span>
                            {opt.secondaryText && (
                              <span className="block text-[10px] text-muted-foreground">
                                {opt.secondaryText}
                              </span>
                            )}
                          </div>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
            {multiple && (
              <div className="px-3 py-2 border-t border-input flex justify-between items-center text-xs">
                <span className="text-muted-foreground">
                  {selected.length} selected
                </span>
                {selected.length > 0 && (
                  <Button size="sm" variant="ghost" onClick={handleClear}>
                    Clear all
                  </Button>
                )}
              </div>
            )}
          </div>,
          document.body,
        )
      )}
    </div>
  )
}
