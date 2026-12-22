/**
 * GET /api/audit — paged audit events (requires audit.view)
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, requirePermission } from "@/middleware/auth";
import { collection } from "@/lib/db";
import { normalizeAuditValue } from "@/lib/audit-values";

export const GET = withAuth("audit.view",
  async (req) => {
    const { searchParams } = req.nextUrl;
    const entityType = searchParams.get("entityType");
    const entityId = searchParams.get("entityId");
    const action = searchParams.get("action");
    const search = (searchParams.get("search") ?? "").trim();
    const page = Math.max(1, Math.floor(Number(searchParams.get("page") ?? 1)) || 1);
    const pageSize = Math.min(Math.max(Math.floor(Number(searchParams.get("pageSize") ?? 50)) || 50, 1), 200);

    const filter: Record<string, unknown> = {};
    if (entityType) filter.entityType = entityType;
    if (entityId) filter.entityId = entityId;
    if (action) filter.action = action;
    if (search) {
      const rx = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
      filter.$or = [
        { entityType: rx },
        { entityId: rx },
        { action: rx },
        { actorEmail: rx },
        { actorId: rx },
      ];
    }

    const auditLogs = await collection("audit_logs");
    const [docs, total] = await Promise.all([
      auditLogs.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).toArray(),
      auditLogs.countDocuments(filter),
    ]);

    return NextResponse.json({
      events: docs.map((d: any) => ({
        id: String(d._id),
        timestamp: d.createdAt,
        actorId: d.actorId ?? null,
        actorEmail: d.actorEmail ?? null,
        entityType: d.entityType,
        entityId: d.entityId ?? null,
        action: d.action,
        before: normalizeAuditValue(d.before ?? null),
        after: normalizeAuditValue(d.after ?? null),
        changes: normalizeAuditValue(d.changes ?? null),
      })),
      total,
      page,
      pageSize,
      pages: Math.max(1, Math.ceil(total / pageSize)),
    });
  },
);
