"use client"
import React, { useEffect, useMemo, useState, type FormEvent } from "react"
import { cn } from "@/lib/utils"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { useToast } from "@/components/toast"
import { safeString } from "@/lib/format"
import { Label } from "@/components/ui/label"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/lib/auth"
import {
  createQualification,
  listQualifications,
  listRtos,
  listRtoPartners,
  qualificationLabel,
  updateQualification,
  listScopesForQualification,
  listEnrolmentKits,
  createScope,
  updateScope,
  deleteScope,
  deleteQualification,
} from "@/lib/store"
import type {
  Qualification,
  QualificationStatus,
  ComplaintRating,
  DeliveryMode,
  QualificationPriceEntry,
  RtoQualificationScope,
  EnrolmentKit,
} from "@/lib/types"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

const STATUS_VARIANT: Record<QualificationStatus, "success" | "warning"> = {
  current: "success",
  superseded: "warning",
}

const MODE_OF_DELIVERY_OPTIONS: DeliveryMode[] = [
  "RPL",
  "ONLINE",
  "CLASSROOM",
  "BLENDED",
]

const COMPLAINT_OPTIONS: ComplaintRating[] = ["Good", "Moderate", "Average"]

function qualificationCompliance(q: Qualification | null | undefined): ComplaintRating | null {
  if (!q) return null
  return (
    q.compliance ??
    q.complaint ??
    q.priceEntries?.find((e) => e?.compliance)?.compliance ??
    null
  )
}

