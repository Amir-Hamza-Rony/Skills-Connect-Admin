import { apiFetch, uploadFile } from "@/lib/api"
import { recoverAgentName, safeString, unobject } from "@/lib/format"
import type {
  Agent,
  EnrolmentKit,
  Order,
  Permission,
  PriceCategory,
  PriceList,
  AdditionalFee,
  Qualification,
  Role,
  RoleName,
  Rto,
  RtoPartner,
  RtoQualificationScope,
  SupplierRoute,
  User,
  UserRef,
  AgentCommissionRule,
  CommissionRecord,
  CommissionPayout,
  CertificateDelivery,
} from "@/lib/types"

/**
 * Data-access layer.
 *
 * CUTOVER STATE: everything is on the real API.
 *
 * Users and roles moved in B2; agents, qualifications, RTOs and supplier routes
 * moved in B3. Before that the masters served synthetic in-memory data while
 * the orders snapshotting their wholesale cost were already real — so the
 * pricing matrix on screen was not the matrix an order was priced from. Both
 * looked correct, which is what made it dangerous.
 *
 * Every function keeps its original async signature, so pages never change —
 * only the body behind it does.
 */

/* ---------- Roles & users ---------- */

interface ApiRole {
  _id: string
  name: RoleName
  description: string
  permissions: Permission[]
}

/**
 * The server is the single source of truth for the RBAC matrix
 * (`server/src/services/permissions.ts`). The local copy in
 * `lib/permissions.ts` survives only to filter nav links — it grants nothing.
 */
export async function listRoles(): Promise<Role[]> {
  const data = await apiFetch<{ roles: ApiRole[] }>("/roles")
  return data.roles.map((r) => ({
    id: r._id,
    name: r.name,
    permissions: r.permissions,
  }))
}

/** Admin listing. Server-enforced: needs `users.manage`. */
export async function listUsers(): Promise<User[]> {
  const data = await apiFetch<{ users: User[] }>("/users")
  return data.users
}

/**
 * Name-only staff list for rendering an actor id.
 *
 * Replaces the old `listUsers()` calls on the task board, document queues,
 * audit viewer, client profile and order timeline. Those screens are visible to
 * roles that are correctly refused `GET /users`, so they must not call it — a
 * 403 there would blank the page for most of the business.
 */
export async function listUserDirectory(): Promise<UserRef[]> {
  const data = await apiFetch<{ users: UserRef[] }>("/users/directory")
  return data.users
}

export async function updateUser(
  id: string,
  patch: Partial<Pick<User, "name" | "phone" | "roleNames" | "active" | "role" | "agency_name" | "b2b_tier" | "default_commission_pct">>,
): Promise<User> {
  const data = await apiFetch<{ user: User }>(`/users/${id}`, { method: "PATCH", body: patch })
  return data.user
}

/** Create a new staff account (needs `users.manage`). */
export async function createUser(input: {
  email: string
  name: string
  phone?: string
  password: string
  role: RoleName
  roleNames: RoleName[]
  agency_name?: string
  b2b_tier?: "SILVER" | "GOLD" | "PLATINUM"
  default_commission_pct?: number
  active?: boolean
}): Promise<User> {
  const data = await apiFetch<{ user: User }>("/users", {
    method: "POST",
    body: input,
  })
  return data.user
}

