"use client"
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  CertificateBadge,
  DocumentStatusBadge,
  EvidenceBadge,
  OrderStatusBadge,
  RtoSubmissionBadge,
} from "@/components/status-badge"
import { useAuth } from "@/lib/auth"
import { api } from "@/lib/api"
import { hasPermission } from "@/lib/permissions"
import {
  clientDisplayName,
  getClient,
  getOrder,
  grossMargin,
  listDocuments,
  listRtoProcessing,
  listTasks,
  transitionOrder,
  updateOrderDimensions,
  uploadDocument,
} from "@/lib/ops-store"
import { listInvoices, listPayments } from "@/lib/fin-store"
import {
  listAgents,
  listQualifications,
  listRtos,
  listUserDirectory,
  qualificationLabel,
} from "@/lib/store"
import {
  DOC_CHECKLISTS,
  ORDER_STATUS_GROUPS,
  type Agent,
  type Client,
  type EvidenceStatus,
  type Invoice,
  type Order,
  type OrderDocument,
  type OrderStatus,
  type Payment,
  type Qualification,
  type Rto,
  type RtoProcessing,
  type RtoSubmissionStatus,
  type UserRef,
  type WorkflowTask,
} from "@/lib/types"
import { formatDate, formatDateTime, readableValue } from "@/lib/format"
import { formatMoney } from "@/lib/money-format"

const EVIDENCE_OPTS: EvidenceStatus[] = ["Not Started", "In Progress", "Complete", "Additional Evidence Required"]
const RTO_OPTS: RtoSubmissionStatus[] = ["Not Ready", "Ready", "Submitted", "Acknowledged", "Under Assessment", "Additional Evidence Required", "Issued"]

const inputCls =
  "h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"

const UPLOAD_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.csv,.txt"

interface AuditEvent {
  id: string
  timestamp: string
  actorId: string | null
  actorEmail: string | null
  entityType: string
  entityId: string | null
  action: string
  before: unknown
  after: unknown
}

type DetailTab = "Tasks" | "Documents" | "Timeline" | "Audit" | "Notes"
const DETAIL_TABS: DetailTab[] = ["Tasks", "Documents", "Timeline", "Audit", "Notes"]

/**
 * Order detail: three separate agent/RTO fields, price snapshots, margin,
 * grouped status transitions, evidence/RTO dimensions, tasks, timeline.
 */
