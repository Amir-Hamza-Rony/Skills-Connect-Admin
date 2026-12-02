/**
 * GET /api/documents — all documents across orders in a single response.
 *
 * Replaces the /documents page's per-order fan-out (one
 * GET /api/orders/[id]/documents per order) with one request. Phase 4 scoping
 * is applied server-side and reuses checkOrderAccess: the actor's accessible
 * order ids are loaded first, then documents are filtered by them.
 *   - SUPER_ADMIN / ADMIN / OPS_ADMIN / ACCOUNTS / EMPLOYEE (unscoped): all documents.
 *   - SALES_BDC / EXTERNAL_BROKER / CANDIDATE (scoped): only documents on orders they own.
 *
 * Each document is joined with minimal order info (order id + order status) —
 * not whole order objects; the page fetches orders/clients/qualifications
 * separately for labels and filters.
 */

import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { withAuth, checkOrderAccess, type AuthedRequest } from "@/middleware/auth";
import { resolvePrimaryRole } from "@/lib/permissions";
import { collection } from "@/lib/db";

const UNSCOPED_ROLES = new Set(["SUPER_ADMIN", "ADMIN", "OPS_ADMIN", "ACCOUNTS", "EMPLOYEE"]);

export const GET = withAuth("documents.view",
  async (req: AuthedRequest) => {
    const actor = req.auth!;
    const role = resolvePrimaryRole(actor);

    // --- Load all orders once: build the minimal order summary and the
    //     actor's accessible order id set (reuses checkOrderAccess). ---
    const orders = await (await collection("orders")).find({}).toArray();
    const orderById = new Map<string, { id: string; status: string | null }>();
    let accessibleOrderIds: Set<string> | null = null;
    for (const o of orders) {
      orderById.set(String(o._id), { id: String(o._id), status: o.status ?? null });
      if (UNSCOPED_ROLES.has(role ?? "")) continue;
      if (checkOrderAccess(actor, o)) {
        (accessibleOrderIds ??= new Set()).add(String(o._id));
      }
    }

    // --- Scoped roles: documents are visible only on accessible orders ---
    const filter: Record<string, unknown> = {};
    if (accessibleOrderIds) {
      filter.orderId = { $in: [...accessibleOrderIds].map((id) => new ObjectId(id)) };
    }

    const coll = await collection("documents");
    const docs = await coll.find(filter).sort({ createdAt: -1 }).toArray();

    return NextResponse.json({
      documents: docs.map((d: any) => ({
        id: String(d._id),
        orderId: String(d.orderId),
        clientId: String(d.clientId),
        type: d.type,
        version: d.version,
        fileName: d.fileName,
        contentType: d.contentType,
        sizeBytes: d.sizeBytes,
        status: d.status,
        receivedAt: d.receivedAt,
        reviewedAt: d.reviewedAt,
        reviewedBy: d.reviewedBy,
        rejectionReason: d.rejectionReason,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
        // Minimal joined order info (order id + status only).
        order: orderById.get(String(d.orderId)) ?? { id: String(d.orderId), status: null },
      })),
    });
  },
);
