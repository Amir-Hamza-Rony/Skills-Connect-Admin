/**
 * GET /api/reports/ageing — overdue invoices bucketed by days past due
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/middleware/auth";
import type { AuthedRequest } from "@/middleware/auth";
import { collection } from "@/lib/db";
import { filterOrdersByRole } from "@/middleware/auth";
import { applyFinancialVisibility } from "@/lib/financial-visibility";
import {
  collectedAmount,
  isExcludedPayment,
  isInvoiceCollectedPayment,
  voidInvoiceIdSet,
} from "@/lib/finance-classification";

export const GET = withAuth("reports.view",
  async (req: AuthedRequest) => {
    const auth = req.auth!;
    const [allOrderDocs, allInvoices, allPayments] = await Promise.all([
      (await collection("orders")).find({}).toArray(),
      (await collection("invoices")).find({}).toArray(),
      (await collection("payments")).find({}).toArray(),
    ]);

    // Scope invoices/payments to orders the user can access.
    const accessibleOrderIds = new Set(
      filterOrdersByRole(auth, allOrderDocs).map((o: any) => String(o._id)),
    );
    const accessibleInvoices = allInvoices.filter((inv: any) =>
      accessibleOrderIds.has(String(inv.orderId)),
    );
    const accessibleInvoiceIds = new Set(accessibleInvoices.map((i: any) => String(i._id)));
    const voidInvoiceIds = voidInvoiceIdSet(accessibleInvoices);

    // Net each overdue invoice against payments allocated to it, matching the
    // shared finance collection definitions so ageing agrees with finance totals.
    const paidByInvoice = new Map<string, number>();
    for (const p of allPayments) {
      if (isExcludedPayment(p)) continue;
      if (!isInvoiceCollectedPayment(p, voidInvoiceIds)) continue;
      const invKey = String(p.invoiceId);
      if (!accessibleInvoiceIds.has(invKey)) continue;
      paidByInvoice.set(invKey, (paidByInvoice.get(invKey) ?? 0) + collectedAmount(p));
    }

    const now = new Date();
    const buckets: Array<{
      label: string; min: number; max: number; count: number; amount: number;
      byCurrency: Record<string, { overdue: number }>;
    }> = [
      { label: "1-30 days", min: 1, max: 30, count: 0, amount: 0, byCurrency: {} },
      { label: "31-60 days", min: 31, max: 60, count: 0, amount: 0, byCurrency: {} },
      { label: "61-90 days", min: 61, max: 90, count: 0, amount: 0, byCurrency: {} },
      { label: "90+ days", min: 91, max: Infinity, count: 0, amount: 0, byCurrency: {} },
    ];
    const currenciesSeen = new Set<string>();

    for (const inv of accessibleInvoices) {
      if (inv.status === "Void") continue;
      const total = Number(inv.total ?? 0);
      const paid = paidByInvoice.get(String(inv._id)) ?? 0;
      const outstanding = Math.max(0, total - paid);
      if (outstanding <= 0) continue;
      if (!inv.dueDate) continue;
      const due = new Date(inv.dueDate);
      if (Number.isNaN(due.getTime())) continue;
      const rawDays = Math.floor((now.getTime() - due.getTime()) / 86400000);
      // An invoice explicitly marked Overdue is overdue even if its due date
      // has not passed yet; otherwise overdue is driven by the due date. This
      // matches /reports/outstanding and /reports/dashboard.
      if (inv.status !== "Overdue" && rawDays <= 0) continue;
      const days = Math.max(1, rawDays);
      const cur = String(inv.currency || "AUD");
      for (const b of buckets) {
        if (days >= b.min && days <= b.max) {
          currenciesSeen.add(cur);
          b.count += 1;
          b.amount += outstanding;
          b.byCurrency[cur] = {
            overdue: (b.byCurrency[cur]?.overdue ?? 0) + outstanding,
          };
          break;
        }
      }
    }

    const mixedCurrency = currenciesSeen.size > 1;
    const bucketRows = buckets.map(({ min, max, ...b }) => ({
      ...b,
      amount: mixedCurrency ? null : b.amount,
    }));
    const response = {
      mixedCurrency,
      totalOverdue: mixedCurrency
        ? null
        : buckets.reduce((s: number, b: any) => s + b.amount, 0),
      buckets: bucketRows,
    };

    return NextResponse.json(applyFinancialVisibility(auth, response));
  },
);
