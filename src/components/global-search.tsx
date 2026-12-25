"use client"
import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Search } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Dialog } from "@/components/dialog"
import { clientDisplayName, listClients, listOrders, primaryPhone } from "@/lib/ops-store"
import { listInvoices } from "@/lib/fin-store"
import { listAgents, listQualifications, listRtos, listRtoPartners, listCertificateDeliveries, agentLabel, qualificationLabel, rtoLabel } from "@/lib/store"
import { safeString, unobject } from "@/lib/format"
import type { Agent, Client, Invoice, Order, Qualification, Rto, RtoPartner, CertificateDelivery } from "@/lib/types"

interface Hit {
  kind: string
  label: string
  sub: string
  to: string
}

const text = (value: unknown): string =>
  typeof value === "string" ? value : value == null ? "" : String(value)

/** Global search across clients, orders, invoices, qualifications (Spec §13). */
export function GlobalSearch() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [clients, setClients] = useState<Client[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [quals, setQuals] = useState<Qualification[]>([])
  const [rtos, setRtos] = useState<Rto[]>([])
  const [partners, setPartners] = useState<RtoPartner[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [certDeliveries, setCertDeliveries] = useState<CertificateDelivery[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    void (async () => {
      // Load each source independently: a 403 on one (e.g. /invoices for some
      // roles) must not reject the whole search or crash the dialog.
      const [c, o, i, q, r, a, cd, p] = await Promise.allSettled([
        listClients(),
        listOrders(),
        listInvoices(),
        listQualifications(),
        listRtos(),
        listAgents(),
        listCertificateDeliveries(),
        listRtoPartners(),
      ])
      if (cancelled) return
      const failed: string[] = []
      if (c.status === "fulfilled") setClients(c.value ?? [])
      else failed.push("applicants")
      if (o.status === "fulfilled") setOrders(o.value ?? [])
      else failed.push("enrolments")
      if (i.status === "fulfilled") setInvoices(i.value ?? [])
      else failed.push("invoices")
      if (q.status === "fulfilled") setQuals(q.value ?? [])
      else failed.push("qualifications")
      if (r.status === "fulfilled") setRtos(r.value ?? [])
      else failed.push("rtos")
      if (a.status === "fulfilled") setAgents(a.value ?? [])
      else failed.push("agents")
      // RTO Partners are indexed when the role may list rpl-partners
      // (`rplPartners.view`); for other roles the source is skipped without
      // failing the whole search.
      if (p.status === "fulfilled") setPartners(p.value ?? [])
      if (cd.status === "fulfilled") setCertDeliveries(cd.value ?? [])
      else failed.push("certificate deliveries")
      if (failed.length) setLoadError(`Some sources could not be searched: ${failed.join(", ")}.`)
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [open])

  // Ctrl/Cmd+K opens search from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen(true)
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  const hits = useMemo<Hit[]>(() => {
    const q = query.trim().toLowerCase()
    if (q.length < 2) return []
    const out: Hit[] = []
    if (/certificat/i.test(q)) {
      out.push({
        kind: "Module",
        label: "Certificates",
        sub: "Certificate Deliveries",
        to: "/certificate-deliveries",
      })
    }
    for (const c of clients) {
      const phone = primaryPhone(c)
      const displayName = clientDisplayName(c)
      const searchable = [
        displayName === "—" ? "" : displayName,
        unobject(c.legalName, ""),
        unobject(c.preferredName, ""),
        phone,
        unobject(c.email, ""),
        unobject(c.courseName, ""),
      ].map(text)
      if (searchable.some((f) => f.toLowerCase().includes(q))) {
        out.push({
          kind: "Applicant",
          label: displayName === "—" ? "Unnamed applicant" : displayName,
          sub: phone || text(unobject(c.email, "")) || "—",
          to: `/clients/${c.id}`,
        })
      }
    }
    for (const o of orders) {
      const hay = [text(o.id), text(unobject(o.enrollmentCode, ""))].filter(Boolean).join(" ").toLowerCase()
      if (hay.includes(q)) {
        out.push({ kind: "Enrolment", label: `Enrolment ${o.id.slice(-8)}`, sub: text(o.status) || "—", to: `/orders/${o.id}` })
      }
    }
    for (const i of invoices) {
      const num = text(i.invoiceNumber)
      if (num.toLowerCase().includes(q)) {
        out.push({ kind: "Invoice", label: num, sub: text(i.status) || "—", to: "/finance" })
      }
    }
    for (const qu of quals) {
      const code = text(qu.code)
      const title = text(qu.title)
      if (code.toLowerCase().includes(q) || title.toLowerCase().includes(q)) {
        out.push({
          kind: "Qualification",
          label: qualificationLabel(qu),
          sub: text(qu.industry) || "—",
          to: "/qualifications",
        })
      }
    }
    for (const r of rtos) {
      const name = rtoLabel(r)
      const code = safeString(r.rtoCode, "")
      if (name.toLowerCase().includes(q) || code.toLowerCase().includes(q)) {
        out.push({
          kind: "RTO",
          label: name,
          sub: code || "—",
          to: "/rtos",
        })
      }
    }
    for (const pt of partners) {
      const label = pt.companyName || pt.tradingName || "Unnamed partner"
      const code = safeString(pt.partnerCode, "") || safeString(pt.legalName, "")
      const haystack = [
        label,
        code,
        safeString(pt.contactPerson, ""),
        safeString(pt.emailAddress, ""),
        safeString(pt.tradingName, ""),
        safeString(pt.legalName, ""),
      ].map(text).join(" ").toLowerCase()
      if (haystack.includes(q)) {
        out.push({
          kind: "RTO Partner",
          label,
          sub: code || "—",
          to: "/provider/rpl-partners",
        })
      }
    }
    for (const ag of agents) {
      const name = agentLabel(ag)
      const contact = unobject(ag.contact, "")
      if (name.toLowerCase().includes(q) || contact.toLowerCase().includes(q)) {
        out.push({
          kind: "Agent",
          label: name,
          sub: contact || "—",
          to: ag.active ? "/agents" : "/agents",
        })
      }
    }
    for (const cd of certDeliveries) {
      const ref = text(cd.certificateReference ?? "")
      const orderId = text(cd.orderId)
      if (ref.toLowerCase().includes(q) || orderId.toLowerCase().includes(q)) {
        out.push({
          kind: "Certificate Delivery",
          label: ref || `Delivery ${cd.id.slice(-6)}`,
          sub: `Enrolment ${orderId.slice(-8)} · ${text(cd.deliveryStatus)}`,
          to: "/certificate-deliveries",
        })
      }
    }
    return out.slice(0, 12)
  }, [query, clients, orders, invoices, quals, rtos, partners, agents, certDeliveries])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search (Ctrl+K)"
        title="Search — Ctrl+K"
        className="hidden h-9 items-center gap-2 rounded-lg border border-input bg-muted/50 px-3 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex md:w-64"
      >
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="truncate">Search applicants, enrolments, RTOs, partners…</span>
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Search">
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Applicant, phone, invoice no., qualification code, partner name… (min 2 chars)"
          aria-label="Search query"
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
        />
        {loadError && (
          <p role="status" className="pt-2 text-xs text-primary dark:text-primary">
            {loadError}
          </p>
        )}
        <ul className="max-h-72 overflow-y-auto pt-3">
          {hits.map((h, i) => (
            <li key={`${h.kind}-${h.to}-${i}`}>
              <Link
                href={h.to}
                onClick={() => setOpen(false)}
                className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{h.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{h.sub}</span>
                </span>
                <Badge variant="secondary">{h.kind}</Badge>
              </Link>
            </li>
          ))}
          {loading && query.trim().length >= 2 && (
            <li className="px-2 py-6 text-center text-sm text-muted-foreground">Searching…</li>
          )}
          {!loading && query.trim().length >= 2 && hits.length === 0 && (
            <li className="px-2 py-6 text-center text-sm text-muted-foreground">
              No matches.
            </li>
          )}
        </ul>
      </Dialog>
    </>
  )
}
