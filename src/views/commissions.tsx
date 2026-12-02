"use client"
import { useEffect, useMemo, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/data-table"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/lib/auth"
import { listAgents, listCommissionPayouts, listCommissionRecords } from "@/lib/store"
import { listOrders } from "@/lib/ops-store"
import type { Agent, CommissionPayout, CommissionRecord, Order } from "@/lib/types"
import { formatMoney } from "@/lib/money-format"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

export function CommissionsPage() {
  const { user } = useAuth()
  const [commissionRecords, setCommissionRecords] = useState<CommissionRecord[]>([])
  const [commissionPayouts, setCommissionPayouts] = useState<CommissionPayout[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [agents, setAgents] = useState<Agent[]>([])

  useEffect(() => {
    void (async () => {
      const [cr, cp, o, ag] = await Promise.all([
        listCommissionRecords(),
        listCommissionPayouts(),
        listOrders(),
        listAgents(),
      ])
      setCommissionRecords(cr)
      setCommissionPayouts(cp)
      setOrders(o)
      setAgents(ag)
    })()
  }, [])

  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents])

  const rn = user?.roleNames ?? []
  const role = user?.role
  const perms = user?.permissions ?? []
  const canManage =
    rn.includes("SUPER_ADMIN") ||
    role === "SUPER_ADMIN" ||
    perms.includes("commissions.manage") ||
    rn.includes("ADMIN") ||
    role === "ADMIN"

  if (!orders.length && commissionRecords.length === 0 && commissionPayouts.length === 0 && agents.length === 0) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading commissions" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Staff Commissions (incl. BDC)
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Commission records, payouts, and BDC ledger across enrolments.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">Live data</Badge>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3 mb-6">
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Commission records</p>
          <p className="mt-1 text-lg font-bold tabular-nums">
            {commissionRecords.length}
          </p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Commission payouts</p>
          <p className="mt-1 text-lg font-bold tabular-nums">
            {commissionPayouts.length}
          </p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">BDC ledger orders</p>
          <p className="mt-1 text-lg font-bold tabular-nums">{orders.length}</p>
        </div>
      </div>

      <section className="mb-8">
        <h2 className="pb-2 text-xs font-semibold uppercase tracking-wider">
          Commission records
        </h2>
        <DataTable<CommissionRecord>
          rows={commissionRecords}
          emptyMessage="No commission records."
          rowLabel={(r) => agentById.get(r.agentId)?.name ?? r.agentId}
          columns={[
            {
              key: "agent",
              label: "Agent",
              render: (r) => agentById.get(r.agentId)?.name ?? "—",
            },
            { key: "period", label: "Period", render: (r) => `${r.periodMonth}/${r.periodYear}` },
            { key: "eligible", label: "Eligible deals", render: (r) => String(r.eligibleDealCount) },
            {
              key: "amount",
              label: "Commission",
              render: (r) => `${r.commissionAmount} ${r.commissionCurrency}`,
            },
            {
              key: "status",
              label: "Status",
              render: (r) => (
                <Badge variant="secondary">
                  {r.status[0].toUpperCase() + r.status.slice(1)}
                </Badge>
              ),
            },
          ]}
        />
      </section>

      <section className="mb-8">
        <h2 className="pb-2 text-xs font-semibold uppercase tracking-wider">
          Commission payouts
        </h2>
        <DataTable<CommissionPayout>
          rows={commissionPayouts}
          emptyMessage="No commission payouts."
          rowLabel={(p) => p.commissionRecordId}
          columns={[
            { key: "commissionRecordId", label: "Commission record" },
            { key: "amount", label: "Amount", render: (p) => `${p.amount} ${p.currency}` },
            {
              key: "paymentDate",
              label: "Payment date",
              render: (p) => p.paymentDate ?? "—",
            },
            { key: "paymentReference", label: "Reference", render: (p) => p.paymentReference ?? "—" },
            {
              key: "status",
              label: "Status",
              render: (p) => (
                <Badge variant="secondary">
                  {p.status[0].toUpperCase() + p.status.slice(1)}
                </Badge>
              ),
            },
          ]}
        />
      </section>

      <section>
        <h2 className="pb-2 text-xs font-semibold uppercase tracking-wider">
          BDC commission ledger
        </h2>
        <p className="text-xs text-muted-foreground mb-2">
          Margin vs Approved Internal Cost across enrolments.
        </p>
        <DataTable<Order>
          rows={orders}
          emptyMessage="No enrolments."
          rowLabel={(o) => `Enrolment ${o.id}`}
          columns={[
            {
              key: "id",
              label: "Enrolment",
              render: (o) => <span className="font-medium">Enrolment {o.id}</span>,
            },
            {
              key: "applicant",
              label: "Applicant",
              render: (o) => <span className="text-muted-foreground">{o.clientId}</span>,
            },
            {
              key: "sellingPrice",
              label: "Selling Price",
              render: (o) => (
                <span className="tabular-nums">
                  {formatMoney(o.sellingPrice ?? 0, o.currency)}
                </span>
              ),
            },
            {
              key: "internalCost",
              label: "Approved Internal Cost",
              render: (o) => (
                <span className="tabular-nums">
                  {formatMoney(o.approvedInternalCost ?? 0, o.currency)}
                </span>
              ),
            },
            {
              key: "margin",
              label: "Margin",
              render: (o) => {
                const margin = (o.sellingPrice ?? 0) - (o.approvedInternalCost ?? 0)
                return (
                  <span className="tabular-nums">
                    {formatMoney(margin, o.currency)}
                  </span>
                )
              },
            },
            {
              key: "commission",
              label: "Commission",
              render: (o) => (
                <span className="tabular-nums">
                  {formatMoney(o.commissionAmount ?? 0, o.currency)}
                </span>
              ),
            },
          ]}
        />
      </section>
    </div>
  )
}
