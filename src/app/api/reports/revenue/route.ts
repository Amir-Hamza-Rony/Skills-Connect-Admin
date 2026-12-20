/**
 * GET /api/reports/revenue — revenue by qualification and agent
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, requirePermission } from "@/middleware/auth";
import type { AuthedRequest } from "@/middleware/auth";
import { collection, safeObjectId } from "@/lib/db";
import { filterOrdersByRole } from "@/middleware/auth";
import { applyFinancialVisibility } from "@/lib/financial-visibility";
import { labelForId } from "@/lib/format";

function publicLabel(doc: any, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = doc?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return null;
}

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

    const [allOrders, qualifications, users, agents] = await Promise.all([
      (await collection("orders")).find(filter).toArray(),
      (await collection("qualifications")).find().toArray(),
      (await collection("users")).find().toArray(),
      (await collection("agents")).find().toArray(),
    ]);

    const orders = filterOrdersByRole(auth, allOrders);

    const qualMap = new Map<string, string>(
      qualifications.map((q: any) => [
        String(q._id),
        publicLabel(q, "code", "title", "name") ?? "Unknown qualification",
      ]),
    );
    const agentMap = new Map<string, string>();
    for (const a of [...agents, ...users] as any[]) {
      agentMap.set(String(a._id), publicLabel(a, "name", "full_name", "email") ?? "Unknown agent");
    }

    const byQual = new Map<string, { orders: number; revenue: number }>();
    const byAgent = new Map<string, { orders: number; revenue: number }>();

    for (const o of orders) {
      const qName = labelForId(qualMap, o.qualificationId, {
        unknownLabel: "Unknown qualification",
        unassignedLabel: "Unassigned qualification",
      });
      const aName = labelForId(agentMap, o.salesAgentId, {
        unknownLabel: "Unknown agent",
        unassignedLabel: "Unassigned agent",
      });

      const q = byQual.get(qName) ?? { orders: 0, revenue: 0 };
      q.orders += 1; q.revenue += o.sellingPrice ?? 0; byQual.set(qName, q);

      const a = byAgent.get(aName) ?? { orders: 0, revenue: 0 };
      a.orders += 1; a.revenue += o.sellingPrice ?? 0; byAgent.set(aName, a);
    }

    const result = {
      byQualification: [...byQual.entries()].map(([n, v]) => ({ name: n, ...v })),
      byAgent: [...byAgent.entries()].map(([n, v]) => ({ name: n, ...v })),
    };
    // Security hotfix: revenue is derived from sellingPrice -> B2B_AGENT only.
    applyFinancialVisibility(auth, result);
    return NextResponse.json(result);
  },
);
