"use client"
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react"
import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/lib/auth"
import { api } from "@/lib/api"
import { hasPermission } from "@/lib/permissions"
import {
  addInstalment,
  createInvoice,
  createPlan,
  financeSummary,
  getPlan,
  listInvoices,
  listPayments,
  listQBSync,
  qbStatusFor,
  recordPayment,
  refundPayment,
  retryQBSync,
  voidInvoice,
  type FinanceSummary,
} from "@/lib/fin-store"
import { listClients, listOrders } from "@/lib/ops-store"
import type {
  Client,
  Invoice,
  Order,
  Payment,
  PaymentMethod,
  QBSyncRecord,
} from "@/lib/types"
import { formatMoney } from "@/lib/money-format"
import { cn } from "@/lib/utils"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

const RETURN_WINDOW_DAYS = 7

function isRefundEligible(paymentDate: string | null | undefined): boolean {
  if (!paymentDate) return false
  const paidAt = new Date(paymentDate)
  if (Number.isNaN(paidAt.getTime())) return false
  const now = new Date()
  const diffMs = now.getTime() - paidAt.getTime()
  const diffDays = diffMs / (1000 * 60 * 60 * 24)
  return diffDays <= RETURN_WINDOW_DAYS
}

import type { PaymentPlan } from "@/lib/types"

const METHODS: PaymentMethod[] = ["Bank Transfer", "Card", "Cash", "Other"]

function InvoiceBadge({ status }: { status: Invoice["status"] }) {
  if (status === "Paid") return <Badge variant="success">Paid</Badge>
  if (status === "Part Paid") return <Badge variant="info">Part Paid</Badge>
  if (status === "Overdue") return <Badge variant="destructive">Overdue</Badge>
  if (status === "Void") return <Badge variant="outline">Void</Badge>
  return <Badge variant="secondary">{status}</Badge>
}

function QBBadge({ status }: { status: string }) {
  if (status === "Synced") return <Badge variant="success">Synced</Badge>
  if (status === "Failed") return <Badge variant="destructive">Failed</Badge>
  if (status === "Pending") return <Badge variant="warning">Pending</Badge>
  return <Badge variant="outline">Not Synced</Badge>
}

