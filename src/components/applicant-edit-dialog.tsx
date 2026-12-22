"use client"
import { useEffect, useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Dialog } from "@/components/dialog"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { useToast } from "@/components/toast"
import { getClient, updateClient } from "@/lib/ops-store"
import { agentLabel } from "@/lib/store"
import {
  primaryAddressStreet,
  syncPrimaryContacts,
  updatedPrimaryAddresses,
} from "@/lib/client-edit"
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

export interface ApplicantEditDialogProps {
  open: boolean
  client: Client | null
  agents: Agent[]
  onClose: () => void
  onSaved?: (client: Client) => void
}

/**
 * Edit dialog for an applicant record. Saves through PATCH /api/clients/[id]
 * and shows a success toast only after the API confirms persistence.
 */
export function ApplicantEditDialog({
  open,
  client,
  agents,
  onClose,
  onSaved,
}: ApplicantEditDialogProps) {
  const { addToast } = useToast()
  const [givenNames, setGivenNames] = useState("")
  const [surname, setSurname] = useState("")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [status, setStatus] = useState("Active")
  const [sourceAgentId, setSourceAgentId] = useState("")
  const [dob, setDob] = useState("")
  const [visaStatus, setVisaStatus] = useState("")
  const [courseName, setCourseName] = useState("")
  const [enrolmentDate, setEnrolmentDate] = useState("")
  const [gender, setGender] = useState<"Male" | "Female" | "Other" | "">("")
  const [nationality, setNationality] = useState("")
  const [citizenResident, setCitizenResident] = useState<"Yes" | "No" | "">("")
  const [ecName, setEcName] = useState("")
  const [ecRelationship, setEcRelationship] = useState("")
  const [ecMobile, setEcMobile] = useState("")
  const [address, setAddress] = useState("")
  const [services, setServices] = useState<string[]>([])
  const [notes, setNotes] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [detail, setDetail] = useState<Client | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  // List rows omit detail fields (contacts, addresses, dob, ...). Load the full
  // record before editing so a save never clears fields that were not shown.
  useEffect(() => {
    if (!open || !client) {
      setDetail(null)
      setDetailLoading(false)
      return
    }
    let cancelled = false
    const hasDetail =
      Array.isArray(client.contacts) && Array.isArray(client.addresses)
    if (hasDetail) {
      setDetail(client)
      setDetailLoading(false)
      return
    }
    setDetail(null)
    setDetailLoading(true)
    void getClient(client.id)
      .then((full) => {
        if (cancelled) return
        setDetail(full ?? client)
        setDetailLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setDetail(client)
        setDetailLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, client])

  const activeClient = detail

  useEffect(() => {
    if (!open || !activeClient) return
    setGivenNames(activeClient.givenNames ?? "")
    setSurname(activeClient.surname ?? "")
    setEmail(activeClient.email ?? "")
    setPhone(activeClient.phone ?? "")
    setStatus(activeClient.status || "Active")
    setSourceAgentId(activeClient.sourceAgentId ?? "")
    setDob(activeClient.dob ? String(activeClient.dob).slice(0, 10) : "")
    setVisaStatus(activeClient.visaStatus ?? "")
    setCourseName(activeClient.courseName ?? "")
    setEnrolmentDate(activeClient.enrolmentDate ? String(activeClient.enrolmentDate).slice(0, 10) : "")
    setGender(activeClient.gender ?? "")
    setNationality(activeClient.nationality ?? "")
    setCitizenResident(activeClient.citizenResident ?? "")
    setEcName(activeClient.emergencyContact?.name ?? "")
    setEcRelationship(activeClient.emergencyContact?.relationship ?? "")
    setEcMobile(activeClient.emergencyContact?.mobile ?? "")
    setAddress(primaryAddressStreet(activeClient))
    setServices(Array.isArray(activeClient.services) ? activeClient.services : [])
    setNotes(activeClient.notes ?? "")
    setError(null)
    setSaving(false)
  }, [open, activeClient])

  if (!client || !activeClient) return null

  const statusOptions = Array.from(
    new Set(["Active", "Prospect", ...(activeClient.status ? [activeClient.status] : [])]),
  )
  const agentOptions = [
    { id: "", label: "Unassigned" },
    ...agents
      .slice()
      .sort((a, b) => agentLabel(a).localeCompare(agentLabel(b)))
      .map((a) => ({ id: a.id, label: agentLabel(a) })),
  ]
  if (sourceAgentId && !agents.some((a) => a.id === sourceAgentId)) {
    agentOptions.push({
      id: sourceAgentId,
      label: `Unassigned agent ${sourceAgentId.slice(-4)}`,
    })
  }

  function toggleService(value: string) {
    setServices((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value],
    )
  }

  async function onSave(e: FormEvent) {
    e.preventDefault()
    if (!activeClient || detailLoading) return
    setError(null)
    if (!email.trim()) {
      setError("Email is required.")
      return
    }
    setSaving(true)
    try {
      const nextGiven = givenNames.trim()
      const nextSurname = surname.trim()
      const fullName =
        [nextGiven, nextSurname].filter(Boolean).join(" ") || activeClient.legalName || ""
      const initialStreet = primaryAddressStreet(activeClient)
      const initialEmail = (activeClient.email ?? "").toLowerCase()
      const initialPhone = activeClient.phone ?? ""

      const patch: Record<string, unknown> = {
        legalName: fullName || activeClient.legalName || nextGiven || nextSurname,
        givenNames: nextGiven || null,
        surname: nextSurname || null,
        email: email.trim(),
        phone: phone.trim(),
        status,
        sourceAgentId: sourceAgentId || null,
        notes: notes.trim(),
        dob: dob.trim() || null,
        visaStatus: visaStatus.trim() || null,
        courseName: courseName.trim() || null,
        enrolmentDate: enrolmentDate.trim() || null,
        gender: gender || null,
        nationality: nationality.trim() || null,
        citizenResident: citizenResident || null,
        emergencyContact: {
          name: ecName.trim() || null,
          relationship: ecRelationship.trim() || null,
          mobile: ecMobile.trim() || null,
        },
        services: services.length ? services : null,
      }

      if (address.trim() !== initialStreet) {
        patch.addresses = updatedPrimaryAddresses(activeClient, address)
      }
      if (
        email.trim().toLowerCase() !== initialEmail ||
        phone.trim() !== initialPhone
      ) {
        patch.contacts = syncPrimaryContacts(activeClient.contacts, email, phone)
      }

      const updated = await updateClient(activeClient.id, patch)
      addToast({ title: "Applicant updated", variant: "success" })
      onSaved?.(updated)
      onClose()
    } catch (err: any) {
      const msg =
        err?.message ?? "Applicant could not be updated."
      setError(msg)
      addToast({
        title: "Update failed",
        description: msg,
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (saving) return
        onClose()
      }}
      title="Edit Applicant"
      description="Changes are saved to the applicant record."
    >
      <form onSubmit={onSave} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="ea-given" className="text-sm font-medium">Given Name/s</label>
            <input
              id="ea-given"
              value={givenNames}
              onChange={(e) => setGivenNames(e.target.value)}
              placeholder="Given name/s"
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ea-surname" className="text-sm font-medium">Surname</label>
            <input
              id="ea-surname"
              value={surname}
              onChange={(e) => setSurname(e.target.value)}
              placeholder="Surname"
              className={inputCls}
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="ea-email" className="text-sm font-medium">Email Address</label>
            <input
              id="ea-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="applicant@example.com"
              className={inputCls}
              required
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ea-phone" className="text-sm font-medium">Phone Number/s</label>
            <input
              id="ea-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="04xx xxx xxx"
              className={inputCls}
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="ea-status" className="text-sm font-medium">Status</label>
            <select
              id="ea-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className={inputCls}
            >
              {statusOptions.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ea-agent" className="text-sm font-medium">Sales / closing agent</label>
            <SearchableSelect
              id="ea-agent"
              aria-label="Sales / closing agent"
              value={sourceAgentId}
              options={agentOptions}
              onChange={(v) =>
                setSourceAgentId(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))
              }
              placeholder="Select sales agent…"
              emptyMessage="No agents match your search"
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="ea-dob" className="text-sm font-medium">Date of Birth</label>
            <input
              id="ea-dob"
              type="date"
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ea-visa" className="text-sm font-medium">Visa Status</label>
            <input
              id="ea-visa"
              value={visaStatus}
              onChange={(e) => setVisaStatus(e.target.value)}
              placeholder="e.g. Citizen, PR, Student Visa"
              className={inputCls}
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label htmlFor="ea-course" className="text-sm font-medium">Course Name / Directory</label>
            <input
              id="ea-course"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              placeholder="Course name"
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ea-enrolment" className="text-sm font-medium">Enrolment Date</label>
            <input
              id="ea-enrolment"
              type="date"
              value={enrolmentDate}
              onChange={(e) => setEnrolmentDate(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ea-gender" className="text-sm font-medium">Gender</label>
            <select
              id="ea-gender"
              value={gender}
              onChange={(e) =>
                setGender(e.target.value as "Male" | "Female" | "Other" | "")
              }
              className={inputCls}
            >
              <option value="">Select…</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="ea-nationality" className="text-sm font-medium">Nationality</label>
            <input
              id="ea-nationality"
              value={nationality}
              onChange={(e) => setNationality(e.target.value)}
              placeholder="e.g. Australian"
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ea-citizen" className="text-sm font-medium">Citizen or Permanent Resident?</label>
            <select
              id="ea-citizen"
              value={citizenResident}
              onChange={(e) =>
                setCitizenResident(e.target.value as "Yes" | "No" | "")
              }
              className={inputCls}
            >
              <option value="">Select…</option>
              <option value="Yes">Yes</option>
              <option value="No">No</option>
            </select>
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Emergency Contact</label>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              aria-label="Emergency contact name"
              value={ecName}
              onChange={(e) => setEcName(e.target.value)}
              placeholder="Name"
              className={inputCls}
            />
            <input
              aria-label="Emergency contact relationship"
              value={ecRelationship}
              onChange={(e) => setEcRelationship(e.target.value)}
              placeholder="Relationship"
              className={inputCls}
            />
            <input
              aria-label="Emergency contact mobile"
              value={ecMobile}
              onChange={(e) => setEcMobile(e.target.value)}
              placeholder="Mobile"
              className={inputCls}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Services (multi-select)</label>
          <div className="grid gap-2 sm:grid-cols-3">
            {SERVICES.map((svc) => (
              <label
                key={svc}
                className="flex items-center gap-2 p-2 border rounded-md cursor-pointer hover:bg-accent/50 text-sm select-none"
              >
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
        </div>
        <div className="space-y-1.5">
          <label htmlFor="ea-addr" className="text-sm font-medium">Address</label>
          <input
            id="ea-addr"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Enter address (street, city, state)"
            className={inputCls}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="ea-notes" className="text-sm font-medium">Notes</label>
          <textarea
            id="ea-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Enter preferences (optional)"
            rows={2}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">{error}</p>
        )}
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={saving || detailLoading}>
            {detailLoading ? "Loading…" : saving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
