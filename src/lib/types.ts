/**
 * Core entity types — mirrors Spec §7 data model.
 * Day-2 uses an in-memory preview store with this exact shape so the
 * future REST/MongoDB backend can plug in without UI changes.
 */

export type RoleName =
  | "SUPER_ADMIN"
  | "OPS_ADMIN"
  | "ACCOUNTS"
  | "SALES_BDC"
  | "EXTERNAL_BROKER"
  | "CANDIDATE"
  | "ADMIN"
  | "BDC"
  | "B2B_AGENT"
  | "EMPLOYEE"

export interface Role {
  id: string
  name: RoleName
  permissions: Permission[]
}

export interface User {
  id: string
  name: string
  full_name: string
  email: string
  phone: string
  role: RoleName
  roleNames: RoleName[]
  agency_name: string | null
  b2b_tier: "SILVER" | "GOLD" | "PLATINUM"
  default_commission_pct: number
  active: boolean
  is_active: boolean
  lastLoginAt: string | null
  /** Channel type: IN_HOUSE_B2C or EXTERNAL_B2B (docs v5.1/v5.0). */
  channelType?: "IN_HOUSE_B2C" | "EXTERNAL_B2B" | null
}

/**
 * Name-only staff reference, from `GET /users/directory`.
 *
 * Screens that merely render an actor (task assignees, document reviewers,
 * audit rows, order timelines) need a name and nothing else — and most roles
 * cannot call the `GET /users` admin route, which stays `users.manage`-gated.
 */
export interface UserRef {
  id: string
  name: string
}

export type AgentType = "sales_closing" | "certificate_source" | "rto_contact"

export interface Agent {
  id: string
  name: string
  type: AgentType
  contact: string
  commissionRule: string
  active: boolean
  /** Fixed agent tier assigned to external brokers. */
  b2b_tier?: "SILVER" | "GOLD" | "PLATINUM" | null
}

export type QualificationStatus = "current" | "superseded"

export type DeliveryMode = "RPL" | "ONLINE" | "CLASSROOM" | "BLENDED"

export type ComplaintRating = "Good" | "Moderate" | "Average"

export type TrainingPackageTag =
  | "CHC" | "AUR" | "BSB" | "CPC" | "CPP" | "HLT"
  | "ICT" | "FNS" | "TLI" | "SIS"

export interface LicensingRef {
  industry: string
  authority: string
  prerequisites: string
  outcome: string
}

export interface Qualification {
  id: string
  code: string
  title: string
  trainingPackage: string
  industry: string
  status: QualificationStatus
  licensingRefs: LicensingRef[]
  /** Delivery mode variants offered for this qualification. */
  deliveryModes?: DeliveryMode[]
  /** True for dual qualifications (e.g. CHC33021 + CHC43121). */
  isBundle?: boolean
  /** Component qualification codes that make up this bundle (manual §5). */
  bundledCourseCodes?: string[]
  /** Training package tags for filtering and grouping. */
  trainingPackageTags?: TrainingPackageTag[]
  /** Free-text notes on the qualification. */
  notes?: string | null
  /** Complaint rating: Good | Moderate | Average. */
  complaint?: ComplaintRating | null
  /** Compliance rating: Good | Moderate | Average. */
  compliance?: ComplaintRating | null
  /** Free-text entry requirement. */
  entryRequirement?: string | null
  /** Price entries maintained inside the Qualification (Section 4). One qualification
   * has MANY entries; each entry belongs to ONE provider (RTO or RTO Partner). */
  priceEntries?: QualificationPriceEntry[]
}

