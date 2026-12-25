"use client"
import { Plus } from "lucide-react"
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
import { hasPermission } from "@/lib/permissions"
import { useToast } from "@/components/toast"
import { OrderStatusBadge } from "@/components/status-badge"
import { SavedViewsBar, type PresetView, type ViewFilter } from "@/components/saved-views"
import { createOrder, deleteOrder, getClient, grossMargin, listAllDocuments, listClients, listOrderPrerequisites, listOrdersPage, updateClient, updateOrder, type OrderPrerequisites } from "@/lib/ops-store"
import { syncPrimaryContacts } from "@/lib/client-edit"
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

/** Split a full legal name into given name(s) and surname. Missing fields
 * are backfilled from the legal name (legacy records only store legalName). */
function splitLegalName(value: string): { givenNames: string; surname: string } {
  const trimmed = safeString(value, "").trim()
  if (!trimmed) return { givenNames: "", surname: "" }
  const parts = trimmed.split(/\s+/)
  if (parts.length <= 1) return { givenNames: parts[0] ?? "", surname: "" }
  return { givenNames: parts.slice(0, -1).join(" "), surname: parts[parts.length - 1] }
}

/**
 * New Application dialog qualification label: display name first, then the
 * course code (e.g. "Certificate IV in Fitness (SIS40221)").
 */
function newApplicationQualLabel(q: Qualification): string {
  const title = safeString(q.title)
  const code = safeString(q.code)
  if (title && code) return `${title} (${code})`
  return title !== "" ? title : code
}