export async function deleteUser(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/users/${id}`, { method: "DELETE" })
}

/* ---------- Master list helper (walks every server page) ---------- */

interface PagedMaster<T> {
  items: T[]
  total?: number
  page?: number
  pageSize?: number
  pages?: number
}

/**
 * Master list endpoints default to 50 rows per page. Walk all pages so
 * selectors (New Application, filters, pricing) never silently truncate.
 */
async function fetchAllMasterPages<T>(path: string): Promise<T[]> {
  const out: T[] = []
  const seen = new Set<string>()
  for (let page = 1; page <= 100; page++) {
    const sep = path.includes("?") ? "&" : "?"
    const data = await apiFetch<PagedMaster<T>>(`${path}${sep}page=${page}&pageSize=200`)
    const items = Array.isArray(data.items) ? data.items : []
    for (const item of items) {
      const key = String((item as { id?: unknown }).id ?? JSON.stringify(item))
      if (seen.has(key)) continue
      seen.add(key)
      out.push(item)
    }
    const pages = data.pages ?? 1
    if (page >= pages || items.length === 0) break
  }
  return out
}

/* ---------- Qualifications ---------- */

export async function listQualifications(): Promise<Qualification[]> {
  return fetchAllMasterPages<Qualification>("/masters/qualifications")
}

export async function createQualification(
  q: Omit<Qualification, "id">,
): Promise<Qualification> {
  const data = await apiFetch<{ qualification?: Qualification } & Partial<Qualification>>(
    "/masters/qualifications",
    {
      method: "POST",
      body: q,
    },
  )
  return (data.qualification ?? data) as Qualification
}

export async function updateQualification(
  id: string,
  patch: Partial<
    Pick<
      Qualification,
      | "code"
      | "title"
      | "trainingPackage"
      | "industry"
      | "status"
      | "licensingRefs"
      | "isBundle"
      | "bundledCourseCodes"
      | "deliveryModes"
      | "trainingPackageTags"
      | "notes"
      | "complaint"
      | "compliance"
      | "entryRequirement"
      | "priceEntries"
    >
  >,
): Promise<Qualification> {
  const data = await apiFetch<{ item: Qualification }>(`/masters/qualifications/${id}`, {
    method: "PATCH",
    body: patch,
  })
  return data.item
}

export async function deleteQualification(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/masters/qualifications/${id}`, { method: "DELETE" })
}

/* ---------- RTOs ---------- */

export async function listRtos(): Promise<Rto[]> {
  return fetchAllMasterPages<Rto>("/masters/rtos")
}

export async function createRto(r: Omit<Rto, "id">): Promise<Rto> {
  const data = await apiFetch<{ rto?: Rto } & Partial<Rto>>("/masters/rtos", { method: "POST", body: r })
  return (data.rto ?? data) as Rto
}

export async function updateRto(
  id: string,
  patch: Partial<Pick<Rto, "legalName" | "tradingName" | "rtoCode" | "cricosCode" | "contacts" | "status" | "complianceRisk" | "enrolmentLink" | "complianceNote" | "website" | "accreditationNumber" | "accreditationBody" | "accreditationExpiry" | "lastAuditDate" | "accreditationStatus" | "supportingDocumentIds" | "accreditationNotes">>,
): Promise<Rto> {
  const data = await apiFetch<{ item: Rto }>(`/masters/rtos/${id}`, {
    method: "PATCH",
    body: patch,
  })
  return data.item
}

/* ---------- Agents ---------- */

export async function listAgents(): Promise<Agent[]> {
  return fetchAllMasterPages<Agent>("/masters/agents")
}

export async function createAgent(a: Omit<Agent, "id">): Promise<Agent> {
  const data = await apiFetch<{ agent?: Agent } & Partial<Agent>>("/masters/agents", { method: "POST", body: a })
  return (data.agent ?? data) as Agent
}

export async function updateAgent(
  id: string,
  patch: Partial<
    Pick<Agent, "name" | "type" | "contact" | "commissionRule" | "active" | "b2b_tier">
  >,
): Promise<Agent> {
  const data = await apiFetch<{ item: Agent }>(`/masters/agents/${id}`, {
    method: "PATCH",
    body: patch,
  })
  return data.item
}

export async function deleteAgent(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/masters/agents/${id}`, { method: "DELETE" })
}

/* ---------- Qualification–RTO mappings ---------- */

export interface MappingItem {
  id: string
  qualificationId: string
  rtoId: string
  status: "active" | "inactive"
  effectiveFrom: string
  effectiveTo: string | null
  createdAt: string
  updatedAt: string
}

export async function listMappings({
  qualificationId,
  rtoId,
  status,
}: {
  qualificationId?: string
  rtoId?: string
  status?: string
} = {}): Promise<MappingItem[]> {
  const params = new URLSearchParams()
  if (qualificationId) params.set("qualificationId", qualificationId)
  if (rtoId) params.set("rtoId", rtoId)
  if (status) params.set("status", status)
  return fetchAllMasterPages<MappingItem>(
    `/masters/qualification-rto-mappings${params.toString() ? `?${params.toString()}` : ""}`,
  )
}

export async function createMapping(m: {
  qualificationId: string
  rtoId: string
  status?: "active" | "inactive"
  effectiveFrom?: string
  effectiveTo?: string
}): Promise<MappingItem> {
  const data = await apiFetch<{ mapping: MappingItem }>("/masters/qualification-rto-mappings", {
    method: "POST",
    body: m,
  })
  return data.mapping
}

export async function updateMapping(
  id: string,
  patch: Partial<Pick<MappingItem, "status" | "effectiveFrom" | "effectiveTo">>,
): Promise<MappingItem> {
  const data = await apiFetch<{ mapping: MappingItem }>(`/masters/qualification-rto-mappings/${id}`, {
    method: "PATCH",
    body: patch,
  })
  return data.mapping
}

export async function deleteMapping(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/masters/qualification-rto-mappings/${id}`, {
    method: "DELETE",
  })
}