/** A single provider's price entry for a qualification. */
export interface QualificationPriceEntry {
  id: string
  /** "RTO" or "RTO_PARTNER" — which provider type this entry belongs to. */
  providerType: "RTO" | "RTO_PARTNER"
  /** ObjectId of the RTO or RTO Partner record. */
  providerId: string
  /** Denormalized display name of the provider. */
  providerName: string
  /** Base Price — recommended retail price. */
  basePrice: number
  /** Standard Price — standard list price. */
  standardPrice: number
  /** B2B Agent Price — tiered wholesale rate billed to External Brokers. */
  b2bAgentPrice: number | null
  /** RTO Partner Price — the wholesale price owed to the RTO / RTO Partner. */
  rtoPartnerPrice: number | null
  /** Compliance rating for this price entry (Good | Moderate | Average). */
  compliance: ComplaintRating | null
  currency: Currency
  effectiveFrom: string
  effectiveTo: string | null
  status: "active" | "inactive"
  createdAt: string
  updatedAt: string
}

/** Composite-key scope: qualification + partner + RTO + delivery mode → costs. */
export interface RtoQualificationScope {
  id: string
  qualificationId: string
  intermediaryPartnerId: string | null
  issuingRtoId: string
  deliveryMode: DeliveryMode
  trueRtoCost: number
  approvedInternalCost: number | null
  currency: Currency
  effectiveFrom?: string
  effectiveTo: string | null
  status: "active" | "inactive"
  createdAt: string
  updatedAt: string
}

/** RTO-specific enrolment kit attached per (issuing_rto_id, qualification_id) pair. */
export interface EnrolmentKit {
  id: string
  qualificationId: string
  issuingRtoId: string
  fileName: string
  fileUrl: string
  contentType: string
  sizeBytes: number
  active: boolean
  createdAt: string
  updatedAt: string
}

export type RtoStatus = "active" | "suspended" | "at-risk" | "inactive"

export type RtoAccreditationStatus = "accredited" | "expired" | "expiring" | "pending" | "suspended"

export interface RtoContact {
  name: string
  role: string
  email: string
  phone: string
}

export interface Rto {
  id: string
  legalName: string
  tradingName: string
  rtoCode: string
  cricosCode: string | null
  contacts: RtoContact[]
  status: RtoStatus
  complianceNote: string
  website: string
  /** New Section 5 fields. Additive — legacy records render empty gracefully. */
  complianceRisk?: "High" | "Medium" | "Low" | null
  enrolmentLink?: string | null
  /** Additive Phase 3 accreditation fields — all optional for backward compatibility. */
  accreditationNumber?: string | null
  accreditationBody?: string | null
  accreditationExpiry?: string | null
  lastAuditDate?: string | null
  accreditationStatus?: RtoAccreditationStatus | null
  supportingDocumentIds?: string[]
  accreditationNotes?: string | null
}

export type RplPartnerStatus = "active" | "inactive"

export interface RtoPartner {
  id: string
  /** Company (legal) name — "Company Name" column. */
  companyName: string
  tradingName: string | null
  /** ABN of the partner organisation. */
  abn: string | null
  contactPerson: string | null
  mobileNumber: string | null
  whatsAppNumber: string | null
  emailAddress: string | null
  website: string | null
  note: string | null
  status: RplPartnerStatus
  /** Qualification ids attached to this partner (Section 4 — stored as a partner field, not scope rows). */
  qualificationIds: string[]
  /** Legacy fields retained on stored records — never purged or deleted by the rename. */
  partnerCode?: string
  legalName?: string
  address?: string | null
  phone?: string | null
  email?: string | null
  notes?: string | null
  createdAt: string
  updatedAt: string
}

/** Backward-compatible alias: the RPL Partner record is now the RTO Partner record. */
export type RplPartner = RtoPartner

export type RouteStatus = "active" | "expired"

export type Currency = "AUD"

export interface SupplierRoute {
  id: string
  qualificationId: string
  sourceAgentId: string
  rtoId: string
  wholesaleCost: number
  currency: Currency
  effectiveFrom: string
  effectiveTo: string | null
  status: RouteStatus
}

export type MappingStatus = "active" | "inactive"

export interface QualificationRtoMapping {
  id: string
  qualificationId: string
  rtoId: string
  status: MappingStatus
  effectiveFrom: string
  effectiveTo: string | null
  createdAt: string
  updatedAt: string
}

