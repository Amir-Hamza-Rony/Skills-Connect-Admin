import { api } from "@/lib/api"
import type {
  AuditEvent,
  Instalment,
  Invoice,
  InvoiceStatus,
  Payment,
  PaymentMethod,
  PaymentPlan,
  QBSyncRecord,
  QBSyncStatus,
} from "@/lib/types"

/**
 * Finance data-access layer.
 *
 * CUTOVER STATE (Phases B5–B6): invoices, payment plans, payments, the
 * QuickBooks sync queue and the audit trail all come from the real API. The
 * server writes its own append-only audit rows for every mutation; the client
 * only reads them via `GET /audit`.
 *
 * Every function keeps its original async signature, so pages never change —
 * only the body behind it does.
 */

/* ---------- Invoices (real API) ---------- */

export async function listInvoices(orderId?: string): Promise<Invoice[]> {
  const query = orderId ? `?orderId=${encodeURIComponent(orderId)}` : ""
  const data = await api.get<{ invoices: Invoice[] }>(`/invoices${query}`)
  return data.invoices
}

export interface InvoiceQuery {
  search?: string
  page?: number
  pageSize?: number
}

export interface InvoicePage {
  items: Invoice[]
  total: number
  page: number
  pageSize: number
  pages: number
}

/** Server-side search, filtering and pagination for the Finance invoices list. */
export async function listInvoicesPage(q: InvoiceQuery = {}): Promise<InvoicePage> {
  const params = new URLSearchParams()
  if (q.search?.trim()) params.set("search", q.search.trim())
  if (q.page) params.set("page", String(q.page))
  if (q.pageSize) params.set("pageSize", String(q.pageSize))
  const data = await api.get<{
    invoices: Invoice[]
    total: number
    page: number
    pageSize: number
    pages: number
  }>(`/invoices${params.toString() ? `?${params.toString()}` : ""}`)
  return {
    items: data.invoices,
    total: data.total ?? data.invoices.length,
    page: data.page ?? 1,
    pageSize: data.pageSize ?? data.invoices.length,
    pages: data.pages ?? 1,
  }
}

export async function createInvoice(
  o: {
    orderId: string
    currency: string
    issueDate: string
    dueDate: string
    total?: number
    lineItems?: Array<{
      id: string
      description: string
      amount: number
      currency: string
      quantity: number
      taxAmount: number
      taxRate: number
    }>
  },
  _actorId: string,
): Promise<Invoice> {
  const data = await api.post<{ invoice: Invoice }>("/invoices", o)
  return data.invoice
}

export async function voidInvoice(id: string, _actorId: string): Promise<Invoice> {
  const data = await api.post<{ invoice: Invoice }>(`/invoices/${id}/void`)
  return data.invoice
}

export async function getInvoice(id: string): Promise<Invoice> {
  const data = await api.get<{ invoice: Invoice }>(`/invoices/${id}`)
  return data.invoice
}

export async function updateInvoice(
  id: string,
  patch: { dueDate?: string | null; status?: string },
): Promise<Invoice> {
  const data = await api.patch<{ invoice: Invoice }>(`/invoices/${id}`, patch)
  return data.invoice
}

export async function getPayment(id: string): Promise<Payment> {
  const data = await api.get<{ payment: Payment }>(`/payments/${id}`)
  return data.payment
}

/* ---------- Payment plans (real API) ---------- */

export async function getPlan(orderId: string): Promise<PaymentPlan | undefined> {
  try {
    const data = await api.get<{ plan: PaymentPlan }>(`/orders/${orderId}/payment-plan`)
    return data.plan
  } catch {
    return undefined
  }
}

export async function listPlans(): Promise<PaymentPlan[]> {
  const data = await api.get<{ plans: PaymentPlan[] }>("/payment-plans")
  return data.plans
}

export async function createPlan(
  orderId: string,
  total: number,
  _actorId: string,
): Promise<PaymentPlan> {
  const data = await api.post<{ plan: PaymentPlan }>(`/orders/${orderId}/payment-plan`, { total })
  return data.plan
}

export async function addInstalment(
  planId: string,
  dueDate: string,
  amount: number,
  _actorId: string,
): Promise<PaymentPlan> {
  const data = await api.post<{ plan: PaymentPlan }>(
    `/payment-plans/${planId}/instalments`,
    { dueDate, amount },
  )
  return data.plan
}

/* ---------- Payments (real API) ---------- */

