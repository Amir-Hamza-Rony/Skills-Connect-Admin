"use client"
import { useCallback, useEffect, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { useToast } from "@/components/toast"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"

interface Settings {
  companyName: string
  currency: string
  emailNotifications: boolean
  smsNotifications: boolean
}

const DEFAULT_SETTINGS: Settings = {
  companyName: "Skills Connect",
  currency: "AUD",
  emailNotifications: true,
  smsNotifications: false,
}

const CHECKS = [
  { item: "Database connection", status: "Live — verified", tone: "success" as const },
  { item: "Document storage", status: "Stored in the database (no separate file store)", tone: "secondary" as const },
  { item: "Background jobs", status: "Running in-memory on this server", tone: "warning" as const },
  { item: "QuickBooks", status: "Not connected — awaiting sandbox credentials", tone: "warning" as const },
  { item: "Source data workbook", status: "Not yet provided", tone: "warning" as const },
  { item: "Reconciliation export", status: "Not yet provided", tone: "warning" as const },
  { item: "Production hosting", status: "Not confirmed", tone: "warning" as const },
]

const MIGRATION_STEPS = [
  "Import the RTO directory into providers and qualifications — deduplicate names and codes first.",
  "Import the price matrix into supplier routes.",
  "Import the onboarding tracker into clients and applications — review duplicates manually.",
  "Import the financial tracker into orders, invoices, plans and payments — convert fixed instalment columns.",
  "Import licensing and skills assessment into qualification references.",
  "Archive the source workbook as read-only and reconcile totals against QuickBooks.",
  "Run a duplicate-client report before enabling application creation; switch over only after reconciliation.",
]

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

const BLOCKED_INTEGRATIONS = [
  { item: "Connect QuickBooks", reason: "No sandbox credentials configured — awaiting owner decision." },
  { item: "Email notifications", reason: "No SMTP provider configured — awaiting owner decision." },
  { item: "Payment gateway", reason: "No merchant account linked — awaiting owner decision." },
  { item: "File storage", reason: "Not provisioned — documents stay in the database." },
]

export function SettingsPage() {
  const { addToast } = useToast()
  const [settings, setSettings] = useState<Settings | null>(null)
  const [form, setForm] = useState<Settings>(DEFAULT_SETTINGS)
  const [saving, setSaving] = useState(false)
  const [loaded, setLoaded] = useState(false)

  const loadSettings = useCallback(async () => {
    try {
      const json = await api.get<{ settings: Settings | null }>("/settings")
      const s = json.settings ?? DEFAULT_SETTINGS
      setSettings(s)
      setForm({ ...s })
    } catch {
      // Fall back to defaults; the save path will still create the record.
      setSettings(DEFAULT_SETTINGS)
      setForm({ ...DEFAULT_SETTINGS })
    } finally {
      setLoaded(true)
    }
  }, [])

  useEffect(() => {
    loadSettings()
  }, [loadSettings])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const json = await api.patch<{ ok: boolean; settings: Settings }>("/settings", form)
      if (json.settings) {
        setSettings(json.settings)
        setForm({ ...json.settings })
      }
      addToast({ title: "Settings saved", variant: "success" })
    } catch {
      addToast({ title: "Save failed", description: "Settings could not be persisted.", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  const isDirty = settings
    ? Object.keys(form).some((k) => form[k as keyof Settings] !== settings[k as keyof Settings])
    : false

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Settings</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Portal branding, display preferences and external-dependency readiness
          </p>
        </div>
        {!loaded ? (
          <Badge variant="secondary">Loading…</Badge>
        ) : (
          <Badge variant="info">Editable settings persist to the database</Badge>
        )}
      </div>

      {/* ---------- Editable portal settings (no external provisioning) ---------- */}
      <div className="rounded-xl border bg-card p-4">
        <h2 className="pb-3 text-sm font-semibold">Portal settings</h2>
        <form onSubmit={handleSave} className="space-y-3 sm:space-y-0 sm:grid sm:grid-cols-3 sm:gap-4">
          <div className="space-y-1.5 sm:col-span-2">
            <label htmlFor="s-company" className="text-sm font-medium">Company name</label>
            <input
              id="s-company"
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              placeholder="Skills Connect"
              className={inputCls}
            />
            <p className="text-xs text-muted-foreground">
              Shown in the shell header and on documents.
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="s-currency" className="text-sm font-medium">Currency display</label>
            <SearchableSelect
              id="s-currency"
              aria-label="Currency display"
              value={form.currency}
              options={[
                { id: "AUD", label: "AUD — Australian Dollar (approved base)" },
                { id: "USD", label: "USD — US Dollar" },
                { id: "NZD", label: "NZD — New Zealand Dollar" },
              ]}
              onChange={(v) => setForm({ ...form, currency: Array.isArray(v) ? (v[0] ?? "AUD") : (v ?? "AUD") })}
              placeholder="Select currency…"
            />
            <p className="text-xs text-muted-foreground">
              Used for money display across the portal.
            </p>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-sm font-medium block">Notifications</label>
            <div className="flex items-center gap-2">
              <input
                id="s-email"
                type="checkbox"
                checked={form.emailNotifications}
                onChange={(e) => setForm({ ...form, emailNotifications: e.target.checked })}
                className="form-checkbox"
              />
              <label htmlFor="s-email" className="text-sm">
                Email notifications
              </label>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="s-sms"
                type="checkbox"
                checked={form.smsNotifications}
                onChange={(e) => setForm({ ...form, smsNotifications: e.target.checked })}
                className="form-checkbox"
              />
              <label htmlFor="s-sms" className="text-sm">
                SMS notifications
              </label>
            </div>
            <p className="text-xs text-muted-foreground">
              Toggles are stored locally; no external provider is wired up yet.
            </p>
          </div>
          <div className="sm:col-span-3 flex items-end gap-2">
            <Button
              type="submit"
              disabled={saving || !isDirty}
              className={cn("w-auto", saving && "opacity-70")}
            >
              {saving ? "Saving…" : "Save settings"}
            </Button>
            {isDirty && !saving && (
              <Button type="button" variant="outline" size="sm" onClick={() => loadSettings()}>
                Revert
              </Button>
            )}
          </div>
        </form>
      </div>

      {/* ---------- External dependencies (owner decisions) ---------- */}
      <div className="rounded-xl border bg-card p-4">
        <h2 className="pb-3 text-sm font-semibold">External dependencies</h2>
        <p className="text-sm text-muted-foreground mb-3">
          The following connections need external accounts and are owner decisions —
          they are shown for visibility and cannot be configured from this screen.
        </p>
        <ul className="divide-y">
          {CHECKS.map((c) => (
            <li key={c.item} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className="font-medium">{c.item}</span>
              <Badge variant={c.tone}>{c.status}</Badge>
            </li>
          ))}
          {BLOCKED_INTEGRATIONS.map((b) => (
            <li key={b.item} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className="font-medium">{b.item}</span>
              <Badge variant="destructive">{b.reason}</Badge>
            </li>
          ))}
        </ul>
      </div>

      {/* ---------- Migration sequence ---------- */}
      <div className="rounded-xl border bg-card p-4">
        <h2 className="pb-3 text-sm font-semibold">Excel migration sequence</h2>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
          {MIGRATION_STEPS.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </div>
    </div>
  )
}