/** Fine-grained permissions enforced server-side (Day-2: mirrored in UI guards). */
export type Permission =
  | "users.manage"
  | "roles.manage"
  | "clients.view"
  | "clients.manage"
  | "orders.view"
  | "orders.manage"
  | "rto.manage"
  | "agents.manage"
  | "qualifications.manage"
  | "qualifications.view"
  | "pricing.manage"
  | "documents.view"
  | "documents.review"
  | "finance.view"
  | "finance.manage"
  | "qb.retry"
  | "reports.view"
  | "audit.view"
  | "settings.manage"
  | "commissions.manage"
  | "commissions.view"
  | "qb.manage"
  | "finance.reconcile"
  | "rplPartners.manage"
  | "rplPartners.view"
  | "scopes.manage"

/* ================= Day-3: Clients, Orders, Workflow, Documents ========== */
/* Statuses use the exact vocabularies from Spec §5–§6. Never merge them. */

export type OrderStatus =
  | "DRAFT"
  | "RECEIVED"
  | "IN_PROGRESS"
  | "DELIVERED"
  | "ON_HOLD"
  | "CANCELLED"
  | "Lead"
  | "Qualified"
  | "Won"
  | "Lost"
  | "New"
  | "Awaiting Payment"
  | "Awaiting Documents"
  | "Documents Under Review"
  | "Ready for Submission"
  | "Submitted to Source Agent"
  | "Submitted to RTO"
  | "RTO Acknowledged"
  | "Under Assessment"
  | "Additional Evidence Required"
  | "Rework Required"
  | "Approved"
  | "Certificate Issued"
  | "Completed"
  | "Refunded"

export const ORDER_STATUS_GROUPS: Array<{
  group: string
  statuses: OrderStatus[]
}> = [
  { group: "Application", statuses: ["DRAFT", "RECEIVED", "IN_PROGRESS", "DELIVERED"] },
  { group: "Exception", statuses: ["ON_HOLD", "CANCELLED"] },
  { group: "Sales", statuses: ["Lead", "Qualified", "Won", "Lost"] },
  {
    group: "Onboarding",
    statuses: ["New", "Awaiting Payment", "Awaiting Documents", "Documents Under Review"],
  },
  {
    group: "Submission",
    statuses: ["Ready for Submission", "Submitted to Source Agent", "Submitted to RTO", "RTO Acknowledged"],
  },
  {
    group: "Assessment",
    statuses: ["Under Assessment", "Additional Evidence Required", "Rework Required"],
  },
  { group: "Completion", statuses: ["Approved", "Certificate Issued", "Completed"] },
]

export type DocumentStatus =
  | "Requested"
  | "Not Received"
  | "Received"
  | "Under Review"
  | "Approved"
  | "Rejected"
  | "Superseded"

export type EvidenceStatus =
  | "Not Started"
  | "In Progress"
  | "Complete"
  | "Additional Evidence Required"

export type RtoSubmissionStatus =
  | "Not Ready"
  | "Ready"
  | "Submitted"
  | "Acknowledged"
  | "Under Assessment"
  | "Additional Evidence Required"
  | "Issued"

export type CertificateStatus =
  | "Not Issued"
  | "Pending"
  | "Issued"
  | "Certificate File Received"
  | "Delivered to Client"

export type CertificateDeliveryStatus = "pending" | "dispatched" | "delivered" | "failed"

export interface CertificateDelivery {
  id: string
  orderId: string
  certificateReference: string | null
  deliveryStatus: CertificateDeliveryStatus
  deliveryDate: string | null
  recipient: string | null
  deliveryMethod: string | null
  trackingNumber: string | null
  confirmationDetails: string | null
  deliveryNotes: string | null
  updatedBy?: string | null
  createdAt: string
  updatedAt: string
}

export type PaymentStatus =
  | "Unpaid"
  | "Part Paid"
  | "Paid"
  | "Overdue"
  | "Refunded"
  | "Written Off"

export type TaskStatus = "Todo" | "In Progress" | "Done" | "Blocked"

