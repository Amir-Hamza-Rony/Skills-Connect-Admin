/**
 * GET /api/finance/summary — dashboard finance numbers
 *
 * Returns per-currency invoiced/collected/unallocated/outstanding values. NO
 * currency conversion is performed: `converted` is always false and a requested
 * `reportCurrency` is echoed for compatibility only. When more than one
 * currency is present the top-level totals are `null` so callers cannot
 * accidentally present an invalid cross-currency sum as a real total.
 *
 * Definitions (shared with /reports/finance and /reports/clients):
 *   collected   — payments allocated to a live invoice.
 *   unallocated — receipts with no invoice link, reported separately.
 * Payments to a void invoice are excluded from both.
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, requirePermission, type AuthedRequest } from "@/middleware/auth";
import { collection, safeObjectId } from "@/lib/db";
import { filterOrdersByRole } from "@/middleware/auth";
import {
  collectedAmount,
  isExcludedPayment,
  isInvoiceCollectedPayment,
  isUnallocatedReceipt,
  paymentCurrency,
  unallocatedAmount,
  voidInvoiceIdSet,
} from "@/lib/finance-classification";
import { applyFinancialVisibility } from "@/lib/financial-visibility";

type Money = {
  invoiced: number;
  collected: number;
  unallocated: number;
  outstanding: number;
};

function zero(): Money {
  return { invoiced: 0, collected: 0, unallocated: 0, outstanding: 0 };
}

export const GET = withAuth("finance.view",
  async (req: AuthedRequest) => {
    const auth = req.auth!;
    const { searchParams } = req.nextUrl;
    const orderId = searchParams.get("orderId");
    const reportCurrency = searchParams.get("reportCurrency") || "AUD";

    const invoiceFilter: Record<string, unknown> = {};
    const paymentFilter: Record<string, unknown> = {};

    if (orderId) {
      const oid = safeObjectId(orderId);
      if (!oid) {
        return NextResponse.json({ error: { code: "INVALID_ID", message: "Invalid order id." } }, { status: 400 });
      }

      const orders = await collection("orders");
      const order = await orders.findOne({ _id: oid });
      if (!order) {
        return NextResponse.json({ error: { code: "NOT_FOUND", message: "Enrolment not found." } }, { status: 404 });
      }
      if (!filterOrdersByRole(auth, [order]).length) {
        return NextResponse.json({ error: { code: "FORBIDDEN", message: "Not authorized to access this order." } }, { status: 403 });
      }

      invoiceFilter.orderId = oid;
      paymentFilter.orderId = oid;
    } else {
      const role = auth.role ?? (auth.roleNames?.[0] as string | undefined);
      if (role !== "SUPER_ADMIN" && role !== "ADMIN") {
        // BDC / B2B_AGENT: scope invoices/payments to orders the user can access.
        const orders = await collection("orders");
        const allOrders = await orders.find({}).toArray();
        const accessibleOrders = filterOrdersByRole(auth, allOrders);
        const accessibleOrderIds = accessibleOrders.map((o: any) => o._id);
        invoiceFilter.orderId = { $in: accessibleOrderIds };
        paymentFilter.orderId = { $in: accessibleOrderIds };
      }
      // SUPER_ADMIN / ADMIN: no order filter (see all financial data).
    }

    const invoices = await (await collection("invoices")).find(invoiceFilter).toArray();
    const payments = await (await collection("payments")).find(paymentFilter).toArray();

    const byCurrency: Record<string, Money> = {};

    const voidInvoiceIds = voidInvoiceIdSet(invoices);
    const paidByInvoice = new Map<string, number>();
    for (const pay of payments) {
      if (isExcludedPayment(pay)) continue;
      const cur = paymentCurrency(pay);
      if (!byCurrency[cur]) byCurrency[cur] = zero();
      // Unallocated receipts are reported separately; they never inflate the
      // amount collected against invoices.
      if (isUnallocatedReceipt(pay)) {
        byCurrency[cur].unallocated += unallocatedAmount(pay);
      } else if (isInvoiceCollectedPayment(pay, voidInvoiceIds)) {
        const amount = collectedAmount(pay);
        byCurrency[cur].collected += amount;
        const invoiceId = String(pay.invoiceId);
        paidByInvoice.set(invoiceId, (paidByInvoice.get(invoiceId) ?? 0) + amount);
      }
    }

    // Outstanding is computed per live invoice (total − allocated payments,
    // clamped at zero) so it matches /api/reports/finance exactly.
    for (const inv of invoices) {
      if (inv.status === "Void") continue;
      const cur = inv.currency || "AUD";
      if (!byCurrency[cur]) byCurrency[cur] = zero();
      const total = Number(inv.total ?? 0);
      const paid = paidByInvoice.get(String(inv._id)) ?? 0;
      byCurrency[cur].invoiced += total;
      byCurrency[cur].outstanding += Math.max(0, total - paid);
    }

    const currencyBreakdown: Array<{
      currency: string;
      invoiced: number;
      collected: number;
      unallocated: number;
      outstanding: number;
    }> = [];

    for (const [cur, m] of Object.entries(byCurrency)) {
      currencyBreakdown.push({
        currency: cur,
        invoiced: m.invoiced,
        collected: m.collected,
        unallocated: m.unallocated,
        outstanding: m.outstanding,
      });
    }

    currencyBreakdown.sort((a, b) => b.outstanding - a.outstanding);

    const currencies = Object.keys(byCurrency);
    const mixedCurrency = currencies.length > 1;
    const single = currencies.length === 1 ? byCurrency[currencies[0]] : null;

    const response = {
      invoiced: mixedCurrency ? null : single?.invoiced ?? 0,
      collected: mixedCurrency ? null : single?.collected ?? 0,
      unallocated: mixedCurrency ? null : single?.unallocated ?? 0,
      outstanding: mixedCurrency ? null : single?.outstanding ?? 0,
      reportCurrency,
      converted: false,
      mixedCurrency,
      note: mixedCurrency
        ? "Multiple currencies are present. Use currencyBreakdown; no conversion is applied."
        : null,
      currencyBreakdown,
    };
    return NextResponse.json(applyFinancialVisibility(auth as any, response));
  },
);
