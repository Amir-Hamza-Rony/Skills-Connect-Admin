"use client"
import { useEffect, useRef, useState, type FormEvent, useMemo } from "react"
import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ApplicantEditDialog } from "@/components/applicant-edit-dialog"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { useAuth } from "@/lib/auth"
import { hasPermission } from "@/lib/permissions"
import { ApiError } from "@/lib/api"
import { useToast } from "@/components/toast"
import { createClient, deleteClient, listClientsPage } from "@/lib/ops-store"
import { listAgents, agentLabel } from "@/lib/store"
import { safeString, safeStringChain, unobject } from "@/lib/format"
import type { Agent, Client } from "@/lib/types"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

const SERVICES: string[] = [
  "RPL",
  "Online",
  "Classroom",
  "Blended",
  "Skill Assessment",
  "Visa Services",
  "Licensing",
]

/** Canonical display name: Given Name/s + Surname, falling back to the legacy
 * legalName / preferredName for the 894 pre-existing clients. No migration is
 * performed; legacy records render their stored legalName. */
export function applicantName(c: Client | null | undefined): string {
  if (!c) return "—"
  const g = safeString(c.givenNames, "")
  const s = safeString(c.surname, "")
  const canon = g ? (s ? `${g} ${s}` : g) : s
  return safeStringChain("—", canon, c.legalName, c.preferredName)
}

