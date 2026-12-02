"use client"
import { useEffect, useMemo, useState, type FormEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/lib/auth"
import { createRto, listRtos, listQualifications, listScopes, rtoLabel, updateRto, createScope, updateScope, deleteScope } from "@/lib/store"
import type { Rto, RtoStatus, RtoAccreditationStatus, TrainingPackageTag, RtoQualificationScope, DeliveryMode } from "@/lib/types"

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

export function RtosPage() {
  const { user } = useAuth()
  const [rows, setRows] = useState<Rto[] | null>(null)
  const [viewing, setViewing] = useState<Rto | null>(null)
  const [editing, setEditing] = useState<Rto | null>(null)
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<RtoStatus | "">("")
  const [legalName, setLegalName] = useState("")
  const [tradingName, setTradingName] = useState("")
  const [rtoCode, setRtoCode] = useState("")
  const [cricosCode, setCricosCode] = useState("")
  const [contacts, setContacts] = useState("")
  const [status, setStatus] = useState<RtoStatus>("active")
  const [website, setWebsite] = useState("")
  const [accreditationNumber, setAccreditationNumber] = useState("")
  const [accreditationBody, setAccreditationBody] = useState("")
  const [accreditationExpiry, setAccreditationExpiry] = useState("")
  const [accreditationStatus, setAccreditationStatus] = useState<RtoAccreditationStatus | null>(null)
  const [accreditationNotes, setAccreditationNotes] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [allScopes, setAllScopes] = useState<RtoQualificationScope[] | null>(null)
  const [tagFilter, setTagFilter] = useState<TrainingPackageTag | "">("")
  const [viewScopes, setViewScopes] = useState<RtoQualificationScope[] | null>(null)
  // Scope management state
  const [allQuals, setAllQuals] = useState<{ id: string; code: string; title: string }[]>([])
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
      setAllQuals(qs.map((q) => ({ id: q.id, code: q.code, title: q.title })))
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
    const scopes = allScopes ?? []
    const rtoIdsWithScopes = new Set(scopes.map((s) => s.issuingRtoId))
    return list.filter((r) => {
      if (search && !rtoLabel(r).toLowerCase().includes(search.toLowerCase())) return false
      if (statusFilter && r.status !== statusFilter) return false
      if (tagFilter && !rtoIdsWithScopes.has(r.id)) return false
      return true
    })
  }, [rows, search, statusFilter, tagFilter, allScopes])

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!legalName.trim() || !tradingName.trim() || !rtoCode.trim()) {
      setError("Legal name, trading name, and RTO code are required.")
      return
    }
    setSaving(true)
    try {
      const created = await createRto({
        legalName: legalName.trim(),
        tradingName: tradingName.trim(),
        rtoCode: rtoCode.trim().toUpperCase(),
        cricosCode: cricosCode.trim() || null,
        contacts: contacts.trim()
          ? [{ name: "", role: "", email: "", phone: contacts.trim() }]
          : [],
        status,
        complianceNote: "",
        website: website.trim() || "",
        accreditationNumber: accreditationNumber.trim() || null,
        accreditationBody: accreditationBody.trim() || null,
        accreditationExpiry: accreditationExpiry.trim() || null,
        accreditationStatus: accreditationStatus ?? undefined,
        supportingDocumentIds: [],
        accreditationNotes: accreditationNotes.trim() || null,
      })
      setRows((prev) => (prev ? [created, ...prev] : [created]))
      setCreating(false)
      setLegalName("")
      setTradingName("")
      setRtoCode("")
      setCricosCode("")
      setContacts("")
      setStatus("active")
      setWebsite("")
      setAccreditationNumber("")
      setAccreditationBody("")
      setAccreditationExpiry("")
      setAccreditationStatus(null)
      setAccreditationNotes("")
    } catch (err: any) {
      setError(err?.message ?? "Failed to create RTO. The code may already exist.")
    } finally {
      setSaving(false)
    }
  }

  async function onUpdate(e: FormEvent, r: Rto) {
    e.preventDefault()
    setError(null)
    if (!legalName.trim() || !tradingName.trim() || !rtoCode.trim()) {
      setError("Legal name, trading name, and RTO code are required.")
      return
    }
    setSaving(true)
    try {
      const updated = await updateRto(r.id, {
        legalName: legalName.trim(),
        tradingName: tradingName.trim(),
        rtoCode: rtoCode.trim().toUpperCase(),
        cricosCode: cricosCode.trim() || null,
        contacts: contacts.trim()
          ? [{ name: "", role: "", email: "", phone: contacts.trim() }]
          : [],
        status,
        website: website.trim() || "",
        accreditationNumber: accreditationNumber.trim() || null,
        accreditationBody: accreditationBody.trim() || null,
        accreditationExpiry: accreditationExpiry.trim() || null,
        accreditationStatus: accreditationStatus ?? undefined,
        supportingDocumentIds: [],
        accreditationNotes: accreditationNotes.trim() || null,
      })
      setRows((prev) =>
        prev?.map((r_) => (r_.id === updated.id ? updated : r_)) ?? null,
      )
      setEditing(null)
    } catch (err: any) {
      setError(err?.message ?? "Failed to update RTO. The code may already exist.")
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
    } catch (err: any) {
      setError(err?.message ?? "Failed to update RTO status.")
    } finally {
      setSaving(false)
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
    } catch (err: any) {
      setError(err?.message ?? "Failed to update scope.")
    } finally {
      setSaving(false)
    }
  }

  async function onDeleteScope(scopeId: string) {
    if (!window.confirm("Delete this scope? This cannot be undone.")) return
    setError(null)
    setSaving(true)
    try {
      await deleteScope(scopeId)
      if (viewing) {
        const scopes = await listScopes({ issuingRtoId: viewing.id })
        setViewScopes(scopes)
      }
    } catch (err: any) {
      setError(err?.message ?? "Failed to delete scope.")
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
            RTO / RTO Partners
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Provider directory · {visible.length} providers
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success">Live data</Badge>
          <Button onClick={() => setCreating(true)}>
            Add RTO
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="relative w-full md:w-64">
          <input
            type="search"
            placeholder="Search trading name or code…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={inputCls}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as RtoStatus | "")}
          className={inputCls}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="at-risk">At risk</option>
          <option value="suspended">Suspended</option>
          <option value="inactive">Inactive</option>
        </select>
        <select
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value as TrainingPackageTag | "")}
          className={inputCls}
        >
          <option value="">All tags</option>
          {TRAINING_PACKAGE_TAGS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      <DataTable<Rto>
        rows={visible}
        emptyMessage="No providers match the current filters."
        rowLabel={rtoLabel}
        columns={[
          { key: "tradingName", label: "Trading name" },
          { key: "rtoCode", label: "RTO code" },
          { key: "cricosCode", label: "CRICOS", render: (r) => r.cricosCode ?? "—" },
          {
            key: "status",
            label: "Status",
            render: (r) => (
              <Badge variant={STATUS_VARIANT[r.status]}>
                {r.status === "at-risk" ? "At risk" : r.status[0].toUpperCase() + r.status.slice(1)}
              </Badge>
            ),
          },
          {
            key: "contacts",
            label: "Contacts",
            render: (r) => <Badge variant="secondary">{r.contacts.length}</Badge>,
          },
          {
            key: "accreditation",
            label: "Accreditation",
            render: (r) => (
              <Badge variant={accreditationVariant(r.accreditationStatus ?? null)}>
                {r.accreditationStatus ? r.accreditationStatus[0].toUpperCase() + r.accreditationStatus.slice(1) : "—"}
              </Badge>
            ),
          },
          {
            key: "trueRtoCost",
            label: "Lowest True RTO Cost",
            render: (r) => {
              const scopes = (allScopes ?? []).filter((s) => s.issuingRtoId === r.id)
              if (scopes.length === 0) return <span className="text-muted-foreground">—</span>
              const lowest = Math.min(...scopes.map((s) => s.trueRtoCost))
              return <span className="font-mono text-sm">AUD {lowest.toLocaleString()}</span>
            },
          },
          {
            key: "actions",
            label: "Actions",
            render: (r) => (
              <div className="flex items-center gap-2">
                <Button
                 
                  variant="outline"
                  onClick={() => {
                    setLegalName(r.legalName)
                    setTradingName(r.tradingName)
                    setRtoCode(r.rtoCode)
                    setCricosCode(r.cricosCode ?? "")
                    setContacts(Array.isArray(r.contacts) && r.contacts.length > 0
                      ? r.contacts.map((c: any) => `${c.name || ""} ${c.email || ""} ${c.phone || ""}`).join("; ")
                      : "")
                    setStatus(r.status)
                    setWebsite(r.website ?? "")
                    setAccreditationNumber(r.accreditationNumber ?? "")
                    setAccreditationBody(r.accreditationBody ?? "")
                    setAccreditationExpiry(r.accreditationExpiry ?? "")
                    setAccreditationStatus(r.accreditationStatus ?? null)
                    setAccreditationNotes(r.accreditationNotes ?? "")
                    setEditing(r)
                  }}
                >
                  Edit
                </Button>
                <Button
                 
                  variant={r.status === "active" ? "destructive" : "default"}
                  onClick={() => toggleStatus(r)}
                >
                  {r.status === "active" ? "Deactivate" : "Activate"}
                </Button>
                <Button
                 
                  variant="outline"
                  onClick={() => setViewing(r)}
                >
                  View
                </Button>
              </div>
            ),
          },
        ]}
      />

      <Dialog
        open={creating}
        onClose={() => setCreating(false)}
        title="Add RTO / RTO Partner"
        description="Provider record — qualifications attach via the Pricing module."
      >
        <form onSubmit={onCreate} className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="rto-legal" className="text-sm font-medium">Legal name</label>
            <input
              id="rto-legal"
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              placeholder="Demo Skills RTO Partner Pty Ltd"
              className={inputCls}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="rto-trading" className="text-sm font-medium">Trading name</label>
              <input
                id="rto-trading"
                value={tradingName}
                onChange={(e) => setTradingName(e.target.value)}
                placeholder="Demo Skills RTO Partner"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rto-code" className="text-sm font-medium">RTO code</label>
              <input
                id="rto-code"
                value={rtoCode}
                onChange={(e) => setRtoCode(e.target.value)}
                placeholder="DEMO4"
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
              <label htmlFor="rto-status" className="text-sm font-medium">Status</label>
              <select
                id="rto-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as RtoStatus)}
                className={inputCls}
              >
                <option value="active">Active</option>
                <option value="at-risk">At risk</option>
                <option value="suspended">Suspended</option>
                <option value="inactive">Inactive</option>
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
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="rto-accred-no" className="text-sm font-medium">Accreditation Number</label>
              <input
                id="rto-accred-no"
                value={accreditationNumber}
                onChange={(e) => setAccreditationNumber(e.target.value)}
                placeholder="RTO12345"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rto-accred-body" className="text-sm font-medium">Accreditation Body</label>
              <input
                id="rto-accred-body"
                value={accreditationBody}
                onChange={(e) => setAccreditationBody(e.target.value)}
                placeholder="ASQA"
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="rto-accred-expiry" className="text-sm font-medium">Accreditation Expiry</label>
              <input
                id="rto-accred-expiry"
                type="date"
                value={accreditationExpiry}
                onChange={(e) => setAccreditationExpiry(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rto-accred-status" className="text-sm font-medium">Accreditation Status</label>
              <select
                id="rto-accred-status"
                value={accreditationStatus ?? ""}
                onChange={(e) => setAccreditationStatus((e.target.value as RtoAccreditationStatus) || null)}
                className={inputCls}
              >
                <option value="">Not set</option>
                <option value="accredited">Accredited</option>
                <option value="expiring">Expiring</option>
                <option value="expired">Expired</option>
                <option value="pending">Pending</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="rto-accred-notes" className="text-sm font-medium">Accreditation Notes</label>
            <textarea
              id="rto-accred-notes"
              value={accreditationNotes}
              onChange={(e) => setAccreditationNotes(e.target.value)}
              rows={2}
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
        title="Edit RTO / RTO Partner"
        description={editing ? `Code: ${editing.rtoCode}` : undefined}
      >
        <form onSubmit={(e) => onUpdate(e, editing!)} className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="er-legal" className="text-sm font-medium">Legal name</label>
            <input
              id="er-legal"
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              placeholder="Demo Skills RTO Partner Pty Ltd"
              className={inputCls}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="er-trading" className="text-sm font-medium">Trading name</label>
              <input
                id="er-trading"
                value={tradingName}
                onChange={(e) => setTradingName(e.target.value)}
                placeholder="Demo Skills RTO Partner"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="er-code" className="text-sm font-medium">RTO code</label>
              <input
                id="er-code"
                value={rtoCode}
                onChange={(e) => setRtoCode(e.target.value)}
                placeholder="DEMO4"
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
              <label htmlFor="er-status" className="text-sm font-medium">Status</label>
              <select
                id="er-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as RtoStatus)}
                className={inputCls}
              >
                <option value="active">Active</option>
                <option value="at-risk">At risk</option>
                <option value="suspended">Suspended</option>
                <option value="inactive">Inactive</option>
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
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="er-accred-no" className="text-sm font-medium">Accreditation Number</label>
              <input
                id="er-accred-no"
                value={accreditationNumber}
                onChange={(e) => setAccreditationNumber(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="er-accred-body" className="text-sm font-medium">Accreditation Body</label>
              <input
                id="er-accred-body"
                value={accreditationBody}
                onChange={(e) => setAccreditationBody(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="er-accred-expiry" className="text-sm font-medium">Accreditation Expiry</label>
              <input
                id="er-accred-expiry"
                type="date"
                value={accreditationExpiry}
                onChange={(e) => setAccreditationExpiry(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="er-accred-status" className="text-sm font-medium">Accreditation Status</label>
              <select
                id="er-accred-status"
                value={accreditationStatus ?? ""}
                onChange={(e) => setAccreditationStatus((e.target.value as RtoAccreditationStatus) || null)}
                className={inputCls}
              >
                <option value="">Not set</option>
                <option value="accredited">Accredited</option>
                <option value="expiring">Expiring</option>
                <option value="expired">Expired</option>
                <option value="pending">Pending</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="er-accred-notes" className="text-sm font-medium">Accreditation Notes</label>
            <textarea
              id="er-accred-notes"
              value={accreditationNotes}
              onChange={(e) => setAccreditationNotes(e.target.value)}
              rows={2}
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
        title={viewing ? rtoLabel(viewing) : "RTO / RTO Partner"}
        description={viewing?.legalName}
      >
        {viewing && (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">{viewing.complianceNote ?? "No compliance note recorded."}</p>
            <p>
              Website:{" "}
              <span className="text-muted-foreground">{viewing.website ?? "—"}</span>
            </p>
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
                    <p className="font-medium">{c.name} · {c.role}</p>
                    <p className="text-muted-foreground">{c.email} · {c.phone}</p>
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
                    <select
                      value={scopeForm.qualificationId}
                      onChange={(e) => setScopeForm((p) => ({ ...p, qualificationId: e.target.value }))}
                      className="w-full h-8 rounded-md border border-input bg-input px-2 text-xs outline-none"
                    >
                      <option value="">Select qualification</option>
                      {allQuals.map((q) => (
                        <option key={q.id} value={q.id}>
                          {q.code} — {q.title}
                        </option>
                      ))}
                    </select>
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
                    <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Intermediary Partner</th>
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
                        <td className="px-3 py-2 text-muted-foreground">{s.intermediaryPartnerId ?? "Direct"}</td>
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
          </div>
        )}
      </Dialog>
    </div>
  )
}

