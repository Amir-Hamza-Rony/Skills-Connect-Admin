import { api, uploadFile, downloadFile, ApiError } from "@/lib/api"
import { safeString, safeStringChain } from "@/lib/format"
import {
  DOC_CHECKLISTS,
  type Client,
  type EvidenceStatus,
  type Order,
  type OrderDocument,
  type OrderStatus,
  type RtoProcessing,
  type RtoSubmissionStatus,
  type TaskStatus,
  type WorkflowTask,
} from "@/lib/types"

/**
 * Operations data-access layer.
 *
 * CUTOVER STATE: clients, orders, workflow tasks and documents all come from
 * the real API now. Every function keeps its original async signature, so
 * pages never change — only the body behind it does.
 *
 * Document file bytes are stored directly in MongoDB — there is no object
 * storage, no S3 bucket, and no presigned URLs. Uploading is a single
 * `multipart/form-data` POST; downloading streams bytes back from the API.
 */

/* ---------- Clients (real API) ---------- */

export async function listClients(): Promise<Client[]> {
  const data = await api.get<{ clients: Client[] }>("/clients")
  return data.clients
}

export async function deleteClient(id: string): Promise<void> {
  await api.delete<{ ok: boolean }>(`/clients/${id}`)
}

export interface PageResult<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
  pages: number
}

export interface ClientQuery {
  search?: string
  page?: number
  pageSize?: number
}

/** Server-side search + pagination for the Applicants list. */
export async function listClientsPage(q: ClientQuery = {}): Promise<PageResult<Client>> {
  const params = new URLSearchParams()
  if (q.search?.trim()) params.set("search", q.search.trim())
  if (q.page) params.set("page", String(q.page))
  if (q.pageSize) params.set("pageSize", String(q.pageSize))
  const data = await api.get<{
    clients: Client[]
    total: number
    page: number
    pageSize: number
    pages: number
  }>(`/clients${params.toString() ? `?${params.toString()}` : ""}`)
  return {
    items: data.clients,
    total: data.total ?? data.clients.length,
    page: data.page ?? 1,
    pageSize: data.pageSize ?? data.clients.length,
    pages: data.pages ?? 1,
  }
}

export async function getClient(id: string): Promise<Client | undefined> {
  try {
    const data = await api.get<{ client: Client }>(`/clients/${id}`)
    return data.client
  } catch {
    return undefined
  }
}

export async function updateClient(
  id: string,
  patch: Partial<Omit<Client, "id" | "createdAt" | "updatedAt">> & Record<string, unknown>,
): Promise<Client> {
  const data = await api.patch<{ client: Client }>(`/clients/${id}`, patch)
  return data.client
}

export async function createClient(
  c: Omit<Client, "id" | "createdAt">,
  _actorId = "preview-user",
): Promise<Client> {
  const data = await api.post<{ client: Client }>("/clients", c)
  return data.client
}

/* ---------- Orders (real API) ---------- */

export async function listOrders(clientId?: string): Promise<Order[]> {
  const query = clientId ? `?clientId=${encodeURIComponent(clientId)}` : ""
  const data = await api.get<{ orders: Order[] }>(`/orders${query}`)
  return data.orders
}

export async function deleteOrder(id: string): Promise<void> {
  await api.delete<{ ok: boolean }>(`/orders/${id}`)
}

export interface OrderEditPatch {
  rtoContactId?: string | null
  rtoContactName?: string | null
  notes?: string | null
}

/** Update the non-financial application fields and reload the full order. */
export async function updateOrder(id: string, patch: OrderEditPatch): Promise<Order> {
  const data = await api.patch<{ order: Partial<Order> }>(`/orders/${id}`, patch)
  try {
    return await fetchOrder(id)
  } catch {
    return data.order as Order
  }
}

export interface OrderQuery {
  search?: string
  status?: string
  qualificationId?: string
  agentId?: string
  rtoId?: string
  paymentStatus?: string
  channelType?: string
  clientId?: string
  page?: number
  pageSize?: number
}

