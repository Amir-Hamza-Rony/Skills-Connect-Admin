"use client"
import { useEffect, useMemo, useState, type FormEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable } from "@/components/data-table"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/lib/auth"
import { listAgents, updateAgent } from "@/lib/store"
import { recoverNameFromContact, unobject } from "@/lib/format"
import type { Agent } from "@/lib/types"

const TIERS: Array<{ value: "SILVER" | "GOLD" | "PLATINUM" | null; label: string }> = [
  { value: null, label: "— (none)" },
  { value: "SILVER", label: "Silver" },
  { value: "GOLD", label: "Gold" },
  { value: "PLATINUM", label: "Platinum" },
]

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

export function WholesaleTierAssignmentsPage() {
  const { user } = useAuth()
  const [rows, setRows] = useState<Agent[] | null>(null)
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)

  const rn = user?.roleNames ?? []
  const role = user?.role
  const perms = user?.permissions ?? []
  const canAssign =
    rn.includes("SUPER_ADMIN") ||
    role === "SUPER_ADMIN" ||
    perms.includes("agents.manage") ||
    rn.includes("ADMIN") ||
    role === "ADMIN"

  useEffect(() => {
    void (async () => setRows(await listAgents()))()
  }, [])

  const visible = useMemo(() => rows ?? [], [rows])

  async function assignTier(agent: Agent, tier: "SILVER" | "GOLD" | "PLATINUM" | null) {
    setError(null)
    setSavingIds((prev) => new Set([...prev, agent.id]))
    try {
      await updateAgent(agent.id, { b2b_tier: tier })
      setRows((prev) =>
        prev?.map((a) => (a.id === agent.id ? { ...a, b2b_tier: tier } : a)) ?? null,
      )
    } catch (err: any) {
      setError(err?.message ?? "Failed to assign tier.")
    } finally {
      setSavingIds((prev) => {
        const next = new Set(prev)
        next.delete(agent.id)
        return next
      })
    }
  }

  const tierVariant = (t: string | null) =>
    t === "SILVER" ? "outline" : t === "GOLD" ? "secondary" : "success"

  if (!rows) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading tier assignments" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            External Agent Tier Assignments
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Assign the fixed agent tier · {visible.length} external agents
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="info">
            Tier assignment only — price filtering handled separately
          </Badge>
        </div>
      </div>

      <p className="text-sm text-muted-foreground mb-4">
        {canAssign
          ? "SUPER_ADMIN/ADMIN: change an external agent's tier using the dropdown; changes persist immediately."
          : "Read-only: tier assignment is restricted to SUPER_ADMIN/ADMIN."}
      </p>

      <DataTable<Agent>
        rows={visible}
        emptyMessage="No external agents found."
        rowLabel={(a) => recoverNameFromContact(a.name, "—")}
        columns={[
          {
            key: "name",
            label: "External Agent",
            render: (a) => recoverNameFromContact(a.name, "—"),
          },
          {
            key: "contact",
            label: "Contact",
            render: (a) => unobject(a.contact, "—"),
          },
          {
            key: "tier",
            label: "Agent tier",
            render: (a) => {
              const current = a.b2b_tier ?? null
              const editing = savingIds.has(a.id)
              if (!canAssign || editing) {
                return (
                  <Badge variant={current ? tierVariant(current) : "secondary"}>
                    {current ?? "—"}
                  </Badge>
                )
              }
              return (
                <select
                  value={current ?? ""}
                  onChange={(e) => {
                    const v = e.target.value as
                      | "SILVER"
                      | "GOLD"
                      | "PLATINUM"
                      | ""
                    void assignTier(a, v === "" ? null : v)
                  }}
                  className={inputCls}
                  disabled={editing}
                >
                  {TIERS.map((t) => (
                    <option key={String(t.value)} value={t.value ?? ""}>
                      {t.label}
                    </option>
                  ))}
                </select>
              )
            },
          },
          {
            key: "active",
            label: "Active",
            render: (a) => (
              <Badge variant={a.active ? "success" : "outline"}>
                {a.active ? "Active" : "Inactive"}
              </Badge>
            ),
          },
        ]}
      />

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
