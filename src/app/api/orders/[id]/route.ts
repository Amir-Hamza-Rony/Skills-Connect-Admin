/**
 * GET /api/orders/[id] — single order with detail
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, checkOrderAccess, maskFinancialFields, type AuthedRequest } from "@/middleware/auth";
import { collection, safeObjectId } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { applyFinancialVisibility } from "@/lib/financial-visibility";

const UPDATABLE_FIELDS = new Set([
  "rtoContactId",
  "rtoContactName",
  "notes",
]);

export const GET = withAuth("orders.view",
  async (req, { params }: { params?: Promise<Record<string, unknown>> | Record<string, unknown> | undefined }) => {
    const authedReq = req as AuthedRequest;
    const auth = authedReq.auth!;
    const resolvedParams = await (params ?? {});
    const { id } = resolvedParams;

    const orderOid = safeObjectId(id);
    if (!orderOid) {
      return NextResponse.json({ error: { code: "INVALID_ID", message: "Invalid id format." } }, { status: 400 });
    }

    const orders = await collection("orders");
    const order = await orders.findOne({ _id: orderOid });
    if (!order) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Enrolment not found." } }, { status: 404 });

    // --- Data scoping: fail-closed ownership check ---
    // checkOrderAccess compares only user-space owner ids and denies orders
    // with no owner, so ownerless legacy records are never exposed to
    // BDC / B2B_AGENT. Generic error avoids leaking which check failed.
    if (!checkOrderAccess(auth, order)) {
      return NextResponse.json({ error: { code: "FORBIDDEN", message: "Not authorized to access this order." } }, { status: 403 });
    }

    // Staff-view margin per Manual v6.0 §6 (Channel B):
    //   Sales Margin = Tbilled − Capproved, computed from the immutable
    //   snapshot fields so a locked order's margin never moves when master
    //   costs are later edited. For DRAFT orders (no snapshot yet) fall back
    //   to the current live values: live Tbilled (sale price + additional
    //   fees − discount; no live discount field on DRAFT orders, so discount
    //   is 0) − live Capproved (the order's approved internal cost).
    const snapTotalBilled = order.snapTotalBilled ?? null
    const snapApprovedInternalCost = order.snapApprovedInternalCost ?? null
    let margin: number
    if (snapTotalBilled != null && snapApprovedInternalCost != null) {
      margin = snapTotalBilled - snapApprovedInternalCost
    } else {
      // DRAFT (no snapshot yet): compute from current live values.
      const liveTbilled = (order.sellingPrice ?? 0) + (order.feeTotal ?? 0)
      const liveCapproved = order.approvedInternalCost ?? 0
      margin = liveTbilled - liveCapproved
    }
    const item: Record<string, unknown> = {
      id: String(order._id),
      clientId: String(order.clientId),
      qualificationId: String(order.qualificationId),
      salesAgentId: String(order.salesAgentId),
      sourceAgentId: String(order.sourceAgentId),
      rplPartnerId: order.rplPartnerId ? String(order.rplPartnerId) : null,
      rtoId: String(order.rtoId),
      status: order.status,
      evidenceStatus: order.evidenceStatus,
      rtoSubmissionStatus: order.rtoSubmissionStatus,
      certificateStatus: order.certificateStatus,
      sellingPrice: order.sellingPrice,
      otherCost: order.otherCost,
      grossMargin: margin,
      currency: order.currency,
      history: order.history ?? [],
      createdAt: order.createdAt,
      bdc_id: order.bdc_id ?? null,
      b2b_agent_id: order.b2b_agent_id ?? null,
      // M1.4 (D2): canonical API-facing enrollment/channel fields.
      enrollmentCode: order.enrollmentCode ?? null,
      channelType: order.channel_type ?? null,
      notes: order.notes ?? null,
      rtoContactId: order.rtoContactId ? String(order.rtoContactId) : null,
      rtoContactName: order.rtoContactName ?? null,
      statusReasonNote: order.statusReasonNote ?? null,
    };
    // --- Financial field masking ---
    if (auth.role === "SUPER_ADMIN" || auth.role === "ADMIN" ||
        auth.roleNames.includes("SUPER_ADMIN") || auth.roleNames.includes("ADMIN")) {
      item.supplierCostSnapshot = order.supplierCostSnapshot;
    }
    // Security hotfix: grossMargin is the staff-view margin (Tbilled − Capproved
    // from the immutable snapshot, or live values for DRAFT orders). It is
    // removed for BDC / B2B_AGENT by applyFinancialVisibility; sellingPrice is
    // removed for B2B_AGENT. The separate True Net Profit figure (Tbilled − CRTO
    // − commission) used by full-access roles/profit analytics is not touched here.
    applyFinancialVisibility(auth, item);
    return NextResponse.json(item);
  },
);

/** `PATCH /api/orders/[id]` — update non-financial fields only. */
export const PATCH = withAuth("orders.manage",
  async (req: AuthedRequest, { params }: { params?: Promise<Record<string, unknown>> | Record<string, unknown> | undefined }) => {
    const resolvedParams = await (params ?? {});
    const { id } = resolvedParams;

    const orderOid = safeObjectId(id);
    if (!orderOid) {
      return NextResponse.json({ error: { code: "INVALID_ID", message: "Invalid id format." } }, { status: 400 });
    }

    const actor = (req as AuthedRequest).auth!;

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Invalid request body." } },
        { status: 400 },
      );
    }

    const orders = await collection("orders");
    const order = await orders.findOne({ _id: orderOid });
    if (!order) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Enrolment not found." } }, { status: 404 });

    // --- Ownership protection: authorize before any mutation ---
    // Owner ids in the request body are never consulted. Only the verified
    // user-space owner fields on the stored order grant update access.
    if (!checkOrderAccess(actor, order)) {
      return NextResponse.json({ error: { code: "FORBIDDEN", message: "Not authorized to access this order." } }, { status: 403 });
    }

    const update: Record<string, unknown> = { updatedAt: new Date() };
    const history: Array<Record<string, unknown>> = [];
    const now = new Date();

    for (const field of UPDATABLE_FIELDS) {
      if (body[field] === undefined) continue;
      const next = body[field] === null ? null : String(body[field]).trim() || null;
      update[field] = next;
      if (String(order[field]) !== String(next)) {
        history.push({ timestamp: now, field, before: order[field], after: next, actorId: actor.userId });
      }
    }

    if (history.length === 0) {
      return NextResponse.json({ error: { code: "NO_CHANGES", message: "No updatable fields supplied." } }, { status: 400 });
    }

    await orders.updateOne(
      { _id: orderOid },
      { $set: update, $push: { history: { $each: history } } as any },
    );

    await writeAudit({
      actorId: actor.userId,
      actorEmail: actor.email,
      entityType: "order",
      entityId: String(id),
      action: "update",
      before: {
        rtoContactId: order.rtoContactId,
        rtoContactName: order.rtoContactName,
        notes: order.notes,
      },
      after: {
        rtoContactId: update.rtoContactId,
        rtoContactName: update.rtoContactName,
        notes: update.notes,
      },
    });

    const updated = await orders.findOne({ _id: orderOid });
    const resultOrder: Record<string, unknown> = {
      id: String(updated?._id),
      clientId: String(updated?.clientId),
      qualificationId: String(updated?.qualificationId),
      salesAgentId: String(updated?.salesAgentId),
      sourceAgentId: String(updated?.sourceAgentId),
      rtoId: String(updated?.rtoId),
      rtoContactId: updated?.rtoContactId ? String(updated.rtoContactId) : null,
      rtoContactName: updated?.rtoContactName,
      status: updated?.status,
      notes: updated?.notes,
      sellingPrice: updated?.sellingPrice,
      supplierCostSnapshot: updated?.supplierCostSnapshot,
      currency: updated?.currency,
      priceListId: updated?.priceListId ? String(updated.priceListId) : null,
      priceCategoryId: updated?.priceCategoryId ? String(updated.priceCategoryId) : null,
      supplierRouteId: updated?.supplierRouteId ? String(updated.supplierRouteId) : null,
      updatedAt: updated?.updatedAt,
    };
    return NextResponse.json({ order: maskFinancialFields(actor, resultOrder) });
  },
);

/** `DELETE /api/orders/[id]` — delete an order (applications). */
export const DELETE = withAuth("orders.manage",
  async (req: AuthedRequest, { params }: { params?: Promise<Record<string, unknown>> | Record<string, unknown> | undefined }) => {
    const resolvedParams = await (params ?? {});
    const { id } = resolvedParams;
    const orderOid = safeObjectId(id);
    if (!orderOid) {
      return NextResponse.json({ error: { code: "INVALID_ID", message: "Invalid id format." } }, { status: 400 });
    }

    const actor = (req as AuthedRequest).auth!;
    const orders = await collection("orders");
    const order = await orders.findOne({ _id: orderOid });
    if (!order) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Enrolment not found." } }, { status: 404 });

    if (!checkOrderAccess(actor, order)) {
      return NextResponse.json({ error: { code: "FORBIDDEN", message: "Not authorized to access this order." } }, { status: 403 });
    }

    await orders.deleteOne({ _id: orderOid });

    await writeAudit({
      actorId: actor.userId,
      actorEmail: actor.email,
      entityType: "order",
      entityId: String(id),
      action: "delete",
      before: { id: String(order._id), enrollmentCode: order.enrollmentCode, status: order.status },
    });

    return NextResponse.json({ ok: true });
  },
);