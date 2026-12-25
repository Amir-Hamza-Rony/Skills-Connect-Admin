/**
 * GET /api/invoices — list invoices (filter by orderId, currency, status, qbSyncStatus)
 * POST /api/invoices — create invoice from an order, capturing the pricing snapshot
 *
 * Invoices store an explicit currency and line items. Totals are computed
 * server-side; client-submitted totals are not trusted. Historical invoice
 * values are immutable — changing an order's price list never rewrites an
 * issued invoice.
 */

import { NextResponse } from "next/server";
import { withAuth, requirePermission, checkOrderAccess, type AuthedRequest } from "@/middleware/auth";
import { collection, safeObjectId } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { enqueueSync } from "@/lib/quickbooks";
import { defaultInvoiceExternalState } from "@/lib/invoice-integration";
import { newTransactionCurrencyError } from "@/lib/pricing-validation";
import type { InvoiceLineItem } from "@/lib/types";
import { applyFinancialVisibility, isB2BCandidate } from "@/lib/financial-visibility";

function invalidId() {
  return NextResponse.json(
    { error: { code: "INVALID_ID", message: "Invalid id format." } },
    { status: 400 },
  );
}

function lineItemTotal(item: InvoiceLineItem): number {
  return (item.amount * item.quantity) + item.taxAmount;
}

/**
 * Line items feed the stored invoice total, so validate them before use.
 * No currency conversion is configured: a line item's currency must equal the
 * invoice currency. Invalid items fail closed rather than producing NaN or
 * silently mixing currencies.
 */
function validateLineItems(
  items: InvoiceLineItem[],
  invoiceCurrency: string,
): { code: string; message: string } | null {
  for (const item of items) {
    if (!item || typeof item !== "object") {
      return { code: "INVALID_LINE_ITEM", message: "Each line item must be an object." };
    }
    if (typeof item.amount !== "number" || !Number.isFinite(item.amount) || item.amount < 0) {
      return { code: "INVALID_LINE_ITEM", message: "Line item amount must be a finite, non-negative number." };
    }
    if (typeof item.quantity !== "number" || !Number.isFinite(item.quantity) || item.quantity < 0) {
      return { code: "INVALID_LINE_ITEM", message: "Line item quantity must be a finite, non-negative number." };
    }
    if (typeof item.taxAmount !== "number" || !Number.isFinite(item.taxAmount) || item.taxAmount < 0) {
      return { code: "INVALID_LINE_ITEM", message: "Line item taxAmount must be a finite, non-negative number." };
    }
    if (typeof item.currency !== "string" || item.currency !== invoiceCurrency) {
      return { code: "CURRENCY_MISMATCH", message: "Line item currency must match the invoice currency." };
    }
  }
  return null;
}

