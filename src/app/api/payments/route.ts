/**
 * GET /api/payments — list payments
 * POST /api/payments — record payment and allocate against an invoice
 *
 * Allocation is performed server-side in a MongoDB transaction:
 *   - the invoice and its existing allocations are read,
 *   - the requested amount is validated against the outstanding balance,
 *   - the payment is inserted and the invoice allocation status is updated
 *     atomically,
 *   - an idempotency key prevents duplicate allocations.
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, requirePermission, checkOrderAccess, type AuthedRequest } from "@/middleware/auth";
import { collection, safeObjectId, getClient } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { enqueueSync } from "@/lib/quickbooks";
import { newTransactionCurrencyError } from "@/lib/pricing-validation";
import { applyFinancialVisibility } from "@/lib/financial-visibility";

function invalidId() {
  return NextResponse.json(
    { error: { code: "INVALID_ID", message: "Invalid id format." } },
    { status: 400 },
  );
}

export const GET = withAuth("finance.view",
  async (req) => {
    const auth = (req as AuthedRequest).auth!;
    const role = auth.role;
    const roleNames = auth.roleNames ?? [];
    const isScoped = role === "SALES_BDC" || role === "EXTERNAL_BROKER" || role === "CANDIDATE" ||
      roleNames.includes("SALES_BDC") || roleNames.includes("EXTERNAL_BROKER") || roleNames.includes("CANDIDATE");

    const payments = await collection("payments");
    const params = req.nextUrl.searchParams;
    const orderIdFilter = params.get("orderId");
    const search = (params.get("search") ?? "").trim();
    const pageParam = params.get("page");
    const pageSizeParam = params.get("pageSize");
    const wantsPaging = pageParam !== null || pageSizeParam !== null;

    const query: Record<string, unknown> = {};
    if (orderIdFilter) {
      const oid = safeObjectId(orderIdFilter);
      if (!oid) return invalidId();
      query.orderId = oid;
    }
    const docs = await payments.find(query).sort({ createdAt: -1 }).toArray();

    // Record-level scoping: scoped roles only see payments on orders they own.
    let orderIds: Set<string> | null = null;
    if (isScoped) {
      const orders = await (await collection("orders")).find({}).toArray();
      const accessibleOrderIds = new Set<string>();
      for (const order of orders) {
        if (checkOrderAccess(auth, order)) {
          accessibleOrderIds.add(String(order._id));
        }
      }
      orderIds = accessibleOrderIds;
    }

    const paymentList = docs.map((d: any) => ({
      id: String(d._id),
      orderId: String(d.orderId),
      invoiceId: d.invoiceId ? String(d.invoiceId) : null,
      amount: d.amount,
      currency: d.currency,
      allocatedAmount: d.allocatedAmount,
      method: d.method,
      reference: d.reference ?? "",
      status: d.status,
      verificationStatus: d.verificationStatus,
      date: d.date,
      createdAt: d.createdAt,
    }));

    // Apply record-level scoping.
    let filteredPayments = paymentList;
    if (orderIds) {
      filteredPayments = paymentList.filter((p: any) => orderIds.has(String(p.orderId)));
    }
    if (search) {
      const q = search.toLowerCase();
      filteredPayments = filteredPayments.filter((p: any) =>
        [p.id, p.orderId, p.method, p.status, p.verificationStatus, p.reference, p.date instanceof Date ? p.date.toISOString() : p.date]
          .filter((v) => v != null)
          .some((v) => String(v).toLowerCase().includes(q)),
      );
    }

    const page = Math.max(1, Math.floor(Number(pageParam ?? 1)) || 1);
    const pageSize = Math.min(Math.max(Math.floor(Number(pageSizeParam ?? 50)) || 50, 1), 200);
    const paged = wantsPaging
      ? filteredPayments.slice((page - 1) * pageSize, page * pageSize)
      : filteredPayments;

    return NextResponse.json({
      payments: applyFinancialVisibility(auth as any, paged),
      total: filteredPayments.length,
      page: wantsPaging ? page : 1,
      pageSize: wantsPaging ? pageSize : filteredPayments.length,
      pages: wantsPaging ? Math.max(1, Math.ceil(filteredPayments.length / pageSize)) : 1,
    });
  },
);

export const POST = withAuth("finance.manage",
  async (req) => {
    const actor = (req as AuthedRequest).auth!;
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Invalid request body." } },
        { status: 400 },
      );
    }

    const { orderId, invoiceId, amount, date, method, reference, idempotencyKey, verificationStatus, currency } = body;

    if (!orderId || !date || !method) {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Missing required fields." } },
        { status: 400 },
      );
    }

    // New payments must be recorded in AUD only. Reject any non-AUD currency.
    const paymentCurrencyError = newTransactionCurrencyError(currency);
    if (paymentCurrencyError) {
      return NextResponse.json(
        { error: { code: paymentCurrencyError.code, message: paymentCurrencyError.message } },
        { status: 400 },
      );
    }

    const amountNum = Number(amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Amount must be a positive number." } },
        { status: 400 },
      );
    }

    const orderOid = safeObjectId(orderId);
    if (!orderOid) return invalidId();

    // Verify order access before recording payment.
    const orders = await collection("orders");
    const order = await orders.findOne({ _id: orderOid });
    if (!order) {
      const err: any = new Error("Enrolment not found.");
      err.code = "NOT_FOUND";
      err.status = 404;
      throw err;
    }
    if (!checkOrderAccess(actor, order)) {
      const err: any = new Error("Not authorized to access this order.");
      err.code = "FORBIDDEN";
      err.status = 403;
      throw err;
    }

    // New payments must be recorded in AUD only. Absent currency defaults to AUD.
    const paymentCurrency =
      currency === undefined || currency === null || currency === "" ? "AUD" : String(currency);

    let invoiceOid: import("mongodb").ObjectId | null = null;
    if (invoiceId) {
      invoiceOid = safeObjectId(invoiceId);
      if (!invoiceOid) return invalidId();
    }

    const validMethods = new Set(["Bank Transfer", "Card", "Cash", "Other"]);
    if (!validMethods.has(method)) {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Invalid payment method." } },
        { status: 400 },
      );
    }

    const validVerification = new Set(["Unverified", "Verified", "Failed"]);
    const paymentVerificationStatus = verificationStatus && validVerification.has(verificationStatus)
      ? verificationStatus
      : "Unverified";

    const client = await getClient();
    const session = client.startSession();
    let result: any;
    try {
      await session.withTransaction(async () => {
        // Idempotency: reject a duplicate allocation keyed by idempotencyKey.
        if (idempotencyKey) {
          const paymentsColl = await collection("payments");
          const existing = await paymentsColl.findOne(
            { idempotencyKey },
            { session },
          );
          if (existing) {
            const err: any = new Error("Duplicate payment allocation.");
            err.code = "DUPLICATE_ALLOCATION";
            err.status = 409;
            throw err;
          }
        }

        // Validate the order exists.
        const orders = await collection("orders");
        const order = await orders.findOne({ _id: orderOid }, { session });
        if (!order) {
          const err: any = new Error("Enrolment not found.");
          err.code = "NOT_FOUND";
          err.status = 404;
          throw err;
        }

        let outstanding = 0;
        let invoice: any = null;
        if (invoiceOid) {
          const invoices = await collection("invoices");
          invoice = await invoices.findOne({ _id: invoiceOid }, { session });
          if (!invoice) {
            const err: any = new Error("Invoice not found.");
            err.code = "NOT_FOUND";
            err.status = 404;
            throw err;
          }
          if (String(invoice.orderId) !== String(order._id)) {
            const err: any = new Error("Invoice does not belong to this order.");
            err.code = "BAD_REQUEST";
            err.status = 400;
            throw err;
          }
          if (invoice.status === "Void") {
            const err: any = new Error("Cannot allocate a payment to a void invoice.");
            err.code = "INVOICE_VOID";
            err.status = 400;
            throw err;
          }

          const payments = await collection("payments");
          const allocated = await payments
            .aggregate([
              { $match: { invoiceId: invoiceOid, status: { $nin: ["Refunded", "Void"] } } },
              { $group: { _id: null, total: { $sum: "$allocatedAmount" } } },
            ], { session })
            .toArray();
          const alreadyAllocated = allocated[0]?.total ?? 0;
          outstanding = Number(invoice.total ?? 0) - alreadyAllocated;
        }

        if (invoiceOid && amountNum > outstanding) {
          const err: any = new Error(
            `Amount exceeds outstanding balance of ${outstanding}.`,
          );
          err.code = "OVER_ALLOCATION";
          err.status = 400;
          throw err;
        }

        const allocatedAmount = invoiceOid ? Math.min(amountNum, outstanding) : amountNum;
        const now = new Date();
        const payment = {
          orderId: orderOid,
          invoiceId: invoiceOid ?? null,
          amount: amountNum,
          currency: "AUD",
          date: new Date(date),
          method,
          reference: reference ?? "",
          allocatedAmount,
          idempotencyKey: idempotencyKey ?? null,
          status: allocatedAmount > 0 ? "Allocated" : "Unallocated",
          verificationStatus: paymentVerificationStatus,
          createdAt: now,
          updatedAt: now,
        };

        const resultColl = await collection("payments");
        const insertRes = await resultColl.insertOne(payment, { session });
        result = { id: String(insertRes.insertedId), payment };

        // Keep the invoice allocation status consistent.
        if (invoiceOid) {
          const invoices = await collection("invoices");
          const allocated2 = await invoices.aggregate([
            { $match: { _id: invoiceOid } },
            {
              $lookup: {
                from: "payments",
                let: { invoiceId: "$_id" },
                pipeline: [
                  { $match: { $expr: { $eq: ["$invoiceId", "$$invoiceId"] }, status: { $nin: ["Refunded", "Void"] } } },
                  { $group: { _id: null, total: { $sum: "$allocatedAmount" } } },
                ],
                as: "allocations",
              },
            },
            {
              $set: {
                allocatedTotal: { $ifNull: [{ $arrayElemAt: ["$allocations.total", 0] }, 0] },
              },
            },
          ], { session }).toArray();
          const inv = allocated2[0];
          const allocatedTotal = Number(inv?.allocatedTotal ?? 0);
          const invoiceTotal = Number(invoice.total ?? 0);
          // A void invoice must never be resurrected by an allocation.
          if (invoice.status !== "Void") {
            let invStatus = invoice.status;
            if (allocatedTotal >= invoiceTotal && invoiceTotal > 0) invStatus = "Paid";
            else if (allocatedTotal > 0) invStatus = "Part Paid";
            await invoices.updateOne(
              { _id: invoiceOid },
              { $set: { status: invStatus, updatedAt: now } },
              { session },
            );
          }
        }
      });
    } catch (err: any) {
      await session.endSession().catch(() => {});
      if (err.code === "NOT_FOUND" || err.code === "BAD_REQUEST" || err.code === "OVER_ALLOCATION" || err.code === "DUPLICATE_ALLOCATION" || err.code === "INVOICE_VOID" || err.code === "CURRENCY_MISMATCH") {
        return NextResponse.json(
          { error: { code: err.code, message: err.message } },
          { status: err.status ?? 400 },
        );
      }
      return NextResponse.json(
        { error: { code: "SERVER_ERROR", message: "Payment recording failed." } },
        { status: 500 },
      );
    } finally {
      await session.endSession().catch(() => {});
    }

    // Enqueue a local→QuickBooks sync for the new payment.
    await enqueueSync({
      entityType: "payment",
      entityId: result.id,
      idempotencyKey: `payment-${result.id}-create`,
    });

    await writeAudit({
      actorId: actor.userId,
      actorEmail: actor.email,
      entityType: "payment",
      entityId: result.id,
      action: "create",
      before: null,
      after: {
        orderId,
        invoiceId,
        amount: result.payment.amount,
        currency: paymentCurrency,
        allocatedAmount: result.payment.allocatedAmount,
        status: result.payment.status,
        verificationStatus: result.payment.verificationStatus,
      },
    });

    return NextResponse.json({
      payment: {
        id: result.id,
        orderId: result.payment.orderId,
        invoiceId: result.payment.invoiceId,
        amount: result.payment.amount,
        currency: paymentCurrency,
        allocatedAmount: result.payment.allocatedAmount,
        method: result.payment.method,
        status: result.payment.status,
        verificationStatus: result.payment.verificationStatus,
        date: result.payment.date,
      },
    }, { status: 201 });
  },
);
