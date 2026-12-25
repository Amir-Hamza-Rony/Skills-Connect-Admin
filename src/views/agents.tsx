"use client"
import { useEffect, useMemo, useState, type FormEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import {
  agentLabel,
  createAgent,
  deleteAgent,
  listAgents,
  updateAgent,
} from "@/lib/store"
import type { Agent, AgentType } from "@/lib/types"
import { cn } from "@/lib/utils"
import { recoverAgentName, unobject } from "@/lib/format"
import { useToast } from "@/components/toast"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

const TYPE_TABS: Array<{ value: AgentType | "all"; label: string }> = [
  { value: "all", label: "All" },
  { value: "sales_closing", label: "Sales / Closing" },
  { value: "certificate_source", label: "Source" },
  { value: "rto_contact", label: "RTO Contact" },
]

const TYPE_BADGE: Record<AgentType, "info" | "warning" | "secondary"> = {
  sales_closing: "info",
  certificate_source: "warning",
  rto_contact: "secondary",
}

const TYPE_LABEL: Record<AgentType, string> = {
  sales_closing: "Sales / Closing",
  certificate_source: "Source Agent",
  rto_contact: "RTO Contact",
}

export function AgentsPage() {
  const { addToast } = useToast()
  const [rows, setRows] = useState<Agent[] | null>(null)
  const [tab, setTab] = useState<AgentType | "all">("all")
  const [search, setSearch] = useState("")
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Agent | null>(null)
  const [name, setName] = useState("")
  const [type, setType] = useState<AgentType>("sales_closing")
  const [contact, setContact] = useState("")
  const [commission, setCommission] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deletingAgentId, setDeletingAgentId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Agent | null>(null)

  /* P0-2: Add agent (In-House / External) must always open EMPTY. Reset the
   * create-form state when the Add dialog opens (and on close) so editing an
   * agent never leaks into Add. */
  function resetAgentForm() {
    setName("")
    setType("sales_closing")
    setContact("")
    setCommission("")
    setError(null)
  }

  useEffect(() => {
    void (async () => setRows(await listAgents()))()
  }, [])

  const visible = useMemo(() => {
    const list = rows ?? []
    const q = search.trim().toLowerCase()
    return list.filter((a) => {
      if (tab !== "all" && a.type !== tab) return false
      if (q) {
        const haystack = `${recoverAgentName(a.name, "")} ${unobject(a.contact, "")}`.toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })
  }, [rows, tab, search])

  async function toggleActive(a: Agent) {
    setError(null)
    setSaving(true)
    try {
      const updated = await updateAgent(a.id, { active: !a.active })
      setRows((prev) =>
        prev?.map((r) => (r.id === updated.id ? updated : r)) ?? null,
      )
      addToast({ title: "Agent status updated", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to update agent status.")
      addToast({ title: "Update failed", description: err?.message ?? "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  function deleteAgentRecord(a: Agent) {
    setDeleteTarget(a)
  }

  async function confirmDeleteAgent() {
    const a = deleteTarget
    if (!a) return
    setDeletingAgentId(a.id)
    setError(null)
    try {
      await deleteAgent(a.id)
      setRows((prev) => prev?.filter((r) => r.id !== a.id) ?? null)
      setDeleteTarget(null)
      addToast({ title: "Agent deleted", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to delete agent.")
      addToast({ title: "Delete failed", description: err?.message ?? "Unknown error", variant: "destructive" })
      throw err
    } finally {
      setDeletingAgentId(null)
    }
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!name.trim() || !contact.trim()) {
      setError("Name and contact are required.")
      return
    }
    setSaving(true)
    try {
      const created = await createAgent({
        name: name.trim(),
        type,
        contact: contact.trim(),
        commissionRule: commission.trim() || "N/A",
        active: true,
      })
      setRows((prev) => (prev ? [created, ...prev] : [created]))
      setCreating(false)
      setName("")
      setContact("")
      setCommission("")
      setType("sales_closing")
      addToast({ title: "Agent created", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to create agent. The name and contact may already exist.")
      addToast({ title: "Create failed", description: err?.message ?? "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  async function onUpdate(e: FormEvent, a: Agent) {
    e.preventDefault()
    setError(null)
    if (!name.trim() || !contact.trim()) {
      setError("Name and contact are required.")
      return
    }
    setSaving(true)
    try {
      const updated = await updateAgent(a.id, {
        name: name.trim(),
        type,
        contact: contact.trim(),
        commissionRule: commission.trim() || "N/A",
      })
      setRows((prev) =>
        prev?.map((r) => (r.id === updated.id ? updated : r)) ?? null,
      )
      setEditing(null)
      addToast({ title: "Agent updated", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to update agent. The name and contact may already exist.")
      addToast({ title: "Update failed", description: err?.message ?? "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  if (!rows) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading agents" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">In-House Sales Team</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Sales, source, and RTO contacts · {visible.length} shown
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success">Live data</Badge>
          <Button size="sm" onClick={() => { resetAgentForm(); setCreating(true) }}>
            Add agent
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="relative w-full md:w-64">
          <input
            type="search"
            placeholder="Search agent name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={inputCls}
          />
        </div>
        <div role="tablist" aria-label="Agent type" className="flex flex-wrap gap-1.5">
          {TYPE_TABS.map((t) => (
            <button
              key={t.value}
              role="tab"
              aria-selected={tab === t.value}
              onClick={() => setTab(t.value)}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                tab === t.value
                  ? "border-primary/50 bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <DataTable<Agent>
        rows={visible}
        emptyMessage="No agents match the current filters."
        rowLabel={agentLabel}
        columns={[
          { key: "name", label: "Name", sticky: "left", render: (a) => <span>{recoverAgentName(a.name, "—")}</span> },
          {
            key: "type",
            label: "Type",
            render: (a) => <Badge variant={TYPE_BADGE[a.type]}>{TYPE_LABEL[a.type]}</Badge>,
          },
          { key: "contact", label: "Contact", render: (a) => <span>{unobject(a.contact, "—")}</span> },
          { key: "commissionRule", label: "Commission rule" },
          {
            key: "active",
            label: "Status",
            render: (a) =>
              a.active ? (
                <Badge variant="success">Active</Badge>
              ) : (
                <Badge variant="outline">Inactive</Badge>
              ),
          },
          {
            key: "actions",
            label: "Actions",
            render: (a) => (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setName(a.name)
                    setType(a.type)
                    setContact(a.contact)
                    setCommission(a.commissionRule ?? "")
                    setEditing(a)
                  }}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant={a.active ? "destructive" : "default"}
                  onClick={() => toggleActive(a)}
                >
                  {a.active ? "Deactivate" : "Activate"}
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => deleteAgentRecord(a)}
                  disabled={deletingAgentId === a.id}
                >
                  {deletingAgentId === a.id ? "Deleting…" : "Delete"}
                </Button>
              </div>
            ),
          },
        ]}
      />

      <Dialog
        open={creating}
        onClose={() => { resetAgentForm(); setCreating(false) }}
        title="Add agent"
        description="Pick the correct type — roles are never merged."
      >
        <form onSubmit={onCreate} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="ag-name" className="text-sm font-medium">Name</label>
              <input
                id="ag-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ag-type" className="text-sm font-medium">Type</label>
              <select
                id="ag-type"
                value={type}
                onChange={(e) => setType(e.target.value as AgentType)}
                className={inputCls}
              >
                <option value="sales_closing">Sales / Closing Agent</option>
                <option value="certificate_source">Source Agent</option>
                <option value="rto_contact">RTO Contact</option>
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="ag-contact" className="text-sm font-medium">Contact</label>
              <input
                id="ag-contact"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="Email or phone"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ag-comm" className="text-sm font-medium">Commission rule</label>
              <input
                id="ag-comm"
                value={commission}
                onChange={(e) => setCommission(e.target.value)}
                placeholder="10% of margin"
                className={inputCls}
              />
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
              {saving ? "Adding…" : "Add agent"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title="Edit agent"
        description={editing ? `Type: ${TYPE_LABEL[editing.type]}` : undefined}
      >
        <form onSubmit={(e) => onUpdate(e, editing!)} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="ea-name" className="text-sm font-medium">Name</label>
              <input
                id="ea-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ea-type" className="text-sm font-medium">Type</label>
              <select
                id="ea-type"
                value={type}
                onChange={(e) => setType(e.target.value as AgentType)}
                className={inputCls}
              >
                <option value="sales_closing">Sales / Closing Agent</option>
                <option value="certificate_source">Source Agent</option>
                <option value="rto_contact">RTO Contact</option>
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="ea-contact" className="text-sm font-medium">Contact</label>
              <input
                id="ea-contact"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="Email or phone"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ea-comm" className="text-sm font-medium">Commission rule</label>
              <input
                id="ea-comm"
                value={commission}
                onChange={(e) => setCommission(e.target.value)}
                placeholder="10% of margin"
                className={inputCls}
              />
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
              {saving ? "Saving…" : "Save agent"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => {
          if (deletingAgentId) return
          setDeleteTarget(null)
        }}
        onConfirm={confirmDeleteAgent}
        title="Delete agent"
        description={
          deleteTarget
            ? `Delete agent "${recoverAgentName(deleteTarget.name, "—")}"? This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete agent"
        variant="destructive"
        loading={deletingAgentId !== null}
      />
    </div>
  )
}
