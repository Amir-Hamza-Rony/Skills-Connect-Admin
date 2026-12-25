"use client"
import { useEffect, useMemo, useState, type FormEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/lib/auth"
import { safeString, unobject } from "@/lib/format"
import { useToast } from "@/components/toast"
import { createRto, deleteRto, listRtos, listQualifications, listScopes, listRtoPartners, rtoLabel, updateRto, createScope, updateScope, deleteScope } from "@/lib/store"
import type { Agent, Qualification, Rto, RtoStatus, RtoAccreditationStatus, TrainingPackageTag, RtoQualificationScope, DeliveryMode, RtoPartner } from "@/lib/types"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

const STATUS_VARIANT: Record<RtoStatus, "success" | "warning" | "destructive" | "outline"> = {
  active: "success",
  "at-risk": "warning",
  suspended: "destructive",
  inactive: "outline",
}

const ACCREDITATION_VARIANT: Record<RtoAccreditationStatus, "success" | "warning" | "destructive" | "outline"> = {
  accredited: "success",
  expiring: "warning",
  expired: "destructive",
  pending: "outline",
  suspended: "destructive",
}

function accreditationVariant(status: RtoAccreditationStatus | null): "success" | "warning" | "destructive" | "outline" | "secondary" {
  if (!status) return "secondary"
  return ACCREDITATION_VARIANT[status]
}

const TRAINING_PACKAGE_TAGS: TrainingPackageTag[] = [
  "CHC", "AUR", "BSB", "CPC", "CPP", "HLT", "ICT", "FNS", "TLI", "SIS",
]

const COMPLIANCE_RISKS: Array<"High" | "Medium" | "Low"> = ["High", "Medium", "Low"]

export function RtosPage() {
  const { user } = useAuth()
  const { addToast } = useToast()
  const [rows, setRows] = useState<Rto[] | null>(null)
  const [viewing, setViewing] = useState<Rto | null>(null)
  const [editing, setEditing] = useState<Rto | null>(null)
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState("")
  const [complianceRiskFilter, setComplianceRiskFilter] = useState<"High" | "Medium" | "Low" | "">("")
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null)

  // Add/Edit form state
  const [legalName, setLegalName] = useState("")
  const [rtoName, setRtoName] = useState("")
  const [rtoCode, setRtoCode] = useState("")
  const [cricosCode, setCricosCode] = useState("")
  const [contacts, setContacts] = useState("")
  const [complianceRisk, setComplianceRisk] = useState<"High" | "Medium" | "Low" | "">("")
  const [website, setWebsite] = useState("")
  const [enrolmentLink, setEnrolmentLink] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deletingRtoId, setDeletingRtoId] = useState<string | null>(null)
  const [deleteRtoTarget, setDeleteRtoTarget] = useState<Rto | null>(null)
  const [deleteScopeId, setDeleteScopeId] = useState<string | null>(null)

  const [allScopes, setAllScopes] = useState<RtoQualificationScope[] | null>(null)
  const [tagFilter, setTagFilter] = useState<TrainingPackageTag | "">("")
  const [viewScopes, setViewScopes] = useState<RtoQualificationScope[] | null>(null)
  // Scope management state
  const [allQuals, setAllQuals] = useState<Qualification[]>([])
  const [allRtoPartners, setAllRtoPartners] = useState<{ id: string; companyName: string; tradingName: string | null }[]>([])
  // Section 7: Connected Access state for RTO view
  const [connectedRTOQualId, setConnectedRTOQualId] = useState<string | null>(null)
  const [connectedRTOPartnerId, setConnectedRTOPartnerId] = useState<string | null>(null)
  // Scope management state
  const [creatingScope, setCreatingScope] = useState(false)
  const [editingScopeId, setEditingScopeId] = useState<string | null>(null)
  const [scopeForm, setScopeForm] = useState({
    qualificationId: "",
    issuingRtoId: "",
    intermediaryPartnerId: "",
    deliveryMode: "RPL" as DeliveryMode,
    trueRtoCost: "",
    approvedInternalCost: "",
    status: "active" as "active" | "inactive",
  })

  useEffect(() => {
    void (async () => {
      const [rts, sc] = await Promise.all([listRtos(), listScopes()])
      setRows(rts)
      setAllScopes(sc)
      const qs = await listQualifications()
      setAllQuals(qs)
      const ps = await listRtoPartners()
      setAllRtoPartners(ps.map((p) => ({ id: p.id, companyName: p.companyName, tradingName: p.tradingName })))
    })()
  }, [])

  useEffect(() => {
    void (async () => {
      if (!viewing) {
        setViewScopes(null)
        return
      }
      const scopes = await listScopes({ issuingRtoId: viewing.id })
      setViewScopes(scopes)
    })()
  }, [viewing])