/* ---------- Qualification → RTO scopes (Phase 4) ---------- */

export interface ScopeItem extends RtoQualificationScope {}

export async function listScopes({
  qualificationId,
  issuingRtoId,
  deliveryMode,
  status,
}: {
  qualificationId?: string
  issuingRtoId?: string
  deliveryMode?: string
  status?: string
} = {}): Promise<RtoQualificationScope[]> {
  const params = new URLSearchParams()
  if (qualificationId) params.set("qualificationId", qualificationId)
  if (issuingRtoId) params.set("issuingRtoId", issuingRtoId)
  if (deliveryMode) params.set("deliveryMode", deliveryMode)
  if (status) params.set("status", status)
  const data = await apiFetch<{ items: RtoQualificationScope[]; total: number }>(
    `/scopes?${params.toString()}`,
  )
  return data.items
}

export async function listScopesForQualification(
  qualificationId: string,
): Promise<RtoQualificationScope[]> {
  const data = await apiFetch<{ items: RtoQualificationScope[] }>(
    `/qualifications/${qualificationId}/scopes`,
  )
  return data.items
}

export async function createScope(
  s: Omit<RtoQualificationScope, "id" | "createdAt" | "updatedAt">,
): Promise<RtoQualificationScope> {
  const data = await apiFetch<{ scope?: RtoQualificationScope } & Partial<RtoQualificationScope>>("/scopes", {
    method: "POST",
    body: s,
  })
  return (data.scope ?? data) as RtoQualificationScope
}

export async function updateScope(
  id: string,
  patch: Partial<
    Pick<
      RtoQualificationScope,
      | "intermediaryPartnerId"
      | "issuingRtoId"
      | "deliveryMode"
      | "trueRtoCost"
      | "approvedInternalCost"
      | "currency"
      | "effectiveFrom"
      | "effectiveTo"
      | "status"
    >
  >,
): Promise<RtoQualificationScope> {
  const data = await apiFetch<{ scope: RtoQualificationScope }>(
    `/scopes/${id}`,
    { method: "PATCH", body: patch },
  )
  return data.scope
}

export async function deleteScope(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/scopes/${id}`, { method: "DELETE" })
}

/* ---------- Enrolment kits (Phase 4) ---------- */

export interface EnrolmentKitItem extends EnrolmentKit {}

export async function listEnrolmentKits({
  qualificationId,
  issuingRtoId,
  active,
}: {
  qualificationId?: string
  issuingRtoId?: string
  active?: boolean
} = {}): Promise<EnrolmentKit[]> {
  const params = new URLSearchParams()
  if (qualificationId) params.set("qualificationId", qualificationId)
  if (issuingRtoId) params.set("issuingRtoId", issuingRtoId)
  if (active !== undefined) params.set("active", String(active))
  const data = await apiFetch<{ items: EnrolmentKit[]; total: number }>(
    `/enrolment-kits?${params.toString()}`,
  )
  return data.items
}

export async function createEnrolmentKit(
  k: Omit<EnrolmentKit, "id" | "createdAt" | "updatedAt">,
): Promise<EnrolmentKit> {
  const data = await apiFetch<{ kit?: EnrolmentKit } & Partial<EnrolmentKit>>("/enrolment-kits", {
    method: "POST",
    body: k,
  })
  return (data.kit ?? data) as EnrolmentKit
}

export async function updateEnrolmentKit(
  id: string,
  patch: Partial<
    Pick<
      EnrolmentKit,
      | "qualificationId"
      | "issuingRtoId"
      | "fileName"
      | "fileUrl"
      | "contentType"
      | "sizeBytes"
      | "active"
    >
  >,
): Promise<EnrolmentKit> {
  const data = await apiFetch<{ kit: EnrolmentKit }>(
    `/enrolment-kits/${id}`,
    { method: "PATCH", body: patch },
  )
  return data.kit
}

export async function deleteEnrolmentKit(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/enrolment-kits/${id}`, {
    method: "DELETE",
  })
}