/** A single contact method for a client (Spec §4B — multiple allowed). */
export interface ClientContact {
  label: string // e.g. "Mobile", "Work", "Emergency"
  type: "phone" | "email" | "whatsapp"
  value: string
  primary: boolean
}

/** A single address for a client (Spec §4B — multiple allowed). */
export interface ClientAddress {
  label: string // e.g. "Home", "Mailing", "Billing"
  street: string
  city: string
  state: string
  postalCode: string
  country: string
  primary: boolean
}

/**
 * Documented client (Student) status values observed in code and legacy data.
 * `Client.status` deliberately stays `string`: legacy records contain case
 * variants (e.g. "active") and no status-vocabulary decision is part of M1.
 */
export const CLIENT_STATUSES = ["Prospect", "Active", "active"] as const
export type ClientStatus = (typeof CLIENT_STATUSES)[number]

export interface Client {
  id: string
  legalName: string
  preferredName: string
  /** Canonical name fields (M2). Given Name/s + Surname. Legacy records may lack
   *  these; displays fall back to legalName / preferredName. */
  givenNames?: string | null
  surname?: string | null
  /** Primary email — the dedupe key. Richer contact methods live in `contacts`. */
  email: string
  contacts: ClientContact[]
  addresses: ClientAddress[]
  status: string
  sourceAgentId: string | null
  notes: string
  createdAt: string
  /** Additive M1 fields — all optional so legacy documents remain valid. */
  phone?: string
  dob?: string | null
  usiNumber?: string | null
  visaStatus?: string | null
  referredByStudentId?: string | null
  externalReferrerName?: string | null
  updatedAt?: string
  /** 100-Point ID check (Phase 6). RECEIVED blocked when < 100. */
  id_points_verified?: number | null
  /** Canonical API spelling returned by the public client serializer. */
  idPointsVerified?: number | null
  /** M2 applicant profile fields (Section 2). Optional so legacy records stay valid. */
  courseName?: string | null
  enrolmentDate?: string | null
  gender?: "Male" | "Female" | "Other" | null
  nationality?: string | null
  emergencyContact?: { name?: string | null; relationship?: string | null; mobile?: string | null } | null
  citizenResident?: "Yes" | "No" | null
  services?: string[] | null
}

export interface StatusChange {
  timestamp: string
  actorId: string
  field: string
  before: string
  after: string
}

