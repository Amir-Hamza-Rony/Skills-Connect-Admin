"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"

/**
 * Reusable horizontal in-page tab bar (Manual v6.0 §4).
 *
 * Each tab links to an existing route; the active tab is highlighted by
 * matching the current pathname against the tab href. The parent page's own
 * view is already rendered, so tabs are cross-page navigation rather than
 * same-page content swaps — every existing route keeps working.
 */
export interface TabItem {
  label: string
  href: string
}

interface TabsProps {
  tabs: TabItem[]
  className?: string
  "aria-label"?: string
}

export function Tabs({
  tabs,
  className,
  "aria-label": ariaLabel = "Sections",
}: TabsProps) {
  const pathname = usePathname()
  // When one tab href is a prefix of another (e.g. /pricing/lists and
  // /pricing/lists/b2b), only the most specific match is active.
  const activeHref = tabs
    .filter(
      (t) => pathname === t.href || pathname.startsWith(`${t.href}/`),
    )
    .sort((a, b) => b.href.length - a.href.length)[0]?.href
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn("flex flex-wrap gap-1 overflow-x-auto border-b pt-4", className)}
    >
      {tabs.map((t) => {
        const isActive = activeHref === t.href
        return (
          <Link
            key={t.href}
            href={t.href}
            role="tab"
            aria-selected={isActive}
            className={cn(
              "whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              isActive
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        )
      })}
    </div>
  )
}
