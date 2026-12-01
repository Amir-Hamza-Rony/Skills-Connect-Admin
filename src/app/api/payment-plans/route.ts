/**
 * GET /api/payment-plans — list all payment plans (requires finance.view)
 * Mirrors Express `GET /payment-plans`.
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, requirePermission, type AuthedRequest } from "@/middleware/auth";
import { collection } from "@/lib/db";
import { applyFinancialVisibility } from "@/lib/financial-visibility";

export const GET = withAuth("finance.view",
  async (req: NextRequest) => {
    const auth = (req as AuthedRequest).auth!;
    const plans = await collection("payment-plans");
    const docs = await plans.find().sort({ createdAt: -1 }).toArray();

    const plansList = docs.map((d: any) => ({
      id: String(d._id),
      orderId: String(d.orderId),
      total: d.total,
      instalments: d.instalments ?? [],
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    }));
    return NextResponse.json({ plans: applyFinancialVisibility(auth as any, plansList) });
  },
);
