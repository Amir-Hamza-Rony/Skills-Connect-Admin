"use client"
import type { LucideIcon } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export type KpiVariant = "brand" | "primary" | "accent" | "danger"

export interface KpiDefinition {
  label: string
  caption: string
  icon: LucideIcon
  /** Live value. When omitted, a skeleton shows (data not connected yet). */
  value?: string
  /** Brand variant: drives the icon chip, top accent border and number colour. */
  variant?: KpiVariant
}

const VARIANT_TOKENS: Record<KpiVariant, { chip: string; accent: string }> = {
  brand: { chip: "bg-primary text-primary-foreground", accent: "border-t-2 border-t-primary" },
  primary: { chip: "bg-primary text-primary-foreground", accent: "border-t-2 border-t-primary" },
  accent: { chip: "bg-primary text-primary-foreground", accent: "border-t-2 border-t-primary" },
  danger: { chip: "bg-danger text-danger-foreground", accent: "border-t-2 border-t-danger" },
}

/**
 * Premium KPI card: tinted icon chip + label + value + caption.
 * - Label / number / sublabel render in full (never truncated).
 * - KPI number at 18/24px, bold, tabular, wraps within the card so the
 *   full value (e.g. $568,496.00) is always visible.
 * - Top accent border in the variant colour.
 * - Equal-height cards with fade-slide entrance on load.
 */
export function KpiCard({
  label,
  caption,
  icon: Icon,
  value,
  variant = "primary",
  index = 0,
}: KpiDefinition & { variant?: KpiVariant; index?: number }) {
  const tokens = VARIANT_TOKENS[variant]
  const delay = index * 60
  return (
    <Card
      className={cn(
        "h-full border border-border transition-colors duration-200 hover:border-primary/40",
        tokens.accent,
        "animate-sc-fade-in animate-sc-slide-up",
      )}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="h-full flex flex-col">
        <CardContent className="flex items-start gap-3 p-4 sm:p-5 flex-1 min-w-0">
          <span
            aria-hidden
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-lg",
              tokens.chip,
            )}
          >
            <Icon className="size-4.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-medium text-muted-foreground break-words whitespace-normal">
              {label}
            </span>
            {value === undefined ? (
              <Skeleton className="mt-1 h-7 w-20" aria-label={`${label}: waiting for data`} />
            ) : (
              <span
                className={cn(
                  "mt-1 block text-[18px] sm:text-[24px] font-bold tabular-nums text-foreground leading-tight whitespace-normal break-words",
                )}
                aria-label={`${label}: ${value}`}
              >
                {value}
              </span>
            )}
            <span className="mt-1 block text-xs text-muted-foreground break-words whitespace-normal">
              {caption}
            </span>
          </span>
        </CardContent>
      </div>
    </Card>
  )
}

export function DashboardSection({
  title,
  kpis,
}: {
  title: string
  kpis: KpiDefinition[]
}) {
  return (
    <section aria-label={title}>
      <h2 className="pb-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        {title}
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        {kpis.map((kpi, idx) => (
          <KpiCard key={kpi.label} variant={kpi.variant} index={idx} {...kpi} />
        ))}
      </div>
    </section>
  )
}
