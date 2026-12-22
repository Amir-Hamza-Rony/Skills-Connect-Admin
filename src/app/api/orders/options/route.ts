/**
 * GET /api/orders/options — valid prerequisites for creating an application.
 *
 * Returns only id pairs (no costs or financial fields) so every role with
 * orders.manage can guide the New Application dialog without needing admin
 * master permissions. Mirrors the exact gates enforced by POST /api/orders:
 *   - active qualification–rto-mappings
 *   - active supplier-routes inside their effective window
 */

import { NextResponse } from "next/server";
import { withAuth } from "@/middleware/auth";
import { collection } from "@/lib/db";

export const GET = withAuth("orders.manage", async () => {
  const now = new Date();
  const [mappings, routes] = await Promise.all([
    (await collection("qualification-rto-mappings"))
      .find({ status: "active" })
      .project({ qualificationId: 1, rtoId: 1 })
      .toArray(),
    (await collection("supplier-routes"))
      .find({
        status: "active",
        $or: [
          { effectiveTo: null },
          { effectiveTo: { $gte: now } },
        ],
        $expr: {
          $lte: [
            { $dateFromString: { dateString: "$effectiveFrom", onError: "$effectiveFrom" } },
            now,
          ],
        },
      } as any)
      .project({ qualificationId: 1, rtoId: 1, sourceAgentId: 1 })
      .toArray(),
  ]);

  return NextResponse.json({
    mappings: mappings.map((m: any) => ({
      qualificationId: String(m.qualificationId),
      rtoId: String(m.rtoId),
    })),
    routes: routes.map((r: any) => ({
      qualificationId: String(r.qualificationId),
      rtoId: String(r.rtoId),
      sourceAgentId: String(r.sourceAgentId),
    })),
  });
});
