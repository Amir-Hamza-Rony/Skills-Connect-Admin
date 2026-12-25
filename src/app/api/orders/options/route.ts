/**
 * GET /api/orders/options — valid prerequisites for creating an application.
 *
 * Returns only id pairs (no costs or financial fields) so every role with
 * orders.manage can guide the New Application dialog without needing admin
 * master permissions. Mirrors the exact gates enforced by POST /api/orders:
 *   - active qualification–rto-mappings, inside their effective window,
 *     with both referenced ids existing (no dangling references)
 *   - active supplier-routes inside their effective window, with the
 *     qualification, rto, and source agent ids all existing
 *   - active rpl_partners (RTO Partner companies), with only non-dangling
 *     qualificationIds retained for dialog filtering
 */

import { NextResponse } from "next/server";
import { withAuth } from "@/middleware/auth";
import { collection } from "@/lib/db";

export const GET = withAuth("orders.manage", async () => {
  const now = new Date();

  // Existing master ids, so dangling references are dropped instead of
  // leaking ids that no master record actually owns.
  const [qualDocs, rtoDocs, agentDocs, partnerDocs] = await Promise.all([
    (await collection("qualifications")).find({}, { projection: { _id: 1 } }).toArray(),
    (await collection("rtos")).find({}, { projection: { _id: 1 } }).toArray(),
    (await collection("agents")).find({}, { projection: { _id: 1 } }).toArray(),
    (await collection("rpl_partners"))
      .find({ status: "active" })
      .project({ companyName: 1, legalName: 1, tradingName: 1, partnerCode: 1, qualificationIds: 1 })
      .toArray(),
  ]);
  const qualIds = new Set(qualDocs.map((d: any) => String(d._id)));
  const rtoIds = new Set(rtoDocs.map((d: any) => String(d._id)));
  const agentIds = new Set(agentDocs.map((d: any) => String(d._id)));

  const inWindow = (d: any) => {
    if (d.effectiveFrom) {
      const from = new Date(String(d.effectiveFrom));
      if (Number.isNaN(from.getTime()) || from.getTime() > now.getTime()) return false;
    }
    if (d.effectiveTo) {
      const to = new Date(String(d.effectiveTo));
      if (Number.isNaN(to.getTime()) || to.getTime() < now.getTime()) return false;
    }
    return true;
  };

  // Mappings must be active AND inside their effective window, and both the
  // qualificationId and rtoId must exist.
  const mappingsRaw = await (await collection("qualification-rto-mappings"))
    .find({ status: "active" })
    .project({ qualificationId: 1, rtoId: 1, effectiveFrom: 1, effectiveTo: 1 })
    .toArray();
  const mappings = mappingsRaw
    .filter((m: any) => qualIds.has(String(m.qualificationId)) && rtoIds.has(String(m.rtoId)))
    .filter(inWindow)
    .map((m: any) => ({
      qualificationId: String(m.qualificationId),
      rtoId: String(m.rtoId),
    }));

  // Routes: active and inside the effective window, with the qualification,
  // rto, and source agent ids all existing.
  const routesRaw = await (await collection("supplier-routes"))
    .find({ status: "active" })
    .project({ qualificationId: 1, rtoId: 1, sourceAgentId: 1, effectiveFrom: 1, effectiveTo: 1 })
    .toArray();
  const routes = routesRaw
    .filter(
      (r: any) =>
        qualIds.has(String(r.qualificationId)) &&
        rtoIds.has(String(r.rtoId)) &&
        agentIds.has(String(r.sourceAgentId)),
    )
    .filter(inWindow)
    .map((r: any) => ({
      qualificationId: String(r.qualificationId),
      rtoId: String(r.rtoId),
      sourceAgentId: String(r.sourceAgentId),
    }));

  // RTO Partner companies from rpl_partners (never source agents/persons).
  // Only id/name/partnerCode and valid qualification ids — no contact details
  // or financial fields.
  const partners = partnerDocs.map((p: any) => ({
    id: String(p._id),
    companyName: String(p.companyName ?? p.legalName ?? p.tradingName ?? p.partnerCode ?? "").trim(),
    partnerCode: p.partnerCode ? String(p.partnerCode) : null,
    qualificationIds: Array.isArray(p.qualificationIds)
      ? p.qualificationIds.map((q: unknown) => String(q)).filter((q: string) => qualIds.has(q))
      : [],
  }));

  return NextResponse.json({ mappings, routes, partners });
});
