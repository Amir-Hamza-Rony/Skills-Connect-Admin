"use client"
import { useEffect, useMemo, useState, type FormEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { formatDate } from "@/lib/format"
import { formatMoney } from "@/lib/money-format"
import {
  createPriceList,
  deletePriceList,
  listPriceCategories,
  listPriceLists,
  listQualifications,
  priceListLabel,
  qualificationLabel,
} from "@/lib/store"
import type { PriceCategory, PriceList, Qualification } from "@/lib/types"
import { useToast } from "@/components/toast"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

const STATUS_VARIANT: Record<string, "success" | "warning" | "outline"> = {
  active: "success",
  draft: "warning",
  inactive: "outline",
}

const CURRENCIES = ["AUD", "BDT", "USD", "GBP", "EUR", "INR"] as const

export function PriceListsB2BPage() {
  const { addToast } = useToast()
  const [rows, setRows] = useState<PriceList[] | null>(null)
  const [quals, setQuals] = useState<Qualification[]>([])
  const [cats, setCats] = useState<PriceCategory[]>([])
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<
    "active" | "inactive" | "draft" | ""
  >("")
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const [creating, setCreating] = useState(false)
  const [qualificationId, setQualificationId] = useState("")
  const [priceCategoryId, setPriceCategoryId] = useState("")
  const [amount, setAmount] = useState("")
  const [currency, setCurrency] = useState<string>("AUD")
  const [effectiveFrom, setEffectiveFrom] = useState("")
  const [effectiveTo, setEffectiveTo] = useState("")
  const [status, setStatus] = useState<"active" | "inactive" | "draft">("active")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deletingPriceListId, setDeletingPriceListId] = useState<string | null>(null)
  const [deletePriceListTarget, setDeletePriceListTarget] = useState<PriceList | null>(null)

  const qualById = useMemo(() => new Map(quals.map((q) => [q.id, q])), [quals])
  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    void (async () => {
      try {
        const [r, q, c] = await Promise.all([
          listPriceLists(),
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
        setLoadError(
          err instanceof Error ? err.message : "Price lists could not be loaded.",
        )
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
      const label = `${(q?.code ?? "")} ${(q?.title ?? "")} ${(c?.code ?? "")} ${(c?.name ?? "")}`.toLowerCase()
      if (search && !label.includes(search.toLowerCase())) return false
      if (statusFilter && p.status !== statusFilter) return false
      if ((p.channel ?? c?.channel) !== 'B2B') return false
      return true
    })
  }, [rows, search, statusFilter, qualById, catById])

  function resetForm() {
    setQualificationId("")
    setPriceCategoryId("")
    setAmount("")
    setCurrency("AUD")
    setEffectiveFrom("")
    setEffectiveTo("")
    setStatus("active")
    setError(null)
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!qualificationId || !priceCategoryId || !amount || !effectiveFrom) {
      setError("Qualification, price category, amount, and effective date are required.")
      return
    }
    const selectedCat = catById.get(priceCategoryId)
    if (!selectedCat || selectedCat.channel !== "B2B") {
      setError("Price category must be marked channel B2B for the External Broker list.")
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
        currency: currency as any,
        effectiveFrom,
        effectiveTo: effectiveTo || null,
        status,
        channel: "B2B",
      })
      setRows((prev) => (prev ? [created, ...prev] : [created]))
      setCreating(false)
      resetForm()
      addToast({ title: "Price list created", variant: "success" })
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to create price list. An overlapping active period may already exist.",
      )
      addToast({ title: "Create failed", description: err instanceof Error ? err.message : "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  function deletePriceListRecord(p: PriceList) {
    setDeletePriceListTarget(p)
  }

  async function confirmDeletePriceList() {
    const p = deletePriceListTarget
    if (!p) return
    setDeletingPriceListId(p.id)
    setError(null)
    try {
      await deletePriceList(p.id)
      setRows((prev) => prev?.filter((r) => r.id !== p.id) ?? null)
      setReloadKey((k) => k + 1)
      setDeletePriceListTarget(null)
      addToast({ title: "Price list deleted", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to delete price list.")
      addToast({ title: "Delete failed", description: err?.message ?? "Unknown error", variant: "destructive" })
      throw err
    } finally {
      setDeletingPriceListId(null)
    }
  }

  if (!rows) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading B2B price lists" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            External Broker Lists (B2B)
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {visible.length === 0
              ? "No B2B price lists yet. Add a price category marked B2B, then create a price list."
              : `Price lists for the B2B channel · ${visible.length} B2B list${visible.length === 1 ? "" : "s"}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">Live data</Badge>
          <Button size="sm" onClick={() => { resetForm(); setCreating(true) }}>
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

      <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 mb-4">
        <h2 className="pb-1 text-sm font-semibold text-primary">
          B2B channel view
        </h2>
        <p className="text-sm text-muted-foreground">
          Showing only price lists whose price category is marked channel "B2B".
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="relative w-full md:w-64">
          <input
            type="search"
            aria-label="Search price lists"
            placeholder="Search qualification or category…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={inputCls}
          />
        </div>
        <SearchableSelect
          aria-label="Filter by status"
          options={[
            { id: "", label: "All statuses" },
            { id: "active", label: "Active" },
            { id: "draft", label: "Draft" },
            { id: "inactive", label: "Inactive" },
          ]}
          value={statusFilter}
          onChange={(v) => {
            const next = v === null || v === undefined ? "" : (Array.isArray(v) ? (v[0] ?? "") : String(v))
            setStatusFilter(next as "active" | "inactive" | "draft" | "")
          }}
          placeholder="All statuses…"
          className="md:w-48"
        />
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
            render: (p) => {
              const q = qualById.get(p.qualificationId)
              return q ? qualificationLabel(q) : "—"
            },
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
            key: "effectiveFrom",
            label: "Effective from",
            render: (p) => (
              <span className="whitespace-nowrap tabular-nums">
                {formatDate(p.effectiveFrom)}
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
                  variant="destructive"
                  onClick={() => deletePriceListRecord(p)}
                  disabled={deletingPriceListId === p.id}
                >
                  {deletingPriceListId === p.id ? "Deleting…" : "Delete"}
                </Button>
              </div>
            ),
          },
        ]}
      />

      <Dialog
        open={creating}
        onClose={() => setCreating(false)}
        title="Add price list"
        description="Applicant selling price — separate from supplier cost in supplier routes."
      >
        <form onSubmit={onCreate} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="b2b-pl-qual" className="text-sm font-medium">
                Qualification
              </label>
              <SearchableSelect
                id="b2b-pl-qual"
                aria-label="Qualification"
                value={qualificationId}
                options={quals.map((q) => ({ id: q.id, label: qualificationLabel(q) }))}
                onChange={(v) =>
                  setQualificationId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))
                }
                placeholder="Select qualification…"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="b2b-pl-cat" className="text-sm font-medium">
                Price category
              </label>
              <SearchableSelect
                id="b2b-pl-cat"
                aria-label="Price category"
                value={priceCategoryId}
                options={cats
                  .filter((c) => c.channel === "B2B")
                  .map((c) => ({ id: c.id, label: `${c.code} — ${c.name}` }))}
                onChange={(v) =>
                  setPriceCategoryId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))
                }
                placeholder="Select category…"
                emptyMessage="No price categories match your search"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="b2b-pl-amount" className="text-sm font-medium">
                Amount
              </label>
              <input
                id="b2b-pl-amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="5500"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="b2b-pl-currency" className="text-sm font-medium">
                Currency
              </label>
              <select
                id="b2b-pl-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className={inputCls}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="b2b-pl-from" className="text-sm font-medium">
                Effective from
              </label>
              <input
                id="b2b-pl-from"
                type="date"
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="b2b-pl-to" className="text-sm font-medium">
                Effective to
              </label>
              <input
                id="b2b-pl-to"
                type="date"
                value={effectiveTo}
                onChange={(e) => setEffectiveTo(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="b2b-pl-status" className="text-sm font-medium">
              Status
            </label>
            <select
              id="b2b-pl-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as "active" | "inactive" | "draft")}
              className={inputCls}
            >
              <option value="active">Active</option>
              <option value="draft">Draft</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreating(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Adding…" : "Add price list"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={deletePriceListTarget !== null}
        onClose={() => {
          if (deletingPriceListId) return
          setDeletePriceListTarget(null)
        }}
        onConfirm={confirmDeletePriceList}
        title="Delete price list"
        description={
          deletePriceListTarget
            ? `Delete price list for ${qualById.get(deletePriceListTarget.qualificationId)?.code ?? "—"}? This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete price list"
        variant="destructive"
        loading={deletingPriceListId !== null}
      />
    </div>
  )
}