/** Server-side search, filtering and pagination for the Applications list. */
export async function listOrdersPage(q: OrderQuery = {}): Promise<PageResult<Order>> {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(q)) {
    if (value === undefined || value === null || value === "") continue
    params.set(key, String(value))
  }
  const data = await api.get<{
    orders: Order[]
    total: number
    page: number
    pageSize: number
    pages: number
  }>(`/orders${params.toString() ? `?${params.toString()}` : ""}`)
  return {
    items: data.orders,
    total: data.total ?? data.orders.length,
    page: data.page ?? 1,
    pageSize: data.pageSize ?? data.orders.length,
    pages: data.pages ?? 1,
  }
}

/**
 * `GET /api/orders/[id]` returns the order object directly (no envelope), so
 * callers must not unwrap an `order` key. This variant propagates errors so
 * mutation helpers can rely on the reloaded record.
 */
async function fetchOrder(id: string): Promise<Order> {
  return api.get<Order>(`/orders/${id}`)
}

export async function getOrder(id: string): Promise<Order | undefined> {
  try {
    return await fetchOrder(id)
  } catch {
    return undefined
  }
}

export interface OrderPrerequisites {
  mappings: Array<{ qualificationId: string; rtoId: string }>
  routes: Array<{ qualificationId: string; rtoId: string; sourceAgentId: string }>
  partners: Array<{
    id: string
    companyName: string
    partnerCode: string | null
    qualificationIds: string[]
  }>
}

/** Active mapping/route pairs allowed by POST /api/orders for the create dialog. */
export async function listOrderPrerequisites(): Promise<OrderPrerequisites> {
  return api.get<OrderPrerequisites>("/orders/options")
}

/**
 * Creates an order. The wholesale cost snapshot is taken server-side from the
 * active supplier route — the client never sends a cost, so it cannot be
 * invented or overwritten. The create response carries only the id/code; the
 * complete (role-masked) record is reloaded so callers always receive an Order.
 */
export async function createOrder(
  o: {
    clientId: string
    qualificationId: string
    salesAgentId: string
    sourceAgentId?: string
    rplPartnerId?: string
    rtoId: string
    sellingPrice: number
    otherCost?: number
  },
  _actorId = "preview-user",
): Promise<Order> {
  const data = await api.post<{ order: { id: string } }>("/orders", o)
  return fetchOrder(data.order.id)
}

/** Status transition with a mandatory history entry (Spec §5). */
export async function transitionOrder(
  id: string,
  to: OrderStatus,
  _actorId: string,
): Promise<Order> {
  // The route returns { ok, before, after } — not an { order } envelope.
  await api.patch(`/orders/${id}/status`, { status: to })
  return fetchOrder(id)
}

export async function updateOrderDimensions(
  id: string,
  patch: Partial<Pick<Order, "evidenceStatus" | "rtoSubmissionStatus">>,
  _actorId: string,
): Promise<Order> {
  // The route returns { ok: true } — not an { order } envelope.
  await api.patch(`/orders/${id}/dimensions`, patch)
  return fetchOrder(id)
}

/**
 * Client-side display helper. `supplierCostSnapshot` is omitted for
 * BDC / B2B_AGENT by the server, so the derived margin must not be invented.
 */
export const grossMargin = (o: Order) =>
  typeof o.supplierCostSnapshot === "number"
    ? o.sellingPrice - o.supplierCostSnapshot - o.otherCost
    : NaN

/* ---------- Client contact/address helpers (Spec §4B) ---------- */

/**
 * Display-safe applicant label from the canonical name fields, never a raw id
 * or a contact-string / [object Object] leak. Returns "—" when unavailable.
 */
export function clientDisplayName(c: Client | null | undefined): string {
  if (!c) return "—"
  const given = safeString(c.givenNames, "")
  const surname = safeString(c.surname, "")
  const full = [given, surname].filter(Boolean).join(" ").trim()
  return safeStringChain("—", full, c.legalName, c.preferredName)
}

/** The client's primary phone/whatsapp contact value ("" when none). */
export function primaryPhone(c: Client): string {
  const phones = (c.contacts ?? []).filter((ct) => ct.type === "phone" || ct.type === "whatsapp")
  const primary = phones.find((ct) => ct.primary) ?? phones[0]
  return primary?.value ?? ""
}

/** The client's primary email contact value, falling back to the top-level email. */
export function primaryEmail(c: Client): string {
  const emails = (c.contacts ?? []).filter((ct) => ct.type === "email")
  const primary = emails.find((ct) => ct.primary) ?? emails[0]
  return primary?.value ?? c.email
}

