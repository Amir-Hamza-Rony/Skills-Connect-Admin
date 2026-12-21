"use client"
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { useAuth } from "@/lib/auth"
import { ApiError } from "@/lib/api"
import { useToast } from "@/components/toast"
import { OrderStatusBadge } from "@/components/status-badge"
import { SavedViewsBar, type PresetView, type ViewFilter } from "@/components/saved-views"
import { createOrder, deleteOrder, grossMargin, listAllDocuments, listClients, listOrdersPage } from "@/lib/ops-store"
import { channelLabel, safeString, humanizeEnum, unobject } from "@/lib/format"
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
  const { addToast } = useToast()
  const actor = me?.id ?? "preview-user"
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const PAGE_SIZE = 50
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
  const [agentGroup, setAgentGroup] = useState<"inhouse" | "external">("inhouse")
  const [rtoId, setRtoId] = useState("")
  const [price, setPrice] = useState("")
  const [otherCost, setOtherCost] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null)
  const [deleteOrderTarget, setDeleteOrderTarget] = useState<Order | null>(null)

  // Section 4A candidate drawer (staff Applications list).
  const [drawerOrder, setDrawerOrder] = useState<Order | null>(null)
  const [drawerDocs, setDrawerDocs] = useState<OrderDocument[] | null>(null)
  const [drawerDocsError, setDrawerDocsError] = useState<string | null>(null)

  // Reference data for selectors (loaded in full from the API).
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const results = await Promise.allSettled([
        listClients(),
        listQualifications(),
        listAgents(),
        listRtos(),
      ])
      if (cancelled) return
      if (results[0].status === "fulfilled") setClients(results[0].value ?? [])
      if (results[1].status === "fulfilled") setQuals(results[1].value ?? [])
      if (results[2].status === "fulfilled") setAgents(results[2].value ?? [])
      if (results[3].status === "fulfilled") setRtos(results[3].value ?? [])
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // Server-side search, filtering and pagination for the Applications table.
  const [debouncedSearch, setDebouncedSearch] = useState("")
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  const filterKey = [debouncedSearch, fStatus, fQual, fAgent, fRto, fPay, fChannel].join("|")
  const lastFilterKey = useRef(filterKey)

  useEffect(() => {
    let cancelled = false
    const filterChanged = lastFilterKey.current !== filterKey
    lastFilterKey.current = filterKey
    const effectivePage = filterChanged ? 1 : page
    if (filterChanged && page !== 1) setPage(1)
    setListLoading(true)
    setListError(null)
    void (async () => {
      try {
        const res = await listOrdersPage({
          search: debouncedSearch || undefined,
          status: fStatus || undefined,
          qualificationId: fQual || undefined,
          agentId: fAgent || undefined,
          rtoId: fRto || undefined,
          paymentStatus: fPay || undefined,
          channelType: fChannel || undefined,
          page: effectivePage,
          pageSize: PAGE_SIZE,
        })
        if (cancelled) return
        setOrders(res.items)
        setTotal(res.total)
        setPages(res.pages)
      } catch (err: any) {
        if (cancelled) return
        setOrders([])
        setTotal(0)
        setPages(1)
        setListError(err instanceof ApiError ? err.message : "Applications could not be loaded.")
      } finally {
        if (!cancelled) setListLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, page, reloadKey])

  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients])
  const qualById = useMemo(() => new Map(quals.map((q) => [q.id, q])), [quals])
  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents])
  const rtoById = useMemo(() => new Map(rtos.map((r) => [r.id, r])), [rtos])

  const salesAgents = useMemo(() => agents.filter((a) => a.active), [agents])
  const sources = useMemo(() => agents.filter((a) => a.type === "certificate_source" && a.active), [agents])

  // Grouped agent options for the Sales Agent dropdown (A2). The source data
  // has no reliable In-House vs External marker (all agents share one type and
  // no tier), so both groups list every active agent rather than fabricating a
  // classification. The form shows a note explaining this.
  const inhouseAgents = salesAgents
  const externalAgents = salesAgents
  const groupedSalesAgents = agentGroup === "external" ? externalAgents : inhouseAgents

  useEffect(() => {
    setSalesAgentId("")
  }, [agentGroup])

  const visible = useMemo(
    () =>
      [...(orders ?? [])].sort((a, b) => {
        if (!sort) return 0
        const get = (o: Order) => {
          switch (sort.key) {
            case "client":
              return applicantName(clientById.get(o.clientId))
            case "qual":
              return safeString(qualById.get(o.qualificationId)?.code) || ""
            case "route":
              return safeString(agentById.get(o.salesAgentId)?.name) || ""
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
    [orders, sort, clientById, qualById, agentById],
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
      setError("Applicant, qualification, sales agent, RTO partner, and RTO are all required.")
      return
    }
    if (!Number.isFinite(amount) || amount < 0) {
      setError("Selling price must be a non-negative number.")
      return
    }
    setSaving(true)
    try {
      await createOrder({
        clientId,
        qualificationId,
        salesAgentId,
        sourceAgentId,
        rtoId,
        sellingPrice: amount,
        otherCost: Number(otherCost) || 0,
      }, actor)
      setReloadKey((k) => k + 1)
      closeCreate()
      addToast({ title: "Application created", variant: "success" })
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : "Failed to create application.")
      addToast({ title: "Create failed", description: err instanceof ApiError ? err.message : "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  function deleteApplication(o: Order) {
    setDeleteOrderTarget(o)
  }

  async function confirmDeleteApplication() {
    const o = deleteOrderTarget
    if (!o) return
    setDeletingOrderId(o.id)
    setError(null)
    try {
      await deleteOrder(o.id)
      setReloadKey((k) => k + 1)
      setDeleteOrderTarget(null)
      addToast({ title: "Application deleted", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to delete application.")
      addToast({ title: "Delete failed", description: err?.message ?? "Unknown error", variant: "destructive" })
      throw err
    } finally {
      setDeletingOrderId(null)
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
            Certificate / application records · {visible.length} of {total} shown
            {listLoading ? " · updating…" : ""}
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
                <option key={s} value={s}>{humanizeEnum(s)}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <SearchableSelect
          aria-label="Filter by qualification"
          value={fQual}
          options={quals.map((q) => ({ id: q.id, label: qualificationLabel(q) }))}
          onChange={(v) => setFQual(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
          placeholder="All qualifications…"
        />
        <SearchableSelect
          aria-label="Filter by agent"
          value={fAgent}
          options={agents.map((a) => ({ id: a.id, label: agentLabel(a) }))}
          onChange={(v) => setFAgent(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
          placeholder="All agents…"
        />
        <SearchableSelect
          aria-label="Filter by RTO"
          value={fRto}
          options={rtos.map((r) => ({ id: r.id, label: rtoLabel(r) }))}
          onChange={(v) => setFRto(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
          placeholder="All RTOs…"
        />
        <select aria-label="Filter by payment status" value={fPay} onChange={(e) => setFPay(e.target.value)} className={inputCls}>
          <option value="">All payment statuses</option>
          {["Unpaid", "Part Paid", "Paid", "Overdue", "Refunded"].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select aria-label="Filter by channel" value={fChannel} onChange={(e) => setFChannel(e.target.value)} className={inputCls}>
          <option value="">All channels</option>
          <option value="IN_HOUSE_B2C">In-house (B2C)</option>
          <option value="EXTERNAL_B2B">External broker (B2B)</option>
        </select>
      </div>

      <SavedViewsBar
        scope="orders"
        presets={QUEUE_PRESETS}
        current={currentFilter}
        onApply={applyFilter}
        className="pb-4"
      />

      {listError && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <span className="text-destructive">{listError}</span>
          <Button size="sm" variant="outline" onClick={() => setReloadKey((k) => k + 1)}>
            Retry
          </Button>
        </div>
      )}
      <DataTable<Order>
        rows={visible}
        emptyMessage="No applications match these filters."
        rowLabel={(o) => `${applicantName(clientById.get(o.clientId))} — ${safeString(qualById.get(o.qualificationId)?.code) || ""}`}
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
                {applicantName(clientById.get(o.clientId))}
              </Link>
            ),
          },
          {
            key: "qual",
            label: "Qualification",
            sortable: true,
            render: (o) => (
              <Link href={`/orders/${o.id}`} className="text-primary underline-offset-4 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
                {safeString(qualById.get(o.qualificationId)?.code, "—")}
              </Link>
            ),
          },
          {
            key: "route",
            label: "Sales / Source / RTO",
            render: (o) => (
              <span className="text-xs text-muted-foreground">
                {safeString(agentById.get(o.salesAgentId)?.name, "—")}
                {" / "}
                {safeString(agentById.get(o.sourceAgentId)?.name, "—")}
                {" / "}
                {safeString(rtoById.get(o.rtoId)?.tradingName ?? rtoById.get(o.rtoId)?.legalName, "—")}
              </span>
            ),
          },
          {
            key: "channel",
            label: "Channel",
            sortable: true,
            render: (o) => <Badge variant="secondary">{channelLabel(o.channelType)}</Badge>,
          },
          {
            key: "money",
            label: "Price",
            sortable: true,
            render: (o) => {
              const margin = grossMargin(o)
              const price = Number.isFinite(o.sellingPrice) ? aud(o.sellingPrice) : "—"
              const marginText = Number.isFinite(margin) ? ` / ${aud(margin)}` : ""
              return <span className="tabular-nums" title="Selling price / gross margin">{price}<span className="text-muted-foreground">{marginText}</span></span>
            },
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
                {humanizeEnum(o.paymentStatus) || "—"}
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
          {
            key: "actions",
            label: "Actions",
            render: (o) => (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => deleteApplication(o)}
                  disabled={deletingOrderId === o.id}
                >
                  {deletingOrderId === o.id ? "Deleting…" : "Delete"}
                </Button>
              </div>
            ),
          },
        ]}
      />

      {pages > 1 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground">
            Page {page} of {pages} · {total} applications
          </span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1 || listLoading} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              Previous
            </Button>
            <Button size="sm" variant="outline" disabled={page >= pages || listLoading} onClick={() => setPage((p) => Math.min(pages, p + 1))}>
              Next
            </Button>
          </div>
        </div>
      )}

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
              <SearchableSelect
                value={clientId}
                options={clients.map((c) => ({
                  id: c.id,
                  label: applicantName(c),
                  secondaryText: unobject(c.email, "—"),
                }))}
                onChange={(v) => setClientId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
                placeholder="Select applicant…"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="o-qual" className="text-sm font-medium">Qualification</label>
              <SearchableSelect
                value={qualificationId}
                options={quals.map((q) => ({ id: q.id, label: qualificationLabel(q) }))}
                onChange={(v) => setQualificationId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
                placeholder="Select qualification…"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="o-agent-group" className="text-sm font-medium">Agent group</label>
              <div className="flex gap-2">
                <label className="inline-flex items-center gap-2 border rounded-md px-3 py-2 cursor-pointer">
                  <input
                    type="radio"
                    name="o-agent-group"
                    value="inhouse"
                    checked={agentGroup === "inhouse"}
                    onChange={() => setAgentGroup("inhouse")}
                    className="form-radio"
                  />
                  <span className="text-xs font-medium">In-House Sales Team</span>
                </label>
                <label className="inline-flex items-center gap-2 border rounded-md px-3 py-2 cursor-pointer">
                  <input
                    type="radio"
                    name="o-agent-group"
                    value="external"
                    checked={agentGroup === "external"}
                    onChange={() => setAgentGroup("external")}
                    className="form-radio"
                  />
                  <span className="text-xs font-medium">External Agents</span>
                </label>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Agent classification (In-House vs External) is not stored on
                current records — both groups list all active agents.
              </p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="o-sales" className="text-sm font-medium">Sales agent</label>
              <SearchableSelect
                id="o-sales"
                value={salesAgentId}
                options={groupedSalesAgents.map((a) => ({ id: a.id, label: agentLabel(a) }))}
                onChange={(v) => setSalesAgentId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
                placeholder={agentGroup === "external" ? "Select external agent…" : "Select sales agent…"}
                emptyMessage="No agents match your search"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="o-src" className="text-sm font-medium">RTO Partner</label>
              <SearchableSelect
                value={sourceAgentId}
                options={sources.map((a) => ({ id: a.id, label: agentLabel(a) }))}
                onChange={(v) => setSourceAgentId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
                placeholder="Select…"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="o-rto" className="text-sm font-medium">Issuing RTO</label>
              <SearchableSelect
                value={rtoId}
                options={rtos.map((r) => ({ id: r.id, label: rtoLabel(r) }))}
                onChange={(v) => setRtoId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
                placeholder="Select…"
              />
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
                  {applicantName(drawerClient)} · {drawerClient?.email ?? "—"}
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
                      <dd>{safeString(qualById.get(drawerOrder.qualificationId)?.code, "—")}</dd>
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

      <ConfirmDialog
        open={deleteOrderTarget !== null}
        onClose={() => {
          if (deletingOrderId) return
          setDeleteOrderTarget(null)
        }}
        onConfirm={confirmDeleteApplication}
        title="Delete application"
        description={
          deleteOrderTarget
            ? `Delete application ${safeString(deleteOrderTarget.enrollmentCode ?? deleteOrderTarget.id.slice(-8), "—")}? This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete application"
        variant="destructive"
        loading={deletingOrderId !== null}
      />
    </div>
  )
}
