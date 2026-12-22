"use client"
import { useCallback, useEffect, useMemo, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable } from "@/components/data-table"
import { Skeleton } from "@/components/ui/skeleton"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { api } from "@/lib/api"
import { normalizeAuditValue } from "@/lib/audit-values"
import { formatDateTime } from "@/lib/format"
import { listUserDirectory } from "@/lib/store"
import type { UserRef } from "@/lib/types"

const inputCls =
  "h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"

interface AuditEventDTO {
  id: string
  timestamp: string
  actorId: string | null
  actorEmail: string | null
  entityType: string
  entityId: string | null
  action: string
  before: unknown
  after: unknown
  changes?: unknown
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

/** Snapshot fields that are bookkeeping noise for a human-readable diff. */
const INTERNAL_KEYS = new Set(["_id", "id", "createdAt", "updatedAt", "__v"])
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((item, index) => valuesEqual(item, b[index]))
  }
  const ao = a as Record<string, unknown>
  const bo = b as Record<string, unknown>
  const aKeys = Object.keys(ao)
  const bKeys = Object.keys(bo)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every(
    (key) => Object.prototype.hasOwnProperty.call(bo, key) && valuesEqual(ao[key], bo[key]),
  )
}

function shortValue(value: unknown): string {
  const v = normalizeAuditValue(value)
  if (v === null || v === undefined) return "—"
  if (typeof v === "string") {
    const s = v.trim()
    if (!s) return "—"
    if (ISO_DATE_RE.test(s)) {
      const formatted = formatDateTime(s, "")
      if (formatted) return formatted
    }
    return s.length > 60 ? `${s.slice(0, 57)}…` : s
  }
  if (typeof v === "number" || typeof v === "boolean") return String(v)
  if (Array.isArray(v)) {
    if (v.length === 0) return "—"
    const primitive = v.every(
      (item) => item === null || ["string", "number", "boolean"].includes(typeof item),
    )
    if (primitive && v.length <= 3) return v.map((item) => shortValue(item)).join(", ")
    return `${v.length} item${v.length === 1 ? "" : "s"}`
  }
  if (isPlainObject(v)) {
    const parts = Object.entries(v)
      .filter(([key, val]) => !INTERNAL_KEYS.has(key) && val !== null && val !== undefined)
      .slice(0, 3)
      .map(([key, val]) => `${key}: ${shortValue(val)}`)
    return parts.length > 0 ? parts.join("; ") : "—"
  }
  return String(v)
}

function emptySummary(action: string, before: unknown, after: unknown): string {
  const act = action.toLowerCase()
  if (act === "update") return "Updated — no tracked field differences captured"
  if (act === "create" && before == null && after != null) return "Created — no field details stored"
  if (act === "delete" && after == null && before != null) return "Deleted — no field details stored"
  return "No field-level details stored"
}

/** Human-readable key-level diff; never renders "[object Object]" or raw objects. */
function ChangeSummary({
  before: rawBefore,
  after: rawAfter,
  action,
  changes: rawChanges,
}: {
  before: unknown
  after: unknown
  action: string
  changes?: unknown
}) {
  const before = useMemo(() => normalizeAuditValue(rawBefore), [rawBefore])
  const after = useMemo(() => normalizeAuditValue(rawAfter), [rawAfter])
  const changes = useMemo(() => normalizeAuditValue(rawChanges), [rawChanges])

  const entries = useMemo(() => {
    const out: Array<{ key: string; from: unknown; to: unknown }> = []
    // Prefer the explicit field-level diff persisted by the API when present.
    if (Array.isArray(changes) && changes.length > 0) {
      for (const item of changes) {
        if (!isPlainObject(item)) continue
        const field = typeof item.field === "string" ? item.field : ""
        if (!field) continue
        const from = item.from ?? null
        const to = item.to ?? null
        if (valuesEqual(from, to)) continue
        out.push({ key: field, from, to })
      }
      if (out.length > 0) return out
    }
    if (isPlainObject(before) && isPlainObject(after)) {
      const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]))
      for (const key of keys) {
        if (INTERNAL_KEYS.has(key)) continue
        const a = before[key]
        const b = after[key]
        if (valuesEqual(a, b)) continue
        if (shortValue(a) === "—" && shortValue(b) === "—") continue
        out.push({ key, from: a, to: b })
      }
      return out
    }
    if (before == null && isPlainObject(after)) {
      for (const [key, val] of Object.entries(after)) {
        if (INTERNAL_KEYS.has(key)) continue
        if (shortValue(val) === "—") continue
        out.push({ key, from: undefined, to: val })
      }
      return out
    }
    if (isPlainObject(before) && after == null) {
      for (const [key, val] of Object.entries(before)) {
        if (INTERNAL_KEYS.has(key)) continue
        if (shortValue(val) === "—") continue
        out.push({ key, from: val, to: undefined })
      }
      return out
    }
    if (!valuesEqual(before, after)) out.push({ key: "", from: before, to: after })
    return out
  }, [before, after, changes])

  if (entries.length === 0) {
    return (
      <span className="text-xs text-muted-foreground">{emptySummary(action, before, after)}</span>
    )
  }
  const shown = entries.slice(0, 6)
  const more = entries.length - shown.length
  const created = before == null && after != null
  return (
    <div className="space-y-0.5 text-xs">
      {created && (
        <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
          Created ({entries.length} field{entries.length === 1 ? "" : "s"})
        </div>
      )}
      {shown.map((e) => (
        <div key={e.key || "value"} className="flex flex-wrap items-baseline gap-1">
          {e.key && <span className="font-medium text-foreground">{e.key}:</span>}
          {!created && e.from !== undefined && (
            <>
              <span className="text-muted-foreground line-through decoration-muted-foreground/50">
                {shortValue(e.from)}
              </span>
              <span className="text-muted-foreground">→</span>
            </>
          )}
          <span className="text-foreground">{shortValue(e.to)}</span>
        </div>
      ))}
      {more > 0 && <div className="text-muted-foreground">+{more} more field{more === 1 ? "" : "s"}</div>}
    </div>
  )
}