/** A one-line rendering of the client's primary address ("" when none). */
export function formatAddress(c: Client): string {
  const list = c.addresses ?? []
  const primary = list.find((a) => a.primary) ?? list[0]
  if (!primary) return ""
  return [primary.street, primary.city, primary.state, primary.postalCode]
    .filter(Boolean)
    .join(", ")
}

/* ---------- Documents (real API) ---------- */

/** The per-order document checklist template. Static, so it stays client-side. */
export function checklistFor(_qualificationId: string): string[] {
  return DOC_CHECKLISTS.default
}

export async function listAllDocuments(): Promise<OrderDocument[]> {
  const data = await api.get<{ documents: OrderDocument[] }>("/documents")
  return data.documents
}

export async function listDocuments(orderId: string): Promise<OrderDocument[]> {
  const data = await api.get<{ documents: OrderDocument[] }>(`/orders/${orderId}/documents`)
  return data.documents
}

/**
 * Upload a document file. Sends `multipart/form-data` with fields: `file`,
 * `orderId`, `clientId`, `type`. The server requires `clientId` and checks it
 * against the parent order, so it must be supplied from the order context.
 * The upload response carries only `{ id, version }`; the full document is
 * reloaded from the authoritative list endpoint to match the declared type.
 */
export async function uploadDocument(
  orderId: string,
  clientId: string,
  file: File,
  type: string,
  _actorId = "preview-user",
): Promise<{ document: OrderDocument }> {
  const formData = new FormData()
  formData.append("file", file)
  formData.append("orderId", orderId)
  formData.append("clientId", clientId)
  formData.append("type", type)
  const uploaded = await uploadFile<{ id: string; version: number }>(`/documents/upload`, formData)
  const docs = await listDocuments(orderId)
  const document = docs.find((d) => d.id === uploaded.id)
  if (!document) throw new Error(`Uploaded document ${uploaded.id} could not be reloaded.`)
  return { document }
}

/** Download a document's file bytes from the API. Returns a Blob. */
export async function downloadDocument(
  documentId: string,
): Promise<Blob> {
  return downloadFile(`/documents/${encodeURIComponent(documentId)}/download`)
}

/**
 * The review route expects `status` (not `verdict`) and returns `{ ok: true }`.
 * The updated document is reloaded from the parent order's list endpoint so
 * callers keep receiving a complete `OrderDocument`.
 */
export async function reviewDocument(
  id: string,
  orderId: string,
  verdict: "Approved" | "Rejected",
  _reviewerId: string,
  rejectionReason?: string,
): Promise<OrderDocument> {
  await api.patch(`/documents/${id}/review`, { status: verdict, reason: rejectionReason })
  const docs = await listDocuments(orderId)
  const updated = docs.find((d) => d.id === id)
  if (!updated) throw new Error(`Reviewed document ${id} could not be reloaded.`)
  return updated
}

/* ---------- Tasks (real API) ---------- */

export async function listTasks(orderId?: string): Promise<WorkflowTask[]> {
  const query = orderId ? `?orderId=${encodeURIComponent(orderId)}` : ""
  const data = await api.get<{ tasks: WorkflowTask[] }>(`/workflow/tasks${query}`)
  return data.tasks
}

export async function updateTaskStatus(
  id: string,
  status: TaskStatus,
  _actorId = "preview-user",
): Promise<WorkflowTask> {
  const data = await api.patch<{ task: WorkflowTask }>(`/workflow/tasks/${id}`, { status })
  return data.task
}

/* ---------- RTO processing (real API) ---------- */

export async function listRtoProcessing({
  orderId,
  status,
}: { orderId?: string; status?: string } = {}): Promise<RtoProcessing[]> {
  const params = new URLSearchParams()
  if (orderId) params.set("orderId", orderId)
  if (status) params.set("status", status)
  const data = await api.get<{ items: RtoProcessing[]; total: number }>(
    `/rto-processing?${params.toString()}`,
  )
  return data.items
}

export async function createRtoProcessing(r: Omit<RtoProcessing, "id" | "history" | "createdAt" | "updatedAt">): Promise<RtoProcessing> {
  const data = await api.post<{ rtoProcessing: RtoProcessing }>("/rto-processing", r)
  return data.rtoProcessing
}

