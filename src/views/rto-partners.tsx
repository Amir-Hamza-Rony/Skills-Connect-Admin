"use client"
import { useEffect, useMemo, useState, type FormEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/components/toast"
import {
  createRtoPartner,
  deleteRtoPartner,
  listQualifications,
  listPriceCategories,
  listPriceLists,
  listRtos,
  listRtoPartners,
  rtoPartnerLabel,
  updateRtoPartner,
  qualificationLabel,
} from "@/lib/store"
import type { Rto, RtoPartner, Qualification } from "@/lib/types"
import { formatDateTime } from "@/lib/format"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

/** Section 6 columns — exactly these 9 fields, every one sortable + searchable. */
const COLUMNS = [
  { key: "companyName", label: "Company Name", sortable: true, sticky: "left" },
  { key: "tradingName", label: "Trading Name", sortable: true },
  { key: "abn", label: "ABN", sortable: true },
  { key: "contactPerson", label: "Contact Person", sortable: true },
  { key: "mobileNumber", label: "Mobile Number", sortable: true },
  { key: "whatsAppNumber", label: "WhatsApp Number", sortable: true },
  { key: "emailAddress", label: "Email Address", sortable: true },
  { key: "website", label: "Website", sortable: true },
  { key: "note", label: "Note", sortable: true },
  {
    key: "actions",
    label: "Actions",
    sortable: false,
  },
] as const

export function RtoPartnersPage() {
  const { addToast } = useToast()
  const [rows, setRows] = useState<RtoPartner[] | null>(null)
  const [viewing, setViewing] = useState<RtoPartner | null>(null)
  const [editing, setEditing] = useState<RtoPartner | null>(null)
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState("")
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null)

  // Add/Edit form state — Section 6 fields (9 columns) plus qualifications.
  const [companyName, setCompanyName] = useState("")
  const [tradingName, setTradingName] = useState("")
  const [abn, setAbn] = useState("")
  const [contactPerson, setContactPerson] = useState("")
  const [mobileNumber, setMobileNumber] = useState("")
  const [whatsAppNumber, setWhatsAppNumber] = useState("")
  const [emailAddress, setEmailAddress] = useState("")
  const [website, setWebsite] = useState("")
  const [note, setNote] = useState("")
  const [selectedQualIds, setSelectedQualIds] = useState<string[]>([])
  const [status, setStatus] = useState<"active" | "inactive">("active")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deletePartnerTarget, setDeletePartnerTarget] = useState<RtoPartner | null>(null)
  const [deletingPartnerId, setDeletingPartnerId] = useState<string | null>(null)

  // Reference data
  const [allQuals, setAllQuals] = useState<Qualification[]>([])
  const [allRtos, setAllRtos] = useState<Rto[]>([])
  const [allPriceLists, setAllPriceLists] = useState<Array<{
    id: string
    qualificationId: string
    priceCategoryId: string
    amount: number
    currency: string
    status: string
  }>>([])
  const [allPriceCats, setAllPriceCats] = useState<Array<{ id: string; code: string; name: string }>>([])

  // Section 7 (Connected Access) dropdown state — placed in the View dialog.
  const [connectedPartnerId, setConnectedPartnerId] = useState<string | null>(null)
  const [connectedIssuingRtoId, setConnectedIssuingRtoId] = useState<string | null>(null)

  useEffect(() => {
    void (async () => setRows(await listRtoPartners()))()
  }, [])

  useEffect(() => {
    void (async () => {
      const [qs, rt, pls, cats] = await Promise.all([
        listQualifications(),
        listRtos(),
        listPriceLists(),
        listPriceCategories(),
      ])
      setAllQuals(qs)
      setAllRtos(rt)
      setAllPriceLists(pls)
      setAllPriceCats(cats)
    })()
  }, [])

  /** Step 1 pattern: search + client-side sort across every table field. */
  const visible = useMemo(() => {
    const list = rows ?? []
    const q = search.trim().toLowerCase()
    return list
      .filter((p) => {
        if (!q) return true
        const haystack = [
          p.companyName ?? "",
          p.tradingName ?? "",
          p.abn ?? "",
          p.contactPerson ?? "",
          p.mobileNumber ?? "",
          p.whatsAppNumber ?? "",
          p.emailAddress ?? "",
          p.website ?? "",
          p.note ?? "",
        ]
          .join(" ")
          .toLowerCase()
        return haystack.includes(q)
      })
      .sort((a, b) => {
        if (!sort) return 0
        const get = (p: RtoPartner) => String(p[sort.key as keyof RtoPartner] ?? "")
        const av = get(a)
        const bv = get(b)
        const cmp = av.localeCompare(bv)
        return sort.dir === "asc" ? cmp : -cmp
      })
  }, [rows, search, sort])

  function resetForm() {
    setCompanyName("")
    setTradingName("")
    setAbn("")
    setContactPerson("")
    setMobileNumber("")
    setWhatsAppNumber("")
    setEmailAddress("")
    setWebsite("")
    setNote("")
    setSelectedQualIds([])
    setStatus("active")
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!companyName.trim()) {
      setError("Company Name is required.")
      return
    }
    setSaving(true)
    try {
      const created = await createRtoPartner({
        companyName: companyName.trim(),
        tradingName: tradingName.trim() || null,
        abn: abn.trim() || null,
        contactPerson: contactPerson.trim() || null,
        mobileNumber: mobileNumber.trim() || null,
        whatsAppNumber: whatsAppNumber.trim() || null,
        emailAddress: emailAddress.trim() || null,
        website: website.trim() || null,
        note: note.trim() || null,
        qualificationIds: selectedQualIds,
        status,
      })
      setRows((prev) => (prev ? [created, ...prev] : [created]))
      setCreating(false)
      resetForm()
    } catch (err: any) {
      setError(err?.message ?? "Failed to create RTO Partner.")
    } finally {
      setSaving(false)
    }
  }

  async function onUpdate(e: FormEvent, p: RtoPartner) {
    e.preventDefault()
    setError(null)
    if (!companyName.trim()) {
      setError("Company Name is required.")
      return
    }
    setSaving(true)
    try {
      const updated = await updateRtoPartner(p.id, {
        companyName: companyName.trim(),
        tradingName: tradingName.trim() || null,
        abn: abn.trim() || null,
        contactPerson: contactPerson.trim() || null,
        mobileNumber: mobileNumber.trim() || null,
        whatsAppNumber: whatsAppNumber.trim() || null,
        emailAddress: emailAddress.trim() || null,
        website: website.trim() || null,
        note: note.trim() || null,
        qualificationIds: selectedQualIds,
        status,
      })
      setRows((prev) =>
        prev?.map((r_) => (r_.id === updated.id ? updated : r_)) ?? null,
      )
      setEditing(null)
    } catch (err: any) {
      setError(err?.message ?? "Failed to update RTO Partner.")
    } finally {
      setSaving(false)
    }
  }

  async function toggleStatus(p: RtoPartner) {
    setError(null)
    setSaving(true)
    try {
      const next: "active" | "inactive" =
        p.status === "active" ? "inactive" : "active"
      const updated = await updateRtoPartner(p.id, { status: next })
      setRows((prev) =>
        prev?.map((r_) => (r_.id === updated.id ? updated : r_)) ?? null,
      )
      if (viewing?.id === p.id) setViewing(updated)
    } catch (err: any) {
      setError(err?.message ?? "Failed to update partner status.")
    } finally {
      setSaving(false)
    }
  }

  function onDeletePartner(id: string) {
    const partner = rows?.find((r) => r.id === id) ?? null
    if (partner) setDeletePartnerTarget(partner)
  }

  async function confirmDeletePartner() {
    const partner = deletePartnerTarget
    if (!partner) return
    setError(null)
    setDeletingPartnerId(partner.id)
    try {
      await deleteRtoPartner(partner.id)
      setRows((prev) => (prev ? prev.filter((r) => r.id !== partner.id) : prev))
      if (viewing?.id === partner.id) setViewing(null)
      setDeletePartnerTarget(null)
      addToast({ title: "RTO Partner deleted", variant: "success" })
    } catch (err: any) {
      const msg = err?.message ?? "Failed to delete RTO Partner."
      setError(msg)
      addToast({ title: "Delete failed", description: msg, variant: "destructive" })
      throw err
    } finally {
      setDeletingPartnerId(null)
    }
  }

  /* ---------- Section 7: Connected Access helpers ---------- */

  /** Price lists viewable for the connected partner + issuing RTO. */
  const connectedPriceLists = useMemo(() => {
    const partner =
      connectedPartnerId && rows
        ? rows.find((p) => p.id === connectedPartnerId)
        : null
    if (!partner) return []
    const qualIds = new Set(partner.qualificationIds)
    if (qualIds.size === 0) return []
    const catById = new Map(allPriceCats.map((c) => [c.id, c]))
    return allPriceLists
      .filter((pl) => qualIds.has(pl.qualificationId) && pl.status === "active")
      .map((pl) => {
        const qual = allQuals.find((q) => q.id === pl.qualificationId)
        const cat = catById.get(pl.priceCategoryId)
        return {
          ...pl,
          qualification: qual
            ? `${qual.code} — ${qual.title}`
            : pl.qualificationId,
          priceCategory: cat ? `${cat.code} — ${cat.name}` : pl.priceCategoryId,
        }
      })
  }, [connectedPartnerId, rows, allQuals, allPriceLists, allPriceCats])

  if (!rows) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading RTO partners" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            RTO Partners
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            RTO Partner directory · {visible.length} partners
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success">Live data</Badge>
          <Button size="sm" onClick={() => setCreating(true)}>
            Add RTO Partner
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="relative w-full md:w-96">
          <input
            type="search"
            placeholder="Search company, trading name, ABN, contact, email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={inputCls}
          />
        </div>
      </div>

      <DataTable<RtoPartner>
        rows={visible}
        emptyMessage="No RTO partners match the current search."
        rowLabel={rtoPartnerLabel}
        sortConfig={sort}
        onSortChange={(key) => {
          if (sort?.key === key) {
            setSort({ key, dir: sort.dir === "asc" ? "desc" : "asc" })
          } else {
            setSort({ key, dir: "asc" })
          }
        }}
        columns={COLUMNS.map((c) => ({
          ...c,
          render: (p: RtoPartner) => {
            switch (c.key) {
              case "companyName":
                return <span className="font-medium">{p.companyName}</span>
              case "tradingName":
                return <span>{p.tradingName ?? "—"}</span>
              case "abn":
                return <span className="text-muted-foreground">{p.abn ?? "—"}</span>
              case "contactPerson":
                return <span>{p.contactPerson ?? "—"}</span>
              case "mobileNumber":
                return <span className="font-mono text-muted-foreground">{p.mobileNumber ?? "—"}</span>
              case "whatsAppNumber":
                return <span className="font-mono text-muted-foreground">{p.whatsAppNumber ?? "—"}</span>
              case "emailAddress":
                return (
                  <span className="text-muted-foreground truncate" title={p.emailAddress ?? ""}>
                    {p.emailAddress ?? "—"}
                  </span>
                )
              case "website":
                return p.website ? (
                  <a
                    href={p.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline underline-offset-4 hover:underline text-sm"
                  >
                    Website
                  </a>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )
              case "note":
                return <span className="text-muted-foreground">{p.note ?? "—"}</span>
              case "actions":
                return (
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setCompanyName(p.companyName)
                        setTradingName(p.tradingName ?? "")
                        setAbn(p.abn ?? "")
                        setContactPerson(p.contactPerson ?? "")
                        setMobileNumber(p.mobileNumber ?? "")
                        setWhatsAppNumber(p.whatsAppNumber ?? "")
                        setEmailAddress(p.emailAddress ?? "")
                        setWebsite(p.website ?? "")
                        setNote(p.note ?? "")
                        setSelectedQualIds(p.qualificationIds ?? [])
                        setStatus(p.status)
                        setEditing(p)
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant={p.status === "active" ? "destructive" : "default"}
                      onClick={() => toggleStatus(p)}
                    >
                      {p.status === "active" ? "Deactivate" : "Activate"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setConnectedPartnerId(p.id)
                        setConnectedIssuingRtoId(null)
                        setViewing(p)
                      }}
                    >
                      View
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => onDeletePartner(p.id)}
                      disabled={deletingPartnerId === p.id}
                    >
                      {deletingPartnerId === p.id ? "Deleting…" : "Delete"}
                    </Button>
                  </div>
                )
              default:
                return null
            }
          },
        }))}
      />

      <Dialog
        open={creating}
        onClose={() => setCreating(false)}
        title="Add RTO Partner"
        description="Company Name is required. Qualifications can be attached below and are stored on the partner record."
      >
        <form onSubmit={onCreate} className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="rtop-company" className="text-sm font-medium">
              Company Name
            </label>
            <input
              id="rtop-company"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Acme Training Partners Pty Ltd"
              className={inputCls}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="rtop-trading" className="text-sm font-medium">
                Trading Name
              </label>
              <input
                id="rtop-trading"
                value={tradingName}
                onChange={(e) => setTradingName(e.target.value)}
                placeholder="Acme Training"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rtop-abn" className="text-sm font-medium">
                ABN
              </label>
              <input
                id="rtop-abn"
                value={abn}
                onChange={(e) => setAbn(e.target.value)}
                placeholder="12 345 678 901"
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="rtop-contact" className="text-sm font-medium">
                Contact Person
              </label>
              <input
                id="rtop-contact"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                placeholder="Jane Smith"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rtop-mobile" className="text-sm font-medium">
                Mobile Number
              </label>
              <input
                id="rtop-mobile"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="0400 000 000"
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="rtop-whatsapp" className="text-sm font-medium">
                WhatsApp Number
              </label>
              <input
                id="rtop-whatsapp"
                value={whatsAppNumber}
                onChange={(e) => setWhatsAppNumber(e.target.value)}
                placeholder="0400 000 000"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rtop-email" className="text-sm font-medium">
                Email Address
              </label>
              <input
                id="rtop-email"
                value={emailAddress}
                onChange={(e) => setEmailAddress(e.target.value)}
                placeholder="jane@acme.example.com"
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="rtop-website" className="text-sm font-medium">
                Website
              </label>
              <input
                id="rtop-website"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://acme.example.edu"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rtop-status" className="text-sm font-medium">
                Status
              </label>
              <select
                id="rtop-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as "active" | "inactive")}
                className={inputCls}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="rtop-note" className="text-sm font-medium">
              Note
            </label>
            <textarea
              id="rtop-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              className={inputCls}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rtop-quals" className="text-sm font-medium">
              Qualifications (attach to partner)
            </label>
            <SearchableSelect
              multiple
              value={selectedQualIds}
              options={allQuals.map((q) => ({
                id: q.id,
                label: `${q.code} — ${q.title}`,
              }))}
              onChange={(v) => setSelectedQualIds(Array.isArray(v) ? v : [v])}
              placeholder="Select qualifications"
            />
            <p className="text-xs text-muted-foreground">
              Select one or more qualifications for this partner.
            </p>
          </div>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreating(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Adding…" : "Add RTO Partner"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title="Edit RTO Partner"
        description={editing ? `Company: ${editing.companyName}` : undefined}
      >
        <form onSubmit={(e) => onUpdate(e, editing!)} className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="ertop-company" className="text-sm font-medium">
              Company Name
            </label>
            <input
              id="ertop-company"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="ertop-trading" className="text-sm font-medium">
                Trading Name
              </label>
              <input
                id="ertop-trading"
                value={tradingName}
                onChange={(e) => setTradingName(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ertop-abn" className="text-sm font-medium">
                ABN
              </label>
              <input
                id="ertop-abn"
                value={abn}
                onChange={(e) => setAbn(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="ertop-contact" className="text-sm font-medium">
                Contact Person
              </label>
              <input
                id="ertop-contact"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ertop-mobile" className="text-sm font-medium">
                Mobile Number
              </label>
              <input
                id="ertop-mobile"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="ertop-whatsapp" className="text-sm font-medium">
                WhatsApp Number
              </label>
              <input
                id="ertop-whatsapp"
                value={whatsAppNumber}
                onChange={(e) => setWhatsAppNumber(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ertop-email" className="text-sm font-medium">
                Email Address
              </label>
              <input
                id="ertop-email"
                value={emailAddress}
                onChange={(e) => setEmailAddress(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="ertop-website" className="text-sm font-medium">
                Website
              </label>
              <input
                id="ertop-website"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ertop-status" className="text-sm font-medium">
                Status
              </label>
              <select
                id="ertop-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as "active" | "inactive")}
                className={inputCls}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ertop-note" className="text-sm font-medium">
              Note
            </label>
            <textarea
              id="ertop-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ertop-quals" className="text-sm font-medium">
              Qualifications (attached to partner)
            </label>
            <SearchableSelect
              multiple
              value={selectedQualIds}
              options={allQuals.map((q) => ({
                id: q.id,
                label: `${q.code} — ${q.title}`,
              }))}
              onChange={(v) => setSelectedQualIds(Array.isArray(v) ? v : [v])}
              placeholder="Select qualifications"
            />
            <p className="text-xs text-muted-foreground">
              Select one or more qualifications for this partner.
            </p>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save RTO Partner"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Section 6 + 7: View dialog — partner details + Connected Access price list. */}
      <Dialog
        open={viewing !== null}
        onClose={() => setViewing(null)}
        title={viewing ? rtoPartnerLabel(viewing) : "RTO Partner"}
        description={viewing?.companyName}
      >
        {viewing && (
          <div className="space-y-3 text-sm">
            <div className="grid gap-2 sm:grid-cols-2 text-sm">
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Company Name</p>
                <p className="font-medium">{viewing.companyName}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Trading Name</p>
                <p className="font-medium">{viewing.tradingName ?? "—"}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">ABN</p>
                <p className="text-muted-foreground">{viewing.abn ?? "—"}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Contact Person</p>
                <p>{viewing.contactPerson ?? "—"}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Mobile Number</p>
                <p className="font-mono text-muted-foreground">{viewing.mobileNumber ?? "—"}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">WhatsApp Number</p>
                <p className="font-mono text-muted-foreground">{viewing.whatsAppNumber ?? "—"}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Email Address</p>
                <p className="text-muted-foreground truncate" title={viewing.emailAddress ?? ""}>
                  {viewing.emailAddress ?? "—"}
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Website</p>
                {viewing.website ? (
                  <a href={viewing.website} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                    {viewing.website}
                  </a>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </div>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Note</p>
              <p className="text-muted-foreground">{viewing.note ?? "—"}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Qualifications (attached)</p>
              {viewing.qualificationIds.length === 0 ? (
                <p className="text-muted-foreground">None attached.</p>
              ) : (
                <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
                  {viewing.qualificationIds.map((qid) => {
                    const q = allQuals.find((x) => x.id === qid)
                    return (
                      <li key={qid}>
                        {q ? qualificationLabel(q) : qid}
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Status: {viewing.status === "active" ? "Active" : "Inactive"}
            </p>

            {/* ---------- Section 7: Connected Access ---------- */}
            <div className="pt-4 border-t">
              <h3 className="font-semibold text-sm mb-2">Connected Access — Price List</h3>
              <p className="text-xs text-muted-foreground mb-3">
                View this partner's price list. Select the partner and the
                issuing RTO; active price lists for the partner's qualifications
                are shown below.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 items-end mb-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">RTO Partner</label>
                  <select
                    value={connectedPartnerId ?? ""}
                    onChange={(e) => {
                      setConnectedPartnerId(e.target.value || null)
                      setConnectedIssuingRtoId(null)
                    }}
                    className={inputCls}
                  >
                    <option value="">Select partner…</option>
                    {rows.map((p) => (
                      <option key={p.id} value={p.id}>
                        {rtoPartnerLabel(p)}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-muted-foreground">
                    Contains the RTO Partner itself (defaults to {viewing.companyName}).
                  </p>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Issuing RTO</label>
                  <SearchableSelect
                    value={connectedIssuingRtoId ?? ""}
                    options={allRtos.map((r) => ({
                      id: r.id,
                      label: `${r.tradingName} (${r.rtoCode})`,
                    }))}
                    onChange={(v) => setConnectedIssuingRtoId(Array.isArray(v) ? (v[0] ?? null) : (v ?? null))}
                    placeholder="Select issuing RTO…"
                  />
                </div>
              </div>

              {connectedPriceLists.length === 0 ? (
                <div className="rounded-lg border p-3 bg-muted/40">
                  <p className="text-sm text-muted-foreground">
                    No active price lists found for the selected partner's
                    qualifications (and issuing RTO, if set). Attach
                    qualifications to the partner, or create price lists for
                    them, to see prices here.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr>
                        <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Qualification
                        </th>
                        <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Price Category
                        </th>
                        <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Amount
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {connectedPriceLists.map((pl) => (
                        <tr key={pl.id} className="border-t">
                          <td className="px-3 py-2">{pl.qualification}</td>
                          <td className="px-3 py-2">{pl.priceCategory}</td>
                          <td className="px-3 py-2 text-right font-mono">
                            AUD {pl.amount.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <p className="text-xs text-muted-foreground">
              Created: {formatDateTime(viewing.createdAt)} · Updated: {formatDateTime(viewing.updatedAt)}
            </p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setCompanyName(viewing.companyName)
                  setTradingName(viewing.tradingName ?? "")
                  setAbn(viewing.abn ?? "")
                  setContactPerson(viewing.contactPerson ?? "")
                  setMobileNumber(viewing.mobileNumber ?? "")
                  setWhatsAppNumber(viewing.whatsAppNumber ?? "")
                  setEmailAddress(viewing.emailAddress ?? "")
                  setWebsite(viewing.website ?? "")
                  setNote(viewing.note ?? "")
                  setSelectedQualIds(viewing.qualificationIds ?? [])
                  setStatus(viewing.status)
                  setEditing(viewing)
                  setViewing(null)
                }}
              >
                Edit
              </Button>
              <Button
                size="sm"
                variant={viewing.status === "active" ? "destructive" : "default"}
                onClick={() => toggleStatus(viewing)}
              >
                {viewing.status === "active" ? "Deactivate" : "Activate"}
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => onDeletePartner(viewing.id)}
                disabled={deletingPartnerId === viewing.id}
              >
                {deletingPartnerId === viewing.id ? "Deleting…" : "Delete"}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={deletePartnerTarget !== null}
        onClose={() => {
          if (deletingPartnerId) return
          setDeletePartnerTarget(null)
        }}
        onConfirm={confirmDeletePartner}
        title="Delete RTO Partner"
        description={
          deletePartnerTarget
            ? `Delete RTO Partner "${deletePartnerTarget.companyName}"? This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete partner"
        variant="destructive"
        loading={deletingPartnerId !== null}
      />
    </div>
  )
}
