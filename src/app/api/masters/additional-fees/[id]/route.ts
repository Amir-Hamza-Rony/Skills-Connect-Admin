/**
 * GET /api/masters/additional-fees/[id] — single additional fee
 * PATCH /api/masters/additional-fees/[id] — update additional fee
 * DELETE /api/masters/additional-fees/[id] — delete additional fee
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedRequest } from "@/middleware/auth";
import { collection, safeObjectId } from "@/lib/db";
import { invalidId } from "@/lib/pricing-validation";
import { writeAudit } from "@/lib/audit";

const PERMISSION = "pricing.manage";

function invalidIdResponse() {
  return NextResponse.json(
    { error: { code: "INVALID_ID", message: "Invalid id format." } },
    { status: 400 },
  );
}

type Ctx = { params?: Promise<Record<string, unknown>> | Record<string, unknown> | undefined };

async function resolveId(ctx: Ctx): Promise<string> {
  const params = await (ctx?.params ?? {});
  return String(params.id ?? "");
}

function requireAuth(req: AuthedRequest) {
  const auth = req.auth as {
    roleNames?: string[];
    permissions?: string[];
  };
  if (
    !auth?.roleNames?.includes("SUPER_ADMIN") &&
    !auth?.permissions?.includes(PERMISSION)
  ) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: `Missing permission: ${PERMISSION}` } },
      { status: 403 },
    );
  }
  return null;
}

export const GET = withAuth(
  async (req, ctx: Ctx) => {
    const denied = await requireAuth(req);
    if (denied) return denied;

    const oid = safeObjectId(await resolveId(ctx));
    if (!oid) return invalidIdResponse();

    const coll = await collection("additional_fees");
    const doc = await coll.findOne({ _id: oid });
    if (!doc) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Additional fee not found." } }, { status: 404 });

    return NextResponse.json({
      id: String(doc._id),
      applicability: doc.applicability,
      referenceId: String(doc.referenceId),
      amount: doc.amount,
      currency: doc.currency,
      description: doc.description,
      effectiveFrom: doc.effectiveFrom,
      effectiveTo: doc.effectiveTo,
      isOptional: doc.isOptional,
      status: doc.status,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    });
  },
);

export const PATCH = withAuth(
  async (req: AuthedRequest, ctx: Ctx) => {
    const denied = await requireAuth(req);
    if (denied) return denied;

    const oid = safeObjectId(await resolveId(ctx));
    if (!oid) return invalidIdResponse();

    const coll = await collection("additional_fees");
    const existing = await coll.findOne({ _id: oid });
    if (!existing) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Additional fee not found." } }, { status: 404 });

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: { code: "BAD_REQUEST", message: "Invalid request body." } }, { status: 400 });
    }

    const update: Record<string, unknown> = { updatedAt: new Date() };
    if (body.applicability !== undefined) update.applicability = String(body.applicability);
    if (body.referenceId !== undefined) {
      const refOid = safeObjectId(String(body.referenceId));
      if (!refOid) return invalidIdResponse();
      update.referenceId = refOid;
    }
    if (body.amount !== undefined) {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount < 0) {
        return NextResponse.json({ error: { code: "BAD_REQUEST", message: "Amount must be a non-negative number." } }, { status: 400 });
      }
      update.amount = amount;
    }
    if (body.currency !== undefined) update.currency = String(body.currency);
    if (body.description !== undefined) update.description = typeof body.description === "string" ? body.description : null;
    if (body.effectiveFrom !== undefined) update.effectiveFrom = String(body.effectiveFrom);
    if (body.effectiveTo !== undefined) update.effectiveTo = body.effectiveTo === null || body.effectiveTo === "" ? null : String(body.effectiveTo);
    if (body.isOptional !== undefined) update.isOptional = body.isOptional === true;
    if (body.status !== undefined) update.status = String(body.status);

    await coll.updateOne({ _id: oid }, { $set: update });

    const updated = await coll.findOne({ _id: oid });

    await writeAudit({
      actorId: (req as AuthedRequest).auth?.userId ?? null,
      actorEmail: (req as AuthedRequest).auth?.email ?? null,
      entityType: "additional-fee",
      entityId: String(oid),
      action: "update",
      before: existing,
      after: updated,
    });

    return NextResponse.json({
      id: String(updated._id),
      applicability: updated.applicability,
      referenceId: String(updated.referenceId),
      amount: updated.amount,
      currency: updated.currency,
      description: updated.description,
      effectiveFrom: updated.effectiveFrom,
      effectiveTo: updated.effectiveTo,
      isOptional: updated.isOptional,
      status: updated.status,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    });
  },
);

export const DELETE = withAuth(
  async (req: AuthedRequest, ctx: Ctx) => {
    const denied = await requireAuth(req);
    if (denied) return denied;

    const oid = safeObjectId(await resolveId(ctx));
    if (!oid) return invalidIdResponse();

    const coll = await collection("additional_fees");
    const existing = await coll.findOne({ _id: oid });
    if (!existing) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Additional fee not found." } }, { status: 404 });

    await coll.deleteOne({ _id: oid });

    await writeAudit({
      actorId: (req as AuthedRequest).auth?.userId ?? null,
      actorEmail: (req as AuthedRequest).auth?.email ?? null,
      entityType: "additional-fee",
      entityId: String(oid),
      action: "delete",
      before: existing,
    });

    return NextResponse.json({ ok: true });
  },
);
