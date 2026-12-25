"use client"

import { useCallback, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"

/**
 * Reusable horizontal tab bar.
 *
 * Modes:
 *  - Controlled/same-page: pass `value` + `onValueChange`. Clicking a tab calls
 *    `onValueChange(href)` and does NOT navigate — the parent swaps content
 *    panels in place (Manual v6.0 §4 same-page rule).
 *  - Uncontrolled/cross-page: omit `onValueChange`. Clicking navigates via
 *    `next/link`; every existing route keeps working.
 *
 * The active tab is highlighted by `value` when provided, otherwise by
 * matching the current pathname against the tab href.
 */
export interface TabItem {
  label: string
  href: string
}

interface TabsProps {
  tabs: TabItem[]
  /** Active tab href (controlled same-page mode). */
  value?: string
  /** Same-page switch handler. When set, tabs do not navigate. */
  onValueChange?: (href: string) => void
  className?: string
  "aria-label"?: string
}

export function Tabs({
  tabs,
  value,
  onValueChange,
  className,
  "aria-label": ariaLabel = "Sections",
}: TabsProps) {
  const pathname = usePathname()
  const [localValue, setLocalValue] = useState<string | undefined>(undefined)

  const controlled = typeof value !== "undefined"
  const activeHref = controlled
    ? value
    : localValue ??
      tabs
        .filter(
          (t) => pathname === t.href || pathname.startsWith(`${t.href}/`),
        )
        .sort((a, b) => b.href.length - a.href.length)[0]?.href
    ??
      tabs[0]?.href

  const handleSelect = useCallback(
    (href: string) => {
      if (onValueChange) {
        onValueChange(href)
      } else if (!controlled) {
        setLocalValue(href)
      }
    },
    [onValueChange, controlled],
  )

  const samePage = Boolean(onValueChange || controlled)

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn("flex flex-wrap gap-1 overflow-x-auto border-b pt-4", className)}
    >
      {tabs.map((t) => {
        const isActive = activeHref === t.href
        const onClick = () => handleSelect(t.href)
        return samePage ? (
          <button
            key={t.href}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-controls={`tabpanel-${String(t.href).replace(/\W/g, "-")}`}
            onClick={onClick}
            className={cn(
              "whitespace-nowrap border-b-2 border-b-transparent rounded-xl px-3 py-2 text-sm font-medium outline-none transition-colors duration-200 ease-out focus-visible:ring-2 focus-visible:ring-ring",
              isActive
                ? "border-b-primary text-primary bg-primary/10 shadow-sm"
                : "border-b-transparent text-muted-foreground hover:text-foreground hover:bg-primary/5",
            )}
          >
            {t.label}
          </button>
        ) : (
          <Link
            key={t.href}
            href={t.href}
            role="tab"
            aria-selected={isActive}
            aria-controls={`tabpanel-${String(t.href).replace(/\W/g, "-")}`}
            onClick={onClick}
            className={cn(
              "whitespace-nowrap border-b-2 border-b-transparent rounded-xl px-3 py-2 text-sm font-medium outline-none transition-colors duration-200 ease-out focus-visible:ring-2 focus-visible:ring-ring",
              isActive
                ? "border-b-primary text-primary bg-primary/10 shadow-sm"
                : "border-b-transparent text-muted-foreground hover:text-foreground hover:bg-primary/5",
            )}
          >
            {t.label}
          </Link>
        )
      })}
    </div>
  )
}

/**
 * Optional tab panel wrapper for same-page content. Renders children only when
 * the panel's href matches the active value.
 */
export function TabPanel({ value, href, children }: { value: string; href: string; children: React.ReactNode }) {
  const isActive = value === href
  if (!isActive) return null
  return <div role="tabpanel" id={`tabpanel-${String(href).replace(/\W/g, "-")}`}>{children}</div>
}