export function FinancePage() {
  const { user, permissions } = useAuth()
  const actor = user?.id ?? "preview-user"
  const [tab, setTab] = useState<"Invoices" | "Plans" | "Payments" | "QuickBooks">("Invoices")

  const [invoices, setInvoices] = useState<Invoice[] | null>(null)
  const [payments, setPayments] = useState<Payment[]>([])
  const [qbRows, setQbRows] = useState<QBSyncRecord[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [summary, setSummary] = useState<FinanceSummary | null>(null)
  const [qbMap, setQbMap] = useState<Record<string, string>>({})

  const [creatingInv, setCreatingInv] = useState(false)
  const [invOrder, setInvOrder] = useState("")
  const [invCurrency, setInvCurrency] = useState<"AUD">("AUD")
  const [invTotal, setInvTotal] = useState("")
  const [invIssue, setInvIssue] = useState("")
  const [invDue, setInvDue] = useState("")
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [planOrder, setPlanOrder] = useState("")
  const [activePlan, setActivePlan] = useState<PaymentPlan | null>(null)
  const [addingInst, setAddingInst] = useState(false)
  const [instDue, setInstDue] = useState("")
  const [instAmount, setInstAmount] = useState("")

  const [recording, setRecording] = useState(false)
  const [payOrder, setPayOrder] = useState("")
  const [payInvoice, setPayInvoice] = useState("")
  const [payAmount, setPayAmount] = useState("")
  const [payCurrency, setPayCurrency] = useState<"AUD">("AUD")
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [payMethod, setPayMethod] = useState<PaymentMethod>("Bank Transfer")
  const [payRef, setPayRef] = useState("")
  const [payResult, setPayResult] = useState<string | null>(null)
  const [overdue, setOverdue] = useState<number | null>(null)

  const [refunding, setRefunding] = useState(false)
  const [refundTarget, setRefundTarget] = useState<Payment | null>(null)
  const [refundReason, setRefundReason] = useState("")

  useEffect(() => {
    void api
      .get<{ overdueAmount?: number | null }>("/reports/finance")
      // Preserve null: a null total means mixed currencies, not zero.
      .then((r) => setOverdue(r.overdueAmount == null ? null : Number(r.overdueAmount)))
      .catch(() => setOverdue(null))
  }, [])

  useEffect(() => {
    void (async () => {
      const [inv, o, c, s, pay, q] = await Promise.all([
        listInvoices(),
        listOrders(),
        listClients(),
        financeSummary(),
        listPayments(),
        listQBSync(),
      ])
      setInvoices(inv)
      setOrders(o)
      setClients(c)
      setSummary(s)
      setPayments(pay)
      setQbRows(q)
      const qbStatuses = await Promise.all(
        inv.map((i) =>
          qbStatusFor("invoice", i.id).then((status) => ({ id: i.id, status })),
        ),
      )
      const m: Record<string, string> = {}
      for (const { id, status } of qbStatuses) m[id] = status
      setQbMap(m)
    })()
  }, [])

  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients])
  const orderById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders])
  // Only defined when the summary is single-currency; mixed totals are null.
  const summaryCurrency = summary?.currencyBreakdown[0]?.currency

  async function refreshPlans(orderId: string) {
    setActivePlan((await getPlan(orderId)) ?? null)
  }

  async function onCreateInvoice(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    const total = Number(invTotal)
    if (!invOrder || !invIssue || !invDue) {
      setFormError("Enrolment, issue date, and due date are required.")
      return
    }
    if (!Number.isFinite(total) || total <= 0) {
      setFormError("Total must be a positive number.")
      return
    }
    const issue = new Date(invIssue)
    const due = new Date(invDue)
    if (Number.isNaN(issue.getTime()) || Number.isNaN(due.getTime()) || due < issue) {
      setFormError("Invalid issue or due date.")
      return
    }
    setSaving(true)
    try {
      const created = await createInvoice({
        orderId: invOrder,
        currency: invCurrency,
        issueDate: invIssue,
        dueDate: invDue,
        total,
        lineItems: [{ id: "line-1", description: "Applicant selling price", amount: total, currency: invCurrency, quantity: 1, taxAmount: 0, taxRate: 0 }],
      }, actor)
      setInvoices((prev) => (prev ? [created, ...prev] : [created]))
      setQbMap((m) => ({ ...m, [created.id]: "Not Synced" }))
      setSummary(await financeSummary())
      setCreatingInv(false)
      setInvOrder("")
      setInvTotal("")
      setInvIssue("")
      setInvDue("")
    } finally {
      setSaving(false)
    }
  }

  async function onRecordPayment(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    setPayResult(null)
    const amount = Number(payAmount)
    if (!payOrder || !payDate || !payRef.trim()) {
      setFormError("Enrolment, date, and reference are required.")
      return
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError("Amount must be a positive number.")
      return
    }
    setSaving(true)
    try {
      const created = await recordPayment(
        {
          orderId: payOrder,
          invoiceId: payInvoice || null,
          amount,
          date: payDate,
          method: payMethod,
          reference: payRef.trim(),
          currency: payCurrency,
        },
        actor,
      )
      setPayments((prev) => [created, ...prev])
      setQbRows(await listQBSync())
      setInvoices(await listInvoices())
      setSummary(await financeSummary())
      setPayResult(
        `Recorded ${formatMoney(created.amount, created.currency)} — allocated ${formatMoney(created.allocatedAmount, created.currency)} (${created.status}).`,
      )
      setPayOrder("")
      setPayInvoice("")
      setPayAmount("")
      setPayRef("")
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not record payment.")
    } finally {
      setSaving(false)
    }
  }

  async function onRefund(p: Payment) {
    setRefundTarget(p)
    setRefundReason("")
  }

  async function handleRefundConfirm() {
    if (!refundTarget) return
    setRefunding(true)
    try {
      const updated = await refundPayment(refundTarget.id, actor, refundReason.trim() || undefined)
      setPayments((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
      setSummary(await financeSummary())
      setRefundTarget(null)
      setRefundReason("")
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Refund failed.")
    } finally {
      setRefunding(false)
    }
  }

  async function onRetryQB(r: QBSyncRecord) {
    const updated = await retryQBSync(r.entityType, r.entityId, actor)
    setQbRows((prev) => prev.map((x) => (x.entityType === updated.entityType && x.entityId === updated.entityId ? updated : x)))
    setInvoices(await listInvoices())
  }

  const canRetryQB = hasPermission(permissions, "qb.retry")

  async function onVoid(inv: Invoice) {
    const updated = await voidInvoice(inv.id, actor)
    setInvoices((prev) => prev?.map((x) => (x.id === updated.id ? updated : x)) ?? null)
    setSummary(await financeSummary())
  }

  async function onCreatePlan() {
    if (!planOrder) return
    const existing = await getPlan(planOrder)
    if (existing) {
      setActivePlan(existing)
      return
    }
    const order = orderById.get(planOrder)
    const created = await createPlan(planOrder, order?.sellingPrice ?? 0, actor)
    setActivePlan(created)
  }

  async function onAddInstalment(e: FormEvent) {
    e.preventDefault()
    if (!activePlan) return
    const amount = Number(instAmount)
    if (!instDue || !Number.isFinite(amount) || amount <= 0) return
    const updated = await addInstalment(activePlan.id, instDue, amount, actor)
    setActivePlan(updated)
    setAddingInst(false)
    setInstDue("")
    setInstAmount("")
  }

  const tabs = ["Invoices", "Plans", "Payments", "QuickBooks"] as const

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Finance</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Invoices, instalment plans, payments, QuickBooks sync
          </p>
        </div>
        <Badge variant="success">Live data</Badge>
      </div>

      {summary && (
        <div className="space-y-2 pt-4">
          {summary.mixedCurrency && (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-600 dark:text-amber-300">
              Multiple currencies are present. Totals are unavailable; use the per-currency breakdown instead. No conversion is applied.
            </p>
          )}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[
              { label: "Invoiced", value: formatMoney(summary.invoiced, summaryCurrency) },
              { label: "Collected", value: formatMoney(summary.collected, summaryCurrency) },
              { label: "Unallocated", value: formatMoney(summary.unallocated, summaryCurrency) },
              { label: "Outstanding", value: formatMoney(summary.outstanding, summaryCurrency) },
              { label: "Overdue", value: formatMoney(overdue, summaryCurrency) },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">{k.label}</p>
                <p className="mt-1 text-lg font-bold tabular-nums">{k.value}</p>
              </div>
            ))}
          </div>
          {summary.currencyBreakdown.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {summary.currencyBreakdown.map((row) => (
                <div key={row.currency} className="rounded-lg border bg-card/60 p-3 text-xs">
                  <p className="font-semibold">{row.currency}</p>
                  <p className="mt-1 text-muted-foreground">
                    Invoiced {formatMoney(row.invoiced, row.currency)} · Collected{" "}
                    {formatMoney(row.collected, row.currency)} · Unallocated{" "}
                    {formatMoney(row.unallocated, row.currency)} · Outstanding{" "}
                    {formatMoney(row.outstanding, row.currency)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div role="tablist" aria-label="Finance sections" className="flex gap-1 overflow-x-auto border-b pt-4">
        {tabs.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              "whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              tab === t
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="pt-4">
        {tab === "Invoices" && (
          <TabPanel
            action={
              <Button size="sm" onClick={() => setCreatingInv(true)}>
                New invoice
              </Button>
            }
          >
            {!invoices ? (
              <Skeleton className="h-64 w-full" aria-label="Loading invoices" />
            ) : (
              <DataTable<Invoice>
                rows={invoices}
                emptyMessage="No invoices yet."
                rowLabel={(i) => i.invoiceNumber}
                columns={[
                  { key: "invoiceNumber", label: "Invoice" },
                  {
                    key: "order",
                    label: "Enrolment",
                    render: (i) => (
                      <Link href={`/orders/${i.orderId}`} className="text-xs text-primary underline-offset-4 hover:underline">
                        {clientById.get(orderById.get(i.orderId)?.clientId ?? "")?.legalName ?? i.orderId}
                      </Link>
                    ),
                  },
                  { key: "total", label: "Total", render: (i) => <span className="tabular-nums">{formatMoney(i.total, i.currency)}</span> },
                  { key: "dueDate", label: "Due", render: (i) => <span className="tabular-nums">{i.dueDate}</span> },
                  { key: "status", label: "Status", render: (i) => <InvoiceBadge status={i.status} /> },
                  { key: "qb", label: "QuickBooks", render: (i) => <QBBadge status={qbMap[i.id] ?? "Not Synced"} /> },
                  {
                    key: "actions",
                    label: "Actions",
                    render: (i) =>
                      i.status !== "Void" && i.status !== "Paid" ? (
                        <Button size="sm" variant="outline" onClick={() => void onVoid(i)}>
                          Void
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      ),
                  },
                ]}
              />
            )}
          </TabPanel>
        )}

        {tab === "Plans" && (
          <TabPanel>
            <div className="flex flex-wrap gap-2 pb-3">
              <select aria-label="Select order for plan" value={planOrder} onChange={(e) => { setPlanOrder(e.target.value); if (e.target.value) void refreshPlans(e.target.value) }} className={`${inputCls} w-auto`}>
                <option value="">Select enrolment…</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {clientById.get(o.clientId)?.legalName ?? o.id} · {formatMoney(o.sellingPrice, o.currency)}
                  </option>
                ))}
              </select>
              <Button size="sm" variant="outline" onClick={() => void onCreatePlan()} disabled={!planOrder}>
                Open / create plan
              </Button>
              {activePlan && (
                <Button size="sm" onClick={() => setAddingInst(true)}>
                  Add instalment
                </Button>
              )}
            </div>
            {!activePlan ? (
              <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
                Pick an enrolment to view its unlimited instalment schedule.
              </p>
            ) : (
              <DataTable
                rows={activePlan.instalments.map((x) => ({ ...x, id: x.id }))}
                emptyMessage="Plan has no instalments — add the first one."
                rowLabel={(x) => `${x.dueDate} ${x.amount}`}
                columns={[
                  { key: "dueDate", label: "Due date" },
                  { key: "amount", label: "Amount", render: (x) => <span className="tabular-nums">{formatMoney(x.amount, orderById.get(activePlan.orderId)?.currency)}</span> },
                  { key: "paidAmount", label: "Paid", render: (x) => <span className="tabular-nums">{formatMoney(x.paidAmount, orderById.get(activePlan.orderId)?.currency)}</span> },
                  {
                    key: "status",
                    label: "Status",
                    render: (x) =>
                      x.status === "Paid" ? (
                        <Badge variant="success">Paid</Badge>
                      ) : x.status === "Overdue" ? (
                        <Badge variant="destructive">Overdue</Badge>
                      ) : x.status === "Part Paid" ? (
                        <Badge variant="info">Part Paid</Badge>
                      ) : (
                        <Badge variant="secondary">{x.status}</Badge>
                      ),
                  },
                ]}
              />
            )}
          </TabPanel>
        )}

        {tab === "Payments" && (
          <TabPanel
            action={
              <Button size="sm" onClick={() => setRecording(true)}>
                Record payment
              </Button>
            }
          >
            <DataTable<Payment>
              rows={payments}
              emptyMessage="No payments recorded yet."
              rowLabel={(p) => `${p.reference} ${p.amount}`}
              columns={[
                { key: "date", label: "Date", render: (p) => <span className="tabular-nums">{p.date}</span> },
                { key: "reference", label: "Reference" },
                {
                  key: "order",
                  label: "Enrolment",
                  render: (p) => (
                    <Link href={`/orders/${p.orderId}`} className="text-xs text-primary underline-offset-4 hover:underline">
                      {clientById.get(orderById.get(p.orderId)?.clientId ?? "")?.legalName ?? p.orderId}
                    </Link>
                  ),
                },
                { key: "method", label: "Method" },
                { key: "amount", label: "Amount", render: (p) => <span className="font-medium tabular-nums">{formatMoney(p.amount, p.currency)}</span> },
                { key: "allocatedAmount", label: "Allocated", render: (p) => <span className="tabular-nums">{formatMoney(p.allocatedAmount, p.currency)}</span> },
                {
                  key: "status",
                  label: "Status",
                  render: (p) =>
                    p.status === "Allocated" ? (
                      <Badge variant="success">Allocated</Badge>
                    ) : p.status === "Refunded" || p.status === "Void" ? (
                      <Badge variant="outline">{p.status}</Badge>
                    ) : (
                      <Badge variant="warning">{p.status}</Badge>
                    ),
                },
                {
                  key: "actions",
                  label: "Actions",
                  render: (p) =>
                    p.status === "Refunded" || p.status === "Void" ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : !isRefundEligible(p.date) ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled
                        title="Outside 7-day return window"
                      >
                        Refund
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => void onRefund(p)}>
                        Refund
                      </Button>
                    ),
                },
              ]}
            />
          </TabPanel>
        )}

        {tab === "QuickBooks" && (
          <TabPanel>
            <p className="pb-3 text-xs text-muted-foreground">
              Async idempotent queue — retries reuse the same idempotency key, so a
              retried job can never create a duplicate invoice or payment.
            </p>
            <DataTable
              rows={qbRows.map((r) => ({ ...r, id: `${r.entityType}-${r.entityId}` }))}
              emptyMessage="Nothing queued for sync."
              rowLabel={(r) => `${r.entityType} ${r.entityId}`}
              columns={[
                { key: "entity", label: "Entity", render: (r) => <span className="text-xs">{r.entityType} · <code>{r.entityId}</code></span> },
                { key: "idempotencyKey", label: "Idempotency key", render: (r) => <code className="text-xs">{r.idempotencyKey}</code> },
                { key: "status", label: "Status", render: (r) => <QBBadge status={r.status} /> },
                { key: "attempts", label: "Attempts", render: (r) => <span className="tabular-nums">{r.attempts}</span> },
                { key: "syncError", label: "Last error", render: (r) => <span className="text-xs text-muted-foreground">{r.syncError ?? "—"}</span> },
                {
                  key: "actions",
                  label: "Actions",
                  render: (r) =>
                    r.status === "Failed" ? (
                      canRetryQB ? (
                        <Button size="sm" variant="outline" onClick={() => void onRetryQB(r)}>
                          Retry
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">No retry permission</span>
                      )
                    ) : (
                      <span className="text-xs text-muted-foreground">{r.qbReference ?? "—"}</span>
                    ),
                },
              ]}
            />
          </TabPanel>
        )}
      </div>

      <Dialog
        open={recording}
        onClose={() => setRecording(false)}
        title="Record payment"
        description="Actual money in — auto-allocated oldest-due-first across the plan."
      >
        <form onSubmit={onRecordPayment} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="pay-order" className="text-sm font-medium">Enrolment</label>
              <select
                id="pay-order"
                value={payOrder}
                onChange={(e) => {
                  setPayOrder(e.target.value)
                  setPayInvoice("")
                }}
                className={inputCls}
              >
                <option value="">Select enrolment…</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {clientById.get(o.clientId)?.legalName ?? o.id} · {formatMoney(o.sellingPrice, o.currency)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pay-inv" className="text-sm font-medium">Invoice (optional)</label>
              <select id="pay-inv" value={payInvoice} onChange={(e) => setPayInvoice(e.target.value)} className={inputCls}>
                <option value="">None</option>
                {(invoices ?? []).filter((i) => !payOrder || i.orderId === payOrder).map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.invoiceNumber} · {formatMoney(i.total, i.currency)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="pay-amt" className="text-sm font-medium">Amount</label>
              <input id="pay-amt" type="number" min="0" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder="500" className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pay-currency" className="text-sm font-medium">Currency</label>
              <select id="pay-currency" value={payCurrency} onChange={(e) => setPayCurrency(e.target.value as any)} className={inputCls}>
                <option key="AUD" value="AUD">AUD</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pay-date" className="text-sm font-medium">Date</label>
              <input id="pay-date" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pay-method" className="text-sm font-medium">Method</label>
              <select id="pay-method" value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className={inputCls}>
                {METHODS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="pay-ref" className="text-sm font-medium">Reference</label>
            <input id="pay-ref" value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="BT-0007 / receipt no." className={inputCls} />
          </div>
          {formError && (
            <p role="alert" className="text-sm text-destructive">{formError}</p>
          )}
          {payResult && (
            <p role="status" className="text-sm text-success">{payResult}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRecording(false)}>
              Close
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Recording…" : "Record payment"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={refundTarget !== null}
        onClose={() => setRefundTarget(null)}
        title="Refund Payment"
        description={`7-day return policy — refund eligible within ${RETURN_WINDOW_DAYS} days of payment.`}
      >
        <form onSubmit={(e) => { e.preventDefault(); handleRefundConfirm() }} className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Payment</label>
            <p className="text-sm text-muted-foreground">
              {refundTarget?.reference} · {formatMoney(refundTarget?.amount ?? 0, refundTarget?.currency ?? "AUD")} · {refundTarget?.date}
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="refund-reason" className="text-sm font-medium">Refund reason</label>
            <textarea
              id="refund-reason"
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Reason for refund…"
              rows={3}
              className={inputCls}
            />
          </div>
          {formError && (
            <p role="alert" className="text-sm text-destructive">{formError}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRefundTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={refunding || !refundTarget}>
              {refunding ? "Refunding…" : "Confirm Refund"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={creatingInv}
        onClose={() => setCreatingInv(false)}
        title="New invoice"
        description="Linked to one order. A QuickBooks sync record is queued automatically."
      >
        <form onSubmit={onCreateInvoice} className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="inv-order" className="text-sm font-medium">Enrolment</label>
            <select id="inv-order" value={invOrder} onChange={(e) => setInvOrder(e.target.value)} className={inputCls}>
              <option value="">Select enrolment…</option>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {clientById.get(o.clientId)?.legalName ?? o.id} · {formatMoney(o.sellingPrice, o.currency)}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="inv-total" className="text-sm font-medium">Total</label>
              <input id="inv-total" type="number" min="1" step="0.01" value={invTotal} onChange={(e) => setInvTotal(e.target.value)} placeholder="2500" className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="inv-currency" className="text-sm font-medium">Currency</label>
              <select id="inv-currency" value={invCurrency} onChange={(e) => setInvCurrency(e.target.value as any)} className={inputCls}>
                <option key="AUD" value="AUD">AUD</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="inv-issue" className="text-sm font-medium">Issue date</label>
              <input id="inv-issue" type="date" value={invIssue} onChange={(e) => setInvIssue(e.target.value)} className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="inv-due" className="text-sm font-medium">Due date</label>
              <input id="inv-due" type="date" value={invDue} onChange={(e) => setInvDue(e.target.value)} className={inputCls} />
            </div>
          </div>
          {formError && (
            <p role="alert" className="text-sm text-destructive">{formError}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreatingInv(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Creating…" : "Create invoice"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={addingInst}
        onClose={() => setAddingInst(false)}
        title="Add instalment"
        description="Schedules are unlimited — never fixed columns."
      >
        <form
          onSubmit={onAddInstalment}
          className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        >
          <div className="space-y-1.5">
            <label htmlFor="inst-due" className="text-sm font-medium">Due date</label>
            <input id="inst-due" type="date" value={instDue} onChange={(e) => setInstDue(e.target.value)} className={inputCls} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="inst-amt" className="text-sm font-medium">Amount (AUD)</label>
            <input id="inst-amt" type="number" min="1" step="1" value={instAmount} onChange={(e) => setInstAmount(e.target.value)} placeholder="500" className={inputCls} />
          </div>
          <Button type="submit">Add</Button>
        </form>
      </Dialog>
    </div>
  )
}

function TabPanel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div>
      {action && <div className="flex justify-end pb-3">{action}</div>}
      {children}
    </div>
  )
}
