/**
 * GET /api/b2b/qualifications-prices
 *
 * Returns mapped qualifications joined with the wholesale cost of every active
 * supplier route available for them. Qualifications without an active
 * Qualification–RTO mapping / supplier route are not listed. Accessible to
 * SUPER_ADMIN and EXTERNAL_BROKER (incl. legacy B2B_AGENT) roles.
 */

import { NextResponse } from "next/server";
import { withAuth, type AuthedRequest } from "@/middleware/auth";
import { collection } from "@/lib/db";
import { resolvePrimaryRole } from "@/lib/permissions";
import type { RoleName } from "@/lib/types";

const ALLOWED_ROLES: RoleName[] = ["SUPER_ADMIN", "EXTERNAL_BROKER", "B2B_AGENT"];

export const GET = withAuth(
  async (req: AuthedRequest) => {
    const auth = req.auth!;
    const role = resolvePrimaryRole(auth);

    if (!role || !ALLOWED_ROLES.includes(role)) {
      return NextResponse.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "B2B Agent, Admin, or Super Admin access required.",
          },
        },
        { status: 403 },
      );
    }

    const [qualsColl, routesColl, rtosColl, agentsColl, mappingsColl] = await Promise.all([
      collection("qualifications"),
      collection("supplier-routes"),
      collection("rtos"),
      collection("agents"),
      collection("qualification-rto-mappings"),
    ]);

    const [quals, routesResult, rtosResult, agentsResult, mappingsResult] = await Promise.all([
      qualsColl.find({}).toArray(),
      routesColl.find({ status: "active" }).toArray(),
      rtosColl.find({}).toArray(),
      agentsColl.find({}, { projection: { _id: 1 } }).toArray(),
      mappingsColl.find({ status: "active" }).toArray(),
    ]);

    const sid = (v: unknown) => (v == null ? "" : String(v));
    const qualIds = new Set(quals.map((q: any) => sid(q._id)));
    const rtoIds = new Set(rtosResult.map((r: any) => sid(r._id)));
    const agentIds = new Set(agentsResult.map((a: any) => sid(a._id)));
    const mappedPairs = new Set(
      mappingsResult
        .filter((m: any) => qualIds.has(sid(m.qualificationId)) && rtoIds.has(sid(m.rtoId)))
        .map((m: any) => `${sid(m.qualificationId)}|${sid(m.rtoId)}`),
    );
    const now = Date.now();
    const inWindow = (d: any) => {
      if (d.effectiveFrom && new Date(String(d.effectiveFrom)).getTime() > now) return false;
      if (d.effectiveTo && new Date(String(d.effectiveTo)).getTime() < now) return false;
      return true;
    };

    const rtoMap = new Map<string, any>();
    for (const r of rtosResult) rtoMap.set(sid(r._id), r);

    // Build an index of active, referentially valid routes by qualificationId,
    // each with wholesaleCost + RTO info.
    const routesByQual = new Map<string, Array<{
      rtoName: string;
      rtoCode: string | null;
      wholesaleCost: number;
      sourceAgentId: string;
      currency: string;
      effectiveFrom: string | null;
    }>>();
    for (const route of routesResult) {
      const qId = sid(route.qualificationId);
      const rId = sid(route.rtoId);
      const aId = sid(route.sourceAgentId);
      if (!qId || !rId || !aId) continue;
      if (!qualIds.has(qId) || !rtoIds.has(rId) || !agentIds.has(aId)) continue;
      if (!mappedPairs.has(`${qId}|${rId}`)) continue;
      if (!inWindow(route)) continue;
      const rto = rtoMap.get(rId);
      let entry = routesByQual.get(qId);
      if (!entry) {
        entry = [];
        routesByQual.set(qId, entry);
      }
      entry.push({
        rtoName: rto?.tradingName ?? rto?.legalName ?? "-",
        rtoCode: rto?.rtoCode ?? null,
        wholesaleCost: Number(route.wholesaleCost ?? 0),
        sourceAgentId: aId,
        currency: route.currency ?? "AUD",
        effectiveFrom: route.effectiveFrom
          ? new Date(route.effectiveFrom).toISOString()
          : null,
      });
    }

    // Only qualifications with an active supplier route (and mapping) are visible.
    const items = quals
      .filter((q: any) => (routesByQual.get(sid(q._id))?.length ?? 0) > 0)
      .map((q: any) => ({
        id: sid(q._id),
        code: q.code,
        title: q.title,
        trainingPackage: q.trainingPackage,
        industry: q.industry,
        status: q.status,
        supplierRoutes: routesByQual.get(sid(q._id)) ?? [],
      }))
      .sort((a: any, b: any) => String(a.code ?? "").localeCompare(String(b.code ?? "")));

    return NextResponse.json({ items, total: items.length });
  },
);
