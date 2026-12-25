/**
 * GET /api/payments/[id] — single payment detail
 *
 * Read-only lookup used by the Finance payments table "View" action.
 * Edit is not available: payments are created through the recording
 * flow and mutated by refund / reverse-allocation endpoints.
 */

import { NextResponse } from "next/server";
import { withAuth, checkOrderAccess, type AuthedRequest } from "@/middleware/auth";
import { collection, safeObjectId } from "@/lib/db";
import { applyFinancialVisibility, isB2BCandidate } from "@/lib/financial-visibility";

export const GET = withAuth(
  async (req: AuthedRequest, { params }: { params?: Promise<{ id?: string }> | { id?: string } | undefined }) => {
    const auth = req.auth!;
    const permissions = auth.permissions ?? [];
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
    if (isB2BCandidate(auth)) {
      return NextResponse.json(
        { error: { code: "FORBIDDEN", message: "Payments are not available for your channel." } },
        { status: 403 },
      );
    }

    const resolvedParams = await (params ?? {});
    const { id } = resolvedParams;

    const oid = safeObjectId(id);
    if (!oid) {
      return NextResponse.json({ error: { code: "INVALID_ID", message: "Invalid id format." } }, { status: 400 });
    }

    const coll = await collection("payments");
    const doc = await coll.findOne({ _id: oid });
    if (!doc) {
      return NextResponse.json({ error: { code: "NOT_FOUND", message: "Payment not found." } }, { status: 404 });
    }

    // Record-level scoping: scoped roles only see payments on orders they own.
    const isScoped =
      auth.role === "SALES_BDC" ||
      auth.role === "EXTERNAL_BROKER" ||
      auth.role === "B2B_AGENT" ||
      auth.role === "CANDIDATE" ||
      auth.roleNames.includes("SALES_BDC") ||
      auth.roleNames.includes("EXTERNAL_BROKER") ||
      auth.roleNames.includes("B2B_AGENT") ||
      auth.roleNames.includes("CANDIDATE");

    if (isScoped) {
      const orderOid = safeObjectId(String(doc.orderId));
      const order = orderOid ? await (await collection("orders")).findOne({ _id: orderOid }) : null;
      if (!order || !checkOrderAccess(auth as any, order)) {
        return NextResponse.json(
          { error: { code: "FORBIDDEN", message: "Not authorized to access this payment." } },
          { status: 403 },
        );
      }
    }

    const payment = {
      id: String(doc._id),
      orderId: String(doc.orderId),
      invoiceId: doc.invoiceId ? String(doc.invoiceId) : null,
      amount: doc.amount,
      currency: doc.currency,
      allocatedAmount: doc.allocatedAmount,
      method: doc.method,
      reference: doc.reference ?? "",
      status: doc.status,
      verificationStatus: doc.verificationStatus,
      date: doc.date,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
    return NextResponse.json({
      payment: applyFinancialVisibility(auth as any, payment),
    });
  },
);
