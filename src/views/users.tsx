"use client"
import React, { useEffect, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { createUser, deleteUser, listRoles, listUsers, updateUser } from "@/lib/store"
import { ROLE_PERMISSIONS, ALL_ROLES, resolvePrimaryRole } from "@/lib/permissions"
import { ApiError, messageFor } from "@/lib/api"
import { useToast } from "@/components/toast"
import type { Role, RoleName, User } from "@/lib/types"

/**
 * Phone display guard: user records in the source data contain blanks and
 * non-phone values (e.g. "sales", an email address) in the phone field.
 * Only render values that look like a real phone number; otherwise "—".
 */
function displayPhone(phone: string | null | undefined): string {
  const raw = (phone ?? "").trim()
  if (!raw) return "—"
  if (/@/.test(raw) || /^https?:\/\//i.test(raw) || /\[object object\]/i.test(raw)) return "—"
  const digits = raw.replace(/\D/g, "")
  if (digits.length < 6 || !/^[+\d][\d\s\-().]*$/.test(raw)) return "—"
  return raw
}

function PageHeader({ count, action }: { count: number | null; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
      <div>
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Users</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Staff accounts and role assignment
          {count !== null && ` · ${count} users`}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Badge variant="info">Live data</Badge>
        {action}
      </div>
    </div>
  )
}

export function UsersPage() {
  const { addToast } = useToast()
  const [users, setUsers] = useState<User[] | null>(null)
  const [roles, setRoles] = useState<Role[]>([])
  const [editing, setEditing] = useState<User | null>(null)
  const [creating, setCreating] = useState(false)
  const [draftRoles, setDraftRoles] = useState<RoleName[]>([])
  const [draftActive, setDraftActive] = useState(true)
  const [createDraft, setCreateDraft] = useState({
    email: "",
    name: "",
    phone: "",
    password: "",
    role: "" as RoleName,
    roleNames: [] as RoleName[],
    agency_name: "",
    b2b_tier: "SILVER" as "SILVER" | "GOLD" | "PLATINUM",
    default_commission_pct: 0,
    active: true,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null)
  const [deleteUserTarget, setDeleteUserTarget] = useState<User | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        const [u, r] = await Promise.all([listUsers(), listRoles()])
        setUsers(u)
        setRoles(r)
      } catch (err) {
        setError(messageFor(err, "Could not load users."))
        setUsers([])
      }
    })()
  }, [])

  function openEdit(u: User) {
    setEditing(u)
    setDraftRoles([...(u.roleNames ?? [u.role].filter(Boolean))])
    setDraftActive(u.active)
    setError(null)
  }

  function openCreate() {
    setCreating(true)
    setCreateDraft({
      email: "",
      name: "",
      phone: "",
      password: "",
      role: "BDC",
      roleNames: ["BDC"],
      agency_name: "",
      b2b_tier: "SILVER",
      default_commission_pct: 0,
      active: true,
    })
    setError(null)
  }

  async function save() {
    if (!editing) return
    setSaving(true)
    setError(null)
    try {
      const updated = await updateUser(editing.id, {
        name: editing.name,
        phone: editing.phone,
        roleNames: draftRoles,
        role: resolvePrimaryRole({ roleNames: draftRoles }) ?? undefined,
        active: draftActive,
        agency_name: editing.agency_name,
        b2b_tier: editing.b2b_tier,
        default_commission_pct: editing.default_commission_pct,
      })
      setUsers((prev) => prev?.map((u) => (u.id === updated.id ? updated : u)) ?? null)
      setEditing(null)
      addToast({ title: "User updated", variant: "success" })
    } catch (err) {
      setError(messageFor(err, "Could not save changes."))
      addToast({ title: "Update failed", description: messageFor(err, "Unknown error"), variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  async function createSave() {
    setSaving(true)
    setError(null)
    try {
      const created = await createUser({
        email: createDraft.email,
        name: createDraft.name,
        phone: createDraft.phone || undefined,
        password: createDraft.password,
        role: resolvePrimaryRole({ roleNames: createDraft.roleNames }) ?? "BDC",
        roleNames: createDraft.roleNames,
        agency_name: createDraft.agency_name || undefined,
        b2b_tier: createDraft.b2b_tier,
        default_commission_pct: createDraft.default_commission_pct,
        active: createDraft.active,
      })
      setUsers((prev) => (prev ? [...prev, created] : null))
      setCreating(false)
      addToast({ title: "User created", variant: "success" })
    } catch (err) {
      if (err instanceof ApiError && err.details.length > 0) {
        setError(
          err.details.map((d) => `${d.path}: ${d.message}`).join(" · "),
        )
      } else {
        setError(messageFor(err, "Could not create user."))
      }
      addToast({ title: "Create failed", description: messageFor(err, "Unknown error"), variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  function deleteUserRecord(u: User) {
    setDeleteUserTarget(u)
  }

  async function confirmDeleteUser() {
    const u = deleteUserTarget
    if (!u) return
    setDeletingUserId(u.id)
    setError(null)
    try {
      await deleteUser(u.id)
      setUsers((prev) => prev?.filter((r) => r.id !== u.id) ?? null)
      setDeleteUserTarget(null)
      addToast({ title: "User deleted", variant: "success" })
    } catch (err: any) {
      setError(messageFor(err, "Could not delete user."))
      addToast({ title: "Delete failed", description: messageFor(err, "Unknown error"), variant: "destructive" })
      throw err
    } finally {
      setDeletingUserId(null)
    }
  }

  if (!users) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <PageHeader count={null} />
        {error ? (
          <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive">
            {error}
          </p>
        ) : (
          <Skeleton className="h-64 w-full" aria-label="Loading users" />
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <PageHeader
        count={users.length}
        action={
          <Button onClick={openCreate} disabled={saving}>
            {saving ? "Creating…" : "Add User"}
          </Button>
        }
      />
      <DataTable<User>
        rows={users}
        emptyMessage="No staff accounts yet."
        rowLabel={(u) => u.name}
        columns={[
          { key: "name", label: "Name", sticky: "left" },
          { key: "email", label: "Email" },
          {
            key: "phone",
            label: "Phone",
            render: (u) => displayPhone(u.phone),
          },
          {
            key: "roles",
            label: "Roles",
            render: (u) => (
              <span className="flex flex-wrap gap-1">
                {(u.roleNames ?? [u.role].filter(Boolean)).map((r) => (
                  <Badge key={r} variant="secondary">
                    {r}
                  </Badge>
                ))}
              </span>
            ),
          },
          {
            key: "active",
            label: "Status",
            render: (u) =>
              u.active ? (
                <Badge variant="success">Active</Badge>
              ) : (
                <Badge variant="outline">Inactive</Badge>
              ),
          },
          {
            key: "actions",
            label: "Actions",
            render: (u) => (
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => openEdit(u)}>
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => deleteUserRecord(u)}
                  disabled={deletingUserId === u.id}
                >
                  {deletingUserId === u.id ? "Deleting…" : "Delete"}
                </Button>
              </div>
            ),
          },
        ]}
      />

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing ? `Edit ${editing.name}` : "Edit user"}
        description="Assign roles or activate / deactivate this account."
      >
        <div className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Roles</legend>
            {ALL_ROLES.map((r) => (
              <label key={r} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draftRoles.includes(r)}
                  onChange={(e) =>
                    setDraftRoles((prev) =>
                      e.target.checked
                        ? [...prev, r]
                        : prev.filter((name) => name !== r),
                    )
                  }
                  className="size-4 accent-[var(--primary)]"
                />
                {r}
              </label>
            ))}
          </fieldset>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draftActive}
              onChange={(e) => setDraftActive(e.target.checked)}
              className="size-4 accent-[var(--primary)]"
            />
            Account active
          </label>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving || draftRoles.length === 0}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={creating}
        onClose={() => setCreating(false)}
        title="Add User"
        description="Create a new staff account with a role and password."
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="block text-xs font-medium text-muted-foreground">Email</label>
              <input
                id="create-email"
                type="email"
                autoComplete="off"
                value={createDraft.email}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setCreateDraft((d) => ({ ...d, email: e.target.value }))
                }
                placeholder="name@example.com"
                disabled={saving}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div className="space-y-2">
              <label className="block text-xs font-medium text-muted-foreground">Name</label>
              <input
                id="create-name"
                autoComplete="off"
                value={createDraft.name}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setCreateDraft((d) => ({ ...d, name: e.target.value }))
                }
                placeholder="Full name"
                disabled={saving}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div className="space-y-2">
              <label className="block text-xs font-medium text-muted-foreground">Phone</label>
              <input
                id="create-phone"
                type="tel"
                autoComplete="off"
                value={createDraft.phone}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setCreateDraft((d) => ({ ...d, phone: e.target.value }))
                }
                placeholder="+880 1xxx xxxxxx"
                disabled={saving}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div className="space-y-2">
              <label className="block text-xs font-medium text-muted-foreground">Password</label>
              <input
                id="create-password"
                type="password"
                autoComplete="new-password"
                value={createDraft.password}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setCreateDraft((d) => ({ ...d, password: e.target.value }))
                }
                placeholder="At least 12 characters"
                disabled={saving}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-muted-foreground">Agency Name</label>
            <input
              id="create-agency-name"
              type="text"
              autoComplete="off"
                value={createDraft.agency_name}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setCreateDraft((d) => ({ ...d, agency_name: e.target.value }))
              }
              placeholder="Required for B2B Agent"
              disabled={saving}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-muted-foreground">B2B Tier</label>
            <select
              id="create-b2b-tier"
              value={createDraft.b2b_tier}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                setCreateDraft((d) => ({ ...d, b2b_tier: e.target.value as "SILVER" | "GOLD" | "PLATINUM" }))
              }
              disabled={saving}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="SILVER">Silver</option>
              <option value="GOLD">Gold</option>
              <option value="PLATINUM">Platinum</option>
            </select>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-muted-foreground">Default Commission %</label>
            <input
              id="create-commission-pct"
              type="number"
              value={createDraft.default_commission_pct}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setCreateDraft((d) => ({ ...d, default_commission_pct: Number(e.target.value) || 0 }))
              }
              placeholder="0.00"
              disabled={saving}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-muted-foreground">Roles</legend>
            {ALL_ROLES.map((r) => (
              <label key={r} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={createDraft.roleNames.includes(r)}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setCreateDraft((d) => ({
                      ...d,
                      roleNames: e.target.checked
                        ? [...d.roleNames, r]
                        : d.roleNames.filter((n) => n !== r),
                    }))
                  }
                  className="size-4 accent-[var(--primary)]"
                  disabled={saving}
                />
                {r}
              </label>
            ))}
          </fieldset>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={createDraft.active}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setCreateDraft((d) => ({ ...d, active: e.target.checked }))
              }
              className="size-4 accent-[var(--primary)]"
              disabled={saving}
            />
            Account active
          </label>

          {error && (
            <p role="alert" className="text-sm text-destructive">{error}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreating(false)} disabled={saving}>
              Cancel
            </Button>
            <Button
              onClick={createSave}
              disabled={
                saving ||
                !createDraft.email ||
                !createDraft.name ||
                !createDraft.password ||
                createDraft.roleNames.length === 0
              }
            >
              {saving ? "Creating…" : "Create user"}
            </Button>
          </div>
        </div>
      </Dialog>

      <ConfirmDialog
        open={deleteUserTarget !== null}
        onClose={() => {
          if (deletingUserId) return
          setDeleteUserTarget(null)
        }}
        onConfirm={confirmDeleteUser}
        title="Delete user"
        description={
          deleteUserTarget
            ? `Delete user "${deleteUserTarget.name} (${deleteUserTarget.email})"? This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete user"
        variant="destructive"
        loading={deletingUserId !== null}
      />
    </div>
  )
}