/* ---------- Supplier routes / pricing ---------- */

export async function listRoutes(): Promise<SupplierRoute[]> {
  return fetchAllMasterPages<SupplierRoute>("/masters/supplier-routes")
}

/**
 * A cost change is recorded by expiring the old route and creating a new one.
 * Orders already created keep their own snapshot either way.
 */
export async function createRoute(r: Omit<SupplierRoute, "id">): Promise<SupplierRoute> {
  const data = await apiFetch<{ route?: SupplierRoute } & Partial<SupplierRoute>>("/masters/supplier-routes", {
    method: "POST",
    body: r,
  })
  return (data.route ?? data) as SupplierRoute
}

/** History is preserved: expiring sets status + effectiveTo on the server, never deletes. */
export async function expireRoute(id: string): Promise<SupplierRoute> {
  const data = await apiFetch<{ route: SupplierRoute }>(`/masters/supplier-routes/${id}/expire`, {
    method: "POST",
    body: {},
  })
  return data.route
}

export async function updateRoute(
  id: string,
  patch: Partial<
    Pick<
      SupplierRoute,
      | "qualificationId"
      | "sourceAgentId"
      | "rtoId"
      | "wholesaleCost"
      | "currency"
      | "effectiveFrom"
      | "effectiveTo"
      | "status"
    >
  >,
): Promise<SupplierRoute> {
  const data = await apiFetch<{ item?: SupplierRoute } & Partial<SupplierRoute>>(
    `/masters/supplier-routes/${id}`,
    { method: "PATCH", body: patch },
  )
  return (data.item ?? data) as SupplierRoute
}

export async function deleteRoute(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/masters/supplier-routes/${id}`, { method: "DELETE" })
}

/* ---------- Display helpers ---------- */

export function qualificationLabel(q: Qualification | null | undefined): string {
  if (!q) return "—"
  const code = safeString(q.code)
  const title = safeString(q.title)
  if (code === "—" && title === "—") return "—"
  return code !== "—" ? (title !== "—" ? `${code} — ${title}` : code) : title
}

export function agentLabel(a: Agent | null | undefined): string {
  if (!a) return "—"
  const name = recoverAgentName(a.name, "—")
  if (name !== "—") return name
  // Fall back to the contact (email / phone) so entries remain distinguishable.
  // Never invents a name or a classification; the id suffix is the record's own id.
  const contact = unobject(a.contact, "—")
  if (contact !== "—") return contact
  return `Unnamed agent ${String(a.id).slice(-4)}`
}

export function rtoLabel(r: Rto | null | undefined): string {
  if (!r) return "—"
  const tradingName = safeString(r.tradingName)
  const legalName = safeString(r.legalName)
  const rtoCode = safeString(r.rtoCode)
  const name = tradingName !== "—" ? tradingName : legalName !== "—" ? legalName : "—"
  return rtoCode !== "—" ? `${name} (${rtoCode})` : name
}

export function orderLabel(o: Order): string {
  const id = String(o?.id ?? "")
  return id ? `Enrolment ${id.slice(-8)}` : "Enrolment —"
}

export function priceListLabel(p: PriceList | null | undefined): string {
  if (!p) return "—"
  const amount = Number.isFinite(Number(p.amount)) ? Number(p.amount) : 0
  const currency = safeString(p.currency, "AUD")
  return `${amount} ${currency}`
}

export function roleDisplayName(role: string | null | undefined): string {
  if (!role) return "—"
  const labels: Record<string, string> = {
    SUPER_ADMIN: "Super Admin",
    ADMIN: "Super Admin",
    OPS_ADMIN: "Operations Admin",
    ACCOUNTS: "Accounts",
    SALES_BDC: "Sales BDC",
    BDC: "Sales BDC",
    B2B_AGENT: "B2B Agent",
    EXTERNAL_BROKER: "External Broker",
    EMPLOYEE: "Employee",
    CANDIDATE: "Candidate",
  }
  return labels[role] ?? role
}

/* ---------- Price categories ---------- */

export interface PriceCategoryItem extends PriceCategory {}

export async function listPriceCategories({
  status,
}: { status?: string } = {}): Promise<PriceCategory[]> {
  const params = new URLSearchParams()
  if (status) params.set("status", status)
  const data = await apiFetch<{ items: PriceCategory[]; total: number }>(
    `/masters/price-categories?${params.toString()}`,
  )
  return data.items
}

export async function createPriceCategory(
  c: Omit<PriceCategory, "id" | "createdAt" | "updatedAt">,
): Promise<PriceCategory> {
  const data = await apiFetch<{ priceCategory: PriceCategory }>(
    "/masters/price-categories",
    { method: "POST", body: c },
  )
  return data.priceCategory
}

export async function updatePriceCategory(
  id: string,
  patch: Partial<Pick<PriceCategory, "code" | "name" | "description" | "status" | "channel">>,
): Promise<PriceCategory> {
  const data = await apiFetch<{ priceCategory: PriceCategory }>(
    `/masters/price-categories/${id}`,
    { method: "PATCH", body: patch },
  )
  return data.priceCategory
}

export async function deletePriceCategory(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/masters/price-categories/${id}`, {
    method: "DELETE",
  })
}

