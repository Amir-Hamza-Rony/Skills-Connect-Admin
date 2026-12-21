/**
 * GET /api/reports/margin — margin by qualification
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, requirePermission } from "@/middleware/auth";
import type { AuthedRequest } from "@/middleware/auth";
import { collection, safeObjectId } from "@/lib/db";
import { filterOrdersByRole } from "@/middleware/auth";
import { applyFinancialVisibility } from "@/lib/financial-visibility";
import { labelForId } from "@/lib/format";

export const GET = withAuth("reports.view",
  async (req: AuthedRequest) => {
    const auth = req.auth!;
    const { searchParams } = req.nextUrl;
    const filter: Record<string, unknown> = {};
    const qual = searchParams.get("qualificationId");
    if (qual) {
      const qualOid = safeObjectId(qual);
      if (!qualOid) {
        return NextResponse.json(
          { error: { code: "INVALID_ID", message: "Invalid qualification id." } },
          { status: 400 },
        );
      }
      filter.qualificationId = qualOid;
    }

    const [allOrders, qualifications] = await Promise.all([
      (await collection("orders")).find(filter).toArray(),
      (await collection("qualifications")).find().toArray(),
    ]);

    const orders = filterOrdersByRole(auth, allOrders);

    const qualMap = new Map<string, string>(
      qualifications.map((q: any) => [
        String(q._id),
        q.code ?? q.title ?? q.name ?? "Unknown qualification",
      ]),
    );
    const byQual = new Map<string, { orders: number; revenue: number; cost: number; margin: number }>();

    for (const o of orders) {
      const name = labelForId(qualMap, o.qualificationId, {
        unknownLabel: "Unknown qualification",
        unassignedLabel: "Unassigned qualification",
      });
      const margin = (o.sellingPrice ?? 0) - (o.supplierCostSnapshot ?? 0) - (o.otherCost ?? 0);
      const r = byQual.get(name) ?? { orders: 0, revenue: 0, cost: 0, margin: 0 };
      r.orders += 1; r.revenue += o.sellingPrice ?? 0; r.cost += (o.supplierCostSnapshot ?? 0) + (o.otherCost ?? 0); r.margin += margin;
      byQual.set(name, r);
    }

    const totals = [...byQual.entries()].reduce(
      (acc, [, v]) => {
        acc.orders += v.orders;
        acc.revenue += v.revenue;
        acc.cost += v.cost;
        acc.margin += v.margin;
        return acc;
      },
      { name: "All qualifications", orders: 0, revenue: 0, cost: 0, margin: 0 },
    );
    const result = {
      totals: {
        ...totals,
        percent: totals.revenue > 0 ? Math.round((totals.margin / totals.revenue) * 100) : 0,
      },
      byQualification: [...byQual.entries()].map(([n, v]) => ({ name: n, ...v, percent: v.revenue > 0 ? Math.round((v.margin / v.revenue) * 100) : 0 })),
    };
    applyFinancialVisibility(auth, result);
    return NextResponse.json(result);
  },
);
