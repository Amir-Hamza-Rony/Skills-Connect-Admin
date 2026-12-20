/**
 * GET /api/reports/revenue-by-month — invoiced vs collected, grouped by month
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, requirePermission } from "@/middleware/auth";
import type { AuthedRequest } from "@/middleware/auth";
import { collection } from "@/lib/db";
import { filterOrdersByRole } from "@/middleware/auth";
import { applyFinancialVisibility } from "@/lib/financial-visibility";
import {
  collectedAmount,
  isInvoiceCollectedPayment,
  voidInvoiceIdSet,
} from "@/lib/finance-classification";

export const GET = withAuth("reports.view",
  async (req: AuthedRequest) => {
    const auth = req.auth!;
    const invoices = await collection("invoices");
    const payments = await collection("payments");
    const orders = await collection("orders");

    const [invDocs, payDocs, allOrderDocs] = await Promise.all([
      invoices.find().toArray(),
      payments.find().toArray(),
      orders.find().toArray(),
    ]);

    const orderDocs = filterOrdersByRole(auth, allOrderDocs);
    const accessibleOrderIds = new Set(orderDocs.map((o: any) => String(o._id)));
    const scopedInvoices = invDocs.filter((inv: any) =>
      accessibleOrderIds.has(String(inv.orderId)),
    );
    const voidInvoiceIds = voidInvoiceIdSet(scopedInvoices);

    const byMonth: Record<string, { invoiced: number; collected: number; orders: number }> = {};

    for (const inv of scopedInvoices) {
      if (inv.status === "Void") continue;
      const key = new Date(inv.createdAt).toISOString().slice(0, 7);
      if (!byMonth[key]) byMonth[key] = { invoiced: 0, collected: 0, orders: 0 };
      byMonth[key].invoiced += inv.total ?? 0;
    }

    for (const pay of payDocs) {
      if (!accessibleOrderIds.has(String(pay.orderId))) continue;
      if (!isInvoiceCollectedPayment(pay, voidInvoiceIds)) continue;
      const when = pay.date ?? pay.createdAt;
      if (!when) continue;
      const key = new Date(when).toISOString().slice(0, 7);
      if (!byMonth[key]) byMonth[key] = { invoiced: 0, collected: 0, orders: 0 };
      byMonth[key].collected += collectedAmount(pay);
    }

    for (const o of orderDocs) {
      const key = new Date(o.createdAt).toISOString().slice(0, 7);
      if (!byMonth[key]) byMonth[key] = { invoiced: 0, collected: 0, orders: 0 };
      byMonth[key].orders += 1;
    }

    const months = Object.entries(byMonth)
      .map(([month, v]) => ({ month, ...v }))
      .sort((a, b) => a.month.localeCompare(b.month));

    return NextResponse.json(applyFinancialVisibility(auth, { months }));
  },
);