"use client"
import { useEffect, useMemo, useState, type FormEvent } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/lib/auth"
import { OrderStatusBadge } from "@/components/status-badge"
import { SavedViewsBar, type PresetView, type ViewFilter } from "@/components/saved-views"
import { createOrder, grossMargin, listAllDocuments, listClients, listOrders } from "@/lib/ops-store"
import {
  agentLabel,
  listAgents,
  listQualifications,
  listRtos,
  qualificationLabel,
  rtoLabel,
} from "@/lib/store"
import type { Agent, Client, Order, OrderDocument, Qualification, Rto } from "@/lib/types"
import { ORDER_STATUS_GROUPS } from "@/lib/types"
import { applicantName } from "@/views/clients"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

const aud = (n: number) => `AUD ${n.toLocaleString("en-AU")}`

/** The operational queues called out in Spec §13. */
const QUEUE_PRESETS: PresetView[] = [
  { id: "documents-missing", name: "Documents Missing", filter: { status: "Awaiting Documents" } },
  { id: "payment-overdue", name: "Payment Overdue", filter: { paymentStatus: "Overdue" } },
  { id: "ready-for-rto", name: "Ready for RTO", filter: { status: "Ready for Submission" } },
  { id: "under-assessment", name: "Under Assessment", filter: { status: "Under Assessment" } },
  { id: "certificate-issued", name: "Certificate Issued", filter: { status: "Certificate Issued" } },
]

/**
 * Orders queue with filters + creation. Each order keeps sales agent,
 * certificate-source agent, and issuing RTO as THREE separate fields,
 * and snapshots wholesale cost at creation (Spec §4C, §8).
 */