export interface Order {
  id: string
  clientId: string
  qualificationId: string
  salesAgentId: string
  sourceAgentId: string
  rtoId: string
  status: OrderStatus
  evidenceStatus: EvidenceStatus
  rtoSubmissionStatus: RtoSubmissionStatus
  certificateStatus: CertificateStatus
  sellingPrice: number
  supplierCostSnapshot: number
  otherCost: number
  currency: Currency
  /** Optional RTO contact associated with this order. */
  rtoContactId: string | null
  rtoContactName: string | null
  /** Licensing and assessment tracking. */
  licensingAuthority: string | null
  licenceReference: string | null
  licenceExpiry: string | null
  /** Certificate delivery tracking. */
  certificateDeliveryMethod: string | null
  certificateDeliveryDate: string | null
  certificateTrackingNumber: string | null
  /** Selling price category applied at order creation (snapshot). */
  priceCategoryId: string | null
  /** Price list applied at order creation (snapshot). */
  priceListId: string | null
  /** Supplier route applied at order creation (snapshot). */
  supplierRouteId: string | null
  /** Exchange rate from selling currency to reporting currency at order time. */
  exchangeRate: number | null
  /** Converted reporting amount at order time. */
  convertedAmount: number | null
  additionalFees: Array<{
    feeId: string
    description: string | null
    amount: number
    currency: Currency
    isOptional: boolean
  }>
  /** Total of additional fees at order creation. */
  feeTotal: number
  /** Calculated server-side from invoices + payments (Spec §6). */
  paymentStatus: PaymentStatus
  /** Additive M1 (Enrollment) fields — all optional so legacy documents remain valid. */
  /** Server-generated `SC-YYYY-NNNN`; never accepted from a request body. */
  enrollmentCode?: string | null
  /** DB key remains snake_case `channel_type`; this is the API-facing name. */
  channelType?: "IN_HOUSE_B2C" | "EXTERNAL_B2B" | null
  /** User-id space owner fields (NOT agent ids). Never auto-assigned. */
  bdc_id?: string | null
  b2b_agent_id?: string | null
  /** Optional RPL Partner assigned to this order. */
  rplPartnerId: string | null
  createdAt: string
  updatedAt: string
  completedAt: string | null
  history: StatusChange[]
  /** 4-Layer Controlled Pricing Matrix (docs v5.1 §2, v5.0 §2). */
  /** True RTO Base Cost — confidential fee owed to Issuing RTO / Partner. */
  trueRtoCost?: number | null
  /** Snapshot of true RTO cost locked on RECEIVED status. */
  snapTrueRtoCost?: number | null
  /** Approved Internal Floor — internal transfer floor set by Super Admin. */
  approvedInternalCost?: number | null
  /** Snapshot of approved internal cost locked on RECEIVED status. */
  snapApprovedInternalCost?: number | null
  /** B2B Fixed Wholesale Price — tiered wholesale rate billed to External Brokers. */
  b2bWholesalePrice?: number | null
  /** Snapshot of B2B wholesale price locked on RECEIVED status. */
  snapB2bWholesalePrice?: number | null
  /** B2C Retail Price — direct-to-candidate retail price. */
  b2cRetailPrice?: number | null
  /** Snapshot of B2C retail price locked on RECEIVED status. */
  snapB2cRetailPrice?: number | null
  /** Snapshot of sale price locked on RECEIVED status. */
  snapSalePrice?: number | null
  /** Snapshot of additional fees locked on RECEIVED status. */
  snapAdditionalFees?: number | null
  /** Snapshot of discount locked on RECEIVED status. */
  snapDiscount?: number | null
  /** Snapshot of total billed locked on RECEIVED status. */
  snapTotalBilled?: number | null
  /** Commission amount unlocked on DELIVERED status. */
  commissionAmount?: number | null
  /** Status reason note mandatory for ON_HOLD / CANCELLED. */
  statusReasonNote?: string | null
  /** Free-text enrolment notes (editable via PATCH /api/orders/[id]). */
  notes?: string | null
  /** Additive M2 fields — optional so existing applications remain valid. */
  countryOfOrigin?: string | null
  leadSource?: string | null
}

/** RTO processing record for an order (Phase 3). */
export type RtoProcessingStatus =
  | "Not Started"
  | "Submission Prepared"
  | "Submitted to RTO"
  | "Acknowledged"
  | "Under Assessment"
  | "Additional Evidence Required"
  | "Approved"
  | "Issued"
  | "Rejected"

export interface RtoProcessing {
  id: string
  orderId: string
  rtoId: string
  submissionStatus: RtoProcessingStatus
  submissionDate: string | null
  processingStatus: RtoProcessingStatus
  rtoReference: string | null
  processingFees: number | null
  processingCurrency: Currency | null
  notes: string | null
  history: StatusChange[]
  createdAt: string
  updatedAt: string
}

/** Document access log entry (Phase 3 audit). */
export interface DocumentAccessLog {
  id: string
  documentId: string
  actorId: string | null
  action: string
  ip: string | null
  requestId: string | null
  createdAt: string
}

export interface OrderDocument {
  id: string
  clientId: string
  orderId: string
  type: string
  version: number
  fileName: string
  contentType: string
  sizeBytes: number
  status: DocumentStatus
  receivedAt: string | null
  reviewedAt: string | null
  reviewedBy: string | null
  rejectionReason: string | null
}

export interface WorkflowTask {
  id: string
  orderId: string
  stage: string
  title: string
  assigneeId: string | null
  dueDate: string | null
  status: TaskStatus
  priority: "Low" | "Medium" | "High"
  overdue?: boolean
}

