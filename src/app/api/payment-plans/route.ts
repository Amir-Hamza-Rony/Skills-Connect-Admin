/**
 * GET /api/payment-plans — list all payment plans (requires finance.view)
 * Mirrors Express `GET /payment-plans`.
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, requirePermission, checkOrderAccess, type AuthedRequest } from "@/middleware/auth";
import { collection } from "@/lib/db";
import { applyFinancialVisibility } from "@/lib/financial-visibility";

export const GET = withAuth("finance.view",
  async (req: NextRequest) => {
    const auth = (req as AuthedRequest).auth!;
    const role = auth.role;
    const roleNames = auth.roleNames ?? [];
    const isScoped = role === "SALES_BDC" || role === "EXTERNAL_BROKER" || role === "CANDIDATE" ||
      roleNames.includes("SALES_BDC") || roleNames.includes("EXTERNAL_BROKER") || roleNames.includes("CANDIDATE");

    const plans = await collection("payment-plans");
    const docs = await plans.find().sort({ createdAt: -1 }).toArray();

    // Record-level scoping: scoped roles only see payment plans on orders they own.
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

    const plansList = docs.map((d: any) => ({
      id: String(d._id),
      orderId: String(d.orderId),
      total: d.total,
      instalments: d.instalments ?? [],
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    }));

    // Apply record-level scoping.
    let filteredPlans = plansList;
    if (orderIds) {
      filteredPlans = plansList.filter((p: any) => orderIds.has(String(p.orderId)));
    }

    return NextResponse.json({ plans: applyFinancialVisibility(auth as any, filteredPlans) });
  },
);
