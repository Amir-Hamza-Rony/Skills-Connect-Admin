"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable } from "@/components/data-table"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api"
import { formatDate, humanizeEnum } from "@/lib/format"
import { formatMoney } from "@/lib/money-format"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

interface RtoBillItem {
  orderId: string
  rtoId: string
  rtoName: string
  qualificationId: string
  qualification: string
  applicantId: string
  applicant: string
  amountPayable: number
  currency: string
  status: string
  createdAt: string
}

interface RtoBillTotal {
  rtoId: string
  rtoName: string
  total: number
  count: number
}

interface RtoBillsResponse {
  items: RtoBillItem[]
  totalsByRto: RtoBillTotal[]
  grandTotal: number
  payableCount?: number
  count: number
  total?: number
  page?: number
  pageSize?: number
  pages?: number
}

const PAGE_SIZE = 50

export function RtoBillsPage() {
  const [data, setData] = useState<RtoBillsResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [reloadKey, setReloadKey] = useState(0)
  const lastSearch = useRef("")

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    let cancelled = false
    const searchChanged = lastSearch.current !== debouncedSearch
    lastSearch.current = debouncedSearch
    const effectivePage = searchChanged ? 1 : page
    if (searchChanged && page !== 1) setPage(1)
    setLoading(true)
    setError(null)
    void (async () => {
      try {
        const params = new URLSearchParams()
        params.set("page", String(effectivePage))
        params.set("pageSize", String(PAGE_SIZE))
        if (debouncedSearch) params.set("search", debouncedSearch)
        const res = await api.get<RtoBillsResponse>(`/finance/rto-bills?${params.toString()}`)
        if (cancelled) return
        setData(res)
      } catch (err: any) {
        if (cancelled) return
        setData(null)
        setError(err?.message ?? "Failed to load RTO bills.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [debouncedSearch, page, reloadKey])

  if (!data && loading) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading RTO bills" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (!data && error) {
    return (
      <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-8 text-center">
          <h1 className="text-lg font-bold">Could not load RTO bills</h1>
          <p className="mt-1 text-sm text-muted-foreground">{error}</p>
          <Button onClick={() => setReloadKey((k) => k + 1)} className="mt-3">
            Retry
          </Button>
        </div>
      </div>
    )
  }

  if (!data) return null

  const pages = data.pages ?? 1
  const currentPage = data.page ?? page
  const totalCount = data.total ?? data.count
  const payableCount =
    data.payableCount ??
    data.totalsByRto.reduce((n, t) => n + (Number.isFinite(t.count) ? t.count : 0), 0)

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            RTO Bills
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Derived payables from non-Draft orders · {totalCount} total ·
            {payableCount} payable · {data.totalsByRto.length} payable RTO
            {data.totalsByRto.length === 1 ? "group" : "groups"}
            {loading ? " · updating…" : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="info">SUPER_ADMIN / ACCOUNTS only</Badge>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 mb-6">
        {[
          { label: "Total orders (non-Draft)", value: String(totalCount) },
          { label: "Payable orders", value: String(payableCount) },
          { label: "Payable RTO groups", value: String(data.totalsByRto.length) },
          { label: "Total payable", value: formatMoney(data.grandTotal, "AUD") },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">{k.label}</p>
            <p className="mt-1 text-lg font-bold tabular-nums">{k.value}</p>
          </div>
        ))}
      </div>

      <p className="text-xs text-muted-foreground mb-4">
        "Unassigned RTO" = order has no RTO assigned (carries $0 payable, excluded from payable totals).{" "}
        "Unlinked RTO" = order references an RTO that no longer exists in records; these are deliberately
        grouped into one row so the totals table never show duplicate or raw database ids. Dangling
        rtoId values are an owner/data decision and are not reassigned here.
      </p>

      <div className="mb-6">
        <h2 className="pb-2 text-sm font-semibold">Per-RTO totals</h2>
        <DataTable
          rows={data.totalsByRto.map((t) => ({ ...t, id: t.rtoId || t.rtoName }))}
          emptyMessage="No RTO payables."
          rowLabel={(t) => t.rtoName}
          columns={[
            { key: "rtoName", label: "RTO" },
            { key: "count", label: "Orders", render: (t) => String(t.count) },
            {
              key: "total",
              label: "Total payable",
              render: (t) => <span className="tabular-nums">{formatMoney(t.total, "AUD")}</span>,
            },
          ]}
        />
      </div>

      <div className="relative">
        <div className="relative w-full md:w-80 mb-4">
          <input
            type="search"
            aria-label="Search RTO bills"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search RTO, qualification or applicant…"
            className={inputCls}
          />
        </div>
        {error && (
          <p role="alert" className="mb-3 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <DataTable
          rows={data.items.map((i) => ({ ...i, id: i.orderId }))}
          emptyMessage="No non-Draft orders with RTO payables."
          rowLabel={(i) => `Enrolment ${i.orderId.slice(-8)}`}
          columns={[
            {
              key: "orderId",
              label: "Order",
              render: (i) => (
                <Link
                  href={`/orders/${i.orderId}`}
                  className="text-xs text-primary underline-offset-4 hover:underline"
                >
                  Enrolment {i.orderId.slice(-8)}
                </Link>
              ),
            },
            { key: "rtoName", label: "RTO" },
            { key: "qualification", label: "Qualification" },
            { key: "applicant", label: "Applicant" },
            {
              key: "amountPayable",
              label: "Amount payable",
              render: (i) => <span className="tabular-nums">{formatMoney(i.amountPayable, i.currency)}</span>,
            },
            {
              key: "status",
              label: "Status",
              render: (i) => <Badge variant="secondary">{humanizeEnum(i.status, "—")}</Badge>,
            },
            {
              key: "createdAt",
              label: "Created",
              render: (i) => <span className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(i.createdAt)}</span>,
            },
          ]}
        />
        {pages > 1 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-muted-foreground">
              Page {currentPage} of {pages} · {totalCount} orders
            </span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" disabled={currentPage <= 1 || loading} onClick={() => setPage(Math.max(1, currentPage - 1))}>
                Previous
              </Button>
              <Button size="sm" variant="outline" disabled={currentPage >= pages || loading} onClick={() => setPage(Math.min(pages, currentPage + 1))}>
                Next
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