/** Per-qualification document checklist template. */
export const DOC_CHECKLISTS: Record<string, string[]> = {
  default: [
    "Identity (passport / licence)",
    "USI transcript",
    "Employment evidence",
    "Reference letter",
    "Photos / skills evidence",
    "RTO enrolment kit",
  ],
}

/* ================= Day-4: Finance, QuickBooks, Audit =================== */

export type InvoiceStatus =
  | "Draft"
  | "Sent"
  | "Part Paid"
  | "Paid"
  | "Overdue"
  | "Void"

/** Provider-independent external invoice sync state. */
export type InvoiceExternalSyncStatus =
  | "Not Synced"
  | "Pending"
  | "Synced"
  | "Failed"

export interface InvoiceExternalError {
  code: string
  message: string
}

export interface InvoiceExternalState {
  status: InvoiceExternalSyncStatus
  /** Registered provider name, when a sync has been attempted. */
  provider: string | null
  /** Identifier returned by the external provider after a successful sync. */
  externalInvoiceId: string | null
  /** Stable key callers can send to the provider to deduplicate retries. */
  idempotencyKey: string | null
  attempts: number
  lastAttemptAt: string | null
  lastSyncedAt: string | null
  lastError: InvoiceExternalError | null
}

export interface Invoice {
  id: string
  orderId: string
  invoiceNumber: string
  total: number
  currency?: Currency
  dueDate: string
  status: InvoiceStatus
  external?: InvoiceExternalState | null
  createdAt: string
  /** Present on the single-invoice GET and in list items (server-mapped). */
  issueDate?: string
  lineItems?: InvoiceLineItem[]
  history?: StatusChange[]
  qbReference?: string | null
  qbSyncStatus?: string
}

export type InstalmentStatus =
  | "Pending"
  | "Due"
  | "Paid"
  | "Part Paid"
  | "Overdue"
  | "Waived"
  | "Cancelled"

export interface Instalment {
  id: string
  dueDate: string
  amount: number
  paidAmount: number
  status: InstalmentStatus
}

export interface PaymentPlan {
  id: string
  orderId: string
  total: number
  instalments: Instalment[]
}

export type PaymentMethod = "Bank Transfer" | "Card" | "Cash" | "Other"

export interface Payment {
  id: string
  orderId: string
  invoiceId: string | null
  amount: number
  currency?: Currency
  date: string
  method: PaymentMethod
  reference: string
  allocatedAmount: number
  status: "Allocated" | "Partially Allocated" | "Unallocated" | "Refunded" | "Void"
  verificationStatus?: "Unverified" | "Verified" | "Failed"
}

export type QBSyncStatus = "Not Synced" | "Pending" | "Synced" | "Failed"

export interface QBSyncRecord {
  entityType: "invoice" | "payment"
  entityId: string
  idempotencyKey: string
  status: QBSyncStatus
  attempts: number
  lastSyncAt: string | null
  syncError: string | null
  qbReference: string | null
}

export interface AuditEvent {
  id: string
  timestamp: string
  actorId: string
  entityType: string
  entityId: string
  action: string
  before: string
  after: string
}

/* ================= Day-5: Pricing & Commission (Spec pricing) ========== */

export type PriceCategoryStatus = "active" | "inactive"

export interface PriceCategory {
  id: string
  code: string
  name: string
  description: string | null
  status: PriceCategoryStatus
  channel: "B2B" | "B2C" | null
  createdAt: string
  updatedAt: string
}

export type PriceListStatus = "active" | "inactive" | "draft"

export interface PriceList {
  id: string
  qualificationId: string
  priceCategoryId: string
  amount: number
  currency: Currency
  channel: "B2B" | "B2C" | null
  effectiveFrom: string
  effectiveTo: string | null
  status: PriceListStatus
  createdAt: string
  updatedAt: string
}

export type FeeApplicability = "qualification" | "priceCategory"