/* ---------- Price lists ---------- */

export interface PriceListItem extends PriceList {}

export async function listPriceLists({
  qualificationId,
  priceCategoryId,
  status,
  all = false,
}: {
  qualificationId?: string
  priceCategoryId?: string
  status?: string
  all?: boolean
} = {}): Promise<PriceList[]> {
  const params = new URLSearchParams()
  if (qualificationId) params.set("qualificationId", qualificationId)
  if (priceCategoryId) params.set("priceCategoryId", priceCategoryId)
  if (status) params.set("status", status)
  const data = await apiFetch<{ items: PriceList[]; total: number }>(
    `/masters/price-lists?${params.toString()}`,
  )
  // `all: true` fetches every page (the endpoint caps a single page at 200),
  // so callers filtering by channel see the full set instead of a first-page
  // subset that can look like "0" while data is loading.
  if (!all || !data || data.items.length >= data.total) {
    return data ? data.items : []
  }
  const items = [...data.items]
  const pageSize = data.items.length || 50
  for (let page = 2; items.length < data.total; page++) {
    const next = await apiFetch<{ items: PriceList[]; total: number }>(
      `/masters/price-lists?${params.toString()}&page=${page}&pageSize=${pageSize}`,
    )
    if (!next.items || next.items.length === 0) break
    items.push(...next.items)
  }
  return items
}

export async function createPriceList(
  pl: Omit<PriceList, "id" | "createdAt" | "updatedAt" | "channel"> & {
    channel?: "B2B" | "B2C" | null
  },
): Promise<PriceList> {
  const data = await apiFetch<{ priceList: PriceList }>(
    "/masters/price-lists",
    { method: "POST", body: pl },
  )
  return data.priceList
}

export async function updatePriceList(
  id: string,
  patch: Partial<
    Pick<
      PriceList,
      "amount" | "currency" | "effectiveFrom" | "effectiveTo" | "status"
    >
  >,
): Promise<PriceList> {
  const data = await apiFetch<{ priceList: PriceList }>(
    `/masters/price-lists/${id}`,
    { method: "PATCH", body: patch },
  )
  return data.priceList
}