/** Deduplicate status options case-insensitively (first spelling wins). */
function uniqueStatusOptions(values: Array<string | undefined>): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const value of values) {
    if (!value) continue
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(value)
  }
  return out
}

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
  const { user: me, permissions } = useAuth()
  const canManageClients = hasPermission(permissions, "clients.manage")
  const canManageOrders = hasPermission(permissions, "orders.manage")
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
  const [rplPartnerId, setRplPartnerId] = useState("")
  const [agentGroup, setAgentGroup] = useState<"inhouse" | "external">("inhouse")
  const [rtoId, setRtoId] = useState("")
  const [price, setPrice] = useState("")
  const [otherCost, setOtherCost] = useState("")
  const [prereqs, setPrereqs] = useState<OrderPrerequisites | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null)
  const [deleteOrderTarget, setDeleteOrderTarget] = useState<Order | null>(null)

  // Section 4A candidate drawer (staff Applications list).
  const [drawerOrder, setDrawerOrder] = useState<Order | null>(null)
  const [drawerDocs, setDrawerDocs] = useState<OrderDocument[] | null>(null)
  const [drawerDocsError, setDrawerDocsError] = useState<string | null>(null)

  // Drawer edit form: core applicant details + non-financial application fields.
  const [drawerEditing, setDrawerEditing] = useState(false)
  const [drawerSaving, setDrawerSaving] = useState(false)
  const [drawerEditError, setDrawerEditError] = useState<string | null>(null)
  const [deGivenNames, setDeGivenNames] = useState("")
  const [deSurname, setDeSurname] = useState("")
  const [deEmail, setDeEmail] = useState("")
  const [dePhone, setDePhone] = useState("")
  const [deStatus, setDeStatus] = useState("Active")
  const [deSourceAgentId, setDeSourceAgentId] = useState("")
  const [deRtoContactName, setDeRtoContactName] = useState("")
  const [deRtoContactId, setDeRtoContactId] = useState("")
  const [deNotes, setDeNotes] = useState("")

  // Reference data for selectors (loaded in full from the API).
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const results = await Promise.allSettled([
        listClients(),
        listQualifications(),
        listAgents(),
        listRtos(),
        listOrderPrerequisites(),
      ])
      if (cancelled) return
      if (results[0].status === "fulfilled") setClients(results[0].value ?? [])
      if (results[1].status === "fulfilled") setQuals(results[1].value ?? [])
      if (results[2].status === "fulfilled") setAgents(results[2].value ?? [])
      if (results[3].status === "fulfilled") setRtos(results[3].value ?? [])
      if (results[4].status === "fulfilled") setPrereqs(results[4].value)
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

  // Deduplicate agent options by id and normalized label (first wins).
  const dedupedAgents = useMemo(() => {
    const seenIds = new Set<string>()
    const seenLabels = new Set<string>()
    return agents.filter((a) => {
      if (seenIds.has(a.id)) return false
      seenIds.add(a.id)
      const label = agentLabel(a)
      const labelKey = label.toLowerCase()
      if (seenLabels.has(labelKey)) return false
      seenLabels.add(labelKey)
      return true
    })
  }, [agents])

  const salesAgents = useMemo(() => agents.filter((a) => a.active), [agents])

  // Prerequisite filtering (mirrors POST /api/orders): only offer RTOs with an
  // active Qualification–RTO mapping, require an active supplier route for the
  // chosen qualification + RTO (which also supplies the certificate source
  // agent server-side), and offer RTO Partner companies from rpl_partners
  // attached to the chosen qualification.
  const mappedRtoIds = useMemo(() => {
    if (!prereqs || !qualificationId) return null
    return new Set(
      prereqs.mappings
        .filter((m) => m.qualificationId === qualificationId)
        .map((m) => m.rtoId),
    )
  }, [prereqs, qualificationId])

  const qualificationRtos = useMemo(() => {
    if (!prereqs) return rtos
    if (!qualificationId) return []
    if (!mappedRtoIds) return rtos
    return rtos.filter((r) => mappedRtoIds.has(r.id))
  }, [prereqs, qualificationId, mappedRtoIds, rtos])

  const routeSourceIds = useMemo(() => {
    if (!prereqs || !qualificationId || !rtoId) return null
    return new Set(
      prereqs.routes
        .filter((r) => r.qualificationId === qualificationId && r.rtoId === rtoId)
        .map((r) => r.sourceAgentId),
    )
  }, [prereqs, qualificationId, rtoId])

  // RTO Partner options are partner companies from rpl_partners (not source
  // agents/persons), gated on the active supplier route for qual + RTO and on
  // the partner's attached qualifications.
  const partnerOptions = useMemo(() => {
    if (!prereqs || !qualificationId || !rtoId) return []
    if (!routeSourceIds || routeSourceIds.size === 0) return []
    return (prereqs.partners ?? []).filter(
      (p) => p.qualificationIds.length === 0 || p.qualificationIds.includes(qualificationId),
    )
  }, [prereqs, qualificationId, rtoId, routeSourceIds])

  useEffect(() => {
    if (!prereqs) return
    if (rtoId && (!qualificationId || !mappedRtoIds || !mappedRtoIds.has(rtoId))) {
      setRtoId("")
    }
  }, [prereqs, qualificationId, mappedRtoIds, rtoId])

  useEffect(() => {
    if (!prereqs) return
    if (rplPartnerId && !partnerOptions.some((p) => p.id === rplPartnerId)) {
      setRplPartnerId("")
    }
  }, [prereqs, partnerOptions, rplPartnerId])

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

  async function openDrawerEdit(target?: Order) {
    const ord = target ?? drawerOrder
    if (!ord) return
    // Load full client detail to ensure name/phone are always populated
    const fullClient = await getClient(ord.clientId)
    const c = fullClient ?? clientById.get(ord.clientId)
    const split = splitLegalName(safeString(c?.legalName, ""))
    setDeGivenNames(c?.givenNames?.trim() || split.givenNames)
    setDeSurname(c?.surname?.trim() || split.surname)
    setDeEmail(c?.email ?? "")
    setDePhone(c?.phone ?? "")
    setDeStatus(c?.status || "Active")
    setDeSourceAgentId(c?.sourceAgentId ?? "")
    setDeRtoContactName(ord.rtoContactName ?? "")
    setDeRtoContactId(ord.rtoContactId ?? "")
    setDeNotes(ord.notes ?? "")
    setDrawerEditError(null)
    setDrawerEditing(true)
  }

  async function saveDrawerEdit(e: FormEvent) {
    e.preventDefault()
    if (!drawerOrder || !drawerClient) {
      setDrawerEditError("Applicant record is unavailable.")
      return
    }
    setDrawerEditError(null)
    if (!deEmail.trim()) {
      setDrawerEditError("Email is required.")
      return
    }
    setDrawerSaving(true)
    try {
      let updatedClient: Client | undefined
      let updatedOrder: Order | undefined

      const nextGiven = deGivenNames.trim()
      const nextSurname = deSurname.trim()
      const clientPatch: Record<string, unknown> = {}
      if (nextGiven !== (drawerClient.givenNames ?? "")) {
        clientPatch.givenNames = nextGiven || null
      }
      if (nextSurname !== (drawerClient.surname ?? "")) {
        clientPatch.surname = nextSurname || null
      }
      if (
        nextGiven !== (drawerClient.givenNames ?? "") ||
        nextSurname !== (drawerClient.surname ?? "")
      ) {
        clientPatch.legalName =
          [nextGiven, nextSurname].filter(Boolean).join(" ") ||
          drawerClient.legalName ||
          ""
      }
      const emailChanged =
        deEmail.trim().toLowerCase() !== (drawerClient.email ?? "").toLowerCase()
      if (emailChanged) clientPatch.email = deEmail.trim()
      const phoneChanged = dePhone.trim() !== (drawerClient.phone ?? "")
      if (phoneChanged) clientPatch.phone = dePhone.trim()
      if (emailChanged || phoneChanged) {
        clientPatch.contacts = syncPrimaryContacts(
          drawerClient.contacts,
          deEmail,
          dePhone,
        )
      }
      if (deStatus !== (drawerClient.status ?? "")) {
        clientPatch.status = deStatus
      }
      if ((deSourceAgentId || null) !== (drawerClient.sourceAgentId || null)) {
        clientPatch.sourceAgentId = deSourceAgentId || null
      }

      const orderPatch: Record<string, unknown> = {}
      const nextRtoName = deRtoContactName.trim() || null
      if (nextRtoName !== (drawerOrder.rtoContactName ?? null)) {
        orderPatch.rtoContactName = nextRtoName
      }
      const nextRtoId = deRtoContactId.trim() || null
      if (nextRtoId !== (drawerOrder.rtoContactId ?? null)) {
        orderPatch.rtoContactId = nextRtoId
      }
      const nextNotes = deNotes.trim() || null
      if (nextNotes !== (drawerOrder.notes ?? null)) {
        orderPatch.notes = nextNotes
      }

      if (Object.keys(clientPatch).length === 0 && Object.keys(orderPatch).length === 0) {
        setDrawerEditing(false)
        addToast({ title: "No changes to save", variant: "info" })
        return
      }
      if (Object.keys(clientPatch).length > 0) {
        if (!canManageClients) {
          throw new Error("Your role cannot edit applicant records.")
        }
        updatedClient = await updateClient(drawerClient.id, clientPatch)
      }
      if (Object.keys(orderPatch).length > 0) {
        if (!canManageOrders) {
          throw new Error("Your role cannot edit applications.")
        }
        updatedOrder = await updateOrder(drawerOrder.id, orderPatch)
      }

      if (updatedClient) {
        const savedClient = updatedClient
        setClients((prev) =>
          prev.map((c) => (c.id === savedClient.id ? savedClient : c)),
        )
      }
      if (updatedOrder) {
        const savedOrder = updatedOrder
        setOrders((prev) =>
          prev
            ? prev.map((o) => (o.id === savedOrder.id ? { ...o, ...savedOrder } : o))
            : prev,
        )
        setDrawerOrder((prev) =>
          prev && prev.id === savedOrder.id ? { ...prev, ...savedOrder } : prev,
        )
      }
      setDrawerEditing(false)
      addToast({ title: "Application updated", variant: "success" })
    } catch (err: any) {
      const msg = err?.message ?? "Application could not be updated."
      setDrawerEditError(msg)
      addToast({ title: "Update failed", description: msg, variant: "destructive" })
    } finally {
      setDrawerSaving(false)
    }
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const amount = Number(price)
    if (!clientId || !qualificationId || !salesAgentId || !rplPartnerId || !rtoId) {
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
        rplPartnerId,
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
    setDrawerOrder(null)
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
      if (drawerOrder && drawerOrder.id === o.id) {
        setDrawerOrder(null)
      }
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
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl text-foreground">
            Applications
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Certificate / application records · {visible.length} of {total} shown
            {listLoading ? " · updating…" : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">Live data</Badge>
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden />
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
        <SearchableSelect
          aria-label="Filter by status"
          value={fStatus}
          options={
            ORDER_STATUS_GROUPS.flatMap((g) =>
              g.statuses.map((s) => ({ id: s, label: humanizeEnum(s), secondaryText: g.group })),
            )
          }
          onChange={(v) => setFStatus(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
          placeholder="All statuses…"
        />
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
          options={dedupedAgents.map((a) => ({ id: a.id, label: agentLabel(a) }))}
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
        <SearchableSelect
          aria-label="Filter by payment status"
          value={fPay}
          options={["Unpaid", "Part Paid", "Paid", "Overdue", "Refunded"].map((s) => ({ id: s, label: s }))}
          onChange={(v) => setFPay(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
          placeholder="All payment statuses…"
        />
        <SearchableSelect
          aria-label="Filter by channel"
          value={fChannel}
          options={[
            { id: "IN_HOUSE_B2C", label: "In-house (B2C)" },
            { id: "EXTERNAL_B2B", label: "External broker (B2B)" },
          ]}
          onChange={(v) => setFChannel(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
          placeholder="All channels…"
        />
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
            sticky: "left",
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
              return (
                <span className="whitespace-nowrap tabular-nums" title="Selling price / gross margin">
                  {price}
                  <span className="text-muted-foreground">{marginText}</span>
                </span>
              )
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
            minWidth: "140px",
            className: "whitespace-nowrap",
            render: (o) => <OrderStatusBadge status={o.status} />,
          },
          {
            key: "countryOfOrigin",
            label: "Country of Origin",
            sortable: true,
            minWidth: "130px",
            hideBelow: "lg",
            render: (o) => <span className="text-muted-foreground">{o.countryOfOrigin ?? "—"}</span>,
          },
          {
            key: "leadSource",
            label: "Lead Source",
            sortable: true,
            minWidth: "120px",
            hideBelow: "lg",
            render: (o) => <span className="text-muted-foreground">{o.leadSource ?? "—"}</span>,
          },
          {
            key: "actions",
            label: "Actions",
            minWidth: "110px",
            render: (o) => (
              <div className="flex items-center gap-2">
                {(canManageOrders || canManageClients) && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={(e) => {
                      e.stopPropagation()
                      setDrawerOrder(o)
                      openDrawerEdit(o)
                    }}
                    aria-label="Edit application"
                  >
                    Edit
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={(e) => {
                    e.stopPropagation()
                    deleteApplication(o)
                  }}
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
            Page {page} of {pages} · {total} application{total !== 1 ? "s" : ""}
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
                id="o-client"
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
                id="o-qual"
                value={qualificationId}
                options={quals.map((q) => ({ id: q.id, label: newApplicationQualLabel(q) }))}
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
              <label htmlFor="o-partner" className="text-sm font-medium">RTO Partner</label>
              <SearchableSelect
                id="o-partner"
                value={rplPartnerId}
                options={partnerOptions.map((p) => ({
                  id: p.id,
                  label: p.partnerCode ? `${p.companyName} (${p.partnerCode})` : p.companyName,
                }))}
                onChange={(v) => setRplPartnerId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
                placeholder={
                  prereqs && (!qualificationId || !rtoId)
                    ? "Select qualification and RTO first…"
                    : prereqs && routeSourceIds && routeSourceIds.size === 0
                      ? "No active supplier route"
                      : prereqs && partnerOptions.length === 0
                        ? "No RTO Partner for this qualification"
                        : "Select RTO Partner…"
                }
                disabled={Boolean(prereqs) && (!qualificationId || !rtoId)}
              />
              {prereqs && qualificationId && rtoId && routeSourceIds && routeSourceIds.size === 0 && (
                <p role="status" className="text-xs text-destructive">
                  No active supplier route for this qualification and RTO.{" "}
                  <Link href="/pricing/pricing" className="underline text-primary">Create a supplier route</Link>{" "}
                  (it automatically activates the Qualification–RTO mapping).
                </p>
              )}
              {prereqs && qualificationId && rtoId && routeSourceIds && routeSourceIds.size > 0 && partnerOptions.length === 0 && (
                <p role="status" className="text-xs text-destructive">
                  No active RTO Partner is attached to this qualification.{" "}
                  <Link href="/provider/rpl-partners" className="underline text-primary">Manage RTO Partners</Link>.
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="o-rto" className="text-sm font-medium">Issuing RTO</label>
              <SearchableSelect
                id="o-rto"
                value={rtoId}
                options={qualificationRtos.map((r) => ({ id: r.id, label: rtoLabel(r) }))}
                onChange={(v) => setRtoId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
                placeholder={
                  prereqs && !qualificationId
                    ? "Select qualification first…"
                    : prereqs && qualificationId && qualificationRtos.length === 0
                      ? "No mapped RTOs"
                      : "Select…"
                }
                disabled={Boolean(prereqs) && !qualificationId}
              />
              {prereqs && qualificationId && qualificationRtos.length === 0 && (
                <p role="status" className="text-xs text-destructive">
                  No active Qualification–RTO mapping for this qualification.{" "}
                  <Link href="/qualification-rto-mappings" className="underline text-primary">Add a mapping</Link>{" "}
                  or create a supplier route in{" "}
                  <Link href="/pricing/pricing" className="underline text-primary">Pricing</Link>.
                </p>
              )}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="o-price" className="text-sm font-medium">Selling price (AUD)</label>
              <input id="o-price" type="number" min="0" step="1" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" className={inputCls} />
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
              <div className="flex items-center gap-2">
                {(canManageOrders || canManageClients) && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openDrawerEdit()}
                    aria-label="Edit application"
                  >
                    Edit
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerOrder(null)}
                  aria-label="Close candidate drawer"
                  className="rounded-md p-1.5 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  ✕
                </button>
              </div>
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
                      <dt className="text-muted-foreground">Sales agent</dt>
                      <dd>{drawerClient?.sourceAgentId ? agentLabel(agentById.get(drawerClient.sourceAgentId)) : "—"}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Qualification</dt>
                      <dd>{safeString(qualById.get(drawerOrder.qualificationId)?.code, "—")}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">RTO contact</dt>
                      <dd className="truncate text-muted-foreground">{drawerOrder.rtoContactName || "—"}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Notes</dt>
                      <dd className="whitespace-pre-wrap text-right text-muted-foreground">{drawerOrder.notes || "—"}</dd>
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

      <Dialog
        open={drawerEditing}
        onClose={() => {
          if (drawerSaving) return
          setDrawerEditing(false)
        }}
        title="Edit application"
        description="Update applicant details and application notes."
      >
        <form onSubmit={saveDrawerEdit} className="space-y-3">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold">Applicant details</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="de-given" className="text-sm font-medium">Given Name/s</label>
                <input
                  id="de-given"
                  value={deGivenNames}
                  onChange={(e) => setDeGivenNames(e.target.value)}
                  className={inputCls}
                  placeholder="Given name/s"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="de-surname" className="text-sm font-medium">Surname</label>
                <input
                  id="de-surname"
                  value={deSurname}
                  onChange={(e) => setDeSurname(e.target.value)}
                  className={inputCls}
                  placeholder="Surname"
                />
              </div>
            </div>
            <div className="grid gap-3 pt-2 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="de-email" className="text-sm font-medium">Email</label>
                <input
                  id="de-email"
                  type="email"
                  value={deEmail}
                  onChange={(e) => setDeEmail(e.target.value)}
                  className={inputCls}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="de-phone" className="text-sm font-medium">Phone</label>
                <input
                  id="de-phone"
                  value={dePhone}
                  onChange={(e) => setDePhone(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
            <div className="grid gap-3 pt-2 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="de-status" className="text-sm font-medium">Status</label>
                <select
                  id="de-status"
                  value={deStatus}
                  onChange={(e) => setDeStatus(e.target.value)}
                  className={inputCls}
                >
                  {uniqueStatusOptions([
                    "Active",
                    "Prospect",
                    "Inactive",
                    ...(drawerClient?.status ? [drawerClient.status] : []),
                  ]).map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="de-agent" className="text-sm font-medium">Sales / closing agent</label>
                <SearchableSelect
                  id="de-agent"
                  aria-label="Sales / closing agent"
                  value={deSourceAgentId}
                  options={[
                    { id: "", label: "Unassigned" },
                    ...dedupedAgents.map((a) => ({ id: a.id, label: agentLabel(a) })),
                  ]}
                  onChange={(v) =>
                    setDeSourceAgentId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))
                  }
                  placeholder="Select sales agent…"
                  emptyMessage="No agents match your search"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1 border-t pt-3">
            <h3 className="text-sm font-semibold">Application details</h3>
            <div className="grid gap-3 pt-1 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="de-rto-contact" className="text-sm font-medium">RTO contact name</label>
                <input
                  id="de-rto-contact"
                  value={deRtoContactName}
                  onChange={(e) => setDeRtoContactName(e.target.value)}
                  className={inputCls}
                  placeholder="Contact name"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="de-rto-contact-id" className="text-sm font-medium">RTO contact ID</label>
                <input
                  id="de-rto-contact-id"
                  value={deRtoContactId}
                  onChange={(e) => setDeRtoContactId(e.target.value)}
                  className={inputCls}
                  placeholder="Contact ID"
                />
              </div>
            </div>
            <div className="space-y-1.5 pt-2">
              <label htmlFor="de-notes" className="text-sm font-medium">Notes</label>
              <textarea
                id="de-notes"
                value={deNotes}
                onChange={(e) => setDeNotes(e.target.value)}
                rows={3}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="Application notes"
              />
            </div>
          </div>

          {drawerEditError && (
            <p role="alert" className="text-sm text-destructive">{drawerEditError}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={drawerSaving}
              onClick={() => setDrawerEditing(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={drawerSaving}>
              {drawerSaving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </Dialog>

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
            ? `Delete application ${applicantName(clientById.get(deleteOrderTarget.clientId))}? This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete application"
        variant="destructive"
        loading={deletingOrderId !== null}
      />
    </div>
  )
}
