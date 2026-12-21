"use client"
import { useEffect, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

const CONN_VARIANT: Record<string, "success" | "warning" | "outline" | "destructive"> = {
  connected: "success",
  disconnected: "outline",
  error: "destructive",
  expired: "warning",
}

export function QuickBooksPage() {
  const [status, setStatus] = useState<any | null>(null)
  const [syncs, setSyncs] = useState<any[] | null>(null)
  const [invoiceLabels, setInvoiceLabels] = useState<Record<string, string>>({})
  const [paymentLabels, setPaymentLabels] = useState<Record<string, string>>({})
  const [connecting, setConnecting] = useState(false)
  const [connectUrl, setConnectUrl] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [connectDialog, setConnectDialog] = useState(false)
  const [loadKey, setLoadKey] = useState(0)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    void (async () => {
      try {
        const [st, sy, inv, pay] = await Promise.all([
          api.get<any>("/integrations/quickbooks/status"),
          api.get<{ records?: any[] }>("/integrations/quickbooks/sync"),
          api
            .get<{ invoices?: Array<{ id: string; invoiceNumber: string }> }>("/invoices?pageSize=200")
            .catch(() => ({ invoices: [] })),
          api
            .get<{ payments?: Array<{ id: string; reference: string }> }>("/payments?pageSize=200")
            .catch(() => ({ payments: [] })),
        ])
        if (cancelled) return
        setStatus(st)
        setSyncs(sy.records ?? [])
        setInvoiceLabels(
          Object.fromEntries((inv.invoices ?? []).map((i) => [i.id, i.invoiceNumber])),
        )
        setPaymentLabels(
          Object.fromEntries(
            (pay.payments ?? []).map((p) => [p.id, p.reference || "No reference"]),
          ),
        )
        setError(null)
      } catch (err: any) {
        if (cancelled) return
        setStatus(null)
        setSyncs([])
        setError(err?.message ?? "QuickBooks status is unavailable.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [loadKey])

  async function connect() {
    setError(null)
    setConnecting(true)
    try {
      const data = await api.get<{ url: string }>("/integrations/quickbooks/connect")
      setConnectUrl(data.url)
      setConnectDialog(true)
    } catch (err: any) {
      setError(err?.message ?? "Connect failed.")
    } finally {
      setConnecting(false)
    }
  }

  async function disconnect() {
    setError(null)
    setSaving(true)
    try {
      await api.post("/integrations/quickbooks/disconnect")
      setStatus((prev: any) => (prev ? { ...prev, connectionStatus: "disconnected", authorised: false } : prev))
    } catch (err: any) {
      setError(err?.message ?? "Disconnect failed.")
    } finally {
      setSaving(false)
    }
  }

  if (!status) {
    if (!loading && error) {
      return (
        <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
          <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-8 text-center">
            <h1 className="text-lg font-bold">Could not load QuickBooks</h1>
            <p role="alert" className="mt-1 text-sm text-muted-foreground">{error}</p>
            <Button onClick={() => setLoadKey((k) => k + 1)} className="mt-3">
              Retry
            </Button>
          </div>
        </div>
      )
    }
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading QuickBooks" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            QuickBooks
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Two-way sync for customers, invoices, and payments.
          </p>
        </div>
      </div>

      <div className="rounded-xl border bg-card p-6">
        <h2 className="pb-3 text-sm font-semibold">Connection</h2>
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Configured</p>
            <Badge variant={status.configured ? "success" : "outline"}>
              {status.configured ? "Yes" : "No"}
            </Badge>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Authorised</p>
            <Badge variant={status.authorised ? "success" : "outline"}>
              {status.authorised ? "Yes" : "No"}
            </Badge>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Connection status</p>
            <Badge variant={CONN_VARIANT[status.connectionStatus ?? "disconnected"] ?? "outline"}>
              {status.connectionStatus ?? "disconnected"}
            </Badge>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Realm</p>
            <span className="text-sm">{status.realmId ?? "—"}</span>
          </div>
        </div>

        <div className="pt-4 flex gap-3">
          {!status.authorised && (
            <Button size="sm" onClick={connect} disabled={connecting}>
              {connecting ? "Connecting…" : "Connect to QuickBooks"}
            </Button>
          )}
          {status.authorised && (
            <Button size="sm" variant="destructive" onClick={disconnect} disabled={saving}>
              {saving ? "Disconnecting…" : "Disconnect"}
            </Button>
          )}
        </div>

        {status.configured && !status.authorised && (
          <p className="pt-3 text-xs text-muted-foreground">
            Click Connect to authorise Skills Connect Admin in QuickBooks. Tokens are
            stored encrypted at rest and are never exposed to the browser.
          </p>
        )}
        {!status.configured && (
          <p className="pt-3 text-xs text-muted-foreground text-destructive">
            QuickBooks is not configured. Ask your administrator to configure the
            QuickBooks integration in the server environment.
          </p>
        )}
      </div>

      <div className="mt-6 rounded-xl border bg-card p-6">
        <h2 className="pb-3 text-sm font-semibold">Sync queue</h2>
        <DataTable<any>
          rows={syncs ?? []}
          emptyMessage="No sync records."
          rowLabel={(r) => `${r.entityType} ${r.entityId}`}
          columns={[
            {
              key: "entityType",
              label: "Type",
              render: (r: any) => {
                const t = String(r.entityType ?? "")
                return t ? t[0].toUpperCase() + t.slice(1) : "—"
              },
            },
            {
              key: "direction",
              label: "Direction",
              render: () => "Local → QuickBooks",
            },
            {
              key: "entityId",
              label: "Record",
              render: (r: any) => {
                if (r.entityType === "invoice") {
                  return invoiceLabels[r.entityId]
                    ? `Invoice ${invoiceLabels[r.entityId]}`
                    : "Unknown invoice"
                }
                if (r.entityType === "payment") {
                  return paymentLabels[r.entityId]
                    ? `Payment ${paymentLabels[r.entityId]}`
                    : "Unknown payment"
                }
                return r.entityType === "customer" ? "Customer" : "Unknown record"
              },
            },
            {
              key: "status",
              label: "Status",
              render: (r: any) => (
                <Badge variant={r.status === "Synced" ? "success" : r.status === "Failed" ? "destructive" : "warning"}>
                  {r.status}
                </Badge>
              ),
            },
            { key: "attempts", label: "Attempts", render: (r: any) => r.attempts },
            {
              key: "qbReference",
              label: "QB reference",
              render: (r: any) => r.qbReference ?? "—",
            },
            {
              key: "syncError",
              label: "Last error",
              render: (r: any) => <span className="text-xs text-muted-foreground">{r.syncError ?? "—"}</span>,
            },
          ]}
        />
      </div>

      <Dialog
        open={connectDialog}
        onClose={() => setConnectDialog(false)}
        title="Connect to QuickBooks"
        description="You will be redirected to Intuit to authorise access."
      >
        <p className="mb-4 text-sm">
          Authorise Skills Connect Admin to access your QuickBooks company data. You will
          be redirected to Intuit&rsquo;s consent page.
        </p>
        <div className="flex justify-end">
          <a
            href={connectUrl ?? "#"}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Button variant="outline" onClick={() => setConnectDialog(false)}>
              Open QuickBooks consent
            </Button>
          </a>
        </div>
      </Dialog>

      {error && (
        <div role="alert" className="mt-4 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      )}
    </div>
  )
}
