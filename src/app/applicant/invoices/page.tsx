"use client"

import { useEffect, useState } from "react"
import { useAuth } from "@/lib/auth"
import { api } from "@/lib/api"
import { formatMoney } from "@/lib/money-format"
import { formatDate } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { DataTable } from "@/components/data-table"
import { Skeleton } from "@/components/ui/skeleton"

interface Invoice {
  id: string
  orderId: string
  invoiceNumber: string
  total: number
  currency: string
  issueDate: string
  dueDate: string
  status: string
}

function paidDueFromStatus(status: string, total: number): { paid: number; due: number } {
  switch (status) {
    case "Paid":
      return { paid: total, due: 0 }
    case "Void":
      return { paid: 0, due: 0 }
    case "Sent":
    case "Draft":
    case "Overdue":
      return { paid: 0, due: total }
    case "Part Paid":
      return { paid: 0, due: total }
    default:
      return { paid: 0, due: total }
  }
}

function statusVariant(status: string) {
  switch (status) {
    case "Paid": return "success"
    case "Part Paid": return "warning"
    case "Overdue": return "destructive"
    case "Void": return "secondary"
    default: return "default"
  }
}

export default function ApplicantInvoicesPage() {
  const { user } = useAuth()
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // EXTERNAL_BROKER candidates must never see invoice data: skip the fetch
    // entirely (the render gate below also shows a not-available state).
    if (user?.channelType !== "IN_HOUSE_B2C") {
      setLoading(false)
      return
    }
    void (async () => {
      setLoading(true)
      setError(null)
      try {
        const data = await api.get<{ invoices: Invoice[] }>("/invoices")
        setInvoices(data.invoices ?? [])
      } catch (err: any) {
        setError(err?.message ?? "Could not load your invoices.")
      } finally {
        setLoading(false)
      }
    })()
  }, [user?.channelType])

  const isB2C = user?.channelType === "IN_HOUSE_B2C"

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">My Invoices</h1>
          <Badge variant="secondary">B2C Candidate</Badge>
        </div>
        <Card className="p-8 text-center">
          <CardContent>
            <Skeleton className="h-8 w-32" />
            <p className="mt-2 text-sm text-muted-foreground">Loading your invoices...</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (error) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">My Invoices</h1>
          <Badge variant="secondary">B2C Candidate</Badge>
        </div>
        <Card className="p-6 rounded-xl border border-destructive/40 bg-destructive/5">
          <CardHeader>
            <CardTitle>Could not load invoices</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm">{error}</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!isB2C) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">My Invoices</h1>
          <Badge variant="secondary">{user?.channelType ?? "unknown"}</Badge>
        </div>
        <Card className="p-6">
          <CardHeader>
            <CardTitle>Not available for your channel</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm">
              Invoice visibility is only available to IN_HOUSE_B2C candidates.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  const totals = invoices.reduce(
    (acc, inv) => {
      const { paid, due } = paidDueFromStatus(inv.status, inv.total)
      acc.totalBilled += inv.total
      acc.totalPaid += paid
      acc.totalDue += due
      return acc
    },
    { totalBilled: 0, totalPaid: 0, totalDue: 0 },
  )

  return (
    <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">My Invoices</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Your own invoices - record-scoped to your enrolments - read-only
          </p>
        </div>
        <Badge variant="secondary">B2C Candidate</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4 mb-6">
        <Card className="p-4">
          <CardHeader>
            <CardTitle>Total Billed</CardTitle>
            <CardDescription>{formatMoney(totals.totalBilled, "AUD")}</CardDescription>
          </CardHeader>
          <CardContent>
            <span className="text-sm text-muted-foreground">{invoices.length} invoice(s)</span>
          </CardContent>
        </Card>
        <Card className="p-4">
          <CardHeader>
            <CardTitle>Total Paid</CardTitle>
            <CardDescription>{formatMoney(totals.totalPaid, "AUD")}</CardDescription>
          </CardHeader>
          <CardContent>
            <span className="text-sm text-muted-foreground">Derived from invoice status</span>
          </CardContent>
        </Card>
        <Card className="p-4">
          <CardHeader>
            <CardTitle>Total Due</CardTitle>
            <CardDescription>{formatMoney(totals.totalDue, "AUD")}</CardDescription>
          </CardHeader>
          <CardContent>
            <span className="text-sm text-muted-foreground">Amount still outstanding</span>
          </CardContent>
        </Card>
        <Card className="p-4">
          <CardHeader>
            <CardTitle>Payment</CardTitle>
            <CardDescription>Read-only</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground mb-2">
              No customer-facing payment gateway is configured. Contact your
              finance team to make a payment.
            </p>
            <Button variant="outline" size="sm" disabled>
              Pay Invoice
            </Button>
          </CardContent>
        </Card>
      </div>

      <DataTable
        rows={invoices}
        emptyMessage="No invoices found for your enrolments."
        rowLabel={(inv) => inv.invoiceNumber}
        columns={[
          { key: "invoiceNumber", label: "Invoice" },
          {
            key: "total",
            label: "Total Billed",
            render: (inv) => <span className="text-right tabular-nums">{formatMoney(inv.total, inv.currency)}</span>,
          },
          {
            key: "paid",
            label: "Paid",
            render: (inv) => {
              const { paid } = paidDueFromStatus(inv.status, inv.total)
              return <span className="text-right tabular-nums">{formatMoney(paid, inv.currency)}</span>
            },
          },
          {
            key: "due",
            label: "Due",
            render: (inv) => {
              const { due } = paidDueFromStatus(inv.status, inv.total)
              return <span className="text-right tabular-nums">{formatMoney(due, inv.currency)}</span>
            },
          },
          {
            key: "status",
            label: "Status",
            render: (inv) => <Badge variant={statusVariant(inv.status)}>{inv.status}</Badge>,
          },
          {
            key: "dueDate",
            label: "Due Date",
            render: (inv) => inv.dueDate ? formatDate(inv.dueDate) : "-",
          },
        ]}
      />
    </div>
  )
}