export async function deletePriceList(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/masters/price-lists/${id}`, {
    method: "DELETE",
  })
}

/* ---------- Additional fees ---------- */

export interface AdditionalFeeItem extends AdditionalFee {}

export async function listAdditionalFees({
  applicability,
  referenceId,
  status,
}: {
  applicability?: string
  referenceId?: string
  status?: string
} = {}): Promise<AdditionalFee[]> {
  const params = new URLSearchParams()
  if (applicability) params.set("applicability", applicability)
  if (referenceId) params.set("referenceId", referenceId)
  if (status) params.set("status", status)
  const data = await apiFetch<{ items: AdditionalFee[]; total: number }>(
    `/masters/additional-fees?${params.toString()}`,
  )
  return data.items
}

export async function createAdditionalFee(
  f: Omit<AdditionalFee, "id" | "createdAt" | "updatedAt">,
): Promise<AdditionalFee> {
  const data = await apiFetch<{ additionalFee: AdditionalFee }>(
    "/masters/additional-fees",
    { method: "POST", body: f },
  )
  return data.additionalFee
}

export async function updateAdditionalFee(
  id: string,
  patch: Partial<
    Pick<
      AdditionalFee,
      | "applicability"
      | "referenceId"
      | "amount"
      | "currency"
      | "description"
      | "effectiveFrom"
      | "effectiveTo"
      | "isOptional"
      | "status"
    >
  >,
): Promise<AdditionalFee> {
  return apiFetch<AdditionalFee>(`/masters/additional-fees/${id}`, {
    method: "PATCH",
    body: patch,
  })
}

export async function deleteAdditionalFee(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/masters/additional-fees/${id}`, { method: "DELETE" })
}

/* ---------- Commission rules ---------- */

export interface CommissionRuleItem extends AgentCommissionRule {}

export async function listCommissionRules({
  agentId,
  responsibility,
  status,
  approvalStatus,
}: {
  agentId?: string
  responsibility?: string
  status?: string
  approvalStatus?: string
} = {}): Promise<AgentCommissionRule[]> {
  const params = new URLSearchParams()
  if (agentId) params.set("agentId", agentId)
  if (responsibility) params.set("responsibility", responsibility)
  if (status) params.set("status", status)
  if (approvalStatus) params.set("approvalStatus", approvalStatus)
  const data = await apiFetch<{ items: AgentCommissionRule[]; total: number }>(
    `/masters/commission-rules?${params.toString()}`,
  )
  return data.items
}

export async function createCommissionRule(
  r: Omit<AgentCommissionRule, "id" | "createdAt" | "updatedAt">,
): Promise<AgentCommissionRule> {
  const data = await apiFetch<{ commissionRule: AgentCommissionRule }>(
    "/masters/commission-rules",
    { method: "POST", body: r },
  )
  return data.commissionRule
}

export async function updateCommissionRule(
  id: string,
  patch: Partial<
    Pick<
      AgentCommissionRule,
      | "agentId"
      | "responsibility"
      | "tiers"
      | "commissionCurrency"
      | "effectiveFrom"
      | "effectiveTo"
      | "status"
      | "approvalStatus"
      | "eligibleOrderStatuses"
      | "additionalIncentiveAmount"
      | "additionalIncentiveCurrency"
    >
  >,
): Promise<AgentCommissionRule> {
  const data = await apiFetch<{ commissionRule: AgentCommissionRule }>(
    `/masters/commission-rules/${id}`,
    { method: "PATCH", body: patch },
  )
  return data.commissionRule
}

