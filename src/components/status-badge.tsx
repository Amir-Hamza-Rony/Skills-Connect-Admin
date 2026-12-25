"use client"
import { Badge } from "@/components/ui/badge"
import { humanizeEnum } from "@/lib/format"
import type {
  CertificateStatus,
  DocumentStatus,
  EvidenceStatus,
  OrderStatus,
  RtoSubmissionStatus,
} from "@/lib/types"

const TEAL_STATUSES = [
  "Completed",
  "Approved",
  "Certificate Issued",
  "Won",
  "Delivered to Client",
  "Certificate File Received",
  "Issued",
  "Paid",
  "Active",
  "Live",
]
const BLUE_STATUSES = [
  "Part Paid",
  "Pending",
  "Under Review",
  "Under Assessment",
  "Awaiting Documents",
  "Received",
  "In Progress",
  "Ready for Submission",
  "Submitted to RTO",
  "RTO Acknowledged",
]
const RED_STATUSES = [
  "Overdue",
  "On Hold",
  "Lost",
  "Cancelled",
  "Refunded",
  "Rejected",
  "Failed",
]
const SLATE_STATUSES = ["New", "Lead"]

/** Status → badge color. Tinted, consistent: teal Active/Live, blue Part Paid,
 * red Overdue, slate New. No solid red rows — destructive is tinted outline. */
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const label = humanizeEnum(status)
  if (TEAL_STATUSES.includes(label)) return <Badge variant="success">{label}</Badge>
  if (RED_STATUSES.includes(label)) return <Badge variant="destructive">{label}</Badge>
  if (SLATE_STATUSES.includes(label)) return <Badge variant="secondary">{label}</Badge>
  return <Badge variant="info">{label}</Badge>
}

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  if (status === "Approved") return <Badge variant="success">{status}</Badge>
  if (status === "Rejected") return <Badge variant="destructive">{status}</Badge>
  if (status === "Superseded") return <Badge variant="secondary">{status}</Badge>
  if (status === "Under Review") return <Badge variant="info">{status}</Badge>
  return <Badge variant="outline">{status}</Badge>
}

export function EvidenceBadge({ status }: { status: EvidenceStatus }) {
  if (status === "Complete") return <Badge variant="success">{status}</Badge>
  if (status === "Additional Evidence Required")
    return <Badge variant="info">{status}</Badge>
  if (status === "In Progress") return <Badge variant="info">{status}</Badge>
  return <Badge variant="outline">{status}</Badge>
}

export function RtoSubmissionBadge({ status }: { status: RtoSubmissionStatus }) {
  if (status === "Issued" || status === "Acknowledged")
    return <Badge variant="success">{status}</Badge>
  if (status === "Additional Evidence Required")
    return <Badge variant="info">{status}</Badge>
  if (status === "Not Ready") return <Badge variant="outline">{status}</Badge>
  return <Badge variant="info">{status}</Badge>
}

export function CertificateBadge({ status }: { status: CertificateStatus }) {
  if (status === "Delivered to Client" || status === "Certificate File Received")
    return <Badge variant="success">Delivered to Applicant</Badge>
  if (status === "Issued") return <Badge variant="success">{status}</Badge>
  if (status === "Pending") return <Badge variant="info">{status}</Badge>
  return <Badge variant="outline">{status}</Badge>
}
