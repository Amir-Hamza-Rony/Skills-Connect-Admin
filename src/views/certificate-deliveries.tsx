"use client"
import { useEffect, useMemo, useState, type FormEvent, type ChangeEvent } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable } from "@/components/data-table"
import { Dialog } from "@/components/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { SearchableSelect } from "@/components/ui/searchable-select"
import {
  createCertificateDelivery,
  deleteCertificateDelivery,
  listCertificateDeliveries,
  updateCertificateDelivery,
} from "@/lib/store"
import { listClients, listOrders, clientDisplayName } from "@/lib/ops-store"
import type { CertificateDelivery, CertificateDeliveryStatus } from "@/lib/types"
import { cn } from "@/lib/utils"
import { Upload, Download } from "lucide-react"
import { api, downloadFile } from "@/lib/api"

const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

const STATUS_VARIANT: Record<CertificateDeliveryStatus, "success" | "warning" | "outline" | "destructive"> = {
  pending: "warning",
  dispatched: "outline",
  delivered: "success",
  failed: "destructive",
}

const ALLOWED_NEXT: Record<CertificateDeliveryStatus, CertificateDeliveryStatus[]> = {
  pending: ["dispatched", "failed"],
  dispatched: ["delivered", "failed"],
  delivered: [],
  failed: ["pending"],
}