export async function deleteCommissionRule(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/masters/commission-rules/${id}`, {
    method: "DELETE",
  })
}

/* ---------- Commission records ---------- */

export interface CommissionRecordItem extends CommissionRecord {}

export async function listCommissionRecords({
  agentId,
  periodMonth,
  periodYear,
  status,
}: {
  agentId?: string
  periodMonth?: number
  periodYear?: number
  status?: string
} = {}): Promise<CommissionRecord[]> {
  const params = new URLSearchParams()
  if (agentId) params.set("agentId", agentId)
  if (periodMonth !== undefined) params.set("periodMonth", String(periodMonth))
  if (periodYear !== undefined) params.set("periodYear", String(periodYear))
  if (status) params.set("status", status)
  const data = await apiFetch<{ items: CommissionRecord[]; total: number }>(
    `/commission-records?${params.toString()}`,
  )
  return data.items
}

export async function calculateCommission({
  agentId,
  periodMonth,
  periodYear,
}: {
  agentId: string
  periodMonth: number
  periodYear: number
}): Promise<CommissionRecord> {
  const data = await apiFetch<{ commissionRecord: CommissionRecord }>(
    "/commission-records",
    {
      method: "POST",
      body: { action: "calculate", agentId, periodMonth, periodYear },
    },
  )
  return data.commissionRecord
}

export async function approveCommissionRecord(
  id: string,
): Promise<CommissionRecord> {
  const data = await apiFetch<{ commissionRecord: CommissionRecord }>(
    `/commission-records/${id}/approve`,
    { method: "POST" },
  )
  return data.commissionRecord
}

export async function rejectCommissionRecord(
  id: string,
  rejectionReason: string,
): Promise<CommissionRecord> {
  const data = await apiFetch<{ commissionRecord: CommissionRecord }>(
    `/commission-records/${id}/reject`,
    { method: "POST", body: { rejectionReason } },
  )
  return data.commissionRecord
}

/* ---------- Commission payouts ---------- */

export interface CommissionPayoutItem extends CommissionPayout {}

export async function listCommissionPayouts({
  commissionRecordId,
  status,
}: {
  commissionRecordId?: string
  status?: string
} = {}): Promise<CommissionPayout[]> {
  const params = new URLSearchParams()
  if (commissionRecordId) params.set("commissionRecordId", commissionRecordId)
  if (status) params.set("status", status)
  const data = await apiFetch<{ items: CommissionPayout[]; total: number }>(
    `/commission-payouts?${params.toString()}`,
  )
  return data.items
}

export async function createCommissionPayout({
  commissionRecordId,
  amount,
  currency,
  paymentDate,
  paymentReference,
}: {
  commissionRecordId: string
  amount: number
  currency: string
  paymentDate?: string
  paymentReference?: string
}): Promise<CommissionPayout> {
  const data = await apiFetch<{ ok: boolean }>("/commission-payouts", {
    method: "POST",
    body: { commissionRecordId, amount, currency, paymentDate, paymentReference },
  })
  return {
    id: "",
    commissionRecordId,
    amount,
    currency,
    paymentDate: paymentDate ?? null,
    paymentReference: paymentReference ?? null,
    status: "paid",
    paidBy: null,
    paidAt: null,
    createdAt: "",
    updatedAt: "",
  } as CommissionPayout
}

/* ---------- RTO Partners ---------- */

export interface RtoPartnerItem extends RtoPartner {}

export async function listRtoPartners({
  status,
  search,
}: { status?: string; search?: string } = {}): Promise<RtoPartner[]> {
  const params = new URLSearchParams()
  if (status) params.set("status", status)
  if (search) params.set("search", search)
  const data = await apiFetch<{ items: RtoPartner[]; total: number }>(
    `/rpl-partners?${params.toString()}`,
  )
  return data.items
}

export async function createRtoPartner(
  p: Omit<RtoPartner, "id" | "createdAt" | "updatedAt">,
): Promise<RtoPartner> {
  const data = await apiFetch<{ rplPartner: RtoPartner }>(
    "/rpl-partners",
    { method: "POST", body: p },
  )
  return data.rplPartner
}

export async function updateRtoPartner(
  id: string,
  patch: Partial<
    Pick<
      RtoPartner,
      | "companyName"
      | "tradingName"
      | "abn"
      | "contactPerson"
      | "mobileNumber"
      | "whatsAppNumber"
      | "emailAddress"
      | "website"
      | "note"
      | "qualificationIds"
      | "status"
      | "partnerCode"
      | "legalName"
      | "address"
      | "phone"
    >
  >,
): Promise<RtoPartner> {
  const data = await apiFetch<{ rplPartner: RtoPartner }>(
    `/rpl-partners/${id}`,
    { method: "PATCH", body: patch },
  )
  return data.rplPartner
}

export async function deleteRto(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/masters/rtos/${id}`, { method: "DELETE" })
}