export const GET = withAuth(
  async (req: AuthedRequest) => {
    const auth = req.auth!;
    const permissions = auth.permissions ?? [];

    // finance.view holders (admin/accounts/ops) see all invoices per scoping.
    // CANDIDATE (IN_HOUSE_B2C) sees only their own invoices via the order scoping
    // below; EXTERNAL_BROKER sees only invoices on orders they own (Phase 4
    // b2b_agent_id scoping). Everyone else needs finance.view.
    const hasFinanceView = permissions.includes("finance.view");
    const isCandidate = auth.role === "CANDIDATE" || auth.roleNames.includes("CANDIDATE");
    const isBroker =
      auth.role === "EXTERNAL_BROKER" ||
      auth.role === "B2B_AGENT" ||
      auth.roleNames.includes("EXTERNAL_BROKER") ||
      auth.roleNames.includes("B2B_AGENT");
    if (!hasFinanceView && !isCandidate && !isBroker) {
      return NextResponse.json(
        { error: { code: "FORBIDDEN", message: "Missing permission: finance.view" } },
        { status: 403 },
      );
    }

    // EXTERNAL_BROKER-channel candidates never see invoice data at all.
    if (isB2BCandidate(auth)) {
      return NextResponse.json(
        { error: { code: "FORBIDDEN", message: "Invoices are not available for your channel." } },
        { status: 403 },
      );
    }

    // A CANDIDATE with no linked client record must see nothing (fail closed)
    // rather than fall through to an unfiltered result set.
    if (isCandidate && !isBroker && !auth.clientId) {
      return NextResponse.json({ invoices: [], total: 0, page: 1, pageSize: 50, pages: 1 });
    }

    const { searchParams } = req.nextUrl;
    const orderId = searchParams.get("orderId");
    const currency = searchParams.get("currency");
    const status = searchParams.get("status");
    const qbSyncStatus = searchParams.get("qbSyncStatus");
    const search = (searchParams.get("search") ?? "").trim();
    const page = Math.max(1, Number(searchParams.get("page") ?? 1));
    const pageSize = Math.min(Math.max(1, Number(searchParams.get("pageSize") ?? 50)), 200);

    const filter: Record<string, unknown> = {};
    if (orderId) {
      const oid = safeObjectId(orderId);
      if (!oid) return invalidId();
      filter.orderId = oid;
    }
    if (currency) filter.currency = currency;
    if (status) filter.status = status;
    if (qbSyncStatus) filter.qbSyncStatus = qbSyncStatus;

    // Record-level scoping: scoped roles only see invoices on orders they own.
    const role = (auth as any).role;
    const roleNames = (auth as any).roleNames ?? [];
    const isScoped =
      role === "SALES_BDC" ||
      role === "EXTERNAL_BROKER" ||
      role === "B2B_AGENT" ||
      role === "CANDIDATE" ||
      roleNames.includes("SALES_BDC") ||
      roleNames.includes("EXTERNAL_BROKER") ||
      roleNames.includes("B2B_AGENT") ||
      roleNames.includes("CANDIDATE");

    const coll = await collection("invoices");
    // Search is applied in memory (same pattern as /api/payments) so a
    // substring can match across invoice number, order id and status.
    // Paging is then applied to the searched result set.
    const docs = await coll.find(filter).sort({ createdAt: -1 }).toArray();

    let orderIds: Set<string> | null = null;
    if (isScoped) {
      const orders = await (await collection("orders")).find({}).toArray();
      const accessibleOrderIds = new Set<string>();
      for (const order of orders) {
        if (checkOrderAccess(auth as any, order)) {
          accessibleOrderIds.add(String(order._id));
        }
      }
      orderIds = accessibleOrderIds;
    }

    const invoices = docs.map((d: any) => ({
      id: String(d._id),
      orderId: String(d.orderId),
      invoiceNumber: d.invoiceNumber,
      total: d.total,
      currency: d.currency,
      issueDate: d.issueDate,
      dueDate: d.dueDate,
      status: d.status,
      lineItems: d.lineItems,
      history: d.history,
      qbReference: d.qbReference,
      qbSyncStatus: d.qbSyncStatus,
      external: d.external ?? null,
      createdAt: d.createdAt,
    }));

    // Apply record-level scoping: drop invoices on orders the user doesn't own.
    let filteredInvoices = invoices;
    if (orderIds) {
      filteredInvoices = filteredInvoices.filter((inv: any) => orderIds.has(String(inv.orderId)));
    }
    if (search) {
      const q = search.toLowerCase();
      filteredInvoices = filteredInvoices.filter((inv: any) =>
        [inv.id, inv.orderId, inv.invoiceNumber, inv.status, inv.currency, inv.dueDate, inv.issueDate]
          .filter((v) => v != null)
          .some((v) => String(v).toLowerCase().includes(q)),
      );
    }

    const total = filteredInvoices.length;
    const pagedInvoices = filteredInvoices.slice((page - 1) * pageSize, page * pageSize);

    return NextResponse.json({
      invoices: applyFinancialVisibility(auth as any, pagedInvoices),
      total,
      page,
      pageSize,
      pages: Math.max(1, Math.ceil(total / pageSize)),
    });
  },
);