export interface AdditionalFee {
  id: string
  applicability: FeeApplicability
  referenceId: string // qualificationId or priceCategoryId
  amount: number
  currency: Currency
  description: string | null
  effectiveFrom: string
  effectiveTo: string | null
  isOptional: boolean
  status: "active" | "inactive"
  createdAt: string
  updatedAt: string
}

export type CommissionRuleStatus = "active" | "inactive"
export type CommissionRuleApproval = "draft" | "approved" | "rejected"

export interface CommissionTier {
  minDeals: number
  maxDeals: number | null
  commissionPerDeal: number
}

export interface AgentCommissionRule {
  id: string
  agentId: string | null // null means applies to all agents of the responsibility
  responsibility: AgentType | null // null means applies to a specific agent
  effectiveFrom: string
  effectiveTo: string | null
  tiers: CommissionTier[]
  eligibleOrderStatuses: string[] // order statuses that count as eligible (empty = not configured)
  commissionCurrency: Currency
  additionalIncentiveAmount: number | null
  additionalIncentiveCurrency: Currency | null
  status: CommissionRuleStatus
  approvalStatus: CommissionRuleApproval
  approvedBy: string | null
  approvedAt: string | null
  createdAt: string
  updatedAt: string
}

export type CommissionRecordStatus =
  | "draft"
  | "calculated"
  | "approved"
  | "rejected"
  | "paid"

export interface CommissionRecord {
  id: string
  agentId: string
  periodMonth: number // 1-12
  periodYear: number
  eligibleDealCount: number
  eligibleDealIds: string[] // order ids
  tierApplied: CommissionTier | null
  commissionAmount: number
  commissionCurrency: Currency
  exchangeRate: number | null // sale currency -> commission currency
  convertedAmount: number | null
  additionalIncentiveAmount: number
  status: CommissionRecordStatus
  calculatedBy: string | null
  calculatedAt: string | null
  approvedBy: string | null
  approvedAt: string | null
  createdAt: string
  updatedAt: string
}

export type PayoutStatus = "pending" | "paid" | "failed"

export interface CommissionPayout {
  id: string
  commissionRecordId: string
  amount: number
  currency: Currency
  paymentDate: string | null
  paymentReference: string | null
  status: PayoutStatus
  paidBy: string | null
  paidAt: string | null
  createdAt: string
  updatedAt: string
}

/* ================= Saved views & Communications (Spec §7, §13) ========= */

/** A saved operational queue filter (Spec §13). Per-user, per-scope. */
export type SavedViewScope = "orders" | "documents" | "finance" | "clients"

export interface SavedView {
  id: string
  userId: string
  name: string
  scope: SavedViewScope
  filters: Record<string, unknown>
  isDefault: boolean
  createdAt: string
  updatedAt: string
}

export type CommChannel = "email" | "sms" | "whatsapp" | "phone" | "letter"
export type CommDirection = "inbound" | "outbound"
export type CommStatus = "sent" | "delivered" | "read" | "failed" | "bounced"

/** A logged client communication — email / SMS / WhatsApp (Spec §7). */
export interface Communication {
  id: string
  clientId: string
  orderId: string | null
  channel: CommChannel
  direction: CommDirection
  message: string
  status: CommStatus
  sentAt: string | null
  externalReference: string | null
  createdAt: string
  updatedAt: string
}

/* ================= Day-6: Finance & QuickBooks (Spec phase 4) ========== */

export interface InvoiceLineItem {
  id: string
  description: string
  amount: number
  currency: Currency
  quantity: number
  taxAmount: number
  taxRate: number
}

export type QBConnectionStatus = "connected" | "disconnected" | "error" | "expired"

export interface QBConnection {
  id: string
  realmId: string
  connectionStatus: QBConnectionStatus
  accessTokenEncrypted: string // encrypted at rest — never returned to frontend
  refreshTokenEncrypted: string
  tokenExpiresAt: string | null
  scope: string | null
  connectedBy: string | null
  connectedAt: string | null
  updatedAt: string
}

export type QBEntityType = "customer" | "invoice" | "payment"

export type QBSyncDirection = "local_to_qb" | "qb_to_local"