export async function listPayments(orderId?: string): Promise<Payment[]> {
  const query = orderId ? `?orderId=${encodeURIComponent(orderId)}` : ""
  const data = await api.get<{ payments: Payment[] }>(`/payments${query}`)
  return data.payments
}

export interface PaymentQuery {
  orderId?: string
  search?: string
  page?: number
  pageSize?: number
}

export interface PaymentPage {
  items: Payment[]
  total: number
  page: number
  pageSize: number
  pages: number
}

/** Server-side search, filtering and pagination for the Finance payments list. */
export async function listPaymentsPage(q: PaymentQuery = {}): Promise<PaymentPage> {
  const params = new URLSearchParams()
  if (q.orderId) params.set("orderId", q.orderId)
  if (q.search?.trim()) params.set("search", q.search.trim())
  if (q.page) params.set("page", String(q.page))
  if (q.pageSize) params.set("pageSize", String(q.pageSize))
  const data = await api.get<{
    payments: Payment[]
    total: number
    page: number
    pageSize: number
    pages: number
  }>(`/payments${params.toString() ? `?${params.toString()}` : ""}`)
  return {
    items: data.payments,
    total: data.total ?? data.payments.length,
    page: data.page ?? 1,
    pageSize: data.pageSize ?? data.payments.length,
    pages: data.pages ?? 1,
  }
}

export async function recordPayment(
  o: {
    orderId: string
    invoiceId: string | null
    amount: number
    date: string
    method: PaymentMethod
    reference: string
    currency?: string
    exchangeRate?: number
    exchangeRateSource?: string
    verificationStatus?: string
  },
  _actorId: string,
): Promise<Payment> {
  const data = await api.post<{ payment: Payment }>("/payments", o)
  return data.payment
}

export async function refundPayment(id: string, _actorId: string, reason?: string): Promise<Payment> {
  const data = await api.post<{ payment: Payment }>(`/payments/${id}/refund`, { reason })
  return data.payment
}

export async function reverseAllocation(id: string, _actorId: string): Promise<{ ok: boolean; id: string }> {
  const data = await api.post<{ ok: boolean; id: string }>(`/payments/${id}/reverse-allocation`)
  return data
}

/* ---------- Summary (real API) ---------- */

export interface FinanceSummary {
  /** null when multiple currencies are present — never a cross-currency sum. */
  invoiced: number | null
  collected: number | null
  /** Receipts not linked to an invoice; reported separately from `collected`. */
  unallocated: number | null
  outstanding: number | null
  reportCurrency: string
  converted: boolean
  mixedCurrency: boolean
  note: string | null
  currencyBreakdown: Array<{
    currency: string
    invoiced: number
    collected: number
    unallocated: number
    outstanding: number
  }>
}

export async function financeSummary(orderId?: string, reportCurrency?: string): Promise<FinanceSummary> {
  const query = new URLSearchParams()
  if (orderId) query.set("orderId", orderId)
  if (reportCurrency) query.set("reportCurrency", reportCurrency)
  return api.get(`/finance/summary${query.toString() ? `?${query.toString()}` : ""}`)
}

/* ---------- QuickBooks sync (real API) ---------- */

export async function listQBSync(): Promise<QBSyncRecord[]> {
  const data = await api.get<{ records: QBSyncRecord[] }>("/integrations/quickbooks/sync")
  return data.records
}

export async function qbStatusFor(
  entityType: "invoice" | "payment",
  entityId: string,
): Promise<QBSyncStatus> {
  const records = await listQBSync()
  return (
    records.find((q) => q.entityType === entityType && q.entityId === entityId)?.status ??
    "Not Synced"
  )
}

export async function retryQBSync(
  entityType: "invoice" | "payment",
  entityId: string,
  _actorId: string,
): Promise<QBSyncRecord> {
  const data = await api.post<{ record: QBSyncRecord }>(`/integrations/quickbooks/sync/${entityType}/${entityId}`)
  return data.record
}

/* ---------- Audit (real API, B6 cutover) ---------- */

/**
 * Reads the append-only audit trail from `GET /audit`. Server-side filtering
 * and pagination mean we never pull the whole collection to the browser.
 * `entityId` is passed as a search term so callers can scope to one record.
 */
export async function listAudit(entityId?: string): Promise<AuditEvent[]> {
  const params = new URLSearchParams()
  if (entityId) params.set("search", entityId)
  params.set("pageSize", "100")
  const data = await api.get<{ events: AuditEvent[]; total: number }>(
    `/audit?${params.toString()}`,
  )
  return data.events
}

export type { Instalment, InvoiceStatus }