export function OrderDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { user, permissions } = useAuth()
  const [order, setOrder] = useState<Order | null | undefined>(undefined)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [client, setClient] = useState<Client | null>(null)
  const [quals, setQuals] = useState<Qualification[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [rtos, setRtos] = useState<Rto[]>([])
  const [users, setUsers] = useState<UserRef[]>([])
  const [docs, setDocs] = useState<OrderDocument[]>([])
  const [tasks, setTasks] = useState<WorkflowTask[]>([])
  const [rtoProcessing, setRtoProcessing] = useState<RtoProcessing | null>(null)
  const [orderInvoices, setOrderInvoices] = useState<Invoice[]>([])
  const [orderPayments, setOrderPayments] = useState<Payment[]>([])
  const [nextStatus, setNextStatus] = useState<OrderStatus | "">("")
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [tab, setTab] = useState<DetailTab>("Tasks")

  // Document upload state
  const [uploadType, setUploadType] = useState(DOC_CHECKLISTS.default?.[0] ?? "Other")
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Audit tab state
  const canAudit = hasPermission(permissions, "audit.view")
  const [auditEvents, setAuditEvents] = useState<AuditEvent[] | null>(null)
  const [auditLoading, setAuditLoading] = useState(false)
  const [auditError, setAuditError] = useState<string | null>(null)
  const [auditKey, setAuditKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    void (async () => {
      if (!id) return
      try {
        const o = await getOrder(id)
        if (cancelled) return
        setOrder(o ?? null)
        if (!o) return
        const [c, q, a, r, u, d, t, inv, pay, rp] = await Promise.all([
          getClient(o.clientId).catch(() => null),
          listQualifications().catch(() => []),
          listAgents().catch(() => []),
          listRtos().catch(() => []),
          listUserDirectory().catch(() => []),
          listDocuments(o.id).catch(() => []),
          listTasks(o.id).catch(() => []),
          listInvoices(o.id).catch(() => []),
          listPayments(o.id).catch(() => []),
          listRtoProcessing({ orderId: o.id }).catch(() => []),
        ])
        if (cancelled) return
        setClient(c ?? null)
        setQuals(q)
        setAgents(a)
        setRtos(r)
        setUsers(u)
        setDocs(d)
        setTasks(t)
        setOrderInvoices(inv)
        setOrderPayments(pay.filter((p) => p.status !== "Void" && p.status !== "Refunded"))
        setRtoProcessing(rp[0] ?? null)
      } catch (err) {
        if (cancelled) return
        setOrder(null)
        setLoadError(err instanceof Error ? err.message : "Enrolment could not be loaded.")
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id, reloadKey])

  useEffect(() => {
    if (tab !== "Audit" || !id || !canAudit) return
    let cancelled = false
    setAuditLoading(true)
    setAuditError(null)
    void (async () => {
      try {
        const data = await api.get<{ events: AuditEvent[] }>(
          `/audit?entityId=${encodeURIComponent(id)}&pageSize=50`,
        )
        if (cancelled) return
        setAuditEvents(data.events ?? [])
      } catch (err) {
        if (cancelled) return
        setAuditEvents([])
        setAuditError(err instanceof Error ? err.message : "Audit history could not be loaded.")
      } finally {
        if (!cancelled) setAuditLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [tab, id, canAudit, auditKey])

  const qualById = useMemo(() => new Map(quals.map((q) => [q.id, q])), [quals])
  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents])
  const rtoById = useMemo(() => new Map(rtos.map((r) => [r.id, r])), [rtos])
  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users])
  const docTypes = useMemo(
    () => Array.from(new Set([...(DOC_CHECKLISTS.default ?? []), ...docs.map((d) => d.type)])),
    [docs],
  )

  if (order === undefined) {
    if (loadError) {
      return (
        <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
          <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-center">
            <p role="alert" className="text-sm text-destructive">{loadError}</p>
            <Button className="mt-3" size="sm" onClick={() => setReloadKey((k) => k + 1)}>
              Retry
            </Button>
          </div>
        </div>
      )
    }
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-24 w-full" aria-label="Loading order" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }
  if (order === null) {
    return (
      <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
        <p className="font-medium">{loadError ?? "Enrolment not found."}</p>
        <Link href="/enrolments" className="text-sm text-primary underline-offset-4 hover:underline">
          Back to enrolments
        </Link>
      </div>
    )
  }

  const money = (n: number | null | undefined) => formatMoney(n, order.currency)
  const currentQual = qualById.get(order.qualificationId)

  async function applyTransition() {
    if (!nextStatus || !id) return
    setActionError(null)
    setBusy(true)
    try {
      setOrder(await transitionOrder(id, nextStatus, user?.id ?? "preview-user"))
      setNextStatus("")
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Status update failed.")
    } finally {
      setBusy(false)
    }
  }

  async function applyDimension(
    patch:
      | { evidenceStatus: EvidenceStatus }
      | { rtoSubmissionStatus: RtoSubmissionStatus },
  ) {
    if (!id) return
    setActionError(null)
    setBusy(true)
    try {
      setOrder(await updateOrderDimensions(id, patch, user?.id ?? "preview-user"))
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Dimension update failed.")
    } finally {
      setBusy(false)
    }
  }

  async function onUploadDoc(e: FormEvent) {
    e.preventDefault()
    if (!uploadFile) {
      setUploadError("Choose a file to upload.")
      return
    }
    setUploading(true)
    setUploadError(null)
    setUploadSuccess(null)
    try {
      await uploadDocument(order!.id, order!.clientId, uploadFile, uploadType)
      setDocs(await listDocuments(order!.id))
      setUploadFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ""
      setUploadSuccess(`${uploadType} uploaded.`)
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Document upload failed.")
    } finally {
      setUploading(false)
    }
  }

  const billed = orderInvoices
    .filter((i) => i.status !== "Void")
    .reduce((s, i) => s + Number(i.total ?? 0), 0)
  const paid = orderPayments.reduce((s, p) => s + Number(p.allocatedAmount ?? 0), 0)

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">
            <Link href="/enrolments" className="underline-offset-4 hover:underline">Enrolments</Link>
            {" / "}{order.enrollmentCode ?? `Enrolment ${order.id.slice(-8)}`}
            {" · Applicant: "}
            <Link href={`/clients/${order.clientId}`} className="text-primary underline-offset-4 hover:underline">
              {clientDisplayName(client)}
            </Link>
          </p>
          <h1 className="mt-0.5 text-xl font-bold tracking-tight sm:text-2xl">
            {currentQual ? qualificationLabel(currentQual) : "—"}
          </h1>
        </div>
        <OrderStatusBadge status={order.status} />
      </div>

      {actionError && (
        <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {actionError}
        </div>
      )}

      {/* Three separate relationships */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: "Sales / Closing Agent", value: agentById.get(order.salesAgentId)?.name },
          { label: "Certificate Source Agent", value: agentById.get(order.sourceAgentId)?.name },
          {
            label: "Issuing RTO / RTO Partner",
            value: rtoById.get(order.rtoId)?.tradingName,
            contact: order.rtoContactName,
          },
        ].map((f) => (
          <div key={f.label} className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">{f.label}</p>
            <p className="mt-1 text-sm font-medium">
              {f.value ?? "—"}
              {f.label.startsWith("Issuing") && rtoById.get(order.rtoId) ? ` (${rtoById.get(order.rtoId)!.rtoCode})` : ""}
              {f.contact ? <span className="ml-2 text-xs text-muted-foreground">· Contact: {f.contact}</span> : null}
            </p>
          </div>
        ))}
      </div>

      {/* Commercials */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Selling price", value: money(order.sellingPrice) },
          { label: "Supplier cost (snapshot)", value: money(order.supplierCostSnapshot) },
          { label: "Other cost", value: money(order.otherCost) },
          { label: "Est. margin", value: money(grossMargin(order)) },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">{k.label}</p>
            <p className="mt-1 text-lg font-bold tabular-nums">{k.value}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Snapshots are frozen at order creation — later pricing-matrix edits never rewrite them.
      </p>

      {/* RTO processing */}
      {rtoProcessing && (
        <div className="rounded-xl border bg-card p-4">
          <h2 className="pb-3 text-sm font-semibold">RTO Processing</h2>
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <p className="text-xs text-muted-foreground">Processing status</p>
              <Badge variant="outline">{rtoProcessing.processingStatus}</Badge>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Submission status</p>
              <span className="text-sm">{rtoProcessing.submissionStatus}</span>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Submission date</p>
              <span className="text-sm tabular-nums">{formatDate(rtoProcessing.submissionDate)}</span>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">RTO reference</p>
              <span className="text-sm">{rtoProcessing.rtoReference ?? "—"}</span>
            </div>
            {rtoProcessing.processingFees !== null && (
              <div>
                <p className="text-xs text-muted-foreground">Processing fees</p>
                <span className="text-sm font-medium tabular-nums">
                  {formatMoney(rtoProcessing.processingFees, rtoProcessing.processingCurrency)}
                </span>
              </div>
            )}
            {rtoProcessing.notes && (
              <div className="col-span-full">
                <p className="text-xs text-muted-foreground">Notes</p>
                <span className="text-sm">{rtoProcessing.notes}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Licensing & certificate delivery */}
      <div className="rounded-xl border bg-card p-4">
        <h2 className="pb-3 text-sm font-semibold">Licensing & certificate</h2>
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Licensing authority</p>
            <span className="text-sm">{order.licensingAuthority ?? "—"}</span>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Licence reference</p>
            <span className="text-sm">{order.licenceReference ?? "—"}</span>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Licence expiry</p>
            <span className="text-sm tabular-nums">{formatDate(order.licenceExpiry)}</span>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Delivery method</p>
            <span className="text-sm">{order.certificateDeliveryMethod ?? "—"}</span>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Delivery date</p>
            <span className="text-sm tabular-nums">{formatDate(order.certificateDeliveryDate)}</span>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Tracking number</p>
            <span className="text-sm">{order.certificateTrackingNumber ?? "—"}</span>
          </div>
        </div>
      </div>

      {/* Invoices & payments */}
      <div className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <h2 className="text-sm font-semibold">
            Invoices & payments (
            {billed > 0 ? money(billed) : "none invoiced"}
            {" · "}
            paid {money(paid)})
          </h2>
          <Link href="/finance" className="text-xs text-primary underline-offset-4 hover:underline">
            Open Finance →
          </Link>
        </div>
        {orderInvoices.length === 0 && orderPayments.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing invoiced or paid yet — create the invoice in Finance.
          </p>
        ) : (
          <div className="space-y-2 text-sm">
            {orderInvoices.map((i) => (
              <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5">
                <span className="font-medium tabular-nums">{i.invoiceNumber} · {formatMoney(i.total, i.currency ?? order.currency)}</span>
                <Badge variant={i.status === "Paid" ? "success" : i.status === "Void" ? "outline" : "info"}>{i.status}</Badge>
              </div>
            ))}
            {orderPayments.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5">
                <span className="tabular-nums">{formatMoney(p.amount, order.currency)} · {p.method} · {formatDate(p.date)}</span>
                <Badge variant="secondary">{p.status}</Badge>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Workflow controls */}
      <div className="rounded-xl border bg-card p-4">
        <h2 className="pb-3 text-sm font-semibold">Workflow</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="space-y-1.5">
            <label htmlFor="od-status" className="text-xs font-medium text-muted-foreground">Enrolment status</label>
            <div className="flex gap-2">
              <select id="od-status" value={nextStatus} onChange={(e) => setNextStatus(e.target.value as OrderStatus | "")} className={`${inputCls} flex-1`} disabled={busy}>
                <option value="">Change to…</option>
                {ORDER_STATUS_GROUPS.map((g) => (
                  <optgroup key={g.group} label={g.group}>
                    {g.statuses.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <Button size="sm" onClick={applyTransition} disabled={!nextStatus || busy}>
                {busy ? "Saving…" : "Apply"}
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="od-ev" className="text-xs font-medium text-muted-foreground">Evidence</label>
            <select id="od-ev" value={order.evidenceStatus} onChange={(e) => void applyDimension({ evidenceStatus: e.target.value as EvidenceStatus })} className={`${inputCls} w-full`} disabled={busy}>
              {EVIDENCE_OPTS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <div><EvidenceBadge status={order.evidenceStatus} /></div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="od-rto" className="text-xs font-medium text-muted-foreground">RTO submission</label>
            <select id="od-rto" value={order.rtoSubmissionStatus} onChange={(e) => void applyDimension({ rtoSubmissionStatus: e.target.value as RtoSubmissionStatus })} className={`${inputCls} w-full`} disabled={busy}>
              {RTO_OPTS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <div className="flex gap-1.5">
              <RtoSubmissionBadge status={order.rtoSubmissionStatus} />
              <CertificateBadge status={order.certificateStatus} />
            </div>
          </div>
        </div>
      </div>

      {/* Tasks / Documents / Timeline / Audit / Notes */}
      <div className="rounded-xl border bg-card p-4">
        <div role="tablist" aria-label="Enrolment detail sections" className="flex flex-wrap gap-1 border-b pb-2">
          {DETAIL_TABS.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`whitespace-nowrap border-b-2 border-b-transparent rounded-xl px-3 py-1.5 text-sm font-medium outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring ${
                tab === t
                  ? "border-primary text-foreground bg-primary/10 shadow-sm"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:bg-primary/5"
              }`}
            >
              {t}
              {t === "Tasks" ? ` (${tasks.length})` : ""}
              {t === "Documents" ? ` (${docs.length})` : ""}
              {t === "Timeline" ? ` (${order.history.length})` : ""}
            </button>
          ))}
        </div>

        <div className="pt-4">
          {tab === "Tasks" && (
            <div className="space-y-2">
              {tasks.length === 0 && (
                <p className="text-sm text-muted-foreground">No tasks for this order.</p>
              )}
              {tasks.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-2 rounded-lg border p-2.5 text-sm">
                  <div>
                    <p className="font-medium">{t.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {t.stage}{t.dueDate ? ` · due ${formatDate(t.dueDate)}` : ""}
                    </p>
                  </div>
                  <Badge variant={t.status === "Done" ? "success" : t.status === "Blocked" ? "destructive" : "secondary"}>
                    {t.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}

          {tab === "Documents" && (
            <div className="space-y-4">
              <form onSubmit={onUploadDoc} className="rounded-lg border p-3">
                <h3 className="pb-3 text-sm font-semibold">Upload a document</h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label htmlFor="od-doc-type" className="text-xs font-medium text-muted-foreground">
                      Document type
                    </label>
                    <select
                      id="od-doc-type"
                      value={uploadType}
                      onChange={(e) => setUploadType(e.target.value)}
                      className={`${inputCls} w-full`}
                    >
                      {docTypes.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <label htmlFor="od-doc-file" className="text-xs font-medium text-muted-foreground">
                      File (PDF, image, CSV or TXT)
                    </label>
                    <input
                      ref={fileInputRef}
                      id="od-doc-file"
                      type="file"
                      accept={UPLOAD_ACCEPT}
                      onChange={(e) => {
                        setUploadFile(e.target.files?.[0] ?? null)
                        setUploadError(null)
                        setUploadSuccess(null)
                      }}
                      className="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-foreground"
                    />
                  </div>
                </div>
                {uploadError && (
                  <p role="alert" className="pt-2 text-sm text-destructive">{uploadError}</p>
                )}
                {uploadSuccess && (
                  <p role="status" className="pt-2 text-sm text-primary dark:text-primary">{uploadSuccess}</p>
                )}
                <div className="flex justify-end pt-3">
                  <Button type="submit" size="sm" disabled={uploading || !uploadFile}>
                    {uploading ? "Uploading…" : "Upload document"}
                  </Button>
                </div>
              </form>

              {docs.length === 0 ? (
                <p className="text-sm text-muted-foreground">No documents on this order yet.</p>
              ) : (
                <div className="space-y-2">
                  {docs.map((d) => (
                    <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 text-sm">
                      <div>
                        <p className="font-medium">
                          {d.type} <span className="text-muted-foreground">· v{d.version}</span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {d.fileName} · {Math.round((d.sizeBytes ?? 0) / 1024)} KB
                          {d.receivedAt ? ` · received ${formatDate(d.receivedAt)}` : ""}
                        </p>
                      </div>
                      <DocumentStatusBadge status={d.status} />
                    </div>
                  ))}
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Need review or version history?{" "}
                <Link href="/documents" className="text-primary underline-offset-4 hover:underline">
                  Open the Documents workspace
                </Link>
                .
              </p>
            </div>
          )}

          {tab === "Timeline" && (
            <div>
              {order.history.length === 0 ? (
                <p className="text-sm text-muted-foreground">No status history yet.</p>
              ) : (
                <ol>
                  {[...order.history].reverse().map((h, i) => (
                    <li key={i} className="flex gap-3 border-l-2 border-primary/30 pb-3 pl-4 text-sm last:pb-0">
                      <div className="-ml-[21px] mt-1.5 size-2.5 shrink-0 rounded-full bg-primary" aria-hidden />
                      <div>
                        <p>
                          <span className="font-medium">{h.field}</span>: {readableValue(h.before)} →{" "}
                          <span className="font-medium">{readableValue(h.after)}</span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {userById.get(h.actorId)?.name ?? "System"} · {formatDateTime(h.timestamp)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {tab === "Audit" && (
            <div>
              {!canAudit ? (
                <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
                  Restricted — your role cannot view the audit trail.
                </p>
              ) : auditLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : auditError ? (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
                  <span className="text-destructive">{auditError}</span>
                  <Button size="sm" variant="outline" onClick={() => setAuditKey((k) => k + 1)}>
                    Retry
                  </Button>
                </div>
              ) : !auditEvents || auditEvents.length === 0 ? (
                <p className="text-sm text-muted-foreground">No audit events recorded for this enrolment yet.</p>
              ) : (
                <ol className="space-y-2">
                  {auditEvents.map((ev) => (
                    <li key={ev.id} className="rounded-lg border p-2.5 text-sm">
                      <p>
                        <span className="font-medium">{ev.action}</span>{" "}
                        <span className="text-muted-foreground">
                          · {ev.entityType}{ev.entityId ? ` ${ev.entityId}` : ""}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {ev.actorEmail ?? ev.actorId ?? "System"} · {formatDateTime(ev.timestamp)}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {tab === "Notes" && (
            <div className="space-y-3 text-sm">
              {(order as Order & { notes?: string | null }).notes ? (
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Enrolment notes</p>
                  <p className="whitespace-pre-wrap">{(order as Order & { notes?: string | null }).notes}</p>
                </div>
              ) : null}
              {order.statusReasonNote ? (
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Status reason note</p>
                  <p className="whitespace-pre-wrap">{order.statusReasonNote}</p>
                </div>
              ) : null}
              {rtoProcessing?.notes ? (
                <div>
                  <p className="text-xs font-medium text-muted-foreground">RTO processing notes</p>
                  <p className="whitespace-pre-wrap">{rtoProcessing.notes}</p>
                </div>
              ) : null}
              {!(order as Order & { notes?: string | null }).notes &&
                !order.statusReasonNote &&
                !rtoProcessing?.notes && (
                  <p className="text-muted-foreground">No notes recorded.</p>
                )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