export const POST = withAuth("finance.manage",
  async (req: AuthedRequest) => {
    const actor = (req as AuthedRequest).auth!;
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: { code: "BAD_REQUEST", message: "Invalid request body." } }, { status: 400 });
    }

    const { orderId, currency, issueDate, dueDate, lineItems } = body;

    if (!orderId || !currency || !issueDate || !dueDate) {
      return NextResponse.json({ error: { code: "BAD_REQUEST", message: "Missing required fields." } }, { status: 400 });
    }

    const orderOid = safeObjectId(orderId);
    if (!orderOid) return invalidId();

    // New invoices must be created in AUD only. Historical multi-currency
    // invoices are preserved exactly as stored; this restriction applies to
    // new transaction creation at the API boundary.
    const currencyError = newTransactionCurrencyError(currency);
    if (currencyError) {
      return NextResponse.json({ error: { code: currencyError.code, message: currencyError.message } }, { status: 400 });
    }

    const issue = new Date(issueDate);
    const due = new Date(dueDate);
    if (Number.isNaN(issue.getTime()) || Number.isNaN(due.getTime())) {
      return NextResponse.json({ error: { code: "BAD_REQUEST", message: "Invalid date." } }, { status: 400 });
    }

    const orders = await collection("orders");
    const order = await orders.findOne({ _id: orderOid });
    if (!order) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Enrolment not found." } }, { status: 404 });

    // Duplicate prevention: one draft/issued invoice per order.
    const existing = await (await collection("invoices")).findOne({
      orderId: orderOid,
      status: { $in: ["Draft", "Sent", "Part Paid", "Paid"] },
    });
    if (existing) {
      return NextResponse.json(
        { error: { code: "CONFLICT", message: "An active invoice already exists for this order." } },
        { status: 409 },
      );
    }

    // Compute totals server-side from line items. Client-submitted totals are
    // not trusted. Fall back to order selling price + fees when no line items.
    const items: InvoiceLineItem[] = Array.isArray(lineItems) ? lineItems : [];
    const lineItemError = validateLineItems(items, currency);
    if (lineItemError) {
      return NextResponse.json(
        { error: lineItemError },
        { status: 400 },
      );
    }
    let computedTotal = 0;
    for (const it of items) {
      computedTotal += lineItemTotal(it);
    }
    if (items.length === 0) {
      computedTotal = Number(order.sellingPrice ?? 0) + Number(order.feeTotal ?? 0);
    }

    const now = new Date();
    const invoiceNumber = `INV-${orderOid.toString().slice(-8)}-${Date.now()}`;
    const historyEntry: Record<string, unknown> = {
      timestamp: now,
      field: "status",
      before: "—",
      after: "Draft",
      actorId: actor.userId,
    };

    const result = await (await collection("invoices")).insertOne({
      orderId: orderOid,
      invoiceNumber,
      total: computedTotal,
      currency,
      issueDate: issue.toISOString(),
      dueDate: due.toISOString(),
      status: "Draft",
      lineItems: items,
      history: [historyEntry],
      qbReference: null,
      qbSyncStatus: "Not Synced",
      external: defaultInvoiceExternalState(),
      createdAt: now,
      updatedAt: now,
    });

    const created = await (await collection("invoices")).findOne({ _id: result.insertedId });

    // Enqueue a local→QuickBooks sync for the new invoice.
    await enqueueSync({
      entityType: "invoice",
      entityId: String(created?._id),
      idempotencyKey: `invoice-${String(created?._id)}-create`,
    });

    await writeAudit({
      actorId: actor.userId,
      actorEmail: actor.email,
      entityType: "invoice",
      entityId: String(created?._id),
      action: "create",
      before: null,
      after: {
        orderId,
        invoiceNumber,
        total: computedTotal,
        currency,
        issueDate,
        dueDate,
        status: "Draft",
      },
    });

    return NextResponse.json({
      invoice: {
        id: String(created?._id),
        orderId: String(orderOid),
        invoiceNumber,
        total: computedTotal,
        currency,
        issueDate: issue.toISOString(),
        dueDate: due.toISOString(),
        status: "Draft",
        lineItems: items,
        qbReference: null,
        qbSyncStatus: "Not Synced",
        external: defaultInvoiceExternalState(),
        createdAt: now,
      },
    }, { status: 201 });
  },
);
