"use client"
import { useEffect, useMemo, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/data-table"
import { Skeleton } from "@/components/ui/skeleton"
import {
  listPriceCategories,
  listPriceLists,
  listQualifications,
  priceListLabel,
  qualificationLabel,
} from "@/lib/store"
import type { PriceCategory, PriceList, Qualification } from "@/lib/types"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

const STATUS_VARIANT: Record<string, "success" | "warning" | "outline"> = {
  active: "success",
  draft: "warning",
  inactive: "outline",
}

export function PriceListsB2BPage() {
  const [rows, setRows] = useState<PriceList[] | null>(null)
  const [quals, setQuals] = useState<Qualification[]>([])
  const [cats, setCats] = useState<PriceCategory[]>([])
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<
    "active" | "inactive" | "draft" | ""
  >("")

  const qualById = useMemo(() => new Map(quals.map((q) => [q.id, q])), [quals])
  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])

  useEffect(() => {
    void (async () => {
      const [r, q, c] = await Promise.all([
        listPriceLists(),
        listQualifications(),
        listPriceCategories(),
      ])
      setRows(r)
      setQuals(q)
      setCats(c)
    })()
  }, [])

  const visible = useMemo(() => {
    const list = rows ?? []
    return list.filter((p) => {
      const q = qualById.get(p.qualificationId)
      const c = catById.get(p.priceCategoryId)
      const label = `${(q?.code ?? "")} ${(q?.title ?? "")} ${(c?.code ?? "")} ${(c?.name ?? "")}`.toLowerCase()
      if (search && !label.includes(search.toLowerCase())) return false
      if (statusFilter && p.status !== statusFilter) return false
      return true
    })
  }, [rows, search, statusFilter, qualById, catById])

  if (!rows) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading B2B price lists" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            External Broker Lists (B2B)
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Price lists for the B2B channel · {visible.length} lists
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">Live data</Badge>
        </div>
      </div>

      <div className="rounded-xl border bg-amber-50 p-4 mb-4">
        <h2 className="pb-1 text-sm font-semibold text-amber-900">
          B2B channel view
        </h2>
        <p className="text-sm text-amber-800">
          Showing all price lists. Once price categories are marked by channel,
          this view will list only B2B prices.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="relative w-full md:w-64">
          <input
            type="search"
            placeholder="Search qualification or category…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={inputCls}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as "active" | "inactive" | "draft" | "")
          }
          className={inputCls}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="draft">Draft</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      <DataTable<PriceList>
        rows={visible}
        emptyMessage="No price lists match the current filters."
        rowLabel={priceListLabel}
        columns={[
          {
            key: "qualification",
            label: "Qualification",
            render: (p) => {
              const q = qualById.get(p.qualificationId)
              return q ? qualificationLabel(q) : "—"
            },
          },
          {
            key: "category",
            label: "Price category",
            render: (p) => {
              const c = catById.get(p.priceCategoryId)
              return c ? `${c.code} — ${c.name}` : "—"
            },
          },
          { key: "amount", label: "Amount", render: (p) => `${p.amount} ${p.currency}` },
          {
            key: "status",
            label: "Status",
            render: (p) => (
              <Badge variant={STATUS_VARIANT[p.status]}>
                {p.status[0].toUpperCase() + p.status.slice(1)}
              </Badge>
            ),
          },
          {
            key: "effectiveFrom",
            label: "Effective from",
            render: (p) => p.effectiveFrom,
          },
        ]}
      />
    </div>
  )
}
