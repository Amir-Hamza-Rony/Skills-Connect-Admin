"use client"
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { ToastItem, useToast } from "@/components/toast"
import {
  createPriceList,
  deletePriceList,
  listPriceCategories,
  listPriceLists,
  listQualifications,
  priceListLabel,
  qualificationLabel,
  updatePriceList,
} from "@/lib/store"
import type { PriceCategory, PriceList, Qualification } from "@/lib/types"
import { formatDate } from "@/lib/format"
import { formatMoney } from "@/lib/money-format"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

const STATUS_VARIANT: Record<string, "success" | "warning" | "outline"> = {
  active: "success",
  draft: "warning",
  inactive: "outline",
}

export function PriceListsPage() {
  const [rows, setRows] = useState<PriceList[] | null>(null)
  const [quals, setQuals] = useState<Qualification[]>([])
  const [cats, setCats] = useState<PriceCategory[]>([])
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<PriceList | null>(null)
  const [viewing, setViewing] = useState<PriceList | null>(null)
  const [search, setSearch] = useState("")
  const [qualFilter, setQualFilter] = useState("")
  const [catFilter, setCatFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState<
    "active" | "inactive" | "draft" | ""
  >("")
  const [qualificationId, setQualificationId] = useState("")
  const [priceCategoryId, setPriceCategoryId] = useState("")
  const [amount, setAmount] = useState("")
  const [currency, setCurrency] = useState<"AUD">("AUD")
  const [effectiveFrom, setEffectiveFrom] = useState("")
  const [effectiveTo, setEffectiveTo] = useState("")
  const [status, setStatus] = useState<"active" | "inactive" | "draft">("active")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const { toasts, addToast, dismissToast } = useToast()

  /* P0-2: Add must always open EMPTY. Reset the create-form state when the Add
   * dialog opens (and on close) so editing a price list never leaks into Add. */
  function resetCreateForm() {
    setQualificationId("")
    setPriceCategoryId("")
    setAmount("")
    setCurrency("AUD")
    setEffectiveFrom("")
    setEffectiveTo("")
    setStatus("active")
    setError(null)
  }

  const qualById = useMemo(() => new Map(quals.map((q) => [q.id, q])), [quals])
  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    void (async () => {
      try {
        const [r, q, c] = await Promise.all([
          listPriceLists({ all: true }),
          listQualifications(),
          listPriceCategories(),
        ])
        if (cancelled) return
        setRows(r)
        setQuals(q)
        setCats(c)
      } catch (err) {
        if (cancelled) return
        setRows([])
        setLoadError(err instanceof Error ? err.message : "Price lists could not be loaded.")
      }
    })()
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const visible = useMemo(() => {
    const list = rows ?? []
    return list.filter((p) => {
      const q = qualById.get(p.qualificationId)
      const c = catById.get(p.priceCategoryId)
      if ((p.channel ?? c?.channel) !== "B2C") return false
      const label = `${(q?.code ?? "")} ${(q?.title ?? "")} ${(c?.code ?? "")} ${(c?.name ?? "")}`.toLowerCase()
      if (search && !label.includes(search.toLowerCase())) return false
      if (qualFilter && p.qualificationId !== qualFilter) return false
      if (catFilter && p.priceCategoryId !== catFilter) return false
      if (statusFilter && p.status !== statusFilter) return false
      return true
    })
  }, [rows, search, qualFilter, catFilter, statusFilter, qualById, catById])

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!qualificationId || !priceCategoryId || !amount || !effectiveFrom) {
      setError("Qualification, price category, amount, and effective date are required.")
      return
    }
    const amt = Number(amount)
    if (!Number.isFinite(amt) || amt < 0) {
      setError("Amount must be a non-negative number.")
      return
    }
    setSaving(true)
    try {
      const created = await createPriceList({
        qualificationId,
        priceCategoryId,
        amount: amt,
        currency,
        channel: "B2C",
        effectiveFrom,
        effectiveTo: effectiveTo || null,
        status,
      })
      setRows((prev) => (prev ? [created, ...prev] : [created]))
      setCreating(false)
      setQualificationId("")
      setPriceCategoryId("")
      setAmount("")
      setCurrency("AUD")
      setEffectiveFrom("")
      setEffectiveTo("")
      setStatus("active")
    } catch (err: any) {
      setError(
        err?.message ??
          "Failed to create price list. An overlapping active period may already exist.",
      )
    } finally {
      setSaving(false)
    }
  }

  async function onUpdate(e: FormEvent, p: PriceList) {
    e.preventDefault()
    setError(null)
    const amt = Number(amount)
    if (!Number.isFinite(amt) || amt < 0) {
      setError("Amount must be a non-negative number.")
      return
    }
    setSaving(true)
    try {
      const updated = await updatePriceList(p.id, {
        amount: amt,
        currency,
        effectiveFrom: effectiveFrom || undefined,
        effectiveTo: effectiveTo || undefined,
        status,
      })
      setRows((prev) =>
        prev?.map((r) => (r.id === updated.id ? updated : r)) ?? null,
      )
      setEditing(null)
    } catch (err: any) {
      setError(err?.message ?? "Failed to update price list.")
    } finally {
      setSaving(false)
    }
  }

  async function removeList(p: PriceList) {
    setDeleteConfirmOpen(p.id)
  }

  async function handleDeleteConfirmed(id: string) {
    const p = rows?.find((x) => x.id === id)
    if (!p) {
      setDeleteConfirmOpen(null)
      return
    }
    setDeleteConfirmOpen(null)
    setError(null)
    setSaving(true)
    try {
      await deletePriceList(p.id)
      setRows((prev) => prev?.filter((r) => r.id !== p.id) ?? null)
      addToast({ title: "Price list deleted", variant: "success" })
    } catch (err: any) {
      addToast({ title: "Failed to delete price list", description: err.message, variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  if (!rows) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading price lists" />
        <Skeleton className="h-64 w-full" />
        <p className="text-sm text-muted-foreground" role="status">Loading B2C price lists…</p>
      </div>
    )
  }

  const CURRENCIES: Array<{ value: string; label: string }> = [
    { value: "AUD", label: "AUD" },
    { value: "BDT", label: "BDT" },
    { value: "USD", label: "USD" },
    { value: "GBP", label: "GBP" },
    { value: "EUR", label: "EUR" },
    { value: "INR", label: "INR" },
  ]

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Qualification Price Lists
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Applicant selling prices per qualification and category · {visible.length} lists
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">Live data</Badge>
          <Button size="sm" onClick={() => { resetCreateForm(); setError(null); setCreating(true) }}>
            Add price list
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
            placeholder="Search qualification or category…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={inputCls}
          />
        </div>
        <SearchableSelect
          aria-label="Filter by qualification"
          value={qualFilter}
          options={quals.map((q) => ({ id: q.id, label: qualificationLabel(q) }))}
          onChange={(v) => setQualFilter(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
          placeholder="All qualifications…"
          className={inputCls}
        />
        <SearchableSelect
          aria-label="Filter by price category"
          value={catFilter}
          options={cats
            .filter((c) => c.channel === "B2C")
            .map((c) => ({ id: c.id, label: `${c.code} — ${c.name}` }))}
          onChange={(v) => setCatFilter(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
          placeholder="All categories…"
          emptyMessage="No B2C price categories match your search"
          className={inputCls}
        />
        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as "active" | "inactive" | "draft" | "")
          }
          className={inputCls}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="draft">Draft</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      <DataTable<PriceList>
        rows={visible}
        emptyMessage="No price lists match the current filters."
        rowLabel={priceListLabel}
        columns={[
          {
            key: "qualification",
            label: "Qualification",
            sticky: "left",
            render: (p) =>
              qualificationLabel(qualById.get(p.qualificationId) ?? ({} as Qualification)),
          },
          {
            key: "category",
            label: "Price category",
            render: (p) => {
              const c = catById.get(p.priceCategoryId)
              return c ? `${c.code} — ${c.name}` : "—"
            },
          },
          {
            key: "amount",
            label: "Amount",
            render: (p) => (
              <span className="whitespace-nowrap tabular-nums">
                {formatMoney(p.amount, p.currency)}
              </span>
            ),
          },
          {
            key: "status",
            label: "Status",
            render: (p) => (
              <Badge variant={STATUS_VARIANT[p.status]}>
                {p.status[0].toUpperCase() + p.status.slice(1)}
              </Badge>
            ),
          },
          {
            key: "effective",
            label: "Effective",
            render: (p) => (
              <span className="whitespace-nowrap tabular-nums">
                {formatDate(p.effectiveFrom)} →{" "}
                {p.effectiveTo ? formatDate(p.effectiveTo) : "present"}
              </span>
            ),
          },
          {
            key: "actions",
            label: "Actions",
            render: (p) => (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => { setViewing(p); setError(null) }}
                >
                  View
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setQualificationId(p.qualificationId)
                    setPriceCategoryId(p.priceCategoryId)
                    setAmount(String(p.amount))
                    setCurrency(p.currency)
                    setEffectiveFrom(p.effectiveFrom ? p.effectiveFrom.slice(0, 10) : "")
                    setEffectiveTo(p.effectiveTo ? p.effectiveTo.slice(0, 10) : "")
                    setStatus(p.status)
                    setEditing(p)
                  }}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => removeList(p)}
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
        onClose={() => { resetCreateForm(); setCreating(false) }}
        title="Add price list"
        description="Applicant selling price — separate from supplier cost in supplier routes."
      >
        <form onSubmit={onCreate} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="pl-qual" className="text-sm font-medium">Qualification</label>
              <SearchableSelect
                id="pl-qual"
                aria-label="Qualification"
                value={qualificationId}
                options={quals.map((q) => ({ id: q.id, label: qualificationLabel(q) }))}
                onChange={(v) => setQualificationId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
                placeholder="Select qualification…"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pl-cat" className="text-sm font-medium">Price category</label>
              <SearchableSelect
                id="pl-cat"
                aria-label="Price category"
                value={priceCategoryId}
                options={cats
                  .filter((c) => c.channel === "B2C")
                  .map((c) => ({ id: c.id, label: `${c.code} — ${c.name}` }))}
                onChange={(v) => setPriceCategoryId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
                placeholder="Select category…"
                emptyMessage="No B2C price categories match your search"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="pl-amount" className="text-sm font-medium">Amount</label>
              <input
                id="pl-amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pl-currency" className="text-sm font-medium">Currency</label>
              <select
                id="pl-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as any)}
                className={inputCls}
              >
                {CURRENCIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="pl-from" className="text-sm font-medium">Effective from</label>
              <input
                id="pl-from"
                type="date"
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pl-to" className="text-sm font-medium">Effective to</label>
              <input
                id="pl-to"
                type="date"
                value={effectiveTo}
                onChange={(e) => setEffectiveTo(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pl-status" className="text-sm font-medium">Status</label>
              <select
                id="pl-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className={inputCls}
              >
                <option value="active">Active</option>
                <option value="draft">Draft</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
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
              {saving ? "Adding…" : "Add price list"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title="Edit price list"
        description={editing ? priceListLabel(editing) : undefined}
      >
        <form onSubmit={(e) => onUpdate(e, editing!)} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="el-amount" className="text-sm font-medium">Amount</label>
              <input
                id="el-amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="el-currency" className="text-sm font-medium">Currency</label>
              <select
                id="el-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as any)}
                className={inputCls}
              >
                {CURRENCIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="el-from" className="text-sm font-medium">Effective from</label>
              <input
                id="el-from"
                type="date"
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="el-to" className="text-sm font-medium">Effective to</label>
              <input
                id="el-to"
                type="date"
                value={effectiveTo}
                onChange={(e) => setEffectiveTo(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="el-status" className="text-sm font-medium">Status</label>
              <select
                id="el-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className={inputCls}
              >
                <option value="active">Active</option>
                <option value="draft">Draft</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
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
              {saving ? "Saving…" : "Save price list"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={viewing !== null}
        onClose={() => setViewing(null)}
        title="Price list"
        description={viewing ? priceListLabel(viewing) : undefined}
      >
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div className="rounded-lg border p-3">
            <dt className="text-xs text-muted-foreground">Qualification</dt>
            <dd className="text-sm">
              {viewing
                ? qualificationLabel(
                    qualById.get(viewing.qualificationId) ?? ({} as Qualification),
                  )
                : "—"}
            </dd>
          </div>
          <div className="rounded-lg border p-3">
            <dt className="text-xs text-muted-foreground">Price category</dt>
            <dd className="text-sm">
              {viewing
                ? (() => {
                    const c = catById.get(viewing.priceCategoryId)
                    return c ? `${c.code} — ${c.name}` : "—"
                  })()
                : "—"}
            </dd>
          </div>
          <div className="rounded-lg border p-3">
            <dt className="text-xs text-muted-foreground">Channel</dt>
            <dd className="text-sm">{viewing ? (viewing.channel ?? "B2C") : "—"}</dd>
          </div>
          <div className="rounded-lg border p-3">
            <dt className="text-xs text-muted-foreground">Currency</dt>
            <dd className="text-sm">{viewing ? viewing.currency : "—"}</dd>
          </div>
          <div className="rounded-lg border p-3">
            <dt className="text-xs text-muted-foreground">Amount</dt>
            <dd className="font-mono text-sm">
              {viewing ? formatMoney(viewing.amount, viewing.currency) : "—"}
            </dd>
          </div>
          <div className="rounded-lg border p-3">
            <dt className="text-xs text-muted-foreground">Effective from</dt>
            <dd className="text-sm">
              {viewing ? (viewing.effectiveFrom ? formatDate(viewing.effectiveFrom) : "—") : "—"}
            </dd>
          </div>
          <div className="rounded-lg border p-3">
            <dt className="text-xs text-muted-foreground">Effective to</dt>
            <dd className="text-sm">
              {viewing ? (viewing.effectiveTo ? formatDate(viewing.effectiveTo) : "present") : "—"}
            </dd>
          </div>
          <div className="rounded-lg border p-3">
            <dt className="text-xs text-muted-foreground">Status</dt>
            <dd className="text-sm">
              {viewing ? viewing.status[0].toUpperCase() + viewing.status.slice(1) : "—"}
            </dd>
          </div>
        </dl>
        <div className="flex justify-end pt-3">
          <Button type="button" variant="outline" onClick={() => setViewing(null)}>
            Done
          </Button>
        </div>
      </Dialog>

      <ConfirmDialog
        open={deleteConfirmOpen !== null}
        onClose={() => setDeleteConfirmOpen(null)}
        onConfirm={() => handleDeleteConfirmed(deleteConfirmOpen!)}
        title="Delete price list"
        description="This action cannot be undone."
        variant="destructive"
      />

      <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto w-full max-w-xs">
            <ToastItem toast={t} onDismiss={() => dismissToast(t.id)} />
          </div>
        ))}
      </div>
    </div>
  )
}