const PAGE_SIZE = 50

/**
 * Immutable audit trail viewer — every financial/status mutation lands here.
 * Filtering and pagination are server-side.
 */
export function AuditPage() {
  const [events, setEvents] = useState<AuditEventDTO[] | null>(null)
  const [users, setUsers] = useState<UserRef[]>([])
  const [entityTypes, setEntityTypes] = useState<string[]>([])
  const [actions, setActions] = useState<string[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const [entityType, setEntityType] = useState("")
  const [action, setAction] = useState("")
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    void api
      .get<{ entityTypes: string[]; actions: string[] }>("/audit/filters")
      .then((res) => {
        setEntityTypes(res.entityTypes ?? [])
        setActions(res.actions ?? [])
      })
      .catch(() => {
        setEntityTypes([])
        setActions([])
      })
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (entityType) params.set("entityType", entityType)
      if (action) params.set("action", action)
      if (debouncedSearch) params.set("search", debouncedSearch)
      params.set("page", String(page))
      params.set("pageSize", String(PAGE_SIZE))

      const res = await api.get<{ events: AuditEventDTO[]; total: number; pages?: number }>(
        `/audit?${params.toString()}`,
      )
      setEvents(res.events ?? [])
      setTotal(res.total ?? 0)
      setPages(res.pages ?? 1)
    } catch (err: any) {
      setError(err?.message ?? "Audit log could not be loaded.")
      setEvents((prev) => prev ?? [])
    } finally {
      setLoading(false)
    }
  }, [entityType, action, debouncedSearch, page, reloadKey])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    void listUserDirectory()
      .then(setUsers)
      .catch(() => setUsers([]))
  }, [])

  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users])

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Audit Log</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Append-only business history · {loading ? "…" : `${events?.length ?? 0} of ${total} events`}
          </p>
        </div>
        <Badge variant="success">Live data</Badge>
      </div>

      <div className="flex flex-wrap gap-2 pb-4">
        <SearchableSelect
          aria-label="Filter by entity type"
          value={entityType}
          options={entityTypes.map((t) => ({ id: t, label: t }))}
          onChange={(v) => {
            setEntityType(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))
            setPage(1)
          }}
          className={`${inputCls} w-auto`}
          placeholder="All entity types"
        />
        <SearchableSelect
          aria-label="Filter by action"
          value={action}
          options={actions.map((a) => ({ id: a, label: a }))}
          onChange={(v) => {
            setAction(Array.isArray(v) ? (v[0] ?? "") : (v ?? ""))
            setPage(1)
          }}
          className={`${inputCls} w-auto`}
          placeholder="All actions"
        />
        <input
          aria-label="Search audit events"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
          placeholder="Search action, entity, actor…"
          className={`${inputCls} w-64`}
        />
      </div>

      {error && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <span className="text-destructive">{error}</span>
          <Button size="sm" variant="outline" onClick={() => setReloadKey((k) => k + 1)}>
            Retry
          </Button>
        </div>
      )}

      {events === null ? (
        <Skeleton className="h-64 w-full" aria-label="Loading audit log" />
      ) : (
        <>
          <DataTable<AuditEventDTO>
            rows={events}
            emptyMessage="No events match."
            rowLabel={(e) => `${e.action} ${e.entityId ?? ""}`}
            columns={[
              {
                key: "timestamp",
                label: "When",
                render: (e) => (
                  <span className="whitespace-nowrap tabular-nums text-xs">
                    {e.timestamp ? formatDateTime(e.timestamp) : "-"}
                  </span>
                ),
              },
              {
                key: "actor",
                label: "Actor",
                render: (e) => (
                  <span className="text-xs">
                    {e.actorEmail ?? userById.get(e.actorId ?? "")?.name ?? e.actorId ?? "system"}
                  </span>
                ),
              },
              {
                key: "entity",
                label: "Entity",
                render: (e) => (
                  <span className="text-xs">
                    <Badge variant="secondary">{e.entityType}</Badge>{" "}
                    <code>{e.entityId ?? "—"}</code>
                  </span>
                ),
              },
              { key: "action", label: "Action" },
              {
                key: "change",
                label: "Before → After",
                render: (e) => (
                  <ChangeSummary
                    before={e.before}
                    after={e.after}
                    action={e.action}
                    changes={e.changes}
                  />
                ),
              },
            ]}
          />
          {pages > 1 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">
                Page {page} of {pages} · {total} events
              </span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  Previous
                </Button>
                <Button size="sm" variant="outline" disabled={page >= pages || loading} onClick={() => setPage((p) => Math.min(pages, p + 1))}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
