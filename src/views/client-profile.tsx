"use client"
import { useEffect, useMemo, useState, type FormEvent } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { ApplicantEditDialog } from "@/components/applicant-edit-dialog"
import { Skeleton } from "@/components/ui/skeleton"
import {
  CertificateBadge,
  DocumentStatusBadge,
  EvidenceBadge,
  OrderStatusBadge,
  RtoSubmissionBadge,
} from "@/components/status-badge"
import { useAuth } from "@/lib/auth"
import { hasPermission } from "@/lib/permissions"
import { api } from "@/lib/api"
import { formatDate, formatDateTime, readableValue } from "@/lib/format"
import { formatMoney } from "@/lib/money-format"
import {
  clientDisplayName,
  formatAddress,
  getClient,
  grossMargin,
  listDocuments,
  listOrders,
  primaryEmail,
  primaryPhone,
  uploadDocument,
} from "@/lib/ops-store"
import { financeSummary, listInvoices, listPayments } from "@/lib/fin-store"
import { createCommunication, listCommunications } from "@/lib/queues"
import {
  agentLabel,
  listAgents,
  listQualifications,
  listRtos,
  listUserDirectory,
  qualificationLabel,
} from "@/lib/store"
import type {
  Agent,
  Client,
  Communication,
  Invoice,
  Order,
  OrderDocument,
  Payment,
  Qualification,
  Rto,
  UserRef,
} from "@/lib/types"
import { cn } from "@/lib/utils"

const aud = (n: number, currency = "AUD") => formatMoney(n, currency)

interface ClientAuditEvent {
  id: string
  timestamp: string
  actorId: string | null
  actorEmail: string | null
  entityType: string
  entityId: string | null
  action: string
}

const TABS = [
  "Enrolments",
  "Contacts",
  "Communications",
  "Documents",
  "Payments",
  "Invoices",
  "Timeline",
  "Notes",
  "Audit",
] as const
type Tab = (typeof TABS)[number]

/**
 * Client profile workspace (Spec §19): header + financial strip + tabs.
 * Payments/Invoices wire to real data on Day 4 — shown honestly as pending.
 */