export type QBSyncStatus2 = "Not Synced" | "Pending" | "Synced" | "Failed" | "Conflict"

export interface QBReconciliationRecord {
  id: string
  entityType: QBEntityType
  entityId: string
  qbReference: string | null
  localId: string | null
  direction: QBSyncDirection
  status: QBSyncStatus2
  attempts: number
  lastSyncAt: string | null
  syncError: string | null
  idempotencyKey: string
  createdAt: string
  updatedAt: string
}

export interface CurrencyRate {
  id: string
  fromCurrency: Currency
  toCurrency: Currency
  rate: number
  source: string
  effectiveAt: string
  createdAt: string
}

export type ReconciliationStatus = "open" | "resolved" | "ignored"

export interface ReconciliationItem {
  id: string
  entityType: QBEntityType
  entityId: string
  qbReference: string | null
  issue: "amount_mismatch" | "currency_mismatch" | "status_mismatch" | "missing_locally" | "missing_in_qb" | "duplicate_qb_reference"
  localValue: unknown
  qbValue: unknown
  status: ReconciliationStatus
  resolvedBy: string | null
  resolvedAt: string | null
  resolutionNote: string | null
  createdAt: string
}

/* Extend Invoice with multi-currency and QB sync fields (additive — existing
 * docs written without these fields treat them as null/legacy). */
interface InvoiceExtended extends Invoice {
  currency: Currency
  issueDate: string
  lineItems: InvoiceLineItem[]
  history: StatusChange[]
  qbReference: string | null
  qbSyncStatus: QBSyncStatus2
}

/* Extend Payment with multi-currency and verification fields (additive). */
interface PaymentExtended extends Payment {
  currency: Currency
  exchangeRate: number | null
  exchangeRateSource: string | null
  exchangeRateAt: string | null
  verificationStatus: "Unverified" | "Verified" | "Failed"
  qbReference: string | null
  qbSyncStatus: QBSyncStatus2
}

/* Extend PaymentPlan / Instalment with currency (additive). */
interface PaymentPlanExtended extends PaymentPlan {
  currency: Currency
}
interface InstalmentExtended extends Instalment {
  currency: Currency
}

/* ================= Day-7: Excel Migration & Reports (Spec phase 5) ========== */

export type ImportScope = "clients" | "orders" | "rtos" | "agents" | "qualifications"

export type ImportStatus = "pending" | "processing" | "completed" | "failed" | "rolledback"

export type ImportRowStatus = "success" | "failed" | "skipped"

export interface ImportColumnMapping {
  sourceColumn: string // Excel column header as it appears in the file
  targetField: string // Target database field name
  required: boolean
  dataType: "string" | "number" | "date" | "boolean" | "email"
  validation?: string // Optional validation rule description
}

export interface ExcelImportTemplate {
  id: string
  name: string
  scope: ImportScope
  columnMappings: ImportColumnMapping[]
  createdBy: string | null
  createdAt: string
  updatedAt: string
  status: "active" | "inactive"
}

export interface ExcelImport {
  id: string
  templateId: string | null
  filename: string
  status: ImportStatus
  rowCounts: { total: number; success: number; failed: number; skipped: number }
  startedBy: string | null
  startedAt: string
  completedAt: string | null
  errorSummary: string | null
}

export interface ExcelImportRow {
  id: string
  importId: string
  rowNumber: number
  sourceData: Record<string, unknown>
  status: ImportRowStatus
  errorMessage: string | null
  targetRecordId: string | null
}

export type ReportType =
  | "clients"
  | "orders"
  | "outstanding"
  | "supplier-costs"
  | "agent-commission"
  | "monthly-summary"
  | "finance"
  | "revenue"
  | "margin"
  | "ageing"

export type ExportFormat = "xlsx" | "pdf"

export interface ReportFilter {
  from?: string
  to?: string
  clientId?: string
  qualificationId?: string
  rtoId?: string
  agentId?: string
  status?: string
  currency?: Currency
}
