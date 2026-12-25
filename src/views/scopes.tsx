"use client"
import { useEffect, useMemo, useState, type FormEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { formatDate } from "@/lib/format"
import { formatMoney } from "@/lib/money-format"
import {
  createScope,
  deleteScope,
  listRtoPartners,
  listQualifications,
  listRtos,
  listScopes,
  qualificationLabel,
  rtoLabel,
  rtoPartnerLabel,
  updateScope,
} from "@/lib/store"
import type {
  DeliveryMode,
  Qualification,
  Rto,
  RtoPartner,
  RtoQualificationScope,
} from "@/lib/types"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

const DELIVERY_MODES: DeliveryMode[] = ["RPL", "ONLINE", "CLASSROOM"]

const selectOne = (v: string | string[] | null | undefined) =>
  Array.isArray(v) ? (v[0] ?? "") : (v ?? "")

export function ScopesPage() {
  const [rows, setRows] = useState<RtoQualificationScope[] | null>(null)
  const [quals, setQuals] = useState<Qualification[]>([])
  const [rtos, setRtos] = useState<Rto[]>([])
  const [partners, setPartners] = useState<RtoPartner[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<RtoQualificationScope | null>(null)
  const [search, setSearch] = useState("")
  const [modeFilter, setModeFilter] = useState<DeliveryMode | "">("")
  const [statusFilter, setStatusFilter] = useState<"active" | "inactive" | "">("")

  const [qualId, setQualId] = useState("")
  const [partnerId, setPartnerId] = useState("")
  const [rtoId, setRtoId] = useState("")
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("RPL")
  const [trueRtoCost, setTrueRtoCost] = useState("")
  const [effectiveFrom, setEffectiveFrom] = useState("")
  const [effectiveTo, setEffectiveTo] = useState("")
  const [editStatus, setEditStatus] = useState<"active" | "inactive">("active")

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleteScopeTarget, setDeleteScopeTarget] = useState<RtoQualificationScope | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    void (async () => {
      try {
        const [s, q, r, p] = await Promise.all([
          listScopes(),
          listQualifications(),
          listRtos(),
          listRtoPartners().catch(() => [] as RtoPartner[]),
        ])
        if (cancelled) return
        setRows(s)
        setQuals(q)
        setRtos(r)
        setPartners(p)
      } catch (err) {
        if (cancelled) return
        setRows([])
        setLoadError(err instanceof Error ? err.message : "Scopes could not be loaded.")
      }
    })()
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const qualById = useMemo(() => new Map(quals.map((q) => [q.id, q])), [quals])
  const rtoById = useMemo(() => new Map(rtos.map((r) => [r.id, r])), [rtos])
  const partnerById = useMemo(() => new Map(partners.map((p) => [p.id, p])), [partners])

  const qualDisplay = (id: string) => {
    const q = qualById.get(id)
    return q ? qualificationLabel(q) : "—"
  }
  const rtoDisplay = (id: string) => {
    const r = rtoById.get(id)
    return r ? rtoLabel(r) : "—"
  }
  const partnerDisplay = (id: string | null) => {
    if (!id) return "—"
    const p = partnerById.get(id)
    return p ? rtoPartnerLabel(p) : "—"
  }

  const visible = useMemo(() => {
    const list = rows ?? []
    const q = search.trim().toLowerCase()
    return list.filter((s) => {
      if (q) {
        const hay = `${qualDisplay(s.qualificationId)} ${rtoDisplay(s.issuingRtoId)} ${partnerDisplay(
          s.intermediaryPartnerId,
        )}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (modeFilter && s.deliveryMode !== modeFilter) return false
      if (statusFilter && s.status !== statusFilter) return false
      return true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, search, modeFilter, statusFilter, qualById, rtoById, partnerById])

  function resetForm() {
    setQualId("")
    setPartnerId("")
    setRtoId("")
    setDeliveryMode("RPL")
    setTrueRtoCost("")
    setEffectiveFrom("")
    setEffectiveTo("")
    setEditStatus("active")
    setError(null)
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!qualId || !rtoId || !trueRtoCost.trim()) {
      setError("Qualification, issuing RTO, and True RTO cost are required.")
      return
    }
    const cost = Number(trueRtoCost)
    if (!Number.isFinite(cost) || cost < 0) {
      setError("True RTO cost must be a non-negative number.")
      return
    }
    setSaving(true)
    try {
      const created = await createScope({
        qualificationId: qualId,
        intermediaryPartnerId: partnerId || null,
        issuingRtoId: rtoId,
        deliveryMode,
        trueRtoCost: cost,
        approvedInternalCost: null,
        currency: "AUD",
        effectiveFrom: effectiveFrom || undefined,
        effectiveTo: effectiveTo || null,
        status: "active",
      })
      setRows((prev) => (prev ? [created, ...prev] : [created]))
      setCreating(false)
      resetForm()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create scope.")
    } finally {
      setSaving(false)
    }
  }

  async function onUpdate(e: FormEvent, s: RtoQualificationScope) {
    e.preventDefault()
    setError(null)
    if (!rtoId || !trueRtoCost.trim()) {
      setError("Issuing RTO and True RTO cost are required.")
      return
    }
    const cost = Number(trueRtoCost)
    if (!Number.isFinite(cost) || cost < 0) {
      setError("True RTO cost must be a non-negative number.")
      return
    }
    setSaving(true)
    try {
      const updated = await updateScope(s.id, {
        intermediaryPartnerId: partnerId || null,
        issuingRtoId: rtoId || s.issuingRtoId,
        deliveryMode,
        trueRtoCost: cost,
        effectiveFrom: effectiveFrom || undefined,
        effectiveTo: effectiveTo || null,
        status: editStatus,
      })
      setRows((prev) => prev?.map((r) => (r.id === updated.id ? updated : r)) ?? null)
      setEditing(null)
      resetForm()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update scope.")
    } finally {
      setSaving(false)
    }
  }

  function onDelete(id: string) {
    const scope = rows?.find((r) => r.id === id) ?? null
    if (scope) setDeleteScopeTarget(scope)
  }

  async function confirmDeleteScope() {
    const scope = deleteScopeTarget
    if (!scope) return
    setSaving(true)
    setError(null)
    try {
      await deleteScope(scope.id)
      setRows((prev) => (prev ? prev.filter((r) => r.id !== scope.id) : prev))
      setDeleteScopeTarget(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete scope.")
      throw err
    } finally {
      setSaving(false)
    }
  }

  if (!rows) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading scopes" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Qualification Scopes
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Composite-key pricing: qualification + partner + RTO + delivery mode → True RTO Cost
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success">Live data</Badge>
          <Button
            size="sm"
            onClick={() => {
              resetForm()
              setCreating(true)
            }}
          >
            Add scope
          </Button>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm"
        >
          <span className="text-destructive">{loadError}</span>
          <Button size="sm" variant="outline" onClick={() => setReloadKey((k) => k + 1)}>
            Retry
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="relative w-full md:w-64">
          <input
            type="search"
            aria-label="Search scopes"
            placeholder="Search qualification, RTO or partner…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={inputCls}
          />
        </div>
        <select
          aria-label="Filter by delivery mode"
          value={modeFilter}
          onChange={(e) => setModeFilter(e.target.value as DeliveryMode | "")}
          className={inputCls}
        >
          <option value="">All delivery modes</option>
          {DELIVERY_MODES.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as "active" | "inactive" | "")}
          className={inputCls}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      <DataTable<RtoQualificationScope>
        rows={visible}
        emptyMessage="No scopes match the current filters."
        rowLabel={(s) => `${qualDisplay(s.qualificationId)} · ${rtoDisplay(s.issuingRtoId)}`}
        columns={[
          {
            key: "qualificationId",
            label: "Qualification",
            render: (s) => <span className="font-medium">{qualDisplay(s.qualificationId)}</span>,
          },
          {
            key: "partnerId",
            label: "Partner",
            render: (s) => (
              <span className="text-muted-foreground">
                {partnerDisplay(s.intermediaryPartnerId)}
              </span>
            ),
          },
          {
            key: "rtoId",
            label: "Issuing RTO",
            render: (s) => <span className="font-medium">{rtoDisplay(s.issuingRtoId)}</span>,
          },
          {
            key: "deliveryMode",
            label: "Delivery Mode",
            render: (s) => <Badge variant="secondary">{s.deliveryMode}</Badge>,
          },
          {
            key: "trueRtoCost",
            label: "True RTO Cost",
            render: (s) => (
              <span className="whitespace-nowrap tabular-nums">
                {formatMoney(s.trueRtoCost, s.currency)}
              </span>
            ),
          },
          {
            key: "effective",
            label: "Effective",
            render: (s) => (
              <span className="whitespace-nowrap tabular-nums">
                {s.effectiveFrom ? formatDate(s.effectiveFrom) : "—"} →{" "}
                {s.effectiveTo ? formatDate(s.effectiveTo) : "present"}
              </span>
            ),
          },
          {
            key: "status",
            label: "Status",
            render: (s) => (
              <Badge variant={s.status === "active" ? "success" : "secondary"}>
                {s.status === "active" ? "Active" : "Inactive"}
              </Badge>
            ),
          },
          {
            key: "actions",
            label: "Actions",
            render: (s) => (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setError(null)
                    setQualId(s.qualificationId)
                    setPartnerId(s.intermediaryPartnerId ?? "")
                    setRtoId(s.issuingRtoId)
                    setDeliveryMode(s.deliveryMode)
                    setTrueRtoCost(String(s.trueRtoCost ?? ""))
                    setEffectiveFrom(s.effectiveFrom ? String(s.effectiveFrom).slice(0, 10) : "")
                    setEffectiveTo(s.effectiveTo ? String(s.effectiveTo).slice(0, 10) : "")
                    setEditStatus(s.status)
                    setEditing(s)
                  }}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => void onDelete(s.id)}
                >
                  Delete
                </Button>
              </div>
            ),
          },
        ]}
      />

      <Dialog
        open={creating}
        onClose={() => setCreating(false)}
        title="Add qualification scope"
        description="Set the True RTO Base Cost for a qualification→RTO→partner→delivery-mode combination."
      >
        <form onSubmit={onCreate} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="scope-qual">Qualification</Label>
              <SearchableSelect
                id="scope-qual"
                aria-label="Qualification"
                value={qualId}
                options={quals.map((q) => ({ id: q.id, label: qualificationLabel(q) }))}
                onChange={(v) => setQualId(selectOne(v))}
                placeholder="Select qualification…"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="scope-partner">RTO Partner (optional)</Label>
              <SearchableSelect
                id="scope-partner"
                aria-label="RTO Partner"
                value={partnerId}
                options={partners.map((p) => ({ id: p.id, label: rtoPartnerLabel(p) }))}
                onChange={(v) => setPartnerId(selectOne(v))}
                placeholder="No partner…"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="scope-rto">Issuing RTO</Label>
              <SearchableSelect
                id="scope-rto"
                aria-label="Issuing RTO"
                value={rtoId}
                options={rtos.map((r) => ({ id: r.id, label: rtoLabel(r) }))}
                onChange={(v) => setRtoId(selectOne(v))}
                placeholder="Select RTO…"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="scope-mode">Delivery Mode</Label>
              <select
                id="scope-mode"
                value={deliveryMode}
                onChange={(e) => setDeliveryMode(e.target.value as DeliveryMode)}
                className={inputCls}
              >
                {DELIVERY_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="scope-cost">True RTO Cost (AUD)</Label>
              <input
                id="scope-cost"
                type="number"
                min="0"
                step="0.01"
                value={trueRtoCost}
                onChange={(e) => setTrueRtoCost(e.target.value)}
                placeholder="0.00"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="scope-from">Effective From</Label>
              <input
                id="scope-from"
                type="date"
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="scope-to">Effective To (optional)</Label>
            <input
              id="scope-to"
              type="date"
              value={effectiveTo}
              onChange={(e) => setEffectiveTo(e.target.value)}
              className={inputCls}
            />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreating(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Adding…" : "Add scope"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title="Edit qualification scope"
        description={editing ? `Qualification: ${qualDisplay(editing.qualificationId)}` : undefined}
      >
        <form onSubmit={(e) => onUpdate(e, editing!)} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="eq-qual">Qualification</Label>
              <SearchableSelect
                id="eq-qual"
                aria-label="Qualification"
                value={qualId}
                options={quals.map((q) => ({ id: q.id, label: qualificationLabel(q) }))}
                onChange={(v) => setQualId(selectOne(v))}
                placeholder="Select qualification…"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="eq-partner">RTO Partner (optional)</Label>
              <SearchableSelect
                id="eq-partner"
                aria-label="RTO Partner"
                value={partnerId}
                options={partners.map((p) => ({ id: p.id, label: rtoPartnerLabel(p) }))}
                onChange={(v) => setPartnerId(selectOne(v))}
                placeholder="No partner…"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="eq-rto">Issuing RTO</Label>
              <SearchableSelect
                id="eq-rto"
                aria-label="Issuing RTO"
                value={rtoId}
                options={rtos.map((r) => ({ id: r.id, label: rtoLabel(r) }))}
                onChange={(v) => setRtoId(selectOne(v))}
                placeholder="Select RTO…"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="eq-mode">Delivery Mode</Label>
              <select
                id="eq-mode"
                value={deliveryMode}
                onChange={(e) => setDeliveryMode(e.target.value as DeliveryMode)}
                className={inputCls}
              >
                {DELIVERY_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="eq-cost">True RTO Cost (AUD)</Label>
              <input
                id="eq-cost"
                type="number"
                min="0"
                step="0.01"
                value={trueRtoCost}
                onChange={(e) => setTrueRtoCost(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="eq-from">Effective From</Label>
              <input
                id="eq-from"
                type="date"
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="eq-to">Effective To (optional)</Label>
              <input
                id="eq-to"
                type="date"
                value={effectiveTo}
                onChange={(e) => setEffectiveTo(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="eq-status">Status</Label>
              <select
                id="eq-status"
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as "active" | "inactive")}
                className={inputCls}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save scope"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={deleteScopeTarget !== null}
        onClose={() => {
          if (saving) return
          setDeleteScopeTarget(null)
        }}
        onConfirm={confirmDeleteScope}
        title="Delete scope"
        description="Delete this scope? This cannot be undone."
        confirmLabel="Delete scope"
        variant="destructive"
        loading={saving}
      />
    </div>
  )
}
