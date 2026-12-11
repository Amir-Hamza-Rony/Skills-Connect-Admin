"use client"
import { useEffect, useState, type FormEvent, useMemo } from "react"
import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { useAuth } from "@/lib/auth"
import { createClient, listClients, primaryPhone } from "@/lib/ops-store"
import { listAgents, agentLabel } from "@/lib/store"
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
  const g = (c.givenNames ?? "").trim()
  const s = (c.surname ?? "").trim()
  const canon = g ? (s ? `${g} ${s}` : g) : s
  return canon || c.legalName || c.preferredName || "—"
}

export function ClientsPage() {
  const { user: me } = useAuth()
  const [rows, setRows] = useState<Client[] | null>(null)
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

  useEffect(() => {
    void (async () => {
      setRows(await listClients())
      setAgents(await listAgents())
    })()
  }, [])

  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents])
  const salesAgents = useMemo(
    () => agents.filter((a) => a.type === "sales_closing" && a.active),
    [agents],
  )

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
      const created = await createClient({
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
      setRows((prev) => (prev ? [created, ...prev] : [created]))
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
    } finally {
      setSaving(false)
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
            One record per applicant — never duplicated per certificate · {rows.length} applicants
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">Live data</Badge>
          <Button size="sm" onClick={() => setCreating(true)}>
            Add Applicant
          </Button>
        </div>
      </div>

      <DataTable<Client>
        rows={rows}
        emptyMessage="No applicants yet — add the first one."
        rowLabel={(c) => applicantName(c)}
        columns={[
          {
            key: "applicant",
            label: "Applicant",
            render: (c) => (
              <span>
                <Link
                  href={`/clients/${c.id}`}
                  className="font-medium text-primary underline-offset-4 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                >
                  {applicantName(c)}
                </Link>
                <span className="block text-xs text-muted-foreground">
                  {primaryPhone(c) || c.email}
                </span>
              </span>
            ),
          },
          { key: "email", label: "Email" },
          {
            key: "agent",
            label: "Sales agent",
            render: (c) =>
              c.sourceAgentId ? (agentById.get(c.sourceAgentId)?.name ?? "—") : "—",
          },
          {
            key: "status",
            label: "Status",
            render: (c) =>
              c.status === "Active" ? (
                <Badge variant="success">Active</Badge>
              ) : (
                <Badge variant="warning">{c.status}</Badge>
              ),
          },
        ]}
      />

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
            <div className="space-y-1.5">
              <label htmlFor="c-agent" className="text-sm font-medium">Sales / closing agent</label>
              <SearchableSelect
                value={sourceAgentId}
                options={salesAgents.map((a) => ({ id: a.id, label: agentLabel(a) }))}
                onChange={(v) => setSourceAgentId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))}
                placeholder="Select…"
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
    </div>
  )
}