const visible = useMemo(() => {
    const list = rows ?? []
    // Filter out undefined entries to prevent crashes in filter/sort
    const cleanList = list.filter((r) => r !== undefined)
    const q = search.trim().toLowerCase()
    return cleanList
      .filter((r) => {
        if (q) {
          const name = `${safeString(r.tradingName, "")} ${safeString(r.legalName, "")}`.toLowerCase()
          const contactsText = Array.isArray(r.contacts)
            ? r.contacts
                .map((c) =>
                  `${safeString(c.name, "")} ${unobject(c.email, "")} ${unobject(c.phone, "")}`,
                )
                .join(" ")
                .toLowerCase()
            : ""
          const haystack = [
            name,
            safeString(r.rtoCode, ""),
            safeString(r.cricosCode, ""),
            safeString(r.complianceRisk, ""),
            contactsText,
            unobject(r.enrolmentLink, ""),
          ]
            .join(" ")
            .toLowerCase()
          if (!haystack.includes(q)) return false
        }
        if (complianceRiskFilter && r.complianceRisk !== complianceRiskFilter) return false
        return true
      })
      .sort((a, b) => {
        if (!sort) return 0
        const get = (r: Rto) => {
          switch (sort.key) {
            case "rtoName": return safeString(r.tradingName ?? r.legalName, "")
            case "rtoCode": return safeString(r.rtoCode, "")
            case "cricosCode": return safeString(r.cricosCode, "")
            case "complianceRisk": return safeString(r.complianceRisk, "")
            case "contacts": return Array.isArray(r.contacts) ? r.contacts.length : 0
            case "enrolmentLink": return unobject(r.enrolmentLink, "")
            default: return ""
          }
        }
        const av = get(a)
        const bv = get(b)
        if (typeof av === "number" && typeof bv === "number") {
          return sort.dir === "asc" ? av - bv : bv - av
        }
        const cmp = String(av).localeCompare(String(bv))
        return sort.dir === "asc" ? cmp : -cmp
      })
  }, [rows, search, complianceRiskFilter, sort])

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!legalName.trim() || !rtoName.trim() || !rtoCode.trim()) {
      setError("Legal name, RTO name, and RTO code are required.")
      return
    }
    setSaving(true)
    try {
      const created = await createRto({
        legalName: legalName.trim(),
        tradingName: rtoName.trim(),
        rtoCode: rtoCode.trim().toUpperCase(),
        cricosCode: cricosCode.trim() || null,
        contacts: contacts.trim()
          ? [{ name: "", role: "", email: "", phone: contacts.trim() }]
          : [],
        status: "active",
        complianceRisk: complianceRisk || null,
        website: website.trim() || "",
        enrolmentLink: enrolmentLink.trim() || null,
        complianceNote: "",
        accreditationNumber: null,
        accreditationBody: null,
        accreditationExpiry: null,
        lastAuditDate: null,
        accreditationStatus: null,
        supportingDocumentIds: [],
        accreditationNotes: null,
      })
      setRows((prev) => (prev ? [created, ...prev] : [created]))
      setCreating(false)
      resetForm()
      addToast({ title: "RTO created", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to create RTO. The code may already exist.")
      addToast({ title: "Create failed", description: err?.message ?? "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  function resetForm() {
    setLegalName("")
    setRtoName("")
    setRtoCode("")
    setCricosCode("")
    setContacts("")
    setComplianceRisk("")
    setWebsite("")
    setEnrolmentLink("")
  }

  async function onUpdate(e: FormEvent, r: Rto) {
    e.preventDefault()
    setError(null)
    if (!legalName.trim() || !rtoName.trim() || !rtoCode.trim()) {
      setError("Legal name, RTO name, and RTO code are required.")
      return
    }
    setSaving(true)
    try {
      const updated = await updateRto(r.id, {
        legalName: legalName.trim(),
        tradingName: rtoName.trim(),
        rtoCode: rtoCode.trim().toUpperCase(),
        cricosCode: cricosCode.trim() || null,
        contacts: contacts.trim()
          ? [{ name: "", role: "", email: "", phone: contacts.trim() }]
          : [],
        complianceRisk: complianceRisk || null,
        website: website.trim() || "",
        enrolmentLink: enrolmentLink.trim() || null,
      })
      setRows((prev) =>
        prev?.map((r_) => (r_.id === updated.id ? updated : r_)) ?? null,
      )
      setEditing(null)
      addToast({ title: "RTO updated", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to update RTO. The code may already exist.")
      addToast({ title: "Update failed", description: err?.message ?? "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  async function toggleStatus(r: Rto) {
    setError(null)
    setSaving(true)
    try {
      const next: RtoStatus =
        r.status === "active" ? "inactive" : "active"
      const updated = await updateRto(r.id, { status: next })
      setRows((prev) =>
        prev?.map((r_) => (r_.id === updated.id ? updated : r_)) ?? null,
      )
      if (viewing?.id === r.id) setViewing(updated)
      addToast({ title: "RTO status updated", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to update RTO status.")
      addToast({ title: "Update failed", description: err?.message ?? "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  function deleteRtoRecord(r: Rto) {
    setDeleteRtoTarget(r)
  }

  async function confirmDeleteRto() {
    const r = deleteRtoTarget
    if (!r) return
    setDeletingRtoId(r.id)
    setError(null)
    try {
      await deleteRto(r.id)
      setRows((prev) => prev?.filter((x) => x.id !== r.id) ?? null)
      if (viewing?.id === r.id) setViewing(null)
      setDeleteRtoTarget(null)
      addToast({ title: "RTO deleted", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to delete RTO.")
      addToast({ title: "Delete failed", description: err?.message ?? "Unknown error", variant: "destructive" })
      throw err
    } finally {
      setDeletingRtoId(null)
    }
  }

  /* ---------- Scope management ---------- */

  const canViewTrueRtoCost = () => {
    const rn = user?.roleNames ?? []
    const role = user?.role
    return rn.includes("SUPER_ADMIN") || rn.includes("ACCOUNTS") || role === "SUPER_ADMIN" || role === "ACCOUNTS" || rn.includes("ADMIN") || role === "ADMIN"
  }

  const canViewApprovedInternal = () => {
    if (canViewTrueRtoCost()) return true
    const rn = user?.roleNames ?? []
    const role = user?.role
    return rn.includes("OPS_ADMIN") || role === "OPS_ADMIN" || rn.includes("SALES_BDC") || role === "SALES_BDC"
  }

  const canManageScopes = () => {
    const rn = user?.roleNames ?? []
    const role = user?.role
    const perms = user?.permissions ?? []
    return rn.includes("SUPER_ADMIN") || role === "SUPER_ADMIN" || perms.includes("qualifications.manage") || rn.includes("ADMIN") || role === "ADMIN"
  }

  async function onCreateScope() {
    setError(null)
    if (!viewing) return
    if (!scopeForm.qualificationId || !scopeForm.deliveryMode || scopeForm.trueRtoCost.trim() === "") {
      setError("Qualification, delivery mode, and true RTO cost are required.")
      return
    }
    setSaving(true)
    try {
      const created = await createScope({
        qualificationId: scopeForm.qualificationId,
        intermediaryPartnerId: scopeForm.intermediaryPartnerId || null,
        issuingRtoId: viewing.id,
        deliveryMode: scopeForm.deliveryMode,
        trueRtoCost: Number(scopeForm.trueRtoCost),
        approvedInternalCost: scopeForm.approvedInternalCost.trim() !== "" ? Number(scopeForm.approvedInternalCost) : null,
        currency: "AUD",
        effectiveFrom: new Date().toISOString(),
        effectiveTo: null,
        status: "active",
      })
      const scopes = await listScopes({ issuingRtoId: viewing.id })
      setViewScopes(scopes)
      setCreatingScope(false)
      setScopeForm({
        qualificationId: "",
        issuingRtoId: "",
        intermediaryPartnerId: "",
        deliveryMode: "RPL",
        trueRtoCost: "",
        approvedInternalCost: "",
        status: "active",
      })
      addToast({ title: "Scope created", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to create scope.")
    } finally {
      setSaving(false)
    }
  }

  async function onUpdateScope() {
    setError(null)
    if (!viewing || !editingScopeId) return
    setSaving(true)
    try {
      const updated = await updateScope(editingScopeId, {
        intermediaryPartnerId: scopeForm.intermediaryPartnerId || null,
        issuingRtoId: viewing.id,
        deliveryMode: scopeForm.deliveryMode,
        trueRtoCost: scopeForm.trueRtoCost !== "" ? Number(scopeForm.trueRtoCost) : undefined,
        approvedInternalCost: scopeForm.approvedInternalCost !== "" ? Number(scopeForm.approvedInternalCost) : undefined,
        status: scopeForm.status,
      })
      const scopes = await listScopes({ issuingRtoId: viewing.id })
      setViewScopes(scopes)
      setEditingScopeId(null)
      setScopeForm({
        qualificationId: "",
        issuingRtoId: "",
        intermediaryPartnerId: "",
        deliveryMode: "RPL",
        trueRtoCost: "",
        approvedInternalCost: "",
        status: "active",
      })
      addToast({ title: "Scope updated", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to update scope.")
    } finally {
      setSaving(false)
    }
  }

  function onDeleteScope(scopeId: string) {
    setDeleteScopeId(scopeId)
  }

  async function confirmDeleteScope() {
    const scopeId = deleteScopeId
    if (!scopeId) return
    setDeleteScopeId(null)
    setError(null)
    setSaving(true)
    try {
      await deleteScope(scopeId)
      if (viewing) {
        const scopes = await listScopes({ issuingRtoId: viewing.id })
        setViewScopes(scopes)
      }
      addToast({ title: "Qualification scope deleted", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to delete scope.")
      addToast({ title: "Delete failed", description: err?.message ?? "Unknown error", variant: "destructive" })
      throw err
    } finally {
      setSaving(false)
    }
  }

  function startEditScope(s: RtoQualificationScope) {
    setScopeForm({
      qualificationId: s.qualificationId,
      issuingRtoId: s.issuingRtoId,
      intermediaryPartnerId: s.intermediaryPartnerId ?? "",
      deliveryMode: s.deliveryMode,
      trueRtoCost: String(s.trueRtoCost),
      approvedInternalCost: s.approvedInternalCost != null ? String(s.approvedInternalCost) : "",
      status: s.status,
    })
    setEditingScopeId(s.id)
  }

  if (!rows) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading RTOs" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            RTOs
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Provider directory · {visible.length} providers
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">Live data</Badge>
          <Button onClick={() => { resetForm(); setCreating(true) }}>
            Add RTO
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="relative w-full md:w-80">
          <input
            type="search"
            placeholder="Search name, code, CRICOS, risk, contact or enrolment link"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={inputCls}
          />
        </div>
        <select
          value={complianceRiskFilter}
          onChange={(e) => setComplianceRiskFilter(e.target.value as "High" | "Medium" | "Low" | "")}
          className={inputCls}
        >
          <option value="">All Compliance Risk</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
      </div>

      <DataTable<Rto>
        rows={visible}
        emptyMessage="No providers match the current filters."
        rowLabel={rtoLabel}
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
            key: "rtoName",
            label: "RTO Name",
            sortable: true,
            sticky: "left",
            render: (r) => <span className="font-medium">{safeString(r.tradingName, "—")}</span>,
          },
          {
            key: "rtoCode",
            label: "RTO Code",
            sortable: true,
            render: (r) => <span className="font-mono text-muted-foreground">{safeString(r.rtoCode, "—")}</span>,
          },
          {
            key: "cricosCode",
            label: "CRICOS Provider Code",
            sortable: true,
            render: (r) => <span className="text-muted-foreground">{r.cricosCode ?? "—"}</span>,
          },
          {
            key: "complianceRisk",
            label: "Compliance Risk",
            sortable: true,
            render: (r) => (
              <Badge variant={r.complianceRisk === "High" ? "destructive" : r.complianceRisk === "Medium" ? "warning" : "outline"}>
                {r.complianceRisk ?? "—"}
              </Badge>
            ),
          },
          {
            key: "contacts",
            label: "RTO Contact Details",
            sortable: true,
            render: (r) => {
              const cs = Array.isArray(r.contacts) ? r.contacts : []
              if (cs.length === 0) return <span className="text-muted-foreground">—</span>
              const names = cs.map((c) => unobject(c.name, "—")).join(", ")
              return <span className="text-muted-foreground truncate" title={names}>{names}</span>
            },
          },
          {
            key: "enrolmentLink",
            label: "Enrolment Link",
            sortable: true,
            render: (r) => (
              r.enrolmentLink ? (
                <a href={r.enrolmentLink} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4 hover:underline text-sm">
                  Enrolment Link
                </a>
              ) : (
                <span className="text-muted-foreground">—</span>
              )
            ),
          },
          {
            key: "actions",
            label: "Actions",
            render: (r) => (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setLegalName(safeString(r.legalName, ""))
                    setRtoName(safeString(r.tradingName, ""))
                    setRtoCode(safeString(r.rtoCode, ""))
                    setCricosCode(safeString((r as any).cricosCode, ""))
                    setContacts(Array.isArray(r.contacts) && r.contacts.length > 0
                      ? r.contacts.map((c: any) => [unobject(c.name, ""), unobject(c.email, ""), unobject(c.phone, "")].filter(Boolean).join(" ")).join("; ")
                      : "")
                    setComplianceRisk(r.complianceRisk ?? "")
                    setWebsite(r.website ?? "")
                    setEnrolmentLink(r.enrolmentLink ?? "")
                    setEditing(r)
                  }}
                >
                  Edit
                </Button>
                <Button
                  variant={r.status === "active" ? "destructive" : "default"}
                  size="sm"
                  onClick={() => toggleStatus(r)}
                >
                  {r.status === "active" ? "Deactivate" : "Activate"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setViewing(r)}
                >
                  View
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => deleteRtoRecord(r)}
                  disabled={deletingRtoId === r.id}
                >
                  {deletingRtoId === r.id ? "Deleting…" : "Delete"}
                </Button>
              </div>
            ),
          },
        ]}
      />

      <Dialog
        open={creating}
        onClose={() => { resetForm(); setCreating(false) }}
        title="Add RTO"
        description="Provider record — qualifications attach via the Pricing module."
      >
        <form onSubmit={onCreate} className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="rto-legal" className="text-sm font-medium">Legal Name</label>
            <input
              id="rto-legal"
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              placeholder="e.g. Skills RTO Partner Pty Ltd"
              className={inputCls}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="rto-name" className="text-sm font-medium">RTO Name</label>
              <input
                id="rto-name"
                value={rtoName}
                onChange={(e) => setRtoName(e.target.value)}
                placeholder="e.g. Skills RTO Partner"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rto-code" className="text-sm font-medium">RTO Code</label>
              <input
                id="rto-code"
                value={rtoCode}
                onChange={(e) => setRtoCode(e.target.value)}
                placeholder="e.g. RTO code"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rto-cricos" className="text-sm font-medium">CRICOS Provider Code</label>
              <input
                id="rto-cricos"
                value={cricosCode}
                onChange={(e) => setCricosCode(e.target.value)}
                placeholder="00000K"
                className={inputCls}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="rto-contacts" className="text-sm font-medium">Contact Details</label>
            <textarea
              id="rto-contacts"
              value={contacts}
              onChange={(e) => setContacts(e.target.value)}
              placeholder="Name, email, phone"
              rows={2}
              className={inputCls}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="rto-compliance-risk" className="text-sm font-medium">Compliance Risk</label>
              <select
                id="rto-compliance-risk"
                value={complianceRisk}
                onChange={(e) => setComplianceRisk(e.target.value as "High" | "Medium" | "Low" | "")}
                className={inputCls}
              >
                <option value="">Select…</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rto-web" className="text-sm font-medium">Website</label>
              <input
                id="rto-web"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://…"
                className={inputCls}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="rto-enrolment-link" className="text-sm font-medium">Enrolment Link</label>
            <input
              id="rto-enrolment-link"
              value={enrolmentLink}
              onChange={(e) => setEnrolmentLink(e.target.value)}
              placeholder="https://provider.example/enrol"
              className={inputCls}
            />
            <p className="text-xs text-muted-foreground">Shown as a clickable link in the RTO table.</p>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">{error}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreating(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Adding…" : "Add RTO"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title="Edit RTO"
        description={editing ? `Code: ${safeString(editing.rtoCode, "—")}` : undefined}
      >
        <form onSubmit={(e) => onUpdate(e, editing!)} className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="er-legal" className="text-sm font-medium">Legal Name</label>
            <input
              id="er-legal"
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              placeholder="e.g. Skills RTO Partner Pty Ltd"
              className={inputCls}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="er-name" className="text-sm font-medium">RTO Name</label>
              <input
                id="er-name"
                value={rtoName}
                onChange={(e) => setRtoName(e.target.value)}
                placeholder="e.g. Skills RTO Partner"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="er-code" className="text-sm font-medium">RTO Code</label>
              <input
                id="er-code"
                value={rtoCode}
                onChange={(e) => setRtoCode(e.target.value)}
                placeholder="e.g. RTO code"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="er-cricos" className="text-sm font-medium">CRICOS Provider Code</label>
              <input
                id="er-cricos"
                value={cricosCode}
                onChange={(e) => setCricosCode(e.target.value)}
                placeholder="00000K"
                className={inputCls}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="er-contacts" className="text-sm font-medium">Contact Details</label>
            <textarea
              id="er-contacts"
              value={contacts}
              onChange={(e) => setContacts(e.target.value)}
              placeholder="Name, email, phone"
              rows={2}
              className={inputCls}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="er-compliance-risk" className="text-sm font-medium">Compliance Risk</label>
              <select
                id="er-compliance-risk"
                value={complianceRisk}
                onChange={(e) => setComplianceRisk(e.target.value as "High" | "Medium" | "Low" | "")}
                className={inputCls}
              >
                <option value="">Select…</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="er-web" className="text-sm font-medium">Website</label>
              <input
                id="er-web"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://…"
                className={inputCls}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="er-enrolment-link" className="text-sm font-medium">Enrolment Link</label>
            <input
              id="er-enrolment-link"
              value={enrolmentLink}
              onChange={(e) => setEnrolmentLink(e.target.value)}
              placeholder="https://provider.example/enrol"
              className={inputCls}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">{error}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditing(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save RTO"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={viewing !== null}
        onClose={() => setViewing(null)}
        title={viewing ? rtoLabel(viewing) : "RTO"}
        description={viewing ? safeString(viewing.legalName, "—") : undefined}
      >
        {viewing && (
          <div className="space-y-3 text-sm">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Website</span>
              <span className="font-medium">{unobject(viewing.website, "—")}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Enrolment Link</span>
              {viewing.enrolmentLink ? (
                <a href={viewing.enrolmentLink} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4 hover:underline">
                  Enrolment Link
                </a>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Compliance Risk</span>
              <span className="font-medium">{viewing.complianceRisk ?? "—"}</span>
            </div>
            {viewing.accreditationNumber || viewing.accreditationBody || viewing.accreditationStatus && (
              <div className="space-y-1 pt-2 border-t">
                <h4 className="font-semibold text-sm">Accreditation</h4>
                <p><strong>Number:</strong> {viewing.accreditationNumber ?? "—"}</p>
                <p><strong>Body:</strong> {viewing.accreditationBody ?? "—"}</p>
                <p><strong>Expiry:</strong> {viewing.accreditationExpiry ?? "—"}</p>
                <p><strong>Last Audit:</strong> {viewing.lastAuditDate ?? "—"}</p>
                <p><strong>Status:</strong> <Badge variant={accreditationVariant(viewing.accreditationStatus ?? null)}>{viewing.accreditationStatus ? viewing.accreditationStatus[0].toUpperCase() + viewing.accreditationStatus.slice(1) : "—"}</Badge></p>
                {viewing.accreditationNotes && <p><strong>Notes:</strong> {viewing.accreditationNotes}</p>}
              </div>
            )}
            <h3 className="font-medium">Contacts ({viewing.contacts.length})</h3>
            {viewing.contacts.length === 0 ? (
              <p className="text-muted-foreground">No contacts recorded.</p>
            ) : (
              <ul className="space-y-2">
                {viewing.contacts.map((c, i) => (
                  <li key={i} className="rounded-lg border p-3">
                    <p className="font-medium">{unobject(c.name, "—")} · {unobject(c.role, "—")}</p>
                    <p className="text-muted-foreground">{unobject(c.email, "—")} · {unobject(c.phone, "—")}</p>
                  </li>
                ))}
              </ul>
            )}

            <h3 className="font-medium">Qualification Scopes & True RTO Costs</h3>
            {viewScopes === null ? (
              <p className="text-sm text-muted-foreground">Loading scopes…</p>
            ) : viewScopes.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No qualification scopes mapped to this RTO yet. Create scopes below.
              </p>
            ) : null}

            {canManageScopes() && viewScopes !== null && (
              <div className="space-y-3 mb-4">
                <h3 className="pb-2 text-sm font-medium">Add / Edit Scope</h3>
                <form onSubmit={(e) => { e.preventDefault(); if (editingScopeId) onUpdateScope(); else onCreateScope() }} className="grid gap-2 sm:grid-cols-4 items-end">
                  <div>
                    <Label className="text-xs font-medium">Qualification</Label>
                    <SearchableSelect
                      value={scopeForm.qualificationId ?? ""}
                      options={allQuals.map((q) => ({
                        id: q.id,
                        label: `${q.code} — ${q.title}`,
                      }))}
                      onChange={(v) =>
                        setScopeForm((p) => ({
                          ...p,
                          qualificationId: Array.isArray(v) ? (v[0] ?? "") : (v ?? ""),
                        }))
                      }
placeholder="Select a qualification"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-medium">Delivery Mode</Label>
                    <select
                      value={scopeForm.deliveryMode}
                      onChange={(e) => setScopeForm((p) => ({ ...p, deliveryMode: e.target.value as DeliveryMode }))}
                      className="w-full h-8 rounded-md border border-input bg-input px-2 text-xs outline-none"
                    >
                      <option value="RPL">RPL</option>
                      <option value="ONLINE">Online</option>
                      <option value="CLASSROOM">Classroom</option>
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs font-medium">True RTO Cost</Label>
                    <input
                      type="number"
                      value={scopeForm.trueRtoCost}
                      onChange={(e) => setScopeForm((p) => ({ ...p, trueRtoCost: e.target.value }))}
                      className="w-full h-8 rounded-md border border-input bg-input px-2 text-xs outline-none"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-medium">Approved Internal Cost</Label>
                    <input
                      type="number"
                      value={scopeForm.approvedInternalCost}
                      onChange={(e) => setScopeForm((p) => ({ ...p, approvedInternalCost: e.target.value }))}
                      className="w-full h-8 rounded-md border border-input bg-input px-2 text-xs outline-none"
                      disabled={!canViewTrueRtoCost()}
                    />
                  </div>
                  <Button type="submit" disabled={saving}>
                    {editingScopeId ? "Update Scope" : "Create Scope"}
                  </Button>
                  {editingScopeId && (
                    <Button type="button" variant="outline" onClick={() => setEditingScopeId(null)} disabled={saving}>
                      Cancel
                    </Button>
                  )}
                </form>
                {error && <p className="text-sm text-destructive">{error}</p>}
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted/50">
                  <tr>
                    <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Qualification</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">RTO Partner</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Delivery Mode</th>
                    {canViewTrueRtoCost() && (
                      <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">True RTO Cost</th>
                    )}
                    {canViewApprovedInternal() && (
                      <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Approved Cost</th>
                    )}
                    <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                    {canManageScopes() && (
                      <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {viewScopes ? viewScopes.map((s) => {
                    const qual = allQuals.find((q) => q.id === s.qualificationId)
                    return (
                      <tr key={s.id} className="border-t hover:bg-muted/40">
                        <td className="px-3 py-2 font-medium">{qual ? `${qual.code} — ${qual.title}` : s.qualificationId}</td>
                        <td className="px-3 py-2 text-muted-foreground">
                          {s.intermediaryPartnerId
                            ? allRtoPartners.find((p) => p.id === s.intermediaryPartnerId)?.companyName ??
                              safeString(s.intermediaryPartnerId, "Unknown RTO Partner")
                            : "Direct"}
                        </td>
                        <td className="px-3 py-2">
                          <Badge variant="secondary">{s.deliveryMode}</Badge>
                        </td>
                        {canViewTrueRtoCost() && (
                          <td className="px-3 py-2 text-right font-mono">AUD {s.trueRtoCost.toLocaleString()}</td>
                        )}
                        {canViewApprovedInternal() && (
                          <td className="px-3 py-2 text-right font-mono">
                            {s.approvedInternalCost != null ? `AUD ${s.approvedInternalCost.toLocaleString()}` : "—"}
                          </td>
                        )}
                        <td className="px-3 py-2">
                          <Badge variant={s.status === "active" ? "success" : "secondary"}>{s.status}</Badge>
                        </td>
                        {canManageScopes() && (
                          <td className="px-3 py-2">
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => startEditScope(s)}
                                disabled={saving}
                              >
                                Edit
                              </Button>
                              <Button
                                type="button"
                                variant="destructive"
                                size="sm"
                                onClick={() => onDeleteScope(s.id)}
                                disabled={saving}
                              >
                                Delete
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    )
                  }) : null}
                </tbody>
              </table>
            </div>

            {viewing && canManageScopes() && viewScopes === null && (
              <p className="text-sm text-muted-foreground mt-2">Loading scopes…</p>
            )}

            {/* Section 7: Connected Access — Qualification price list from RTO side */}
            <div className="pt-4 border-t">
              <h3 className="font-semibold text-sm mb-2">Connected Access — Qualification Price List</h3>
              <p className="text-xs text-muted-foreground mb-3">
                View this RTO's qualification pricing. Select a qualification
                from this RTO's scopes and an RTO Partner to see their price
                entry for that qualification.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 items-end mb-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Qualification</label>
                  <SearchableSelect
                    value={connectedRTOQualId ?? ""}
                    options={
                      viewScopes
                        ? viewScopes
                            .map((s) => {
                              const qual = allQuals.find((q) => q.id === s.qualificationId)
                              return qual
                                ? { id: qual.id, label: `${qual.code} — ${qual.title}` }
                                : null
                            })
                            .filter((o): o is { id: string; label: string } => o != null)
                        : []
                    }
                    onChange={(v) =>
                      setConnectedRTOQualId(
                        Array.isArray(v) ? (v[0] ?? null) : (v ?? null),
                      )
                    }
                    placeholder="Select a qualification"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">RTO Partner</label>
                  <SearchableSelect
                    value={connectedRTOPartnerId ?? ""}
                    options={allRtoPartners.map((p) => ({
                      id: p.id,
                      label: `${p.companyName} (${p.tradingName ?? "—"})`,
                    }))}
                    onChange={(value) => setConnectedRTOPartnerId(Array.isArray(value) ? (value[0] ?? null) : (value ?? null))}
                    placeholder="Select RTO Partner"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Full RTO Partner list — selects the partner whose price
                    entry is shown for the selected qualification.
                  </p>
                </div>
              </div>

              {(!connectedRTOQualId || !connectedRTOPartnerId) ? (
                <div className="rounded-lg border p-3 bg-muted/40">
                  <p className="text-sm text-muted-foreground">
                    Select a qualification and an RTO Partner to view the price
                    entry.
                  </p>
                </div>
              ) : null}

              {connectedRTOQualId && connectedRTOPartnerId ? (
                (() => {
                  const qual = allQuals.find((q) => q.id === connectedRTOQualId)
                  const entry = qual?.priceEntries?.find(
                    (e) => e.providerId === connectedRTOPartnerId && e.providerType === "RTO_PARTNER"
                  )
                  return (
                    <div className="rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">
                        Qualification:{" "}
                        {qual ? `${qual.code} — ${qual.title}` : connectedRTOQualId}{" "}
                        · Partner:{}{allRtoPartners.find((p) => p.id === connectedRTOPartnerId)?.companyName}
                      </p>
                      {entry ? (
                        <div className="grid gap-2 sm:grid-cols-4 mt-2">
                          <div className="space-y-1">
                            <label className="text-xs font-medium">Base Price</label>
                            <p className="font-mono">
                              AUD {entry.basePrice.toLocaleString()}
                            </p>
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs font-medium">Standard Price</label>
                            <p className="font-mono">
                              AUD {entry.standardPrice.toLocaleString()}
                            </p>
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs font-medium">B2B Agent Price</label>
                            <p className="font-mono text-muted-foreground">
                              {entry.b2bAgentPrice !== null ? `AUD ${entry.b2bAgentPrice.toLocaleString()}` : "—"}
                            </p>
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs font-medium">RTO Partner Price</label>
                            <p className="font-mono text-muted-foreground">
                              {entry.rtoPartnerPrice !== null ? `AUD ${entry.rtoPartnerPrice.toLocaleString()}` : "—"}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          No price entry found for this qualification + RTO
                          Partner combination. Price entries are maintained on
                          the Qualification record (Add / Edit qualification →
                          Price Entries).
                        </p>
                      )}
                    </div>
                  )
                })()
              ) : null}
            </div>
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={deleteRtoTarget !== null}
        onClose={() => {
          if (deletingRtoId) return
          setDeleteRtoTarget(null)
        }}
        onConfirm={confirmDeleteRto}
        title="Delete RTO"
        description={
          deleteRtoTarget
            ? `Delete RTO "${safeString(deleteRtoTarget.tradingName ?? deleteRtoTarget.legalName, "—")}"? This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete RTO"
        variant="destructive"
        loading={deletingRtoId !== null}
      />

      <ConfirmDialog
        open={deleteScopeId !== null}
        onClose={() => {
          if (saving) return
          setDeleteScopeId(null)
        }}
        onConfirm={confirmDeleteScope}
        title="Delete qualification scope"
        description="Delete this scope? This cannot be undone."
        confirmLabel="Delete scope"
        variant="destructive"
        loading={saving}
      />
    </div>
  )
}
