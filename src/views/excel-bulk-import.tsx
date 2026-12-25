"use client"
import { useCallback, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { ToastItem, useToast } from "@/components/toast"
import { uploadFile } from "@/lib/api"

export function ExcelBulkStudentsPage() {
  const [uploading, setUploading] = useState(false)
  const [result, setResult] = useState<{
    clientsCreated: number
    ordersCreated: number
    invoicesCreated: number
    paymentsCreated: number
    skipped: number
    errors: Array<{ row: number; message: string }>
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { toasts, addToast, dismissToast } = useToast()

  const onFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      if (!file) return
      setError(null)
      setResult(null)
      setUploading(true)
      try {
        const formData = new FormData()
        formData.append("file", file)
        const data = await uploadFile<{
          clientsCreated: number
          ordersCreated: number
          invoicesCreated: number
          paymentsCreated: number
          skipped: number
          errors: Array<{ row: number; message: string }>
        }>("/excel/bulk-students", formData)
        setResult(data)
        addToast({
          title: "Bulk import complete",
          description: `${data.clientsCreated} clients, ${data.ordersCreated} orders, ${data.invoicesCreated} invoices, ${data.paymentsCreated} payments created. ${data.skipped} skipped.`,
          variant: "success",
        })
      } catch (err: any) {
        setError(err?.message ?? "Bulk import failed.")
      } finally {
        setUploading(false)
        if (fileInputRef.current) fileInputRef.current.value = ""
      }
    },
    [addToast],
  )

  if (uploading) {
    return (
      <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
        <div className="flex items-center justify-center py-20">
          <div className="flex flex-col items-center gap-3">
            <span className="relative flex h-8 w-8">
              <span className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></span>
            </span>
            <p className="text-sm text-muted-foreground">Importing Master Student Database…</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Bulk Student Import
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Import clients, orders, invoices and payments from the Master
            Student Database Excel file ("Master Sheet").
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 p-4 mb-4" role="alert">
          <p className="text-sm text-destructive">{error}</p>
        </div>
      )}

      {!result ? (
        <div className="rounded-xl border p-8 text-center">
          <Button
            onClick={() => fileInputRef.current?.click()}
            className="w-auto"
            disabled={uploading}
          >
            Upload Master Student Database (.xlsx)
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={onFileChange}
          />
          <p className="mt-4 text-sm text-muted-foreground">
            Upload the "Master Student Database (updated).xlsx" workbook. Only
            the "Master Sheet" is parsed. Applicants are deduplicated by email.
            Enrolments are created only when a matching qualification exists.
          </p>
          <div className="mt-6 p-4 rounded-lg bg-muted text-xs text-muted-foreground">
            <p className="font-semibold mb-2">Prerequisites (must exist first):</p>
            <ul className="list-disc list-inside space-y-1">
              <li>Qualifications (course codes must match "Course Info" column)</li>
              <li>Agents (at least one active "certificate_source" agent)</li>
              <li>RTOs (optional — matched by RTO Agent column)</li>
            </ul>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border overflow-hidden">
          <div className="bg-muted p-4">
            <h2 className="text-sm font-semibold">Import Results</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 p-4">
            <div className="p-4 rounded-xl border bg-success/10 border-success/20">
              <div className="text-xs font-semibold text-success uppercase tracking-wider mb-1">
                Applicants Created
              </div>
              <div className="text-2xl font-bold text-success">{result.clientsCreated}</div>
            </div>
            <div className="p-4 rounded-xl border bg-success/10 border-success/20">
              <div className="text-xs font-semibold text-success uppercase tracking-wider mb-1">
                Enrolments Created
              </div>
              <div className="text-2xl font-bold text-success">{result.ordersCreated}</div>
            </div>
            <div className="p-4 rounded-xl border bg-primary/10 border-primary/20">
              <div className="text-xs font-semibold text-primary uppercase tracking-wider mb-1">
                Invoices Created
              </div>
              <div className="text-2xl font-bold text-primary">{result.invoicesCreated}</div>
            </div>
            <div className="p-4 rounded-xl border bg-primary/10 border-primary/20">
              <div className="text-xs font-semibold text-primary uppercase tracking-wider mb-1">
                Payments Created
              </div>
              <div className="text-2xl font-bold text-primary">{result.paymentsCreated}</div>
            </div>
            <div className="p-4 rounded-xl border bg-warning/10 border-warning/20">
              <div className="text-xs font-semibold text-warning uppercase tracking-wider mb-1">
                Skipped
              </div>
              <div className="text-2xl font-bold text-warning">{result.skipped}</div>
            </div>
            <div className="p-4 rounded-xl border bg-muted">
              <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                Errors
              </div>
              <div className="text-2xl font-bold">{result.errors.length}</div>
            </div>
          </div>

          {result.errors.length > 0 && (
            <div className="p-4">
              <h3 className="text-xs font-semibold text-destructive mb-2">
                Errors ({result.errors.length})
              </h3>
              <ul className="text-xs text-destructive list-disc list-inside space-y-1 max-h-60 overflow-y-auto">
                {result.errors.map((e) => (
                  <li key={`${e.row}-${e.message}`}>
                    Row {e.row}: {e.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="pt-4 flex justify-end gap-2">
            <Button
              onClick={() => {
                setResult(null)
                setError(null)
                if (fileInputRef.current) fileInputRef.current.value = ""
              }}
            >
              Import Another
            </Button>
          </div>
        </div>
      )}

      <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto w-full max-w-xs">
            <ToastItem toast={t} onDismiss={() => dismissToast(t.id)} />
          </div>
        ))}
      </div>
    </div>
  )
}