export async function deleteRtoPartner(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/rpl-partners/${id}`, {
    method: "DELETE",
  })
}

export function rtoPartnerLabel(p: RtoPartner): string {
  return `${p.companyName} (${p.tradingName ?? p.partnerCode ?? "—"})`
}

// Backward-compatible aliases for the pre-rename names.
export type RplPartnerItem = RtoPartnerItem
export const listRplPartners = listRtoPartners
export const createRplPartner = createRtoPartner
export const updateRplPartner = updateRtoPartner
export const deleteRplPartner = deleteRtoPartner
export const rplPartnerLabel = rtoPartnerLabel

/* ---------- Certificate Deliveries ---------- */

export interface CertificateDeliveryItem extends CertificateDelivery {}

export async function listCertificateDeliveries({
  orderId,
  status,
}: { orderId?: string; status?: string } = {}): Promise<CertificateDelivery[]> {
  const params = new URLSearchParams()
  if (orderId) params.set("orderId", orderId)
  if (status) params.set("status", status)
  const data = await apiFetch<{ items: CertificateDelivery[]; total: number }>(
    `/certificate-deliveries?${params.toString()}`,
  )
  return data.items
}

export async function createCertificateDelivery(
  d: Omit<CertificateDelivery, "id" | "createdAt" | "updatedAt">,
): Promise<CertificateDelivery> {
  const data = await apiFetch<{ certificateDelivery: CertificateDelivery }>(
    "/certificate-deliveries",
    { method: "POST", body: d },
  )
  return data.certificateDelivery
}

export async function updateCertificateDelivery(
  id: string,
  patch: Partial<Pick<CertificateDelivery, "deliveryStatus" | "deliveryDate" | "recipient" | "deliveryMethod" | "trackingNumber" | "confirmationDetails" | "deliveryNotes" | "certificateReference">>,
): Promise<CertificateDelivery> {
  const data = await apiFetch<{ certificateDelivery: CertificateDelivery }>(
    `/certificate-deliveries/${id}`,
    { method: "PATCH", body: patch },
  )
  return data.certificateDelivery
}

export async function deleteCertificateDelivery(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(
    `/certificate-deliveries/${id}`,
    { method: "DELETE" },
  )
}

/* ---------- Price Matrix Import ---------- */

export interface PriceMatrixPreviewRow {
  rowNum: number
  qualificationCode: string | null
  qualificationTitle: string | null
  qualificationId: string | null
  rtoName: string | null
  rtoCode: string | null
  rtoId: string | null
  wholesaleCost: number | null
  currency: string
  status: "Ready" | "Pending Review" | "Conflict" | "Invalid" | "Imported"
  errors: string[]
}

export interface PriceMatrixPreview {
  filename: string
  sheet: string
  headers: string[]
  rtoPricePairs: Array<{ rtoCol: number; priceCol: number; rtoHeader: string }>
  totalRows: number
  readyCount: number
  pendingCount: number
  rows: PriceMatrixPreviewRow[]
}

export interface PriceMatrixAgent {
  id: string
  name: string
  contact: string
}

export interface PriceMatrixPreviewResult {
  preview: PriceMatrixPreview
  agents: PriceMatrixAgent[]
}

export interface PriceMatrixImportRow {
  qualificationId: string
  rtoId: string
  sourceAgentId: string
  wholesaleCost: number
  currency: "AUD"
  effectiveFrom: string
  effectiveTo: string | null
}

export interface PriceMatrixImportResult {
  totalRows: number
  importedCount: number
  pendingCount: number
  errorCount: number
  imported: Array<{
    rowIndex: number
    id: string
    qualificationId: string
    rtoId: string
    sourceAgentId: string
    wholesaleCost: number
  }>
  pending: Array<{
    rowIndex: number
    reason: string
    row: PriceMatrixImportRow
  }>
  errors: Array<{
    rowIndex: number
    code: string
    message: string
  }>
}

/** Upload and parse the Price Matrix sheet for preview. Returns unresolved rows flagged as "Pending Review". */
export async function previewPriceMatrix(file: File): Promise<PriceMatrixPreviewResult> {
  const formData = new FormData()
  formData.append("file", file)
  const data = await uploadFile<PriceMatrixPreviewResult>("/excel/price-matrix/preview", formData)
  return data
}

/** Import verified Price Matrix rows as supplier routes. Unresolved rows are reported as pending and not imported. */
export async function importPriceMatrix(rows: PriceMatrixImportRow[]): Promise<PriceMatrixImportResult> {
  const data = await apiFetch<{ result: PriceMatrixImportResult }>("/excel/price-matrix/import", {
    method: "POST",
    body: { rows },
  })
  return data.result
}