export async function updateRtoProcessing(
  id: string,
  patch: Partial<
    Pick<
      RtoProcessing,
      "submissionStatus" | "submissionDate" | "processingStatus" | "rtoReference" | "processingFees" | "processingCurrency" | "notes"
    >
  >,
): Promise<RtoProcessing> {
  const data = await api.patch<{ rtoProcessing: RtoProcessing }>(`/rto-processing/${id}`, patch)
  return data.rtoProcessing
}

export async function deleteRtoProcessing(id: string): Promise<void> {
  await api.delete(`/rto-processing/${id}`)
}

/* ---------- Excel import templates ---------- */

export interface ExcelTemplateItem {
  id: string
  name: string
  scope: string
  columnMappings: Array<{
    sourceColumn: string
    targetField: string
    required: boolean
    dataType: string
    validation?: string
  }>
  createdBy: string | null
  createdAt: string
  updatedAt: string
  status: "active" | "inactive"
}

export async function listExcelTemplates({
  scope,
  status,
}: { scope?: string; status?: string } = {}): Promise<ExcelTemplateItem[]> {
  const params = new URLSearchParams()
  if (scope) params.set("scope", scope)
  if (status) params.set("status", status)
  const data = await api.get<{ items: ExcelTemplateItem[]; total: number }>(
    `/excel/templates?${params.toString()}`,
  )
  return data.items
}

export async function createExcelTemplate(
  t: Omit<ExcelTemplateItem, "id" | "createdBy" | "createdAt" | "updatedAt">,
): Promise<ExcelTemplateItem> {
  const data = await api.post<{ template: ExcelTemplateItem }>("/excel/templates", t)
  return data.template
}

export async function updateExcelTemplate(
  id: string,
  patch: Partial<Pick<ExcelTemplateItem, "name" | "scope" | "columnMappings" | "status">>,
): Promise<ExcelTemplateItem> {
  const data = await api.patch<{ template: ExcelTemplateItem }>(`/excel/templates/${id}`, patch)
  return data.template
}

export async function deleteExcelTemplate(id: string): Promise<void> {
  await api.delete(`/excel/templates/${id}`)
}

/* ---------- Excel import upload ---------- */

export interface ExcelPreview {
  filename: string
  sheetName: string
  headers: string[]
  rowCount: number
  previewRowCount: number
  hasMore: boolean
  rows: Record<string, unknown>[]
  unmappedColumns: string[]
}

export async function uploadExcelFile(file: File): Promise<ExcelPreview> {
  const formData = new FormData()
  formData.append("file", file)
  const data = await uploadFile<{ preview: ExcelPreview }>("/excel/upload", formData)
  return data.preview
}

/* ---------- Excel import execution & history ---------- */

export interface ExcelImportItem {
  id: string
  templateId: string | null
  filename: string | null
  status: string
  rowCounts: { total: number; success: number; failed: number; skipped: number }
  startedBy: string | null
  startedAt: string
  completedAt: string | null
  errorSummary: string | null
}

export interface ExcelImportRowItem {
  id: string
  rowNumber: number
  status: string
  errorMessage: string | null
  targetRecordId: string | null
}

export async function executeExcelImport(
  templateId: string,
  rows: Array<{ rowNumber: number; sourceData: Record<string, unknown> }>,
): Promise<ExcelImportItem> {
  const data = await api.post<{ import: ExcelImportItem }>("/excel/import", {
    templateId,
    rows,
  })
  return data.import
}

export async function listExcelImports({
  status,
}: { status?: string } = {}): Promise<ExcelImportItem[]> {
  const params = new URLSearchParams()
  if (status) params.set("status", status)
  const data = await api.get<{ imports: ExcelImportItem[]; total: number }>(
    `/excel/imports?${params.toString()}`,
  )
  return data.imports
}

export async function getExcelImport(id: string): Promise<{
  import: ExcelImportItem
  rows: ExcelImportRowItem[]
}> {
  const data = await api.get<{
    import: ExcelImportItem
    rows: ExcelImportRowItem[]
  }>(`/excel/imports/${id}`)
  return data
}

export type { EvidenceStatus, RtoSubmissionStatus }