export function ClientsPage() {
  const { user: me, permissions } = useAuth()
  const canManageClients = hasPermission(permissions, "clients.manage")
  const { addToast } = useToast()
  const [rows, setRows] = useState<Client[] | null>(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const PAGE_SIZE = 50
  const [agents, setAgents] = useState<Agent[]>([])
  const [creating, setCreating] = useState(false)
  const [givenNames, setGivenNames] = useState("")
  const [surname, setSurname] = useState("")
  const [phone, setPhone] = useState("")
  const [email, setEmail] = useState("")
  const [dob, setDob] = useState("")
  const [visaStatus, setVisaStatus] = useState("")
  const [address, setAddress] = useState("")
  const [sourceAgentId, setSourceAgentId] = useState("")
  const [agentGroup, setAgentGroup] = useState<"inhouse" | "external">("inhouse")
  const [notes, setNotes] = useState("")
  const [courseName, setCourseName] = useState("")
  const [enrolmentDate, setEnrolmentDate] = useState("")
  const [gender, setGender] = useState<"Male" | "Female" | "Other" | "">("")
  const [nationality, setNationality] = useState("")
  const [ecName, setEcName] = useState("")
  const [ecRelationship, setEcRelationship] = useState("")
  const [ecMobile, setEcMobile] = useState("")
  const [citizenResident, setCitizenResident] = useState<"Yes" | "No" | "">("")
  const [services, setServices] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deletingClientId, setDeletingClientId] = useState<string | null>(null)
  const [deleteClientTarget, setDeleteClientTarget] = useState<Client | null>(null)
  const [editTarget, setEditTarget] = useState<Client | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    void listAgents()
      .then(setAgents)
      .catch(() => setAgents([]))
  }, [])

  const lastSearch = useRef(debouncedSearch)
  useEffect(() => {
    let cancelled = false
    const searchChanged = lastSearch.current !== debouncedSearch
    lastSearch.current = debouncedSearch
    const effectivePage = searchChanged ? 1 : page
    if (searchChanged && page !== 1) setPage(1)
    setListLoading(true)
    setListError(null)
    void (async () => {
      try {
        const res = await listClientsPage({
          search: debouncedSearch || undefined,
          page: effectivePage,
          pageSize: PAGE_SIZE,
        })
        if (cancelled) return
        setRows(res.items)
        setTotal(res.total)
        setPages(res.pages)
      } catch (err: any) {
        if (cancelled) return
        setRows([])
        setTotal(0)
        setPages(1)
        setListError(err instanceof ApiError ? err.message : "Applicants could not be loaded.")
      } finally {
        if (!cancelled) setListLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [debouncedSearch, page, reloadKey])

  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents])
  const salesAgents = useMemo(
    () => agents.filter((a) => a.active),
    [agents],
  )

  // Grouped agent options for the Sales Agent dropdown (A2). No reliable
  // In-House vs External marker exists on current records, so both groups
  // list all active agents (with a note in the form) instead of fabricating
  // a classification.
  const inhouseAgents = salesAgents
  const externalAgents = salesAgents
  const groupedSalesAgents = agentGroup === "external" ? externalAgents : inhouseAgents

  useEffect(() => {
    setSourceAgentId("")
  }, [agentGroup])

  function toggleService(value: string) {
    setServices((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value],
    )
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!givenNames.trim() || !phone.trim() || !email.trim()) {
      setError("Given Name/s, phone, and email are required.")
      return
    }
    setSaving(true)
    try {
      await createClient({
        legalName: givenNames.trim(),
        preferredName: "",
        givenNames: givenNames.trim(),
        surname: surname.trim() || null,
        email: email.trim(),
        phone: phone.trim() || undefined,
        dob: dob.trim() || null,
        visaStatus: visaStatus.trim() || null,
        addresses: address.trim()
          ? [
              {
                label: "Home",
                street: address.trim(),
                city: "",
                state: "",
                postalCode: "",
                country: "Australia",
                primary: true,
              },
            ]
          : [],
        status: "Active",
        sourceAgentId: sourceAgentId || null,
        notes: notes.trim(),
        courseName: courseName.trim() || null,
        enrolmentDate: enrolmentDate.trim() || null,
        gender: gender || null,
        nationality: nationality.trim() || null,
        emergencyContact: {
          name: ecName.trim() || null,
          relationship: ecRelationship.trim() || null,
          mobile: ecMobile.trim() || null,
        },
        citizenResident: citizenResident || null,
        services: services.length ? services : null,
        contacts: [
          { label: "Mobile", type: "phone", value: phone.trim(), primary: true },
          { label: "Email", type: "email", value: email.trim(), primary: true },
        ],
      }, me?.id ?? "preview-user")
      setReloadKey((k) => k + 1)
      setCreating(false)
      setGivenNames("")
      setSurname("")
      setPhone("")
      setEmail("")
      setDob("")
      setVisaStatus("")
      setAddress("")
      setSourceAgentId("")
      setNotes("")
      setCourseName("")
      setEnrolmentDate("")
      setGender("")
      setNationality("")
      setEcName("")
      setEcRelationship("")
      setEcMobile("")
      setCitizenResident("")
      setServices([])
      addToast({ title: "Applicant created", variant: "success" })
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : err?.message ?? "Applicant could not be created.")
      addToast({ title: "Create failed", description: err instanceof ApiError ? err.message : "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  function deleteClientRecord(c: Client) {
    setDeleteClientTarget(c)
  }

  async function confirmDeleteClient() {
    const c = deleteClientTarget
    if (!c) return
    setDeletingClientId(c.id)
    setError(null)
    try {
      await deleteClient(c.id)
      setRows((prev) => prev?.filter((r) => r.id !== c.id) ?? null)
      setDeleteClientTarget(null)
      addToast({ title: "Applicant deleted", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to delete applicant.")
      addToast({ title: "Delete failed", description: err?.message ?? "Unknown error", variant: "destructive" })
      throw err
    } finally {
      setDeletingClientId(null)
    }
  }

  if (!rows) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading applicants" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Applicants</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            One record per applicant — never duplicated per certificate · {total} applicants
            {listLoading ? " · updating…" : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">Live data</Badge>
          <Button size="sm" onClick={() => setCreating(true)}>
            Add Applicant
          </Button>
        </div>
      </div>

      <div className="pb-4">
        <input
          aria-label="Search applicants"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, email or phone…"
          className={`${inputCls} w-full sm:max-w-md`}
        />
      </div>

      {listError && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <span className="text-destructive">{listError}</span>
          <Button size="sm" variant="outline" onClick={() => setReloadKey((k) => k + 1)}>
            Retry
          </Button>
        </div>
      )}

      <DataTable<Client>
        rows={rows}
        emptyMessage="No applicants yet — add the first one."
        rowLabel={(c) => applicantName(c)}
        columns={[
          {
            key: "applicant",
            label: "Applicant",
            sticky: "left",
            render: (c) => (
              <span>
                <Link
                  href={`/clients/${c.id}`}
                  className="font-medium text-primary underline-offset-4 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                >
                  {applicantName(c)}
                </Link>
                <span className="block text-xs text-muted-foreground">
                  {unobject(c.phone) !== "—" && c.phone ? c.phone : unobject(c.email)}
                </span>
              </span>
            ),
          },
          { key: "email", label: "Email", render: (c) => unobject(c.email) },
          {
            key: "agent",
            label: "Sales agent",
            render: (c) =>
              c.sourceAgentId ? agentLabel(agentById.get(c.sourceAgentId)) : "—",
          },
          {
            key: "status",
            label: "Status",
            render: (c) =>
              c.status === "Active" ? (
                <Badge variant="success">Active</Badge>
              ) : (
                <Badge variant="warning">{c.status || "Unknown"}</Badge>
              ),
          },
          {
            key: "actions",
            label: "Actions",
            render: (c) => (
              <div className="flex items-center gap-2">
                {canManageClients && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setEditTarget(c)}
                  >
                    Edit
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => deleteClientRecord(c)}
                  disabled={deletingClientId === c.id}
                >
                  {deletingClientId === c.id ? "Deleting…" : "Delete"}
                </Button>
              </div>
            ),
          },
        ]}
      />

      {pages > 1 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground">
            Page {page} of {pages} · {total} applicants
          </span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1 || listLoading} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              Previous
            </Button>
            <Button size="sm" variant="outline" disabled={page >= pages || listLoading} onClick={() => setPage((p) => Math.min(pages, p + 1))}>
              Next
            </Button>
          </div>
        </div>
      )}

      <Dialog
        open={creating}
        onClose={() => setCreating(false)}
        title="Add Applicant"
        description="Created once — certificates attach as separate enrolments."
      >
        <form onSubmit={onCreate} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="c-given" className="text-sm font-medium">Given Name/s</label>
              <input id="c-given" value={givenNames} onChange={(e) => setGivenNames(e.target.value)} placeholder="Enter given name (e.g. Sarah Jane)" className={inputCls} required />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="c-surname" className="text-sm font-medium">Surname</label>
              <input id="c-surname" value={surname} onChange={(e) => setSurname(e.target.value)} placeholder="Enter surname (e.g. Citizen)" className={inputCls} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="c-phone" className="text-sm font-medium">Phone Number/s</label>
              <input id="c-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="04xx xxx xxx" className={inputCls} required />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="c-email" className="text-sm font-medium">Email Address</label>
              <input id="c-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="applicant@example.com" className={inputCls} required />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="c-dob" className="text-sm font-medium">Date of Birth</label>
              <input id="c-dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="c-visa" className="text-sm font-medium">Visa Status</label>
              <input id="c-visa" value={visaStatus} onChange={(e) => setVisaStatus(e.target.value)} placeholder="e.g. Citizen, PR, Student Visa" className={inputCls} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="c-course" className="text-sm font-medium">Course Name / Directory</label>
              <input id="c-course" value={courseName} onChange={(e) => setCourseName(e.target.value)} placeholder="Enter course name (e.g. Certificate III)" className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="c-enrolment" className="text-sm font-medium">Enrolment Date</label>
              <input id="c-enrolment" type="date" value={enrolmentDate} onChange={(e) => setEnrolmentDate(e.target.value)} className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="c-gender" className="text-sm font-medium">Gender</label>
              <select id="c-gender" value={gender} onChange={(e) => setGender(e.target.value as "Male" | "Female" | "Other" | "")} className={inputCls}>
                <option value="">Select…</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="c-nationality" className="text-sm font-medium">Nationality</label>
              <input id="c-nationality" value={nationality} onChange={(e) => setNationality(e.target.value)} placeholder="e.g. Australian" className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="c-citizen" className="text-sm font-medium">Citizen or Permanent Resident?</label>
              <select id="c-citizen" value={citizenResident} onChange={(e) => setCitizenResident(e.target.value as "Yes" | "No" | "")} className={inputCls}>
                <option value="">Select…</option>
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-block font-medium">Emergency Contact</label>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Name</label>
                <input id="c-ec-name" value={ecName} onChange={(e) => setEcName(e.target.value)} placeholder="Enter contact person name" className={inputCls} />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Relationship</label>
                <input id="c-ec-rel" value={ecRelationship} onChange={(e) => setEcRelationship(e.target.value)} placeholder="Enter relationship (e.g. Parent)" className={inputCls} />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Mobile</label>
                <input id="c-ec-mobile" value={ecMobile} onChange={(e) => setEcMobile(e.target.value)} placeholder="04xx xxx xxx" className={inputCls} />
              </div>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Services (multi-select)</label>
            <div className="grid gap-2 sm:grid-cols-3">
              {SERVICES.map((svc) => (
                <label key={svc} className="flex items-center gap-2 p-2 border rounded-md cursor-pointer hover:bg-accent/50 text-sm select-none">
                  <input
                    type="checkbox"
                    checked={services.includes(svc)}
                    onChange={() => toggleService(svc)}
                    className="rounded text-primary"
                  />
                  {svc}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Multi-select: an applicant may require more than one service (e.g.
              RPL and Visa Services).
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="c-addr" className="text-sm font-medium">Address</label>
            <input id="c-addr" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Enter address (street, city, state)" className={inputCls} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="c-agent-group" className="text-sm font-medium">Agent group</label>
              <div className="flex gap-2">
                <label className="inline-flex items-center gap-2 border rounded-md px-3 py-2 cursor-pointer">
                  <input
                    type="radio"
                    name="c-agent-group"
                    value="inhouse"
                    checked={agentGroup === "inhouse"}
                    onChange={() => setAgentGroup("inhouse")}
                    className="form-radio"
                  />
                  <span className="text-xs font-medium">In-House Sales Team</span>
                </label>
                <label className="inline-flex items-center gap-2 border rounded-md px-3 py-2 cursor-pointer">
                  <input
                    type="radio"
                    name="c-agent-group"
                    value="external"
                    checked={agentGroup === "external"}
                    onChange={() => setAgentGroup("external")}
                    className="form-radio"
                  />
                  <span className="text-xs font-medium">External Agents</span>
                </label>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Agent classification (In-House vs External) is not stored on
                current records — both groups list all active agents.
              </p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="c-agent" className="text-sm font-medium">Sales / closing agent</label>
              <SearchableSelect
                id="c-agent"
                aria-label="Sales / closing agent"
                value={sourceAgentId}
                options={groupedSalesAgents.map((a) => ({ id: a.id, label: agentLabel(a) }))}
                onChange={(v) => setSourceAgentId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
                placeholder={agentGroup === "external" ? "Select external agent…" : "Select sales agent…"}
                emptyMessage="No agents match your search"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="c-notes" className="text-sm font-medium">Notes</label>
              <input id="c-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Enter preferences (optional)" className={inputCls} />
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">{error}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreating(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Adding…" : "Add Applicant"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ApplicantEditDialog
        open={editTarget !== null}
        client={editTarget}
        agents={agents}
        onClose={() => setEditTarget(null)}
        onSaved={(updated) => {
          setRows((prev) =>
            prev ? prev.map((r) => (r.id === updated.id ? updated : r)) : prev,
          )
          setReloadKey((k) => k + 1)
        }}
      />

      <ConfirmDialog
        open={deleteClientTarget !== null}
        onClose={() => {
          if (deletingClientId) return
          setDeleteClientTarget(null)
        }}
        onConfirm={confirmDeleteClient}
        title="Delete applicant"
        description={
          deleteClientTarget
            ? `Delete applicant ${safeStringChain("-", deleteClientTarget.givenNames, deleteClientTarget.surname, deleteClientTarget.legalName)}? This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete applicant"
        variant="destructive"
        loading={deletingClientId !== null}
      />
    </div>
  )
}