export function CertificateDeliveriesPage() {
  const [rows, setRows] = useState<CertificateDelivery[] | null>(null)
  const [editing, setEditing] = useState<CertificateDelivery | null>(null)
  const [viewing, setViewing] = useState<CertificateDelivery | null>(null)
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState("")
  const [orderIdFilter, setOrderIdFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState<CertificateDeliveryStatus | "">("")
  const [orderId, setOrderId] = useState("")
  const [certificateReference, setCertificateReference] = useState("")
  const [deliveryStatus, setDeliveryStatus] = useState<CertificateDeliveryStatus>("pending")
  const [deliveryDate, setDeliveryDate] = useState("")
  const [recipient, setRecipient] = useState("")
  const [deliveryMethod, setDeliveryMethod] = useState("")
  const [trackingNumber, setTrackingNumber] = useState("")
  const [confirmationDetails, setConfirmationDetails] = useState("")
  const [deliveryNotes, setDeliveryNotes] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Certificate file upload/download
  const [certificateFiles, setCertificateFiles] = useState<Record<string, { id: string; fileName: string; status: string }>>({})
  const [uploadingCert, setUploadingCert] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      const [deliveries, orders] = await Promise.all([
        listCertificateDeliveries(),
        listOrders(),
      ])
      setRows(deliveries)
      // Load certificate files for each order
      const certs = await api.get<{ items: any[] } | null>("/certificates")
      const certMap: Record<string, { id: string; fileName: string; status: string }> = {}
      for (const c of certs?.items ?? []) {
        if (c.orderId) {
          certMap[c.orderId] = { id: c.id, fileName: c.file?.fileName ?? "certificate.pdf", status: c.status }
        }
      }
      setCertificateFiles(certMap)
    })()
  }, [])

  const orderById = useMemo(() => {
    // We need orders to display names. Load if not already loaded.
    return new Map<string, { id: string; clientId: string }>()
  }, [])

  const visible = useMemo(() => {
    const list = rows ?? []
    return list.filter((d) => {
      if (search && !(d.orderId.includes(search) || (d.certificateReference ?? "").includes(search))) return false
      if (orderIdFilter && d.orderId !== orderIdFilter) return false
      if (statusFilter && d.deliveryStatus !== statusFilter) return false
      return true
    })
  }, [rows, search, orderIdFilter, statusFilter])

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!orderId.trim()) {
      setError("Enrolment is required.")
      return
    }
    setSaving(true)
    try {
      const created = await createCertificateDelivery({
        orderId: orderId.trim(),
        certificateReference: certificateReference.trim() || null,
        deliveryStatus,
        deliveryDate: deliveryDate.trim() || null,
        recipient: recipient.trim() || null,
        deliveryMethod: deliveryMethod.trim() || null,
        trackingNumber: trackingNumber.trim() || null,
        confirmationDetails: confirmationDetails.trim() || null,
        deliveryNotes: deliveryNotes.trim() || null,
      })
      setRows((prev) => (prev ? [created, ...prev] : [created]))
      setCreating(false)
      setOrderId("")
      setCertificateReference("")
      setDeliveryStatus("pending")
      setDeliveryDate("")
      setRecipient("")
      setDeliveryMethod("")
      setTrackingNumber("")
      setConfirmationDetails("")
      setDeliveryNotes("")
    } catch (err: any) {
      setError(err?.message ?? "Failed to create delivery record.")
    } finally {
      setSaving(false)
    }
  }

  async function onUpdate(e: FormEvent, d: CertificateDelivery) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const updated = await updateCertificateDelivery(d.id, {
        deliveryStatus,
        deliveryDate: deliveryDate.trim() || null,
        recipient: recipient.trim() || null,
        deliveryMethod: deliveryMethod.trim() || null,
        trackingNumber: trackingNumber.trim() || null,
        confirmationDetails: confirmationDetails.trim() || null,
        deliveryNotes: deliveryNotes.trim() || null,
        certificateReference: certificateReference.trim() || null,
      })
      setRows((prev) =>
        prev?.map((r_) => (r_.id === updated.id ? updated : r_)) ?? null,
      )
      setEditing(null)
    } catch (err: any) {
      setError(err?.message ?? "Failed to update delivery. Invalid transition may be blocked.")
    } finally {
      setSaving(false)
    }
  }

  async function onDelete(d: CertificateDelivery) {
    if (!confirm(`Delete delivery record for enrolment ${d.orderId.slice(-8)}?`)) return
    try {
      await deleteCertificateDelivery(d.id)
      setRows((prev) => prev?.filter((r) => r.id !== d.id) ?? null)
    } catch (err: any) {
      setError(err?.message ?? "Failed to delete delivery record.")
    }
  }

  async function handleUploadCert(e: React.FormEvent<HTMLFormElement>, delivery: CertificateDelivery) {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const file = formData.get("certFile") as File
    if (!file) return
    setUploadingCert(delivery.id)
    try {
      // First get the certificate record for this order
      const certs = await api.get<{ items: any[] } | null>(`/certificates?orderId=${delivery.orderId}`)
      let certId = certs?.items?.[0]?.id
      if (!certId) {
        // Create a certificate record if none exists
        const created = await api.post<{ certificate: { id: string } }>("/certificates", { orderId: delivery.orderId })
        certId = created.certificate.id
      }
      // Upload the file
      const uploadForm = new FormData()
      uploadForm.append("file", file)
      await api.post(`/certificates/${certId}/upload`, uploadForm, { anonymous: true })
      alert("Certificate uploaded successfully")
      // Refresh certificate files
      const updatedCerts = await api.get<{ items: any[] } | null>("/certificates")
      const certMap: Record<string, { id: string; fileName: string; status: string }> = {}
      for (const c of updatedCerts?.items ?? []) {
        if (c.orderId) {
          certMap[c.orderId] = { id: c.id, fileName: c.file?.fileName ?? "certificate.pdf", status: c.status }
        }
      }
      setCertificateFiles(certMap)
      setUploadingCert(null)
      ;(e.target as HTMLFormElement).reset()
    } catch (err: any) {
      setError(err?.message ?? "Failed to upload certificate.")
      setUploadingCert(null)
    }
  }

  async function handleDownloadCert(delivery: CertificateDelivery) {
    const certFile = certificateFiles[delivery.orderId]
    if (!certFile) return
    try {
      const blob = await downloadFile(`/certificates/${certFile.id}/download`)
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = certFile.fileName
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch {
      alert("Download failed. Certificate may not be available yet (requires DELIVERED status).")
    }
  }

  if (!rows) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading certificate deliveries" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Certificate Deliveries
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Certificate delivery tracking . {visible.length} deliveries
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success">Live data</Badge>
          <Button size="sm" onClick={() => setCreating(true)}>
            Record Delivery
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="relative w-full md:w-64">
          <input
            type="search"
            placeholder="Search enrolment ID or certificate reference..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={inputCls}
          />
        </div>
        <div className="relative w-full md:w-48">
          <input
            type="text"
            placeholder="Filter by enrolment ID..."
            value={orderIdFilter}
            onChange={(e) => setOrderIdFilter(e.target.value)}
            className={inputCls}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as CertificateDeliveryStatus | "")}
          className={inputCls}
        >
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="dispatched">Dispatched</option>
          <option value="delivered">Delivered</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      {rows.length === 0 && (
        <div
          role="note"
          className="mb-3 rounded-xl border bg-card p-4 text-sm text-muted-foreground"
        >
          No certificate deliveries yet. Issuing a certificate does not
          automatically create a delivery record — use “Record Delivery” to
          create a Pending delivery for an enrolment.
        </div>
      )}

      <DataTable<CertificateDelivery>
        rows={visible}
        emptyMessage="No certificate deliveries match the current filters."
        rowLabel={(d) => `Delivery ${d.id.slice(-6)}`}
        columns={[
          {
            key: "order",
            label: "Enrolment",
            sticky: "left",
            render: (d) => {
              const cert = certificateFiles[d.orderId]
              return (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-primary underline-offset-4 hover:underline cursor-pointer">
                    {d.orderId.slice(-8)}
                  </span>
                  {cert && <span className="text-xs text-muted-foreground">({cert.fileName})</span>}
                </div>
              )
            },
          },
          { key: "certificateReference", label: "Certificate Ref", render: (d) => d.certificateReference ?? "--" },
          { key: "deliveryStatus", label: "Status", render: (d) => <Badge variant={STATUS_VARIANT[d.deliveryStatus]}>{d.deliveryStatus}</Badge> },
          { key: "deliveryDate", label: "Delivery Date", render: (d) => d.deliveryDate ?? "--" },
          { key: "recipient", label: "Recipient", render: (d) => d.recipient ?? "--" },
          { key: "deliveryMethod", label: "Method", render: (d) => d.deliveryMethod ?? "--" },
          { key: "trackingNumber", label: "Tracking", render: (d) => d.trackingNumber ?? "--" },
          {
            key: "actions",
            label: "Actions",
            sticky: "right",
            render: (d) => {
              const certFile = certificateFiles[d.orderId]
              const next = ALLOWED_NEXT[d.deliveryStatus]
              return (
                <div className="flex items-center gap-2">
                  {certFile && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleDownloadCert(d)}
                      disabled={d.deliveryStatus !== "delivered"}
                    >
                      <Download className="size-3 mr-1" />
                      Download
                    </Button>
                  )}
                  {!certFile && d.deliveryStatus === "delivered" && (
                    <Button size="sm" variant="outline" className="opacity-50 cursor-not-allowed" disabled>
                      <Download className="size-3 mr-1" />
                      Download
                    </Button>
                  )}
                  {next.length > 0 ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        setOrderId(d.orderId)
                        setCertificateReference(d.certificateReference ?? "")
                        setDeliveryStatus(d.deliveryStatus)
                        setDeliveryDate(d.deliveryDate ?? "")
                        setRecipient(d.recipient ?? "")
                        setDeliveryMethod(d.deliveryMethod ?? "")
                        setTrackingNumber(d.trackingNumber ?? "")
                        setConfirmationDetails(d.confirmationDetails ?? "")
                        setDeliveryNotes(d.deliveryNotes ?? "")
                        setEditing(d)
                      }}
                    >
                      Update
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" disabled>
                      Terminal
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setViewing(d)}
                  >
                    View
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => onDelete(d)}
                  >
                    Delete
                  </Button>
                </div>
              )
            },
          },
        ]}
      />

      {/* Create / Update Dialog */}
      <Dialog
        open={creating || editing !== null}
        onClose={() => { setCreating(false); setEditing(null) }}
        title={creating ? "Record Certificate Delivery" : "Update Delivery"}
        description={creating ? "Record a new certificate delivery for an enrolment." : editing ? `Enrolment ${editing.orderId.slice(-8)}` : undefined}
      >
        <form onSubmit={creating ? onCreate : (e) => onUpdate(e, editing!)} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="cd-order" className="text-sm font-medium">Enrolment ID</label>
              <input
                id="cd-order"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                placeholder="Enrolment ObjectId"
                className={inputCls}
                disabled={editing !== null}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="cd-status" className="text-sm font-medium">Delivery Status</label>
              <select
                id="cd-status"
                value={deliveryStatus}
                onChange={(e) => setDeliveryStatus(e.target.value as CertificateDeliveryStatus)}
                className={inputCls}
              >
                <option value="pending">Pending</option>
                <option value="dispatched">Dispatched</option>
                <option value="delivered">Delivered</option>
                <option value="failed">Failed</option>
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="cd-ref" className="text-sm font-medium">Certificate Reference</label>
              <input
                id="cd-ref"
                value={certificateReference}
                onChange={(e) => setCertificateReference(e.target.value)}
                placeholder="CERT-2026-001"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="cd-date" className="text-sm font-medium">Delivery Date</label>
              <input
                id="cd-date"
                type="datetime-local"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="cd-recipient" className="text-sm font-medium">Recipient</label>
              <input
                id="cd-recipient"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="Student name"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="cd-method" className="text-sm font-medium">Delivery Method</label>
              <input
                id="cd-method"
                value={deliveryMethod}
                onChange={(e) => setDeliveryMethod(e.target.value)}
                placeholder="Courier / Post / Hand"
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="cd-tracking" className="text-sm font-medium">Tracking Number</label>
              <input
                id="cd-tracking"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="TRK123456"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="cd-confirm" className="text-sm font-medium">Confirmation Details</label>
              <input
                id="cd-confirm"
                value={confirmationDetails}
                onChange={(e) => setConfirmationDetails(e.target.value)}
                placeholder="Signed for, photo proof, etc."
                className={inputCls}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="cd-notes" className="text-sm font-medium">Delivery Notes</label>
            <textarea
              id="cd-notes"
              value={deliveryNotes}
              onChange={(e) => setDeliveryNotes(e.target.value)}
              rows={2}
              className={inputCls}
            />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => { setCreating(false); setEditing(null) }}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : creating ? "Record Delivery" : "Update Delivery"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* View Dialog */}
      <Dialog
        open={viewing !== null}
        onClose={() => setViewing(null)}
        title={viewing ? `Delivery ${viewing.id.slice(-6)}` : "View Delivery"}
        description={viewing ? `Enrolment ${viewing.orderId.slice(-8)}` : undefined}
      >
        {viewing && (
          <div className="space-y-3 text-sm">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Enrolment</p>
                <p className="font-medium">{viewing.orderId.slice(-8)}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Certificate Ref</p>
                <p>{viewing.certificateReference ?? "--"}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Status</p>
                <div><Badge variant={STATUS_VARIANT[viewing.deliveryStatus]}>{viewing.deliveryStatus}</Badge></div>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Delivery Date</p>
                <p>{viewing.deliveryDate ?? "--"}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Recipient</p>
                <p>{viewing.recipient ?? "--"}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Method</p>
                <p>{viewing.deliveryMethod ?? "--"}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Tracking</p>
                <p>{viewing.trackingNumber ?? "--"}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Confirmation</p>
                <p>{viewing.confirmationDetails ?? "--"}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Notes</p>
                <p>{viewing.deliveryNotes ?? "--"}</p>
              </div>
            </div>
            {/* Certificate file actions */}
            <div className="pt-4 border-t">
              <h4 className="text-sm font-medium mb-2">Certificate File</h4>
              <CertificateFileActions orderId={viewing.orderId} certificateFiles={certificateFiles} onFilesUpdate={setCertificateFiles} />
            </div>
          </div>
        )}
      </Dialog>
    </div>
  )
}

