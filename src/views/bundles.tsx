"use client"
import { useEffect, useMemo, useState, type FormEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/lib/auth"
import {
  createQualification,
  listQualifications,
  qualificationLabel,
} from "@/lib/store"
import type { DeliveryMode, Qualification, TrainingPackageTag } from "@/lib/types"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

const TRAINING_PACKAGE_TAGS: TrainingPackageTag[] = [
  "CHC", "AUR", "BSB", "CPC", "CPP", "HLT", "ICT", "FNS", "TLI", "SIS",
]

export function BundlesPage() {
  const { user } = useAuth()
  const [rows, setRows] = useState<Qualification[] | null>(null)
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState("")
  const [tagFilter, setTagFilter] = useState<TrainingPackageTag | "">("")
  const [code, setCode] = useState("")
  const [title, setTitle] = useState("")
  const [pkg, setPkg] = useState("")
  const [industry, setIndustry] = useState("")
  const [deliveryModes, setDeliveryModes] = useState<DeliveryMode[]>([])
  const [trainingPackageTags, setTrainingPackageTags] = useState<TrainingPackageTag[]>([])
  const [bundledCodes, setBundledCodes] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleDeliveryModesChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setDeliveryModes(Array.from(e.target.selectedOptions).map((o) => o.value as DeliveryMode))
  }

  const handleTagsChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setTrainingPackageTags(Array.from(e.target.selectedOptions).map((o) => o.value as TrainingPackageTag))
  }

  const handleBundledCodesChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setBundledCodes(Array.from(e.target.selectedOptions).map((o) => o.value))
  }

  useEffect(() => {
    void (async () => setRows(await listQualifications()))()
  }, [])

  const bundles = useMemo(() => {
    const list = (rows ?? []).filter((q) => q.isBundle)
    return list.filter((q) => {
      if (search && !qualificationLabel(q).toLowerCase().includes(search.toLowerCase())) return false
      if (tagFilter && !q.trainingPackageTags?.includes(tagFilter)) return false
      return true
    })
  }, [rows, search, tagFilter])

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
        trainingPackageTags,
        licensingRefs: [],
      })
      setRows((prev) => (prev ? [created, ...prev] : [created]))
      setCreating(false)
      setCode("")
      setTitle("")
      setPkg("")
      setIndustry("")
      setDeliveryModes([])
      setTrainingPackageTags([])
      setBundledCodes([])
    } catch (err: any) {
      setError(err?.message ?? "Failed to create bundle. The code may already exist.")
    } finally {
      setSaving(false)
    }
  }

  const canManage = () => {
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
            placeholder="Search code or title…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={inputCls}
          />
        </div>
        <select
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value as TrainingPackageTag | "")}
          className={inputCls}
        >
          <option value="">All tags</option>
          {TRAINING_PACKAGE_TAGS.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      <DataTable<Qualification>
        rows={bundles}
        emptyMessage="No bundle qualifications match the current filters."
        rowLabel={qualificationLabel}
        columns={[
          { key: "code", label: "Code" },
          { key: "title", label: "Title" },
          { key: "trainingPackage", label: "Training package" },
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
            setTrainingPackageTags([])
            setBundledCodes([])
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
                placeholder="Dual qualification title"
                className={inputCls}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="b-pkg" className="text-sm font-medium">Training package</label>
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
              <select
                id="b-bundled"
                multiple
                value={bundledCodes}
                onChange={handleBundledCodesChange}
                className={inputCls}
              >
                {rows
                  .filter((q) => !q.isBundle && q.code !== code.trim().toUpperCase())
                  .map((q) => (
                    <option key={q.code} value={q.code}>
                      {q.code}
                    </option>
                  ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Pick two or more component qualification codes.
              </p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="b-deliveryModes" className="text-sm font-medium">
                Delivery Modes
              </label>
              <select
                id="b-deliveryModes"
                multiple
                value={deliveryModes}
                onChange={handleDeliveryModesChange}
                className={inputCls}
              >
                {["RPL", "ONLINE", "CLASSROOM"].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="b-tags" className="text-sm font-medium">
                Training Package Tags
              </label>
              <select
                id="b-tags"
                multiple
                value={trainingPackageTags}
                onChange={handleTagsChange}
                className={inputCls}
              >
                {TRAINING_PACKAGE_TAGS.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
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
    </div>
  )
}