export function OrdersPage() {
  const { user: me } = useAuth()
  const actor = me?.id ?? "preview-user"
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [clients, setClients] = useState<Client[]>([])
  const [quals, setQuals] = useState<Qualification[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [rtos, setRtos] = useState<Rto[]>([])

  const [fStatus, setFStatus] = useState("")
  const [fQual, setFQual] = useState("")
  const [fAgent, setFAgent] = useState("")
  const [fRto, setFRto] = useState("")
  const [fPay, setFPay] = useState("")
  const [fChannel, setFChannel] = useState("")

  const [search, setSearch] = useState("")
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null)

  const [creating, setCreating] = useState(searchParams.get("client") !== null)
  const [clientId, setClientId] = useState(searchParams.get("client") ?? "")
  const [qualificationId, setQualificationId] = useState("")
  const [salesAgentId, setSalesAgentId] = useState("")
  const [sourceAgentId, setSourceAgentId] = useState("")
  const [rtoId, setRtoId] = useState("")
  const [price, setPrice] = useState("")
  const [otherCost, setOtherCost] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Section 4A candidate drawer (staff Applications list).
  const [drawerOrder, setDrawerOrder] = useState<Order | null>(null)
  const [drawerDocs, setDrawerDocs] = useState<OrderDocument[] | null>(null)
  const [drawerDocsError, setDrawerDocsError] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      const [o, c, q, a, r] = await Promise.all([
        listOrders(),
        listClients(),
        listQualifications(),
        listAgents(),
        listRtos(),
      ])
      setOrders(o)
      setClients(c)
      setQuals(q)
      setAgents(a)
      setRtos(r)
    })()
  }, [])

  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients])
  const qualById = useMemo(() => new Map(quals.map((q) => [q.id, q])), [quals])
  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents])
  const rtoById = useMemo(() => new Map(rtos.map((r) => [r.id, r])), [rtos])

  const salesAgents = useMemo(() => agents.filter((a) => a.type === "sales_closing" && a.active), [agents])
  const sources = useMemo(() => agents.filter((a) => a.type === "certificate_source" && a.active), [agents])

  const visible = useMemo(
    () =>
      (orders ?? [])
        .filter(
          (o) =>
            (!fStatus || o.status === fStatus) &&
            (!fQual || o.qualificationId === fQual) &&
            (!fAgent || o.salesAgentId === fAgent || o.sourceAgentId === fAgent) &&
            (!fRto || o.rtoId === fRto) &&
            (!fPay || o.paymentStatus === fPay) &&
            (!fChannel || (o.channelType ?? "") === fChannel) &&
            (!search ||
              o.id.toLowerCase().includes(search) ||
              clientById.get(o.clientId)?.legalName?.toLowerCase().includes(search) ||
              qualById.get(o.qualificationId)?.code?.toLowerCase().includes(search)),
        )
        .sort((a, b) => {
          if (!sort) return 0
          const get = (o: Order) => {
            switch (sort.key) {
              case "client":
                return clientById.get(o.clientId)?.legalName ?? ""
              case "qual":
                return qualById.get(o.qualificationId)?.code ?? ""
              case "route":
                return agentById.get(o.salesAgentId)?.name ?? ""
              case "channel":
                return o.channelType ?? ""
              case "money":
                return o.sellingPrice
              case "payment":
                return o.paymentStatus
              case "status":
                return o.status
              default:
                return ""
            }
          }
          const av = get(a)
          const bv = get(b)
          if (typeof av === "number" && typeof bv === "number") {
            return sort.dir === "asc" ? av - bv : bv - av
          }
          const cmp = String(av).localeCompare(String(bv))
          return sort.dir === "asc" ? cmp : -cmp
        }),
    [orders, fStatus, fQual, fAgent, fRto, fPay, fChannel, search, sort, clients, quals, agents],
  )

  const currentFilter = useMemo(
    () => ({
      status: fStatus,
      qualificationId: fQual,
      agentId: fAgent,
      rtoId: fRto,
      paymentStatus: fPay,
      channelType: fChannel,
    }),
    [fStatus, fQual, fAgent, fRto, fPay, fChannel],
  )

  function applyFilter(f: ViewFilter) {
    setFStatus(f.status ?? "")
    setFQual(f.qualificationId ?? "")
    setFAgent(f.agentId ?? "")
    setFRto(f.rtoId ?? "")
    setFPay(f.paymentStatus ?? "")
    setFChannel(f.channelType ?? "")
  }

  function closeCreate() {
    setCreating(false)
    router.replace(pathname, { scroll: false })
  }

  /**
   * Section 4A drawer: clicking a staff Applications row opens the candidate
   * slide-over (Profile, 100-Point ID, Evidence Vault). Documents come from the
   * already-scoped GET /api/documents; the candidate's own documents are the
   * records whose clientId matches the order's clientId.
   */
  async function openDrawer(o: Order) {
    setDrawerOrder(o)
    setDrawerDocs(null)
    setDrawerDocsError(null)
    try {
      const docs = await listAllDocuments()
      setDrawerDocs(docs.filter((d) => d.clientId === o.clientId))
    } catch {
      setDrawerDocs([])
      setDrawerDocsError("Evidence Vault could not be loaded.")
    }
  }

  const drawerClient = drawerOrder ? clientById.get(drawerOrder.clientId) : undefined
  const drawerIdPoints = drawerClient?.idPointsVerified ?? drawerClient?.id_points_verified ?? 0
  const drawerIdPercent = Math.min((drawerIdPoints / 100) * 100, 100)

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const amount = Number(price)
    if (!clientId || !qualificationId || !salesAgentId || !sourceAgentId || !rtoId) {
      setError("Applicant, qualification, sales agent, source agent, and RTO are all required.")
      return
    }
    if (!Number.isFinite(amount) || amount < 0) {
      setError("Selling price must be a non-negative number.")
      return
    }
    setSaving(true)
    try {
      const created = await createOrder({
        clientId,
        qualificationId,
        salesAgentId,
        sourceAgentId,
        rtoId,
        sellingPrice: amount,
        otherCost: Number(otherCost) || 0,
      }, actor)
      setOrders((prev) => (prev ? [created, ...prev] : [created]))
      closeCreate()
    } finally {
      setSaving(false)
    }
  }

  if (!orders) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading applications" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Applications</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Certificate / application records · {visible.length} of {orders.length} shown
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">Live data</Badge>
          <Button size="sm" onClick={() => setCreating(true)}>
            New Application
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 pb-4 lg:grid-cols-4">
        <div className="col-span-2 lg:col-span-4">
          <input
            aria-label="Search applications"
            placeholder="Search by application ID, applicant or qualification…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={inputCls}
          />
        </div>
        <select aria-label="Filter by status" value={fStatus} onChange={(e) => setFStatus(e.target.value)} className={inputCls}>
          <option value="">All statuses</option>
          {ORDER_STATUS_GROUPS.map((g) => (
            <optgroup key={g.group} label={g.group}>
              {g.statuses.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <select aria-label="Filter by qualification" value={fQual} onChange={(e) => setFQual(e.target.value)} className={inputCls}>
          <option value="">All qualifications</option>
          {quals.map((q) => (
            <option key={q.id} value={q.id}>{qualificationLabel(q)}</option>
          ))}
        </select>
        <select aria-label="Filter by agent" value={fAgent} onChange={(e) => setFAgent(e.target.value)} className={inputCls}>
          <option value="">All agents</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>{agentLabel(a)}</option>
          ))}
        </select>
        <select aria-label="Filter by RTO" value={fRto} onChange={(e) => setFRto(e.target.value)} className={inputCls}>
          <option value="">All RTOs</option>
          {rtos.map((r) => (
            <option key={r.id} value={r.id}>{rtoLabel(r)}</option>
          ))}
        </select>
        <select aria-label="Filter by payment status" value={fPay} onChange={(e) => setFPay(e.target.value)} className={inputCls}>
          <option value="">All payment statuses</option>
          {["Unpaid", "Part Paid", "Paid", "Overdue", "Refunded"].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select aria-label="Filter by channel" value={fChannel} onChange={(e) => setFChannel(e.target.value)} className={inputCls}>
          <option value="">All channels</option>
          <option value="IN_HOUSE_B2C">IN_HOUSE_B2C</option>
          <option value="EXTERNAL_B2B">EXTERNAL_B2B</option>
        </select>
      </div>

      <SavedViewsBar
        scope="orders"
        presets={QUEUE_PRESETS}
        current={currentFilter}
        onApply={applyFilter}
        className="pb-4"
      />

      <DataTable<Order>
        rows={visible}
        emptyMessage="No applications match these filters."
        rowLabel={(o) => `${clientById.get(o.clientId)?.legalName ?? o.id} — ${qualById.get(o.qualificationId)?.code ?? ""}`}
        onRowClick={openDrawer}
        sortConfig={sort}
        onSortChange={(key) => {
          if (sort?.key === key) {
            setSort({ key, dir: sort.dir === "asc" ? "desc" : "asc" })
          } else {
            setSort({ key, dir: "asc" })
          }
        }}
        columns={[
          {
            key: "client",
            label: "Applicant",
            sortable: true,
            render: (o) => (
              <Link href={`/clients/${o.clientId}`} className="font-medium text-primary underline-offset-4 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
                {clientById.get(o.clientId)?.legalName ?? o.clientId}
              </Link>
            ),
          },
          {
            key: "qual",
            label: "Qualification",
            sortable: true,
            render: (o) => (
              <Link href={`/orders/${o.id}`} className="text-primary underline-offset-4 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
                {qualById.get(o.qualificationId)?.code ?? "—"}
              </Link>
            ),
          },
          {
            key: "route",
            label: "Sales / Source / RTO",
            render: (o) => (
              <span className="text-xs text-muted-foreground">
                {agentById.get(o.salesAgentId)?.name ?? "—"}
                {" / "}
                {agentById.get(o.sourceAgentId)?.name ?? "—"}
                {" / "}
                {rtoById.get(o.rtoId)?.tradingName ?? "—"}
              </span>
            ),
          },
          {
            key: "channel",
            label: "Channel",
            sortable: true,
            render: (o) => <Badge variant="secondary">{o.channelType ?? "—"}</Badge>,
          },
          {
            key: "money",
            label: "PRICE",
            sortable: true,
            render: (o) => (
              <span className="tabular-nums">{aud(o.sellingPrice)} <span className="text-muted-foreground">/ {aud(grossMargin(o))}</span></span>
            ),
          },
          {
            key: "payment",
            label: "Payment",
            sortable: true,
            render: (o) => (
              <Badge
                variant={
                  o.paymentStatus === "Paid"
                    ? "success"
                    : o.paymentStatus === "Overdue"
                      ? "destructive"
                      : o.paymentStatus === "Part Paid"
                        ? "info"
                        : "warning"
                }
              >
                {o.paymentStatus}
              </Badge>
            ),
          },
          {
            key: "status",
            label: "Status",
            sortable: true,
            render: (o) => <OrderStatusBadge status={o.status} />,
          },
          {
            key: "countryOfOrigin",
            label: "Country of Origin",
            sortable: true,
            render: (o) => <span className="text-muted-foreground">{o.countryOfOrigin ?? "—"}</span>,
          },
          {
            key: "leadSource",
            label: "Lead Source",
            sortable: true,
            render: (o) => <span className="text-muted-foreground">{o.leadSource ?? "—"}</span>,
          },
        ]}
      />

      <Dialog
        open={creating}
        onClose={closeCreate}
        title="New application"
        description="Wholesale cost snapshots from the active pricing route at creation."
      >
        <form onSubmit={onCreate} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="o-client" className="text-sm font-medium">Applicant</label>
              <select id="o-client" value={clientId} onChange={(e) => setClientId(e.target.value)} className={inputCls}>
                <option value="">Select applicant…</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.legalName}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="o-qual" className="text-sm font-medium">Qualification</label>
              <select id="o-qual" value={qualificationId} onChange={(e) => setQualificationId(e.target.value)} className={inputCls}>
                <option value="">Select qualification…</option>
                {quals.map((q) => (
                  <option key={q.id} value={q.id}>{qualificationLabel(q)}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="o-sales" className="text-sm font-medium">Sales agent</label>
              <select id="o-sales" value={salesAgentId} onChange={(e) => setSalesAgentId(e.target.value)} className={inputCls}>
                <option value="">Select…</option>
                {salesAgents.map((a) => (
                  <option key={a.id} value={a.id}>{agentLabel(a)}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="o-src" className="text-sm font-medium">Source agent</label>
              <select id="o-src" value={sourceAgentId} onChange={(e) => setSourceAgentId(e.target.value)} className={inputCls}>
                <option value="">Select…</option>
                {sources.map((a) => (
                  <option key={a.id} value={a.id}>{agentLabel(a)}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="o-rto" className="text-sm font-medium">Issuing RTO</label>
              <select id="o-rto" value={rtoId} onChange={(e) => setRtoId(e.target.value)} className={inputCls}>
                <option value="">Select…</option>
                {rtos.map((r) => (
                  <option key={r.id} value={r.id}>{rtoLabel(r)}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="o-price" className="text-sm font-medium">Selling price (AUD)</label>
              <input id="o-price" type="number" min="0" step="1" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="2500" className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="o-other" className="text-sm font-medium">Other cost (AUD)</label>
              <input id="o-other" type="number" min="0" step="1" value={otherCost} onChange={(e) => setOtherCost(e.target.value)} placeholder="0" className={inputCls} />
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">{error}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeCreate}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Creating…" : "Create Application"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Section 4A candidate drawer — staff Applications list */}
      {drawerOrder && (
        <div className="fixed inset-0 z-50 flex items-start justify-end">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setDrawerOrder(null)}
            aria-hidden
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Candidate drawer"
            className="relative ml-auto h-full w-full max-w-md overflow-y-auto border-l border-border bg-card p-4 shadow-xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3 border-b pb-3">
              <div>
                <h2 className="text-base font-semibold leading-tight">Candidate Drawer</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {drawerClient?.legalName ?? drawerOrder.clientId} · {drawerClient?.email ?? "—"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOrder(null)}
                aria-label="Close candidate drawer"
                className="rounded-md p-1.5 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <Card className="p-3">
                <CardHeader>
                  <CardTitle className="text-sm">Profile</CardTitle>
                  <CardDescription className="text-xs">
                    Applicant record · application {drawerOrder.id.slice(-8)}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <dl className="space-y-1 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Name</dt>
                      <dd className="font-medium">{applicantName(drawerClient)}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Email</dt>
                      <dd className="truncate text-muted-foreground">{drawerClient?.email ?? "—"}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Phone</dt>
                      <dd>{drawerClient?.phone || "—"}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Status</dt>
                      <dd><Badge variant="secondary">{drawerClient?.status ?? "—"}</Badge></dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Qualification</dt>
                      <dd>{qualById.get(drawerOrder.qualificationId)?.code ?? "—"}</dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>

              <Card className="p-3">
                <CardHeader>
                  <CardTitle className="text-sm">100-Point ID</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    <div className="h-2 w-full rounded-full bg-secondary/30">
                      <div
                        className="h-2 rounded-full bg-primary transition-all duration-500"
                        style={{ width: `${drawerIdPercent}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span>{drawerIdPoints} of 100 verified</span>
                      <Badge variant={drawerIdPoints >= 100 ? "success" : "warning"}>
                        {drawerIdPoints >= 100 ? "Fully Verified" : "In Progress"}
                      </Badge>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="p-3">
                <CardHeader>
                  <CardTitle className="text-sm">Evidence Vault</CardTitle>
                  <CardDescription className="text-xs">
                    Scoped documents for this candidate
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {drawerDocs === null ? (
                    <Skeleton className="h-10 w-full" />
                  ) : drawerDocs.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      {drawerDocsError ?? "No documents uploaded for this candidate."}
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {drawerDocs.map((d) => (
                        <li
                          key={d.id}
                          className="flex items-center justify-between gap-2 rounded p-1.5 text-sm hover:bg-muted/40"
                        >
                          <span className="truncate">{d.fileName || d.type}</span>
                          <Badge variant="secondary" className="shrink-0 text-xs">
                            {d.status ?? "—"}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}