export function QualificationsPage() {
  const { user } = useAuth()
  const { addToast } = useToast()
  const [rows, setRows] = useState<Qualification[] | null>(null)
  const [viewing, setViewing] = useState<Qualification | null>(null)
  const [editing, setEditing] = useState<Qualification | null>(null)
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<QualificationStatus | "">("")
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null)
  const [code, setCode] = useState("")
  const [title, setTitle] = useState("")
  const [pkg, setPkg] = useState("")
  const [status, setStatus] = useState<QualificationStatus>("current")
  const [isBundle, setIsBundle] = useState(false)
  const [deliveryModes, setDeliveryModes] = useState<DeliveryMode[]>([])
  const [notes, setNotes] = useState("")
  const [entryRequirement, setEntryRequirement] = useState("")
  const [bundledCodes, setBundledCodes] = useState<string[]>([])
  // Section 4: price entries state
  const [priceEntries, setPriceEntries] = useState<QualificationPriceEntry[]>([])
  const [viewScopes, setViewScopes] = useState<RtoQualificationScope[] | null>(null)

  /* P0-2: the Add and Edit qualification forms must never share prefilled
   * values. Reset the create-form state whenever the Add dialog opens (and on
   * close) so "Add" always opens EMPTY, even after an Edit. */
  function resetCreateForm() {
    setCode("")
    setTitle("")
    setPkg("")
    setStatus("current")
    setIsBundle(false)
    setBundledCodes([])
    setDeliveryModes([])
    setNotes("")
    setEntryRequirement("")
    setPriceEntries([])
    setProviderDetail(null)
  }
  const [viewKits, setViewKits] = useState<EnrolmentKit[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleteQualTarget, setDeleteQualTarget] = useState<Qualification | null>(null)
  const [supersedeTarget, setSupersedeTarget] = useState<Qualification | null>(null)
  const [deleteScopeId, setDeleteScopeId] = useState<string | null>(null)
  const [providerDetail, setProviderDetail] = useState<QualificationPriceEntry | null>(null)
  // Reference data
  const [allRtos, setAllRtos] = useState<{ id: string; tradingName: string; legalName: string; rtoCode: string }[]>([])
  const [allRtoPartners, setAllRtoPartners] = useState<{ id: string; companyName: string; tradingName: string | null }[]>([])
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

  const handleDeliveryModesChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selected = Array.from(e.target.selectedOptions).map((o) => o.value)
    setDeliveryModes(selected as DeliveryMode[])
  }

  /* ---------- Section 4: price entry management ---------- */

  function addPriceEntry() {
    setPriceEntries((prev) => [
      ...prev,
      {
        id: String(Date.now() + Math.random()),
        providerType: "RTO" as const,
        providerId: "",
        providerName: "",
        basePrice: 0,
        standardPrice: 0,
        b2bAgentPrice: null,
        rtoPartnerPrice: null,
        compliance: null,
        currency: "AUD",
        effectiveFrom: new Date().toISOString(),
        effectiveTo: null,
        status: "active",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ])
  }

  function removePriceEntry(index: number) {
    setPriceEntries((prev) => prev.filter((_, i) => i !== index))
  }

  function updatePriceEntry(index: number, field: keyof QualificationPriceEntry, value: unknown) {
    setPriceEntries((prev) => {
      const next = [...prev]
      next[index] = { ...next[index], [field]: value }
      return next
    })
  }

  /* Group price entries by provider for tab display */
  const providerGroups = useMemo(() => {
    const groups = new Map<string, { providerType: string; providerId: string; providerName: string; entries: QualificationPriceEntry[] }>()
    priceEntries.forEach((entry) => {
      if (!entry.providerId) return
      const key = `${entry.providerType}-${entry.providerId}`
      const existing = groups.get(key)
      if (existing) {
        existing.entries.push(entry)
      } else {
        const providerType = entry.providerType === "RTO" ? "RTO" : "RTO Partner"
        const providerName = entry.providerType === "RTO"
          ? `${safeString(entry.providerName?.split("(")[0], "RTO")} (${safeString(entry.providerId?.substring(0, 6), "—")})`
          : `${safeString(entry.providerName?.split("(")[0], "RTO Partner")} (${safeString(entry.providerId?.substring(0, 6), "—")})`
        groups.set(key, { providerType, providerId: entry.providerId, providerName, entries: [entry] })
      }
    })
    return groups
  }, [priceEntries])

  useEffect(() => {
    void (async () => {
      const [q, r, p] = await Promise.all([
        listQualifications(),
        listRtos(),
        listRtoPartners(),
      ])
      setRows(q)
      setAllRtos(r.map((r) => ({ id: r.id, tradingName: r.tradingName, legalName: r.legalName, rtoCode: r.rtoCode })))
      setAllRtoPartners(p.map((p) => ({ id: p.id, companyName: p.companyName, tradingName: p.tradingName })))
    })()
  }, [])

  useEffect(() => {
    void (async () => {
      if (!viewing) {
        setViewScopes(null)
        setViewKits(null)
        return
      }
      const [scopes, kits] = await Promise.all([
        listScopesForQualification(viewing.id),
        listEnrolmentKits({ qualificationId: viewing.id }),
      ])
      setViewScopes(scopes)
      setViewKits(kits)
    })()
  }, [viewing])

  const visible = useMemo(() => {
    const list = rows ?? []
    const q = search.trim().toLowerCase()
    return list
      .filter((qual) => {
        // Master Courses tab lists non-bundle qualifications only; bundles live
        // under the Dual-Course Bundles tab.
        if (qual.isBundle) return false
        if (q) {
          const haystack = [
            qual.code,
            qual.title,
            qual.trainingPackage,
            qual.industry,
            qual.notes ?? "",
            qual.compliance ?? qual.complaint ?? qualificationCompliance(qual) ?? "",
            qual.entryRequirement ?? "",
          ]
            .join(" ")
            .toLowerCase()
          if (!haystack.includes(q)) return false
        }
        if (statusFilter && qual.status !== statusFilter) return false
        return true
      })
      .sort((a, b) => {
        if (!sort) return 0
        const get = (r: Qualification) => {
          switch (sort.key) {
            case "code": return r.code
            case "title": return r.title
            case "trainingPackage": return r.trainingPackage
            case "industry": return r.industry
            case "compliance": return qualificationCompliance(r) ?? ""
            case "notes": return r.notes ?? ""
            case "entryRequirement": return r.entryRequirement ?? ""
            case "deliveryModes": return (r.deliveryModes ?? []).join(", ")
            case "status": return r.status
            default: return ""
          }
        }
        const av = get(a)
        const bv = get(b)
        const cmp = String(av).localeCompare(String(bv))
        return sort.dir === "asc" ? cmp : -cmp
      })
  }, [rows, search, statusFilter, sort])

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!code.trim() || !title.trim() || !pkg.trim()) {
      setError("Code, title, and training package are required.")
      return
    }
    setSaving(true)
    try {
      const created = await createQualification({
        code: code.trim().toUpperCase(),
        title: title.trim(),
        trainingPackage: pkg.trim(),
        industry: "",
        status,
        isBundle,
        bundledCourseCodes: bundledCodes,
        deliveryModes,
        notes: notes.trim() || null,
        entryRequirement: entryRequirement.trim() || null,
        licensingRefs: [],
        compliance: priceEntries.find((e) => e.compliance)?.compliance ?? null,
        priceEntries,
      })
      setRows((prev) => (prev ? [created, ...prev] : [created]))
      setCreating(false)
      setCode("")
      setTitle("")
      setPkg("")
      setStatus("current")
      setIsBundle(false)
      setBundledCodes([])
      setDeliveryModes([])
      setNotes("")
      setEntryRequirement("")
      setPriceEntries([])
      addToast({ title: "Qualification created", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to create qualification. The code may already exist.")
      addToast({ title: "Create failed", description: err?.message ?? "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  async function onUpdate(e: FormEvent, q: Qualification) {
    e.preventDefault()
    setError(null)
    if (!code.trim() || !title.trim() || !pkg.trim()) {
      setError("Code, title, and training package are required.")
      return
    }
    setSaving(true)
    try {
      const updated = await updateQualification(q.id, {
        code: code.trim().toUpperCase(),
        title: title.trim(),
        trainingPackage: pkg.trim(),
        industry: "",
        status,
        isBundle,
        bundledCourseCodes: bundledCodes,
        deliveryModes,
        notes: notes.trim() || null,
        entryRequirement: entryRequirement.trim() || null,
        trainingPackageTags: [],
        compliance: priceEntries.find((e) => e.compliance)?.compliance ?? null,
        priceEntries,
      })
      setRows((prev) =>
        prev?.map((r) => (r.id === updated.id ? updated : r)) ?? null,
      )
      setEditing(null)
      addToast({ title: "Qualification updated", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to update qualification. The code may already exist.")
      addToast({ title: "Update failed", description: err?.message ?? "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  async function toggleStatus(q: Qualification): Promise<Qualification | null> {
    setError(null)
    setSaving(true)
    try {
      const updated = await updateQualification(q.id, {
        status: q.status === "current" ? "superseded" : "current",
      })
      setRows((prev) =>
        prev?.map((r) => (r.id === updated.id ? updated : r)) ?? null,
      )
      if (viewing?.id === q.id) setViewing(updated)
      return updated
    } catch (err: any) {
      setError(err?.message ?? "Failed to update qualification status.")
      return null
    } finally {
      setSaving(false)
    }
  }

  // Supersede is confirmed first (the qualification stops being current for
  // new assignments); Activate stays immediate (re-activation).
  function onStatusToggle(q: Qualification) {
    if (q.status === "current") {
      setSupersedeTarget(q)
      return
    }
    void toggleStatus(q)
  }

  async function confirmSupersede() {
    const q = supersedeTarget
    setSupersedeTarget(null)
    if (!q) return
    const updated = await toggleStatus(q)
    if (updated) addToast({ title: "Qualification superseded", variant: "success" })
  }

  function deleteQual(q: Qualification) {
    setDeleteQualTarget(q)
  }

  async function confirmDeleteQual() {
    const q = deleteQualTarget
    if (!q) return
    setSaving(true)
    try {
      await deleteQualification(q.id)
      setRows((prev) => prev?.filter((r) => r.id !== q.id) ?? null)
      if (viewing?.id === q.id) setViewing(null)
      setDeleteQualTarget(null)
      addToast({ title: "Qualification deleted", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to delete qualification.")
      addToast({ title: "Delete failed", description: err?.message ?? "Unknown error", variant: "destructive" })
      throw err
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

  const canManageQualifications = () => {
    const rn = user?.roleNames ?? []
    const role = user?.role
    const perms = user?.permissions ?? []
    return rn.includes("SUPER_ADMIN") || role === "SUPER_ADMIN" || perms.includes("qualifications.manage") || rn.includes("ADMIN") || role === "ADMIN"
  }

  async function onCreateScope() {
    setError(null)
    if (!scopeForm.issuingRtoId || !scopeForm.deliveryMode || scopeForm.trueRtoCost.trim() === "") {
      setError("RTO, delivery mode, and true RTO cost are required.")
      return
    }
    if (!viewing) return
    setSaving(true)
    try {
      const created = await createScope({
        qualificationId: viewing.id,
        intermediaryPartnerId: scopeForm.intermediaryPartnerId || null,
        issuingRtoId: scopeForm.issuingRtoId,
        deliveryMode: scopeForm.deliveryMode,
        trueRtoCost: Number(scopeForm.trueRtoCost),
        approvedInternalCost: scopeForm.approvedInternalCost.trim() !== "" ? Number(scopeForm.approvedInternalCost) : null,
        currency: "AUD",
        effectiveFrom: new Date().toISOString(),
        effectiveTo: null,
        status: "active",
      })
      const scopes = await listScopesForQualification(viewing.id)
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
      addToast({ title: "Create failed", description: err?.message ?? "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  async function onUpdateScope(s: RtoQualificationScope) {
    setError(null)
    setSaving(true)
    try {
      const updated = await updateScope(s.id, {
        issuingRtoId: scopeForm.issuingRtoId || s.issuingRtoId,
        intermediaryPartnerId: scopeForm.intermediaryPartnerId || null,
        deliveryMode: scopeForm.deliveryMode,
        trueRtoCost: scopeForm.trueRtoCost !== "" ? Number(scopeForm.trueRtoCost) : s.trueRtoCost,
        approvedInternalCost: scopeForm.approvedInternalCost !== "" ? Number(scopeForm.approvedInternalCost) : s.approvedInternalCost,
        status: scopeForm.status,
      })
      if (viewing) {
        const scopes = await listScopesForQualification(viewing.id)
        setViewScopes(scopes)
      }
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
      addToast({ title: "Update failed", description: err?.message ?? "Unknown error", variant: "destructive" })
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
        const scopes = await listScopesForQualification(viewing.id)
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
      deliveryMode: s.deliveryMode ?? "RPL",
      trueRtoCost: s.trueRtoCost != null ? String(s.trueRtoCost) : "",
      approvedInternalCost: s.approvedInternalCost != null ? String(s.approvedInternalCost) : "",
      status: s.status,
    })
    setEditingScopeId(s.id)
  }

  if (!rows) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading qualifications" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Qualifications
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Catalogue and licensing references · {visible.length} qualifications
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success">Live data</Badge>
          {canManageQualifications() && (
            <Button onClick={() => { resetCreateForm(); setCreating(true) }}>
              Add qualification
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="relative w-full md:w-64">
          <input
            type="search"
            placeholder="Search code, title, package, industry, notes, entry requirement"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={inputCls}
          />
        </div>
        <div className="relative w-full md:w-64">
          <SearchableSelect
            value={statusFilter}
            options={[
              { id: "", label: "All statuses" },
              { id: "current", label: "Current" },
              { id: "superseded", label: "Superseded" },
            ]}
            onChange={(v) => {
              const next = v === null || v === undefined ? "" : (Array.isArray(v) ? (v[0] ?? "") : String(v))
              setStatusFilter(next as QualificationStatus | "")
            }}
            placeholder="All statuses…"
          />
        </div>
      </div>

      <DataTable<Qualification>
        rows={visible}
        emptyMessage="No qualifications match the current filters."
        rowLabel={qualificationLabel}
        sortConfig={sort}
        onSortChange={(key) => {
          if (sort?.key === key) {
            setSort({ key, dir: sort.dir === "asc" ? "desc" : "asc" })
          } else {
            setSort({ key, dir: "asc" })
          }
        }}
        columns={[
          { key: "code", label: "Course Code", sortable: true, minWidth: "130px", sticky: "left" },
          { key: "title", label: "Title", sortable: true, minWidth: "180px" },
          {
            key: "trainingPackage",
            label: "Training Package",
            sortable: true,
            minWidth: "150px",
            hideBelow: "lg",
          },
          {
            key: "deliveryModes",
            label: "Mode of Delivery",
            sortable: true,
            minWidth: "140px",
            hideBelow: "lg",
            render: (q) => (
              <span className="text-muted-foreground text-sm">
                {(q.deliveryModes ?? []).map((m) => m.charAt(0) + m.slice(1).toLowerCase()).join(", ") || "—"}
              </span>
            ),
          },
          {
            key: "compliance",
            label: "Compliance",
            sortable: true,
            minWidth: "110px",
            render: (q) => <span className="text-muted-foreground text-sm">{qualificationCompliance(q) ?? "—"}</span>,
          },
          {
            key: "notes",
            label: "Notes",
            sortable: true,
            minWidth: "200px",
            render: (q) => <span className="text-muted-foreground text-sm">{q.notes ?? "—"}</span>,
          },
          {
            key: "entryRequirement",
            label: "Entry Requirement",
            sortable: true,
            minWidth: "200px",
            render: (q) => <span className="text-muted-foreground text-sm">{q.entryRequirement ?? "—"}</span>,
          },
          { key: "isBundle", label: "Bundle", sortable: true, minWidth: "70px" },
          {
            key: "status",
            label: "Status",
            sortable: true,
            minWidth: "90px",
            render: (q) => (
              <Badge variant={STATUS_VARIANT[q.status]}>
                {q.status === "current" ? "Current" : "Superseded"}
              </Badge>
            ),
          },
          {
            key: "licensing",
            label: "Licensing refs",
            minWidth: "100px",
            hideBelow: "lg",
            render: (q) => (
              <Badge variant="secondary">{q.licensingRefs?.length ?? 0}</Badge>
            ),
          },
          {
            key: "actions",
            label: "Actions",
            minWidth: "150px",
            render: (q) => (
              <div className="flex items-center gap-2">
                {canManageQualifications() && (
                  <>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setCode(q.code)
                        setTitle(q.title)
                        setPkg(q.trainingPackage)
                        setStatus(q.status)
                        setIsBundle(q.isBundle ?? false)
                        setBundledCodes(q.bundledCourseCodes ?? [])
                        setDeliveryModes(q.deliveryModes ?? [])
                        setNotes(q.notes ?? "")
                        setEntryRequirement(q.entryRequirement ?? "")
                        setPriceEntries(q.priceEntries ?? [])
                        setEditing(q)
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onStatusToggle(q)}
                    >
                      {q.status === "current" ? "Supersede" : "Activate"}
                    </Button>
                  </>
                )}
                <Button
                  variant="outline"
                  onClick={() => setViewing(q)}
                >
                  View
                </Button>
                {canManageQualifications() && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => deleteQual(q)}
                  >
                    Delete
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />

      <Dialog
        open={creating}
        onClose={() => {
          resetCreateForm()
          setCreating(false)
        }}
        title="Add Qualification"
        description="Add a qualification to the catalogue, including its pricing."
      >
        <form onSubmit={onCreate} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="q-code" className="text-sm font-medium">Course Code</label>
              <input
                id="q-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Enter course code"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="q-status" className="text-sm font-medium">Status</label>
              <select
                id="q-status"
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as QualificationStatus)
                }
                className={inputCls}
              >
                <option value="current">Current</option>
                <option value="superseded">Superseded</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="q-title" className="text-sm font-medium">Title</label>
            <input
              id="q-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Enter qualification name"
              className={inputCls}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="q-pkg" className="text-sm font-medium">
                Training Package
              </label>
              <input
                id="q-pkg"
                value={pkg}
                onChange={(e) => setPkg(e.target.value)}
                placeholder="Enter training package name"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="q-notes" className="text-sm font-medium">Notes</label>
              <textarea
                id="q-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Enter notes (optional)"
                rows={2}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="q-entryRequirement" className="text-sm font-medium">
                Entry Requirement
              </label>
              <textarea
                id="q-entryRequirement"
                value={entryRequirement}
                onChange={(e) => setEntryRequirement(e.target.value)}
                placeholder="Enter entry requirements"
                rows={2}
                className={inputCls}
              />
            </div>
          </div>
<div className="space-y-1.5">
              <label htmlFor="q-priceEntries" className="text-sm font-medium">
                Price Entries
              </label>
              <p className="text-xs text-muted-foreground mb-2">
                Each entry belongs to one provider (RTO or RTO Partner) and holds
                four prices: Base, Standard, B2B Agent, RTO Partner.
              </p>
              <div className="border rounded-lg p-3 space-y-3">
              {priceEntries.map((entry, idx) => (
                <div key={entry.id} className="border p-3 rounded bg-muted/40 space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Entry {idx + 1}
                    </span>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => removePriceEntry(idx)}
                    >
                      Remove
                    </Button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium">Provider Type</label>
                      <select
                        value={entry.providerType}
                        onChange={(e) =>
                          updatePriceEntry(idx, "providerType", e.target.value as "RTO" | "RTO_PARTNER")
                        }
                        className={inputCls}
                      >
                        <option value="RTO">RTO</option>
                        <option value="RTO_PARTNER">RTO Partner</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium">Provider</label>
                      <SearchableSelect
                        value={entry.providerId}
                        options={
                          entry.providerType === "RTO"
                            ? allRtos.map((r) => ({
                                id: r.id,
                                label: `${safeString(r.tradingName, "—")} (${safeString(r.rtoCode, "—")})`,
                              }))
                            : allRtoPartners.map((p) => ({
                                id: p.id,
                                label: `${p.companyName} (${p.tradingName ?? "—"})`,
                              }))
                        }
                        onChange={(v) => {
                          const pid = Array.isArray(v) ? (v[0] ?? "") : (v ?? "")
                          updatePriceEntry(idx, "providerId", pid)
                          if (entry.providerType === "RTO") {
                            const r = allRtos.find((x) => x.id === pid)
                            if (r) updatePriceEntry(idx, "providerName", `${safeString(r.tradingName, "—")} (${safeString(r.rtoCode, "—")})`)
                          } else {
                            const p = allRtoPartners.find((x) => x.id === pid)
                            if (p) updatePriceEntry(idx, "providerName", `${p.companyName} (${p.tradingName ?? "—"})`)
                          }
                        }}
                        placeholder="Select provider…"
                        emptyMessage="No providers match your search"
                      />
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-4">
                    <div className="space-y-1">
                      <label className="text-xs font-medium">Base Price</label>
                      <input
                        type="number"
                        value={entry.basePrice}
                        onChange={(e) =>
                          updatePriceEntry(idx, "basePrice", Number(e.target.value) || 0)
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium">Standard Price</label>
                      <input
                        type="number"
                        value={entry.standardPrice}
                        onChange={(e) =>
                          updatePriceEntry(idx, "standardPrice", Number(e.target.value) || 0)
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium">B2B Agent Price</label>
                      <input
                        type="number"
                        value={entry.b2bAgentPrice ?? ""}
                        onChange={(e) =>
                          updatePriceEntry(
                            idx,
                            "b2bAgentPrice",
                            e.target.value === "" ? null : Number(e.target.value),
                          )
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium">RTO Partner Prices</label>
                      <input
                        type="number"
                        value={entry.rtoPartnerPrice ?? ""}
                        onChange={(e) =>
                          updatePriceEntry(
                            idx,
                            "rtoPartnerPrice",
                            e.target.value === "" ? null : Number(e.target.value),
                          )
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-xs font-medium">Compliance</label>
                      <select
                        value={entry.compliance ?? ""}
                        onChange={(e) =>
                          updatePriceEntry(
                            idx,
                            "compliance",
                            e.target.value === "" ? null : e.target.value,
                          )
                        }
                        className={inputCls}
                      >
                        <option value="">Select...</option>
                        {COMPLAINT_OPTIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ))}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={addPriceEntry}
                className="w-auto"
              >
                + Add Price Entry
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="q-isBundle" className="text-sm font-medium">
              Dual Qualification (Bundle)
            </Label>
            <select
              id="q-isBundle"
              value={isBundle ? "true" : "false"}
              onChange={(e) => setIsBundle(e.target.value === "true")}
              className={inputCls}
            >
              <option value="false">No</option>
              <option value="true">Yes (e.g. dual qualification)</option>
            </select>
          </div>
          <div className="space-y-1.5 pt-4">
            <label htmlFor="q-deliveryModes" className="text-sm font-medium">
              Mode of Delivery
            </label>
            <SearchableSelect
              multiple
              value={deliveryModes}
              options={[
                { id: "RPL", label: "RPL" },
                { id: "ONLINE", label: "Online" },
                { id: "CLASSROOM", label: "Classroom" },
                { id: "BLENDED", label: "Blended" },
              ]}
              onChange={(v) => setDeliveryModes(Array.isArray(v) ? v as DeliveryMode[] : [v as DeliveryMode])}
              placeholder="Select delivery mode"
              className={inputCls}
            />
          </div>
          {isBundle && (
            <div className="space-y-1.5">
              <label htmlFor="q-bundled" className="text-sm font-medium">
                Bundled course codes
              </label>
              <SearchableSelect
                multiple
                value={bundledCodes}
                options={(rows ?? [])
                  .filter((q) => q.code !== code.trim().toUpperCase())
                  .map((q) => ({
                    id: q.code,
                    label: `${q.code} — ${q.title}`,
                  }))}
                onChange={(v) => setBundledCodes(Array.isArray(v) ? v : [v])}
                placeholder="Select bundled course codes"
              />
              <p className="text-xs text-muted-foreground">
                Select the component qualification codes that make up this
                bundle.
              </p>
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">{error}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => { resetCreateForm(); setCreating(false) }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Adding..." : "Add Qualification"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={editing !== null}
        onClose={() => {
          setEditing(null)
          setBundledCodes([])
        }}
        title="Edit qualification"
        description={editing ? `Code: ${editing.code}` : undefined}
      >
        <form onSubmit={(e) => onUpdate(e, editing!)} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="eq-code" className="text-sm font-medium">Course Code</label>
              <input
                id="eq-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="AUR32120"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="eq-status" className="text-sm font-medium">Status</label>
              <select
                id="eq-status"
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as QualificationStatus)
                }
                className={inputCls}
              >
                <option value="current">Current</option>
                <option value="superseded">Superseded</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="eq-title" className="text-sm font-medium">Title</label>
            <input
              id="eq-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Enter qualification name"
              className={inputCls}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="eq-pkg" className="text-sm font-medium">
                Training Package
              </label>
              <input
                id="eq-pkg"
                value={pkg}
                onChange={(e) => setPkg(e.target.value)}
                placeholder="Enter training package name"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="eq-notes" className="text-sm font-medium">Notes</label>
              <textarea
                id="eq-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Enter notes (optional)"
                rows={2}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="eq-entryRequirement" className="text-sm font-medium">
                Entry Requirement
              </label>
              <textarea
                id="eq-entryRequirement"
                value={entryRequirement}
                onChange={(e) => setEntryRequirement(e.target.value)}
                placeholder="Enter entry requirements"
                rows={2}
                className={inputCls}
              />
            </div>
          </div>
          <div className="space-y-1.5">
<label htmlFor="eq-priceEntries" className="text-sm font-medium">
                Price Entries
              </label>
            <p className="text-xs text-muted-foreground mb-2">
              Each entry belongs to one provider (RTO or RTO Partner) and holds
              four prices: Base, Standard, B2B Agent, RTO Partner.
            </p>
            <div className="border rounded-lg p-3 space-y-3">
              {priceEntries.map((entry, idx) => (
                <div key={entry.id} className="border p-3 rounded bg-muted/40 space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Entry {idx + 1}
                    </span>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => removePriceEntry(idx)}
                    >
                      Remove
                    </Button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium">Provider Type</label>
                      <select
                        value={entry.providerType}
                        onChange={(e) =>
                          updatePriceEntry(idx, "providerType", e.target.value as "RTO" | "RTO_PARTNER")
                        }
                        className={inputCls}
                      >
                        <option value="RTO">RTO</option>
                        <option value="RTO_PARTNER">RTO Partner</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium">Provider</label>
                      <SearchableSelect
                        value={entry.providerId}
                        options={
                          entry.providerType === "RTO"
                            ? allRtos.map((r) => ({
                                id: r.id,
                                label: `${safeString(r.tradingName, "—")} (${safeString(r.rtoCode, "—")})`,
                              }))
                            : allRtoPartners.map((p) => ({
                                id: p.id,
                                label: `${p.companyName} (${p.tradingName ?? "—"})`,
                              }))
                        }
                        onChange={(v) => {
                          const pid = Array.isArray(v) ? (v[0] ?? "") : (v ?? "")
                          updatePriceEntry(idx, "providerId", pid)
                          if (entry.providerType === "RTO") {
                            const r = allRtos.find((x) => x.id === pid)
                            if (r) updatePriceEntry(idx, "providerName", `${safeString(r.tradingName, "—")} (${safeString(r.rtoCode, "—")})`)
                          } else {
                            const p = allRtoPartners.find((x) => x.id === pid)
                            if (p) updatePriceEntry(idx, "providerName", `${p.companyName} (${p.tradingName ?? "—"})`)
                          }
                        }}
                        placeholder="Select provider…"
                        emptyMessage="No providers match your search"
                      />
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-4">
                    <div className="space-y-1">
                      <label className="text-xs font-medium">Base Price</label>
                      <input
                        type="number"
                        value={entry.basePrice}
                        onChange={(e) =>
                          updatePriceEntry(idx, "basePrice", Number(e.target.value) || 0)
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium">Standard Price</label>
                      <input
                        type="number"
                        value={entry.standardPrice}
                        onChange={(e) =>
                          updatePriceEntry(idx, "standardPrice", Number(e.target.value) || 0)
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium">B2B Agent Price</label>
                      <input
                        type="number"
                        value={entry.b2bAgentPrice ?? ""}
                        onChange={(e) =>
                          updatePriceEntry(
                            idx,
                            "b2bAgentPrice",
                            e.target.value === "" ? null : Number(e.target.value),
                          )
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium">RTO Partner Prices</label>
                      <input
                        type="number"
                        value={entry.rtoPartnerPrice ?? ""}
                        onChange={(e) =>
                          updatePriceEntry(
                            idx,
                            "rtoPartnerPrice",
                            e.target.value === "" ? null : Number(e.target.value),
                          )
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-xs font-medium">Compliance</label>
                      <select
                        value={entry.compliance ?? ""}
                        onChange={(e) =>
                          updatePriceEntry(
                            idx,
                            "compliance",
                            e.target.value === "" ? null : e.target.value,
                          )
                        }
                        className={inputCls}
                      >
                        <option value="">Select...</option>
                        {COMPLAINT_OPTIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ))}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={addPriceEntry}
                className="w-auto"
              >
                + Add Price Entry
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="eq-isBundle" className="text-sm font-medium">
              Dual Qualification (Bundle)
            </Label>
            <select
              id="eq-isBundle"
              value={isBundle ? "true" : "false"}
              onChange={(e) => setIsBundle(e.target.value === "true")}
              className={inputCls}
            >
              <option value="false">No</option>
              <option value="true">Yes (e.g. dual qualification)</option>
            </select>
          </div>
          <div className="space-y-1.5 pt-4">
            <label htmlFor="eq-deliveryModes" className="text-sm font-medium">
              Mode of Delivery
            </label>
            <SearchableSelect
              multiple
              value={deliveryModes}
              options={[
                { id: "RPL", label: "RPL" },
                { id: "ONLINE", label: "Online" },
                { id: "CLASSROOM", label: "Classroom" },
                { id: "BLENDED", label: "Blended" },
              ]}
              onChange={(v) => setDeliveryModes(Array.isArray(v) ? v as DeliveryMode[] : [v as DeliveryMode])}
              placeholder="Select delivery mode"
              className={inputCls}
            />
          </div>
          {isBundle && editing && (
            <div className="space-y-1.5">
              <label htmlFor="eq-bundled" className="text-sm font-medium">
                Bundled course codes
              </label>
              <SearchableSelect
                multiple
                value={bundledCodes}
                options={(rows ?? [])
                  .filter((q) => q.code !== editing.code)
                  .map((q) => ({
                    id: q.code,
                    label: `${q.code} — ${q.title}`,
                  }))}
                onChange={(v) => setBundledCodes(Array.isArray(v) ? v : [v])}
                placeholder="Select bundled course codes"
              />
            </div>
          )}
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
              {saving ? "Saving..." : "Save Qualification"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={viewing !== null}
        onClose={() => setViewing(null)}
        title={viewing ? qualificationLabel(viewing) : "Qualification"}
        description={viewing ? viewing.trainingPackage : undefined}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {viewing?.isBundle && (
              <Badge variant="success">Bundle (Dual Qualification)</Badge>
            )}
            {(viewing?.deliveryModes ?? []).map((m) => (
              <Badge key={m} variant="secondary">{m.charAt(0) + m.slice(1).toLowerCase()}</Badge>
            ))}
            {qualificationCompliance(viewing) ? (
              <Badge key="compliance" variant="outline">
                Compliance: {qualificationCompliance(viewing)}
              </Badge>
            ) : null}
          </div>

          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">Notes</p>
            <p className="text-sm">{viewing?.notes ?? "—"}</p>
          </div>
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">Entry Requirement</p>
            <p className="text-sm">{viewing?.entryRequirement ?? "—"}</p>
          </div>

          <h3 className="pb-2 text-sm font-medium">Licensing & skills assessment</h3>
          {!viewing || (viewing.licensingRefs?.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">
              No licensing references recorded for this qualification.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {viewing.licensingRefs?.map((ref, i) => (
                <li key={i} className="rounded-lg border p-3 text-sm">
                  <p className="font-medium">{ref.authority ?? "—"}</p>
                  <p className="text-muted-foreground">Industry: {ref.industry ?? "—"}</p>
                  <p className="text-muted-foreground">Prerequisites: {ref.prerequisites ?? "—"}</p>
                  <p className="text-muted-foreground">Outcome: {ref.outcome ?? "—"}</p>
                </li>
              ))}
            </ul>
          )}

          {/* Section 4: Price entries maintained inside this qualification */}
          <h3 className="pb-2 text-sm font-medium">Price Entries</h3>
          {(!viewing || (viewing.priceEntries?.length ?? 0) === 0) ? (
            <p className="text-sm text-muted-foreground">
              No price entries recorded for this qualification yet. Add entries
              in the Add / Edit qualification form.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted/50">
                  <tr>
                    <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Provider
                    </th>
                    <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Provider Type
                    </th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Base Price
                    </th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Standard Price
                    </th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      B2B Agent Price
                    </th>
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      RTO Partner Prices
                    </th>
                    <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {viewing.priceEntries?.map((e) => (
                    <tr key={e.id} className="border-t">
                      <td className="px-3 py-2">{e.providerName}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {e.providerType === "RTO" ? "RTO" : "RTO Partner"}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-muted-foreground">
                        AUD {(e.basePrice ?? 0).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-muted-foreground">
                        AUD {(e.standardPrice ?? 0).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-muted-foreground">
                        {e.b2bAgentPrice != null ? `AUD ${e.b2bAgentPrice.toLocaleString()}` : "—"}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-muted-foreground">
                        {e.rtoPartnerPrice != null ? `AUD ${e.rtoPartnerPrice.toLocaleString()}` : "—"}
                      </td>
                      <td className="px-3 py-2">
                        <Badge
                          variant={e.status === "active" ? "success" : "secondary"}
                        >
                          {e.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Section 7: Connected Access — per-provider tabs */}
          <h3 className="pb-2 text-sm font-medium mt-4">
            Connected Access — Price List by Provider
          </h3>
          <p className="text-xs text-muted-foreground mb-3">
            View this qualification's pricing from each provider's perspective.
            Select a provider tab to see their price entry.
          </p>
          {!viewing || (viewing.priceEntries?.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">
              No price entries available for connected access.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {viewing.priceEntries?.map((e) => (
                <Button
                  key={e.id}
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setProviderDetail(e)
                  }}
                >
                  {e.providerName}
                </Button>
              ))}
            </div>
          )}

          <h3 className="pb-2 text-sm font-medium">Mapped Providers & Pricing</h3>
          {viewScopes === null ? (
            <p className="text-sm text-muted-foreground">Loading scopes...</p>
          ) : viewScopes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No mapped RTOs or RTO Partners for this qualification yet. Create scopes below.
            </p>
          ) : null}

          {canManageScopes() && viewScopes !== null && (
            <div className="space-y-3 mb-4">
              <h3 className="pb-2 text-sm font-medium">Add / Edit Scope</h3>
              <form onSubmit={(e) => { e.preventDefault(); if (editingScopeId) onUpdateScope(viewScopes.find((s) => s.id === editingScopeId)!); else onCreateScope() }} className="grid gap-2 sm:grid-cols-4 items-end">
                <div>
                  <Label className="text-xs font-medium">RTO</Label>
                  <SearchableSelect
                    value={scopeForm.issuingRtoId ?? ""}
                    options={allRtos.map((r) => ({
                      id: r.id,
                      label: `${safeString(r.tradingName ?? r.legalName, "—")} (${safeString(r.rtoCode, "—")})`,
                    }))}
                    onChange={(v) =>
                      setScopeForm((p) => ({
                        ...p,
                        issuingRtoId: Array.isArray(v) ? (v[0] ?? "") : (v ?? ""),
                      }))
                    }
                    placeholder="Select RTO"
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
                    <option value="BLENDED">Blended</option>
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
                  <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">RTO</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">RTO Partner</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Delivery Mode</th>
                  {canViewTrueRtoCost() && (
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">True RTO Cost</th>
                  )}
                  {canViewApprovedInternal() && (
                    <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Approved Cost</th>
                  )}
                  <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Enrolment Kits</th>
                  {canManageScopes() && (
                    <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {viewScopes ? viewScopes.map((s) => {
                  const rto = allRtos.find((r) => r.id === s.issuingRtoId)
                  const kitsForScope = (viewKits ?? []).filter(
                    (k) => k.qualificationId === s.qualificationId && k.issuingRtoId === s.issuingRtoId
                  )
                  return (
                    <tr key={s.id} className="border-t hover:bg-muted/40">
                      <td className="px-3 py-2 font-medium">{rto ? `${safeString(rto.tradingName ?? rto.legalName, "—")} (${safeString(rto.rtoCode, "—")})` : "—"}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {s.intermediaryPartnerId
                          ? (allRtoPartners.find((p) => p.id === s.intermediaryPartnerId)
                              ? safeString(allRtoPartners.find((p) => p.id === s.intermediaryPartnerId)?.companyName, "—")
                              : "—")
                          : "Direct"}
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant="secondary">{s.deliveryMode ?? "—"}</Badge>
                      </td>
                      {canViewTrueRtoCost() && (
                        <td className="px-3 py-2 text-right font-mono">AUD {(s.trueRtoCost ?? 0).toLocaleString()}</td>
                      )}
                      {canViewApprovedInternal() && (
                        <td className="px-3 py-2 text-right font-mono">
                          {s.approvedInternalCost != null ? `AUD ${s.approvedInternalCost.toLocaleString()}` : "—"}
                        </td>
                      )}
                      <td className="px-3 py-2">
                        <Badge variant={s.status === "active" ? "success" : "secondary"}>{s.status}</Badge>
                      </td>
                      <td className="px-3 py-2">
                        {kitsForScope.length > 0 ? (
                          <span className="text-xs font-medium">{kitsForScope.length} kit{kitsForScope.length > 1 ? "s" : ""}</span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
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
            <p className="text-sm text-muted-foreground mt-2">Loading scopes...</p>
          )}
        </div>
      </Dialog>

      <Dialog
        open={providerDetail !== null}
        onClose={() => setProviderDetail(null)}
        title={providerDetail ? safeString(providerDetail.providerName, "Provider pricing") : "Provider pricing"}
        description={
          providerDetail
            ? providerDetail.providerType === "RTO"
              ? "RTO price entry"
              : "RTO Partner price entry"
            : undefined
        }
      >
        {providerDetail && (
          <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Base Price</dt>
              <dd className="font-mono">AUD {(providerDetail.basePrice ?? 0).toLocaleString()}</dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Standard Price</dt>
              <dd className="font-mono">AUD {(providerDetail.standardPrice ?? 0).toLocaleString()}</dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">B2B Agent Price</dt>
              <dd className="font-mono">
                {providerDetail.b2bAgentPrice != null
                  ? `AUD ${providerDetail.b2bAgentPrice.toLocaleString()}`
                  : "—"}
              </dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">RTO Partner Price</dt>
              <dd className="font-mono">
                {providerDetail.rtoPartnerPrice != null
                  ? `AUD ${providerDetail.rtoPartnerPrice.toLocaleString()}`
                  : "—"}
              </dd>
            </div>
          </dl>
        )}
      </Dialog>

      <ConfirmDialog
        open={deleteQualTarget !== null}
        onClose={() => {
          if (saving) return
          setDeleteQualTarget(null)
        }}
        onConfirm={confirmDeleteQual}
        title="Delete qualification"
        description={
          deleteQualTarget
            ? `Delete qualification "${safeString(deleteQualTarget.code, "—")}"? This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete qualification"
        variant="destructive"
        loading={saving}
      />

      <ConfirmDialog
        open={supersedeTarget !== null}
        onClose={() => {
          if (saving) return
          setSupersedeTarget(null)
        }}
        onConfirm={confirmSupersede}
        title="Supersede qualification"
        description={
          supersedeTarget
            ? `Mark qualification "${safeString(supersedeTarget.code, "—")}" as superseded? It will no longer be current for new assignments. Existing records are unaffected.`
            : undefined
        }
        confirmLabel="Supersede"
        variant="default"
        loading={saving}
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
