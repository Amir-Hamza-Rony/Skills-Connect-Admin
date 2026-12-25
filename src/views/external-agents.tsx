"use client"
import { useEffect, useMemo, useState, type FormEvent } from "react"
import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/lib/auth"
import {
  createAgent,
  deleteAgent,
  listAgents,
  updateAgent,
} from "@/lib/store"
import type { Agent } from "@/lib/types"
import { recoverAgentName, unobject } from "@/lib/format"
import { useToast } from "@/components/toast"

const TIER_BADGE: Record<string, "success" | "info" | "secondary"> = {
  SILVER: "secondary",
  GOLD: "info",
  PLATINUM: "success",
}

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

export function ExternalAgentsPage() {
  const { user } = useAuth()
  const { addToast } = useToast()
  const [rows, setRows] = useState<Agent[] | null>(null)
  const [search, setSearch] = useState("")
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Agent | null>(null)
  const [name, setName] = useState("")
  const [contact, setContact] = useState("")
  const [commission, setCommission] = useState("")
  const [b2bTier, setB2bTier] = useState<"SILVER" | "GOLD" | "PLATINUM" | "">("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deletingAgentId, setDeletingAgentId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Agent | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    void (async () => {
      try {
        const data = await listAgents()
        if (!cancelled) setRows(data)
      } catch (err) {
        if (cancelled) return
        setRows([])
        setLoadError(err instanceof Error ? err.message : "External agents could not be loaded.")
      }
    })()
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const visible = useMemo(() => {
    const list = rows ?? []
    const q = search.trim().toLowerCase()
    return list.filter((a) => {
      if (
        q &&
        !`${recoverAgentName(a.name, "")} ${unobject(a.contact, "")}`
          .toLowerCase()
          .includes(q)
      )
        return false
      return true
    })
  }, [rows, search])

  function resetCreateForm() {
    setName("")
    setContact("")
    setCommission("")
    setB2bTier("")
  }

  function openCreateDialog() {
    resetCreateForm()
    setCreating(true)
  }

  function openEditDialog(a: Agent) {
    setName(a.name)
    setContact(a.contact)
    setCommission(a.commissionRule ?? "")
    setB2bTier((a.b2b_tier ?? "") as "SILVER" | "GOLD" | "PLATINUM" | "")
    setEditing(a)
  }

  function closeEditDialog() {
    setEditing(null)
    resetCreateForm()
  }

  function deleteExternalAgent(a: Agent) {
    setDeleteTarget(a)
  }

  async function confirmDeleteExternalAgent() {
    const a = deleteTarget
    if (!a) return
    setDeletingAgentId(a.id)
    setError(null)
    try {
      await deleteAgent(a.id)
      setRows((prev) => prev?.filter((r) => r.id !== a.id) ?? null)
      setReloadKey((k) => k + 1)
      setDeleteTarget(null)
      addToast({ title: "External agent deleted", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to delete external agent.")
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
        type: "certificate_source",
        contact: contact.trim(),
        commissionRule: commission.trim() || "N/A",
        active: true,
        b2b_tier: b2bTier || undefined,
      })
      setRows((prev) => (prev ? [created, ...prev] : [created]))
      setCreating(false)
      resetCreateForm()
      addToast({ title: "External agent created", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to create external agent.")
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
        contact: contact.trim(),
        commissionRule: commission.trim() || "N/A",
        b2b_tier: b2bTier || undefined,
      })
      setRows((prev) =>
        prev?.map((r) => (r.id === updated.id ? updated : r)) ?? null,
      )
      closeEditDialog()
      addToast({ title: "External agent updated", variant: "success" })
    } catch (err: any) {
      setError(err?.message ?? "Failed to update external agent.")
      addToast({ title: "Update failed", description: err?.message ?? "Unknown error", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  const isExternalBroker =
    user?.role === "EXTERNAL_BROKER" ||
    user?.role === "B2B_AGENT" ||
    user?.roleNames?.includes("EXTERNAL_BROKER") ||
    user?.roleNames?.includes("B2B_AGENT")

  if (!rows) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading external agents" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            External Agents
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            External broker partners with fixed agent tiers · {visible.length} agents
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isExternalBroker && <Badge variant="success">Your broker tier</Badge>}
          <Link
            href={isExternalBroker ? "/partner" : "/partner/external-agents/tiers"}
            className={buttonVariants({ size: "sm", variant: "outline" })}
          >
            {isExternalBroker ? "Open broker portal" : "Assign agent tiers"}
          </Link>
          <Button size="sm" onClick={openCreateDialog}>Add External Agent</Button>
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

      <div className="relative w-full md:w-64 mb-4">
        <input
          type="search"
          aria-label="Search external agents"
          placeholder="Search agent name or contact…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <DataTable<Agent>
        rows={visible}
        emptyMessage="No external agents match the current filters."
        rowLabel={(a) => recoverAgentName(a.name, "—")}
        columns={[
          { key: "name", label: "Agent Name", sticky: "left", render: (a) => <span>{recoverAgentName(a.name, "—")}</span> },
          {
            key: "contact",
            label: "Contact",
            render: (a) => unobject(a.contact, "—"),
          },
          {
            key: "commissionRule",
            label: "Commission Rule",
            render: (a) => (
              <span className="text-sm text-muted-foreground">
                {a.commissionRule ?? "—"}
              </span>
            ),
          },
          {
            key: "b2bTier",
            label: "Agent Tier",
            render: (a) => (
              <Badge variant={TIER_BADGE[a.b2b_tier ?? "SILVER"]}>
                {a.b2b_tier ?? "—"}
              </Badge>
            ),
          },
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
                  onClick={() => openEditDialog(a)}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => deleteExternalAgent(a)}
                  disabled={deletingAgentId === a.id}
                >
                  {deletingAgentId === a.id ? "Deleting…" : "Delete"}
                </Button>
              </div>
            ),
          },
        ]}
      />

      {isExternalBroker && (
        <div className="mt-8 rounded-xl border bg-card p-6">
          <h3 className="pb-2 text-sm font-semibold">Your Agent Tier</h3>
          <p className="text-sm text-muted-foreground">
            As an external broker, your pricing uses the fixed agent tier
            assigned to your account. Margin is calculated against the Approved
            Internal Cost.
          </p>
        </div>
      )}

      <Dialog
        open={creating}
        onClose={() => setCreating(false)}
        title="Add External Agent"
        description="Add a new external broker partner with an agent tier."
      >
        <form onSubmit={onCreate} className="space-y-3">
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
              <label htmlFor="ea-comm" className="text-sm font-medium">Commission Rule</label>
              <input
                id="ea-comm"
                value={commission}
                onChange={(e) => setCommission(e.target.value)}
                placeholder="Optional"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ea-tier" className="text-sm font-medium">Agent Tier</label>
              <select
                id="ea-tier"
                value={b2bTier}
                onChange={(e) => setB2bTier(e.target.value as "SILVER" | "GOLD" | "PLATINUM" | "")}
                className={inputCls}
              >
                {b2bTier === "" && <option value="">Select tier</option>}
                <option value="SILVER">Silver</option>
                <option value="GOLD">Gold</option>
                <option value="PLATINUM">Platinum</option>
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
              {saving ? "Adding…" : "Add External Agent"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={editing !== null}
        onClose={closeEditDialog}
        title="Edit External Agent"
        description={editing ? `Editing ${recoverAgentName(editing.name, "—")}` : undefined}
      >
        <form onSubmit={(e) => onUpdate(e, editing!)} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="ee-name" className="text-sm font-medium">Name</label>
              <input
                id="ee-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ee-contact" className="text-sm font-medium">Contact</label>
              <input
                id="ee-contact"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="Email or phone"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ee-comm" className="text-sm font-medium">Commission Rule</label>
              <input
                id="ee-comm"
                value={commission}
                onChange={(e) => setCommission(e.target.value)}
                placeholder="Optional"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ee-tier" className="text-sm font-medium">Agent Tier</label>
              <select
                id="ee-tier"
                value={b2bTier}
                onChange={(e) => setB2bTier(e.target.value as "SILVER" | "GOLD" | "PLATINUM" | "")}
                className={inputCls}
              >
                {b2bTier === "" && <option value="">Select tier</option>}
                <option value="SILVER">Silver</option>
                <option value="GOLD">Gold</option>
                <option value="PLATINUM">Platinum</option>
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
              onClick={closeEditDialog}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save External Agent"}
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
        onConfirm={confirmDeleteExternalAgent}
        title="Delete external agent"
        description={
          deleteTarget
            ? `Delete external agent "${recoverAgentName(deleteTarget.name, "—")}"? This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete agent"
        variant="destructive"
        loading={deletingAgentId !== null}
      />
    </div>
  )
}
