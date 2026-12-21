"use client"
import { useEffect, useMemo, useState, type FormEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Label } from "@/components/ui/label"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/lib/auth"
import { useToast } from "@/components/toast"
import {
  createQualification,
  deleteQualification,
  listQualifications,
  qualificationLabel,
} from "@/lib/store"
import type { DeliveryMode, Qualification } from "@/lib/types"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

export function BundlesPage() {
  const { user } = useAuth()
  const { addToast } = useToast()
  const [rows, setRows] = useState<Qualification[] | null>(null)
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState("")
  const [code, setCode] = useState("")
  const [title, setTitle] = useState("")
  const [pkg, setPkg] = useState("")
  const [industry, setIndustry] = useState("")
  const [deliveryModes, setDeliveryModes] = useState<DeliveryMode[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deletingBundleId, setDeletingBundleId] = useState<string | null>(null)
  const [deleteBundleTarget, setDeleteBundleTarget] = useState<Qualification | null>(null)
  const [bundledCodes, setBundledCodes] = useState<string[]>([])

  const handleDeliveryModesChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setDeliveryModes(Array.from(e.target.selectedOptions).map((o) => o.value as DeliveryMode))
  }

  useEffect(() => {
    void (async () => setRows(await listQualifications()))()
  }, [])

  const bundles = useMemo(() => {
    const list = (rows ?? []).filter((q) => q.isBundle)
    return list.filter((q) => {
      if (search && !qualificationLabel(q).toLowerCase().includes(search.toLowerCase())) return false
      return true
    })
  }, [rows, search])

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!code.trim() || !title.trim() || !pkg.trim() || !industry.trim()) {
      setError("Code, title, training package, and industry are required.")
      return
    }
    setSaving(true)
    try {
      const created = await createQualification({
        code: code.trim().toUpperCase(),
        title: title.trim(),
        trainingPackage: pkg.trim(),
        industry: industry.trim(),
        status: "current",
        isBundle: true,
        bundledCourseCodes: bundledCodes,
        deliveryModes,
        licensingRefs: [],
      })
      setRows((prev) => (prev ? [created, ...prev] : [created]))
      setCreating(false)
      setCode("")
      setTitle("")
      setPkg("")
      setIndustry("")
      setDeliveryModes([])
      addToast({ title: "Bundle created", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to create bundle. The code may already exist.")
      addToast({ title: "Create failed", description: err?.message ?? "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  function deleteBundle(q: Qualification) {
    setDeleteBundleTarget(q)
  }

  async function confirmDeleteBundle() {
    const q = deleteBundleTarget
    if (!q) return
    setDeletingBundleId(q.id)
    setError(null)
    try {
      await deleteQualification(q.id)
      setRows((prev) => prev?.filter((r) => r.id !== q.id) ?? null)
      setDeleteBundleTarget(null)
      addToast({ title: "Bundle deleted", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to delete bundle.")
      addToast({ title: "Delete failed", description: err?.message ?? "Unknown error", variant: "destructive" })
      throw err
    } finally {
      setDeletingBundleId(null)
    }
  }

  function canManage() {
    const rn = user?.roleNames ?? []
    const role = user?.role
    const perms = user?.permissions ?? []
    return rn.includes("SUPER_ADMIN") || role === "SUPER_ADMIN" || perms.includes("qualifications.manage") || rn.includes("ADMIN") || role === "ADMIN"
  }

  if (!rows) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading bundles" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Dual-Course Bundles
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Bundle qualifications (is_bundle) · {bundles.length} bundles
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success">Live data</Badge>
          {canManage() && (
            <Button size="sm" onClick={() => setCreating(true)}>
              Add bundle
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="relative w-full md:w-64">
          <input
            type="search"
            placeholder="Search code or title"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={inputCls}
          />
        </div>
      </div>

      <DataTable<Qualification>
        rows={bundles}
        emptyMessage="No bundle qualifications match the current filters."
        rowLabel={qualificationLabel}
        columns={[
          { key: "code", label: "Code" },
          { key: "title", label: "Title" },
          { key: "trainingPackage", label: "Training Package" },
          {
            key: "components",
            label: "Component courses",
            render: (q) => (
              <span className="text-sm text-muted-foreground tabular-nums">
                {(q.bundledCourseCodes ?? []).join(", ") || "—"}
              </span>
            ),
          },
          {
            key: "tags",
            label: "Tags",
            render: (q) => (
              <div className="flex flex-wrap gap-1">
                {(q.trainingPackageTags ?? []).map((t) => (
                  <Badge key={t} variant="secondary">{t}</Badge>
                ))}
              </div>
            ),
          },
          {
            key: "status",
            label: "Status",
            render: (q) => (
              <Badge variant={q.status === "current" ? "success" : "warning"}>
                {q.status === "current" ? "Current" : "Superseded"}
              </Badge>
            ),
          },
          {
            key: "actions",
            label: "Actions",
            render: (q) => (
              <div className="flex items-center gap-2">
                {canManage() && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => deleteBundle(q)}
                    disabled={deletingBundleId === q.id}
                  >
                    {deletingBundleId === q.id ? "Deleting…" : "Delete"}
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />

      {canManage() && (
        <Dialog
          open={creating}
          onClose={() => {
            setCreating(false)
            setCode("")
            setTitle("")
            setPkg("")
            setIndustry("")
            setDeliveryModes([])
          }}
          title="Add dual-course bundle"
          description="A bundle groups two or more component qualifications under one code."
        >
          <form onSubmit={onCreate} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="b-code" className="text-sm font-medium">Code</label>
                <input
                  id="b-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="CHC33021-CHC43121"
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="b-status" className="text-sm font-medium">Status</label>
                <select
                  id="b-status"
                  value="current"
                  onChange={() => {}}
                  className={inputCls}
                  disabled
                >
                  <option value="current">Current</option>
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="b-title" className="text-sm font-medium">Title</label>
              <input
                id="b-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Dual Qualification title"
                className={inputCls}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="b-pkg" className="text-sm font-medium">Training Package</label>
                <input
                  id="b-pkg"
                  value={pkg}
                  onChange={(e) => setPkg(e.target.value)}
                  placeholder="CHC Community Services"
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="b-ind" className="text-sm font-medium">Industry</label>
                <input
                  id="b-ind"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder="Community Services"
                  className={inputCls}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="b-bundled" className="text-sm font-medium">
                Component course codes
              </Label>
              <SearchableSelect
                multiple
                value={bundledCodes}
                options={rows
                  .filter((q) => !q.isBundle && q.code !== code.trim().toUpperCase())
                  .map((q) => ({ id: q.code, label: `${q.code} — ${q.title}` }))}
                onChange={(v) => setBundledCodes(Array.isArray(v) ? v : [v])}
                placeholder="Select bundled course codes"
              />
              <p className="text-xs text-muted-foreground">
                Pick two or more component qualification codes.
              </p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="b-deliveryModes" className="text-sm font-medium">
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
                {saving ? "Adding…" : "Add bundle"}
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      <ConfirmDialog
        open={deleteBundleTarget !== null}
        onClose={() => {
          if (deletingBundleId) return
          setDeleteBundleTarget(null)
        }}
        onConfirm={confirmDeleteBundle}
        title="Delete bundle"
        description={
          deleteBundleTarget
            ? `Delete bundle "${qualificationLabel(deleteBundleTarget)}"? This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete bundle"
        variant="destructive"
        loading={deletingBundleId !== null}
      />
    </div>
  )
}