export function ClientProfilePage() {
  const { id } = useParams<{ id: string }>()
  const { permissions } = useAuth()
  const [client, setClient] = useState<Client | null | undefined>(undefined)
  const [orders, setOrders] = useState<Order[]>([])
  const [docs, setDocs] = useState<OrderDocument[]>([])
  const [quals, setQuals] = useState<Qualification[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [rtos, setRtos] = useState<Rto[]>([])
  const [users, setUsers] = useState<UserRef[]>([])
  const [tab, setTab] = useState<Tab>("Enrolments")
  const [finPaid, setFinPaid] = useState<number | null>(null)
  const [finInvoiced, setFinInvoiced] = useState<number | null>(null)
  const [finInvoices, setFinInvoices] = useState<Invoice[]>([])
  const [finPayments, setFinPayments] = useState<Payment[]>([])
  const [comms, setComms] = useState<Communication[]>([])
  const [auditEvents, setAuditEvents] = useState<ClientAuditEvent[] | null>(null)
  const [auditLoading, setAuditLoading] = useState(false)
  const [auditError, setAuditError] = useState<string | null>(null)
  const [auditKey, setAuditKey] = useState(0)
  const [uploadingDoc, setUploadingDoc] = useState(false)
  const [uploadDocError, setUploadDocError] = useState<string | null>(null)
  const [uploadDocSuccess, setUploadDocSuccess] = useState<string | null>(null)
  const [uploadDocType, setUploadDocType] = useState("Identity (passport / licence)")
  const [uploadDocFile, setUploadDocFile] = useState<File | null>(null)
  const [uploadDocOrderId, setUploadDocOrderId] = useState("")
  const [editOpen, setEditOpen] = useState(false)
  const canAudit = hasPermission(permissions, "audit.view")
  const canManageClients = hasPermission(permissions, "clients.manage")

  useEffect(() => {
    void (async () => {
      if (!id) return
      const [c, o, q, a, r, u] = await Promise.all([
        getClient(id),
        listOrders(id),
        listQualifications(),
        listAgents(),
        listRtos(),
        listUserDirectory(),
      ])
      setClient(c ?? null)
      setOrders(o)
      setQuals(q)
      setAgents(a)
      setRtos(r)
      setUsers(u)
      const allDocs = (
        await Promise.all(o.map((ord) => listDocuments(ord.id)))
      ).flat()
      setDocs(allDocs)
      const sums = await Promise.all(o.map((ord) => financeSummary(ord.id)))
      setFinPaid(sums.reduce((s, x) => s + (x.collected ?? 0), 0))
      setFinInvoiced(sums.reduce((s, x) => s + (x.invoiced ?? 0), 0))
      const [invs, pays] = await Promise.all([
        Promise.all(o.map((ord) => listInvoices(ord.id))).then((r) => r.flat()),
        Promise.all(o.map((ord) => listPayments(ord.id))).then((r) => r.flat()),
      ])
      setFinInvoices(invs)
      setFinPayments(pays)
      setComms(await listCommunications({ clientId: id }).catch(() => []))
    })()
  }, [id])

  const orderById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders])
  const qualById = useMemo(() => new Map(quals.map((q) => [q.id, q])), [quals])
  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents])
  const rtoById = useMemo(() => new Map(rtos.map((r) => [r.id, r])), [rtos])
  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users])

  useEffect(() => {
    if (tab !== "Audit" || !id || !canAudit) return
    let cancelled = false
    setAuditLoading(true)
    setAuditError(null)
    const targetIds = [id, ...orders.map((o) => o.id)]
    void (async () => {
      try {
        const results = await Promise.all(
          targetIds.map((targetId) =>
            api.get<{ events: ClientAuditEvent[] }>(
              `/audit?entityId=${encodeURIComponent(targetId)}&pageSize=50`,
            ),
          ),
        )
        if (cancelled) return
        const merged = results
          .flatMap((r) => r.events ?? [])
          .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1))
        setAuditEvents(merged)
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
  }, [tab, id, canAudit, orders, auditKey])

  const quoted = useMemo(() => orders.reduce((s, o) => s + o.sellingPrice, 0), [orders])
  const margin = useMemo(() => orders.reduce((s, o) => s + grossMargin(o), 0), [orders])
  const timeline = useMemo(
    () =>
      orders
        .flatMap((o) => o.history.map((h) => ({ ...h, orderId: o.id })))
        .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1)),
    [orders],
  )

  async function onUploadDoc(e: FormEvent) {
    e.preventDefault()
    setUploadDocError(null)
    setUploadDocSuccess(null)
    if (!uploadDocFile) {
      setUploadDocError("Choose a file to upload.")
      return
    }
    const orderId = uploadDocOrderId || (orders[0]?.id ?? "")
    if (!orderId) {
      setUploadDocError("No enrolment found for this applicant. Create an enrolment first.")
      return
    }
    setUploadingDoc(true)
    try {
      await uploadDocument(orderId, client!.id, uploadDocFile, uploadDocType)
      setUploadDocFile(null)
      setUploadDocSuccess("Document uploaded.")
      setDocs((prev) => [...prev])
      // Reload documents to show the new one.
      const allDocs = (
        await Promise.all(orders.map((ord) => listDocuments(ord.id)))
      ).flat()
      setDocs(allDocs)
    } catch (err: any) {
      setUploadDocError(err?.message ?? "Document upload failed.")
    } finally {
      setUploadingDoc(false)
    }
  }

  if (client === undefined) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-24 w-full" aria-label="Loading applicant" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }
  if (client === null) {
    return (
      <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
        <p className="font-medium">Applicant not found.</p>
        <Link href="/clients" className="text-sm text-primary underline-offset-4 hover:underline">
          Back to applicants
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">
            <Link href="/clients" className="underline-offset-4 hover:underline">Applicants</Link>
            {" / "}{clientDisplayName(client)}
          </p>
          <h1 className="mt-0.5 text-xl font-bold tracking-tight sm:text-2xl">
            {clientDisplayName(client)}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {client.preferredName || client.givenNames || client.legalName} · {primaryPhone(client) || "No phone"} · {primaryEmail(client)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Sales agent: {client.sourceAgentId ? agentLabel(agentById.get(client.sourceAgentId)) : "—"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={client.status === "Active" ? "success" : "warning"}>
            {client.status}
          </Badge>
          {canManageClients && (
            <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}>
              Edit
            </Button>
          )}
        </div>
      </div>

      {/* Financial strip */}
      <div className="grid grid-cols-2 gap-3 pt-4 lg:grid-cols-4">
        {[
          { label: "Enrolments value", value: aud(quoted) },
          { label: "Est. margin", value: aud(margin) },
          { label: "Invoiced", value: finInvoiced === null ? "…" : aud(finInvoiced) },
          { label: "Paid", value: finPaid === null ? "…" : aud(finPaid) },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">{k.label}</p>
            <p className="mt-1 text-lg font-bold tabular-nums">{k.value}</p>
          </div>
        ))}
      </div>
      {finInvoiced !== null && finPaid !== null && (
        <p className="pt-2 text-xs text-muted-foreground">
          Outstanding across {orders.length} enrolment{orders.length === 1 ? "" : "s"}:{" "}
          <span className="font-semibold text-foreground tabular-nums">
            {aud(Math.max(0, finInvoiced - finPaid))}
          </span>
        </p>
      )}

      {/* Tabs */}
      <div role="tablist" aria-label="Applicant sections" className="flex gap-1 overflow-x-auto border-b pt-4">
        {TABS.map((t) => (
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
        {tab === "Enrolments" && (
          <div className="space-y-2.5">
            <div className="flex justify-end">
              <Link href={`/orders?client=${client.id}`} className={buttonVariants({ size: "sm" })}>
                New enrolment
              </Link>
            </div>
            {orders.length === 0 && (
              <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
                No enrolments yet — create the first qualification enrolment.
              </p>
            )}
            {orders.map((o) => (
              <Link
                key={o.id}
                href={`/orders/${o.id}`}
                className="block rounded-xl border bg-card p-4 outline-none transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">
                    {qualById.get(o.qualificationId)
                      ? qualificationLabel(qualById.get(o.qualificationId)!)
                      : o.qualificationId}
                  </p>
                  <OrderStatusBadge status={o.status} />
                </div>
                <div className="flex flex-wrap gap-1.5 pt-2">
                  <EvidenceBadge status={o.evidenceStatus} />
                  <RtoSubmissionBadge status={o.rtoSubmissionStatus} />
                  <CertificateBadge status={o.certificateStatus} />
                </div>
                <p className="pt-2 text-sm text-muted-foreground">
                  Sales: {agentById.get(o.salesAgentId)?.name ?? "—"}
                  {" · "}Source: {agentById.get(o.sourceAgentId)?.name ?? "—"}
                  {" · "}RTO: {rtoById.get(o.rtoId)?.tradingName ?? "—"}
                  {" · "}{aud(o.sellingPrice, o.currency)}
                </p>
              </Link>
            ))}
          </div>
        )}

        {tab === "Contacts" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-xl border bg-card p-4">
              <h2 className="pb-3 text-sm font-semibold">Contact methods</h2>
              {(client.contacts ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No contact methods recorded.</p>
              ) : (
                <ul className="divide-y">
                  {(client.contacts ?? []).map((ct, i) => (
                    <li key={i} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{ct.value}</span>
                        <span className="block text-xs text-muted-foreground">
                          {ct.label} · {ct.type}
                        </span>
                      </span>
                      {ct.primary && <Badge variant="success">Primary</Badge>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="rounded-xl border bg-card p-4">
              <h2 className="pb-3 text-sm font-semibold">Addresses</h2>
              {(client.addresses ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No addresses recorded.</p>
              ) : (
                <ul className="divide-y">
                  {(client.addresses ?? []).map((a, i) => (
                    <li key={i} className="flex items-start justify-between gap-3 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{a.label}</span>
                        <span className="block text-xs text-muted-foreground">
                          {[a.street, a.city, a.state, a.postalCode, a.country]
                            .filter(Boolean)
                            .join(", ")}
                        </span>
                      </span>
                      {a.primary && <Badge variant="success">Primary</Badge>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {tab === "Communications" && (
          <CommunicationsPanel clientId={client.id} initial={comms} />
        )}

        {tab === "Documents" && (
          <div className="space-y-2">
            <form onSubmit={onUploadDoc} className="rounded-lg border p-3">
              <h3 className="pb-3 text-sm font-semibold">Upload a document</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label htmlFor="cp-doc-type" className="text-xs font-medium text-muted-foreground">
                    Document type
                  </label>
                  <select
                    id="cp-doc-type"
                    value={uploadDocType}
                    onChange={(e) => setUploadDocType(e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none"
                  >
                    <option value="Identity (passport / licence)">Identity (passport / licence)</option>
                    <option value="USI transcript">USI transcript</option>
                    <option value="Employment evidence">Employment evidence</option>
                    <option value="Reference letter">Reference letter</option>
                    <option value="Photos / skills evidence">Photos / skills evidence</option>
                  </select>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="cp-doc-file" className="text-xs font-medium text-muted-foreground">
                    File (PDF, image, CSV or TXT)
                  </label>
                  <input
                    id="cp-doc-file"
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.csv,.txt"
                    onChange={(e) => {
                      setUploadDocFile(e.target.files?.[0] ?? null)
                      setUploadDocError(null)
                      setUploadDocSuccess(null)
                    }}
                    className="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-foreground"
                  />
                </div>
              </div>
              {uploadDocError && (
                <p role="alert" className="pt-2 text-sm text-destructive">{uploadDocError}</p>
              )}
              {uploadDocSuccess && (
                <p role="status" className="pt-2 text-sm text-emerald-700 dark:text-emerald-400">{uploadDocSuccess}</p>
              )}
              <div className="flex justify-end pt-3">
                <Button type="submit" size="sm" disabled={uploadingDoc || !uploadDocFile}>
                  {uploadingDoc ? "Uploading…" : "Upload document"}
                </Button>
              </div>
            </form>

            {docs.length === 0 && (
              <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
                No documents yet.
              </p>
            )}
            {docs.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3.5">
                <div>
                  <p className="text-sm font-medium">{d.type} <span className="text-muted-foreground">· v{d.version}</span></p>
                  <p className="text-xs text-muted-foreground">
                    Enrolment {orderById.get(d.orderId)?.enrollmentCode ?? "—"}
                    {d.rejectionReason ? ` · ${d.rejectionReason}` : ""}
                  </p>
                </div>
                <DocumentStatusBadge status={d.status} />
              </div>
            ))}
          </div>
        )}

        {tab === "Payments" && (
          <div className="space-y-2">
            {finPayments.length === 0 && (
              <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
                No payments recorded yet.
              </p>
            )}
            {finPayments.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3.5 text-sm">
                <div>
                  <p className="font-medium tabular-nums">{aud(p.amount)} · {p.method}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(p.date)} · {p.reference || "No reference"} · enrolment{" "}
                    {orderById.get(p.orderId)?.enrollmentCode ?? "—"}
                  </p>
                </div>
                <Badge variant={p.status === "Allocated" ? "success" : "warning"}>
                  {p.status} · {aud(p.allocatedAmount)}
                </Badge>
              </div>
            ))}
          </div>
        )}

        {tab === "Invoices" && (
          <div className="space-y-2">
            {finInvoices.length === 0 && (
              <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
                No invoices yet.
              </p>
            )}
            {finInvoices.map((i) => (
              <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3.5 text-sm">
                <div>
                  <p className="font-medium tabular-nums">{i.invoiceNumber} · {aud(i.total, i.currency)}</p>
                  <p className="text-xs text-muted-foreground">
                    Due {formatDate(i.dueDate)} · enrolment {orderById.get(i.orderId)?.enrollmentCode ?? "—"}
                  </p>
                </div>
                <Badge variant={i.status === "Paid" ? "success" : i.status === "Void" ? "outline" : "info"}>
                  {i.status}
                </Badge>
              </div>
            ))}
          </div>
        )}

        {tab === "Timeline" && (
          <ol className="space-y-0">
            {timeline.map((h, i) => (
              <li key={i} className="flex gap-3 border-l-2 border-primary/30 pb-4 pl-4 last:pb-0">
                <div className="-ml-[21px] mt-1 size-2.5 shrink-0 rounded-full bg-primary" aria-hidden />
                <div className="text-sm">
                  <p>
                    <span className="font-medium">{h.field}</span>: {readableValue(h.before)} →{" "}
                    <span className="font-medium">{readableValue(h.after)}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Enrolment {orderById.get(h.orderId)?.enrollmentCode ?? "—"} ·{" "}
                    {userById.get(h.actorId)?.name ?? "System"} ·{" "}
                    {formatDateTime(h.timestamp)}
                  </p>
                </div>
              </li>
            ))}
            {timeline.length === 0 && (
              <p className="text-sm text-muted-foreground">No history yet.</p>
            )}
          </ol>
        )}

        {tab === "Notes" && (
          <div className="rounded-xl border bg-card p-4 text-sm">
            <p>{client.notes || "No notes recorded."}</p>
            <p className="pt-2 text-xs text-muted-foreground">
              Address: {formatAddress(client) || "—"}
            </p>
          </div>
        )}

        {tab === "Audit" && (
          <div>
            {!canAudit ? (
              <p className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-center text-sm">
                Restricted — your role cannot view the audit trail.
              </p>
            ) : auditLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : auditError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm"
              >
                <span className="text-destructive">{auditError}</span>
                <button
                  type="button"
                  className="rounded-md border border-input px-3 py-1 text-xs font-medium hover:bg-accent"
                  onClick={() => setAuditKey((k) => k + 1)}
                >
                  Retry
                </button>
              </div>
            ) : !auditEvents || auditEvents.length === 0 ? (
              <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
                No audit events recorded for this applicant yet.
              </p>
            ) : (
              <ol className="rounded-xl border bg-card px-4">
                {auditEvents.map((ev) => {
                  const target = ev.entityId
                    ? orderById.get(ev.entityId)?.enrollmentCode ??
                      (ev.entityId === client.id ? "This applicant" : ev.entityType)
                    : ev.entityType
                  return (
                    <li key={ev.id} className="border-b py-2.5 text-sm last:border-b-0">
                      <p>
                        <span className="font-medium">{ev.action}</span>{" "}
                        <span className="text-muted-foreground">· {target}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {ev.actorEmail ?? ev.actorId ?? "System"} · {formatDateTime(ev.timestamp)}
                      </p>
                    </li>
                  )
                })}
              </ol>
            )}
          </div>
        )}
      </div>

      <ApplicantEditDialog
        open={editOpen}
        client={client}
        agents={agents}
        onClose={() => setEditOpen(false)}
        onSaved={(updated) => setClient(updated)}
      />
    </div>
  )
}

const COMM_CHANNELS: Array<Communication["channel"]> = [
  "email",
  "sms",
  "whatsapp",
  "phone",
  "letter",
]
const COMM_STATUSES: Array<Communication["status"]> = [
  "sent",
  "delivered",
  "read",
  "failed",
  "bounced",
]

/**
 * Communications log (Spec §7): lists email / SMS / WhatsApp / phone / letter
 * exchanges for the client and lets an operator record a new one.
 */
function CommunicationsPanel({
  clientId,
  initial,
}: {
  clientId: string
  initial: Communication[]
}) {
  const [items, setItems] = useState<Communication[]>(initial)
  const [channel, setChannel] = useState<Communication["channel"]>("email")
  const [direction, setDirection] = useState<Communication["direction"]>("outbound")
  const [status, setStatus] = useState<Communication["status"]>("sent")
  const [message, setMessage] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onLog(e: React.FormEvent) {
    e.preventDefault()
    if (!message.trim()) {
      setError("A message is required.")
      return
    }
    setError(null)
    setSaving(true)
    try {
      const created = await createCommunication({
        clientId,
        channel,
        direction,
        status,
        message: message.trim(),
        sentAt: new Date().toISOString(),
      })
      setItems((prev) => [created, ...prev])
      setMessage("")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log communication.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={onLog} className="rounded-xl border bg-card p-4">
        <h2 className="pb-3 text-sm font-semibold">Log a communication</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label htmlFor="comm-channel" className="text-sm font-medium">Channel</label>
            <select
              id="comm-channel"
              value={channel}
              onChange={(e) => setChannel(e.target.value as Communication["channel"])}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {COMM_CHANNELS.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="comm-direction" className="text-sm font-medium">Direction</label>
            <select
              id="comm-direction"
              value={direction}
              onChange={(e) => setDirection(e.target.value as Communication["direction"])}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="outbound">outbound</option>
              <option value="inbound">inbound</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="comm-status" className="text-sm font-medium">Status</label>
            <select
              id="comm-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as Communication["status"])}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {COMM_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="space-y-1.5 pt-3">
          <label htmlFor="comm-message" className="text-sm font-medium">Message</label>
          <textarea
            id="comm-message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Enter message"
            rows={2}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        {error && <p role="alert" className="pt-1 text-sm text-destructive">{error}</p>}
        <div className="flex justify-end pt-3">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            {saving ? "Logging…" : "Log communication"}
          </button>
        </div>
      </form>

      <div className="space-y-2">
        {items.length === 0 && (
          <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
            No communications logged yet.
          </p>
        )}
        {items.map((c) => (
          <div key={c.id} className="rounded-xl border bg-card p-3.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium capitalize">
                {c.channel} · {c.direction}
              </p>
              <div className="flex items-center gap-1.5">
                <Badge variant={c.status === "failed" || c.status === "bounced" ? "destructive" : "outline"}>
                  {c.status}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(c.sentAt ?? c.createdAt)}
                </span>
              </div>
            </div>
            <p className="pt-1.5 text-muted-foreground">{c.message}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
