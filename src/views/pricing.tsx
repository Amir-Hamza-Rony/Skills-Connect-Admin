"use client"
import { Plus } from "lucide-react"
import { useEffect, useMemo, useState, type FormEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { useToast } from "@/components/toast"
import {
  agentLabel,
  createRoute,
  deleteRoute,
  expireRoute,
  listAgents,
  listQualifications,
  listRoutes,
  listRtos,
  qualificationLabel,
  rtoLabel,
  updateRoute,
} from "@/lib/store"
import type { Agent, Qualification, Rto, SupplierRoute } from "@/lib/types"
import { ApiError } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { formatMoney } from "@/lib/money-format"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

const aud = (n: number | null | undefined) => formatMoney(n, "AUD")

/**
 * Supplier pricing matrix: qualification → certificate-source agent →
 * issuing RTO → wholesale cost. History is immutable — expiring a route
 * preserves it; old orders keep their snapshots (Spec §4G).
 */
export function PricingPage() {
  const { addToast } = useToast()
  // The actor is taken from the access token by the server; no client-side id is sent.
  const [routes, setRoutes] = useState<SupplierRoute[] | null>(null)
  const [quals, setQuals] = useState<Qualification[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [rtos, setRtos] = useState<Rto[]>([])
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<SupplierRoute | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SupplierRoute | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [qualificationId, setQualificationId] = useState("")
  const [sourceAgentId, setSourceAgentId] = useState("")
  const [rtoId, setRtoId] = useState("")
  const [cost, setCost] = useState("")
  const [from, setFrom] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [expiring, setExpiring] = useState<SupplierRoute | null>(null)
  const [expiringBusy, setExpiringBusy] = useState(false)
  const [expireError, setExpireError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    void (async () => {
      try {
        const [r, q, a, t] = await Promise.all([
          listRoutes(),
          listQualifications(),
          listAgents(),
          listRtos(),
        ])
        if (cancelled) return
        setRoutes(r)
        setQuals(q)
        setAgents(a)
        setRtos(t)
      } catch (err: any) {
        if (cancelled) return
        setRoutes([])
        setLoadError(err instanceof ApiError ? err.message : err?.message ?? "Pricing data could not be loaded.")
      }
    })()
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const qualById = useMemo(() => new Map(quals.map((q) => [q.id, q])), [quals])
  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents])
  const rtoById = useMemo(() => new Map(rtos.map((r) => [r.id, r])), [rtos])
  const sources = useMemo(
    () => agents.filter((a) => a.type === "certificate_source" && a.active),
    [agents],
  )

  function resetForm() {
    setQualificationId("")
    setSourceAgentId("")
    setRtoId("")
    setCost("")
    setFrom("")
    setError(null)
  }

  function closeRouteForm() {
    setCreating(false)
    setEditing(null)
    resetForm()
  }

  function startEdit(r: SupplierRoute) {
    setCreating(false)
    setEditing(r)
    setError(null)
    setQualificationId(r.qualificationId)
    setSourceAgentId(r.sourceAgentId)
    setRtoId(r.rtoId)
    setCost(String(r.wholesaleCost))
    setFrom(r.effectiveFrom ? String(r.effectiveFrom).slice(0, 10) : "")
  }

  function readForm() {
    setError(null)
    const amount = Number(cost)
    if (!qualificationId || !sourceAgentId || !rtoId || !from) {
      setError("Qualification, source agent, RTO, and effective date are required.")
      return null
    }
    if (!Number.isFinite(amount) || amount < 0) {
      setError("Wholesale cost must be a non-negative number.")
      return null
    }
    return { qualificationId, sourceAgentId, rtoId, wholesaleCost: amount, effectiveFrom: from }
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    const payload = readForm()
    if (!payload) return
    setSaving(true)
    try {
      const created = await createRoute({
        ...payload,
        currency: "AUD",
        effectiveTo: null,
        status: "active",
      })
      setRoutes((prev) => (prev ? [created, ...prev] : [created]))
      setCreating(false)
      resetForm()
      addToast({ title: "Supplier route created", variant: "success" })
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : err?.message ?? "Supplier route could not be created.")
      addToast({ title: "Create failed", description: err?.message ?? "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  async function onUpdate(e: FormEvent) {
    e.preventDefault()
    if (!editing) return
    const payload = readForm()
    if (!payload) return
    setSaving(true)
    try {
      const updated = await updateRoute(editing.id, payload)
      setRoutes((prev) => prev?.map((r) => (r.id === updated.id ? updated : r)) ?? null)
      closeRouteForm()
      addToast({ title: "Supplier route updated", variant: "success" })
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : err?.message ?? "Supplier route could not be updated.")
      addToast({ title: "Update failed", description: err?.message ?? "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  async function confirmDeleteRoute() {
    const target = deleteTarget
    if (!target) return
    setDeletingId(target.id)
    setError(null)
    try {
      await deleteRoute(target.id)
      setRoutes((prev) => prev?.filter((r) => r.id !== target.id) ?? null)
      setDeleteTarget(null)
      addToast({ title: "Supplier route deleted", variant: "success" })
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : err?.message ?? "Supplier route could not be deleted.")
      addToast({ title: "Delete failed", description: err?.message ?? "Unknown error", variant: "destructive" })
      throw err
    } finally {
      setDeletingId(null)
    }
  }

  async function onExpire() {
    if (!expiring) return
    setExpireError(null)
    setExpiringBusy(true)
    try {
      const updated = await expireRoute(expiring.id)
      setRoutes((prev) => prev?.map((r) => (r.id === updated.id ? updated : r)) ?? null)
      setExpiring(null)
      addToast({ title: "Supplier route expired", variant: "success" })
    } catch (err: any) {
      setExpireError(err instanceof ApiError ? err.message : err?.message ?? "Supplier route could not be expired.")
    } finally {
      setExpiringBusy(false)
    }
  }

  if (!routes) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading pricing" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Supplier Pricing
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Wholesale cost per qualification → source → RTO · {routes.length} route{routes.length !== 1 ? "s" : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">Live data</Badge>
          <Button size="sm" onClick={() => { setEditing(null); resetForm(); setCreating(true) }}>
            <Plus className="size-4" aria-hidden />
            Add route
          </Button>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <span className="text-destructive">{loadError}</span>
          <Button size="sm" variant="outline" onClick={() => setReloadKey((k) => k + 1)}>
            Retry
          </Button>
        </div>
      )}

      <DataTable<SupplierRoute>
        rows={routes}
        emptyMessage="No supplier routes yet — add the first one."
        rowLabel={(r) =>
          `${qualificationLabel(qualById.get(r.qualificationId))} / ${agentLabel(agentById.get(r.sourceAgentId))} / ${rtoLabel(rtoById.get(r.rtoId))}`
        }
        columns={[
          {
            key: "qualification",
            label: "Qualification",
            render: (r) => qualificationLabel(qualById.get(r.qualificationId)),
          },
          {
            key: "source",
            label: "Source agent",
            render: (r) => agentLabel(agentById.get(r.sourceAgentId)),
          },
          {
            key: "rto",
            label: "Issuing RTO",
            render: (r) => rtoLabel(rtoById.get(r.rtoId)),
          },
          {
            key: "cost",
            label: "Wholesale",
            render: (r) => <span className="whitespace-nowrap font-medium tabular-nums">{aud(r.wholesaleCost)}</span>,
          },
          {
            key: "effective",
            label: "Effective",
            render: (r) => (
              <span className="whitespace-nowrap tabular-nums">
                {formatDate(r.effectiveFrom)} → {r.effectiveTo ? formatDate(r.effectiveTo) : "present"}
              </span>
            ),
          },
          {
            key: "status",
            label: "Status",
            render: (r) =>
              r.status === "active" ? (
                <Badge variant="success">Active</Badge>
              ) : (
                <Badge variant="outline">Expired</Badge>
              ),
          },
          {
            key: "actions",
            label: "Actions",
            render: (r) => (
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => startEdit(r)} disabled={saving || deletingId === r.id}>
                  Edit
                </Button>
                {r.status === "active" ? (
                  <Button size="sm" variant="outline" onClick={() => setExpiring(r)} disabled={deletingId === r.id}>
                    Expire
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">Kept for history</span>
                )}
                <Button size="sm" variant="destructive" onClick={() => setDeleteTarget(r)} disabled={deletingId === r.id}>
                  {deletingId === r.id ? "Deleting…" : "Delete"}
                </Button>
              </div>
            ),
          },
        ]}
      />

      <Dialog
        open={creating || editing !== null}
        onClose={closeRouteForm}
        title={editing ? "Edit supplier route" : "Add supplier route"}
        description={
          editing
            ? "Changes apply to new orders only — history is never rewritten."
            : "New wholesale price applies to new orders only — history is never rewritten."
        }
      >
        <form onSubmit={editing ? onUpdate : onCreate} className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="sr-qual" className="text-sm font-medium">Qualification</label>
            <SearchableSelect
              id="sr-qual"
              aria-label="Qualification"
              value={qualificationId}
              options={quals.map((q) => ({ id: q.id, label: qualificationLabel(q) }))}
              onChange={(v) => setQualificationId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
              placeholder="Select qualification…"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="sr-src" className="text-sm font-medium">Source agent</label>
              <SearchableSelect
                id="sr-src"
                aria-label="Source agent"
                value={sourceAgentId}
                options={sources.map((a) => ({ id: a.id, label: agentLabel(a) }))}
                onChange={(v) => setSourceAgentId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
                placeholder="Select source…"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sr-rto" className="text-sm font-medium">Issuing RTO</label>
              <SearchableSelect
                id="sr-rto"
                aria-label="Issuing RTO"
                value={rtoId}
                options={rtos.map((r) => ({ id: r.id, label: rtoLabel(r) }))}
                onChange={(v) => setRtoId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
                placeholder="Select RTO…"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="sr-cost" className="text-sm font-medium">Wholesale cost (AUD)</label>
              <input id="sr-cost" type="number" min="0" step="1" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0.00" className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sr-from" className="text-sm font-medium">Effective from</label>
              <input id="sr-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">{error}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeRouteForm}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Add route"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={expiring !== null}
        onClose={() => {
          if (expiringBusy) return
          setExpiring(null)
          setExpireError(null)
        }}
        title="Expire this route?"
        description="The route stays in history with an end date — it is never deleted."
      >
        {expireError && (
          <p role="alert" className="mb-3 text-sm text-destructive">{expireError}</p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={expiringBusy} onClick={() => { setExpiring(null); setExpireError(null) }}>
            Keep active
          </Button>
          <Button variant="destructive" disabled={expiringBusy} onClick={() => void onExpire()}>
            {expiringBusy ? "Expiring…" : "Expire route"}
          </Button>
        </div>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => {
          if (deletingId) return
          setDeleteTarget(null)
        }}
        onConfirm={confirmDeleteRoute}
        title="Delete supplier route"
        description={
          deleteTarget
            ? `Delete this supplier route (${qualificationLabel(qualById.get(deleteTarget.qualificationId))} / ${agentLabel(agentById.get(deleteTarget.sourceAgentId))} / ${rtoLabel(rtoById.get(deleteTarget.rtoId))})? This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete route"
        variant="destructive"
        loading={deletingId !== null}
      />
    </div>
  )
}
