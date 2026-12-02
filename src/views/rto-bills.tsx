"use client"
import { useEffect, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable } from "@/components/data-table"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api"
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
  count: number
}

export function RtoBillsPage() {
  const [data, setData] = useState<RtoBillsResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      setData(await api.get<RtoBillsResponse>("/finance/rto-bills"))
    } catch (err: any) {
      setData(null)
      setError(err?.message ?? "Failed to load RTO bills.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading RTO bills" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-8 text-center">
          <h1 className="text-lg font-bold">Could not load RTO bills</h1>
          <p className="mt-1 text-sm text-muted-foreground">{error}</p>
          <Button onClick={() => void load()} className="mt-3">
            Retry
          </Button>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading RTO bills" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            RTO Bills
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Derived payables from non-Draft orders · {data.count} orders ·
            {data.totalsByRto.length} RTOs
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="info">SUPER_ADMIN / ACCOUNTS only</Badge>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 mb-6">
        {[
          { label: "Orders (non-Draft)", value: String(data.count) },
          { label: "RTOs with payables", value: String(data.totalsByRto.length) },
          { label: "Total payable", value: formatMoney(data.grandTotal, "AUD") },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">{k.label}</p>
            <p className="mt-1 text-lg font-bold tabular-nums">{k.value}</p>
          </div>
        ))}
      </div>

      <div className="mb-6">
        <h2 className="pb-2 text-sm font-semibold">Per-RTO totals</h2>
        <DataTable
          rows={data.totalsByRto.map((t) => ({ ...t, id: t.rtoId }))}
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
            placeholder="Search RTO, qualification or applicant…"
            className={inputCls}
          />
        </div>
        <DataTable
          rows={data.items.map((i) => ({ ...i, id: i.orderId }))}
          emptyMessage="No non-Draft orders with RTO payables."
          rowLabel={(i) => i.orderId}
          columns={[
            { key: "orderId", label: "Order" },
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
              render: (i) => <Badge variant="secondary">{i.status}</Badge>,
            },
          ]}
        />
      </div>
    </div>
  )
}
