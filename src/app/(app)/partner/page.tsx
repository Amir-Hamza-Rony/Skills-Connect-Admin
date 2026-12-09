"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/lib/auth"
import { api } from "@/lib/api"
import { RequirePortal } from "@/components/require-auth"
import { ClipboardList, FileText, Wallet, Users, GraduationCap, Briefcase } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { DataTable } from "@/components/data-table"
import { Skeleton } from "@/components/ui/skeleton"
import { Separator } from "@/components/ui/separator"
import { formatMoney } from "@/lib/money-format"

interface WholesaleInvoice {
  id: string
  orderId: string
  invoiceNumber: string
  total: number
  currency: string
  issueDate: string
  dueDate: string
  status: string
}

function invoiceDue(inv: WholesaleInvoice): number {
  if (inv.status === "Paid" || inv.status === "Void") return 0
  return inv.total
}

export default function PartnerPortal() {
  const { user, authLoading } = useAuth()
  const router = useRouter()
  const [stats, setStats] = useState<Array<{ label: string; value: string }>>([])
  const [invoices, setInvoices] = useState<WholesaleInvoice[] | null>(null)
  const [invoiceError, setInvoiceError] = useState<string | null>(null)

  useEffect(() => {
    if (!authLoading && user) {
      const roleNames = user.roleNames ?? []
      // External B2B Broker / Partner only
      if (!roleNames.includes("EXTERNAL_BROKER") && !roleNames.includes("B2B_AGENT")) {
        const target = roleNames.includes("SUPER_ADMIN")
          ? "/admin"
          : roleNames.includes("ADMIN") || roleNames.includes("OPS_ADMIN") || roleNames.includes("ACCOUNTS")
            ? "/ops"
            : roleNames.includes("SALES_BDC") || roleNames.includes("BDC")
              ? "/sales"
              : roleNames.includes("CANDIDATE")
                ? "/applicant"
                : "/dashboard/employee"
        router.replace(target)
      }
    }
  }, [authLoading, user, router])

  useEffect(() => {
    void (async () => {
      try {
        const [cRes, oRes] = await Promise.all([
          fetch("/api/clients"),
          fetch("/api/orders"),
        ])
        const [c, o] = await Promise.all([cRes.json(), oRes.json()])
        setStats([
          { label: "My Candidates", value: String(c?.clients?.length ?? c?.length ?? 0) },
          { label: "Applications", value: String(o?.orders?.length ?? o?.length ?? 0) },
        ])
      } catch {
        /* stats optional */
      }
    })()
  }, [])

  useEffect(() => {
    const roleNames = user?.roleNames ?? []
    if (!user || (!roleNames.includes("EXTERNAL_BROKER") && !roleNames.includes("B2B_AGENT"))) {
      return
    }
    void (async () => {
      setInvoiceError(null)
      try {
        // GET /api/invoices is order-scoped for brokers (b2b_agent_id), so this
        // returns only this broker's own B2B invoices.
        const data = await api.get<{ invoices: WholesaleInvoice[] }>("/invoices")
        setInvoices(data.invoices ?? [])
      } catch (err: any) {
        setInvoices([])
        setInvoiceError(err?.message ?? "Could not load wholesale invoices.")
      }
    })()
  }, [user])

  if (authLoading) {
    return (
      <div className="flex h-dvh items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    )
  }
  if (!user) return null

  return (
    <RequirePortal>
      <div className="mx-auto w-full max-w-7xl p-4 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b">
          <div>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Partner Portal</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Submit B2B applications, view wholesale pricing, track candidates · Partner Portal
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="default">{user.roleNames?.includes("EXTERNAL_BROKER") ? "EXTERNAL_BROKER" : "B2B_AGENT"}</Badge>
            <span className="text-sm text-muted-foreground">{user.name} · {user.email}</span>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((s) => (
            <Card key={s.label} className="border p-4">
              <div className="flex items-center gap-2">
                <Users className="size-4 shrink-0" aria-hidden />
                <span className="text-sm font-medium text-muted-foreground">{s.label}</span>
              </div>
              <div className="mt-2 text-2xl font-bold">{s.value}</div>
            </Card>
          ))}
        </div>

        <Separator />

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <CardTitle>Wholesale Invoices</CardTitle>
                <CardDescription>
                  Your B2B invoices only · wholesale amounts · read-only
                </CardDescription>
              </div>
              <Badge variant="secondary">B2B Broker</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {invoices === null ? (
              <Skeleton className="h-24 w-full" aria-label="Loading wholesale invoices" />
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border p-3">
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Invoices</p>
                    <p className="mt-1 text-lg font-semibold">{invoices.length}</p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Total wholesale</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums">
                      {formatMoney(invoices.reduce((sum, inv) => sum + inv.total, 0), "AUD")}
                    </p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Total due</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums">
                      {formatMoney(invoices.reduce((sum, inv) => sum + invoiceDue(inv), 0), "AUD")}
                    </p>
                  </div>
                </div>

                <DataTable<WholesaleInvoice>
                  rows={invoices}
                  emptyMessage={
                    invoiceError ??
                    "No wholesale invoices found for your B2B applications."
                  }
                  rowLabel={(inv) => inv.invoiceNumber}
                  columns={[
                    { key: "invoiceNumber", label: "Invoice" },
                    {
                      key: "total",
                      label: "Wholesale Total",
                      render: (inv) => (
                        <span className="tabular-nums">{formatMoney(inv.total, inv.currency)}</span>
                      ),
                    },
                    {
                      key: "due",
                      label: "Due",
                      render: (inv) => (
                        <span className="tabular-nums">{formatMoney(invoiceDue(inv), inv.currency)}</span>
                      ),
                    },
                    {
                      key: "status",
                      label: "Status",
                      render: (inv) => <Badge variant="secondary">{inv.status}</Badge>,
                    },
                    {
                      key: "dueDate",
                      label: "Due Date",
                      render: (inv) => (inv.dueDate ? new Date(inv.dueDate).toLocaleDateString() : "-"),
                    },
                  ]}
                />

                <p className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
                  No customer-facing payment gateway is configured. Contact your
                  finance team to make a payment.
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>B2B Applications</CardTitle>
              <CardDescription>Submit Level 1 & Level 2 enrolment applications</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <NavLinkItem icon={ClipboardList} label="Applications" href="/enrolments" />
              <NavLinkItem icon={GraduationCap} label="Qualifications" href="/provider/qualifications" />
              <NavLinkItem icon={Users} label="Applicants" href="/candidates" />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Wholesale Pricing</CardTitle>
              <CardDescription>View your assigned fixed wholesale tier and prices</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <NavLinkItem icon={Wallet} label="External Agents" href="/partner/external-agents" />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Candidates & Certificates</CardTitle>
              <CardDescription>Track candidate progress and download certificates</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <NavLinkItem icon={FileText} label="Documents" href="/documents" />
              <NavLinkItem icon={Briefcase} label="Workforce" href="/rpl-partners" />
            </CardContent>
          </Card>
        </div>
      </div>
    </RequirePortal>
  )
}

function NavLinkItem({ icon: Icon, label, href }: { icon: any; label: string; href: string }) {
  return (
    <a
      href={href}
      className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-muted-foreground hover:bg-accent/60 hover:text-foreground transition-colors"
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {label}
    </a>
  )
}