function CertificateFileActions({ orderId, certificateFiles, onFilesUpdate }: { orderId: string; certificateFiles: Record<string, any>; onFilesUpdate: (files: Record<string, any>) => void }) {
  const certFile = certificateFiles[orderId]
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showReplace, setShowReplace] = useState(false)

  async function handleUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const file = formData.get("certFile") as File
    if (!file) return
    setUploading(true)
    setError(null)
    try {
      const certs = await api.get<{ items: any[] } | null>(`/certificates?orderId=${orderId}`)
      let certId = certs?.items?.[0]?.id
      if (!certId) {
        const created = await api.post<{ certificate: { id: string } }>("/certificates", { orderId })
        certId = created.certificate.id
      }
      const uploadForm = new FormData()
      uploadForm.append("file", file)
      await api.post(`/certificates/${certId}/upload`, uploadForm, { anonymous: true })
      alert("Certificate uploaded successfully")
      const updatedCerts = await api.get<{ items: any[] } | null>("/certificates")
      const certMap: Record<string, { id: string; fileName: string; status: string }> = {}
      for (const c of updatedCerts?.items ?? []) {
        if (c.orderId) {
          certMap[c.orderId] = { id: c.id, fileName: c.file?.fileName ?? "certificate.pdf", status: c.status }
        }
      }
      onFilesUpdate(certMap)
      setUploading(false)
      ;(e.target as HTMLFormElement).reset()
    } catch (err: any) {
      setError(err?.message ?? "Failed to upload certificate.")
      setUploading(false)
    }
  }

  async function handleDownload() {
    if (!certFile) return
    try {
      const blob = await downloadFile(`/certificates/${certFile.id}/download`)
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = certFile.fileName
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch {
      alert("Download failed. Certificate may not be available yet (requires DELIVERED status).")
    }
  }

  return (
    <div className="space-y-2">
      {certFile ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">{certFile.fileName} ({certFile.status})</span>
          <Button size="sm" variant="outline" onClick={handleDownload} disabled={certFile.status !== "Delivered to Client"}>
            <Download className="size-3 mr-1" />
            Download
          </Button>
          <Button size="sm" variant="outline" onClick={() => setShowReplace(true)}>
            <Upload className="size-3 mr-1" />
            Replace
          </Button>
        </div>
      ) : (
        <form onSubmit={handleUpload} className="flex items-center gap-2">
          <input type="file" name="certFile" accept=".pdf,.jpg,.jpeg,.png,.webp" className="hidden" id="cert-upload" ref={(el) => el?.click()} onChange={(e) => e.currentTarget.form?.requestSubmit()} />
          <label htmlFor="cert-upload" className="text-xs text-muted-foreground">No certificate uploaded</label>
          <Button type="submit" size="sm" disabled={uploading}>
            <Upload className="size-3 mr-1" />
            {uploading ? "Uploading..." : "Upload"}
          </Button>
        </form>
      )}
      {showReplace && (
        <form onSubmit={handleUpload} className="flex items-center gap-2">
          <input type="file" name="certFile" accept=".pdf,.jpg,.jpeg,.png,.webp" className="hidden" id="cert-replace" ref={(el) => el?.click()} onChange={(e) => e.currentTarget.form?.requestSubmit()} />
          <label htmlFor="cert-replace" className="text-xs text-muted-foreground">Replace certificate</label>
          <Button type="submit" size="sm" disabled={uploading}>
            <Upload className="size-3 mr-1" />
            {uploading ? "Uploading..." : "Upload"}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setShowReplace(false)}>Cancel</Button>
        </form>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}