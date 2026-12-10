/**
 * GET /api/rpl-partners/[id] — get an RTO partner
 * PATCH /api/rpl-partners/[id] — update an RTO partner
 * DELETE /api/rpl-partners/[id] — deactivate an RTO partner (soft delete via status)
 *
 * Requires `rplPartners.view` (get) or `rplPartners.manage` (update/delete).
 *
 * Section 6 fields stored on the record: companyName, tradingName, abn,
 * contactPerson, mobileNumber, whatsAppNumber, emailAddress, website, note
 * plus qualificationIds. Legacy aliases (email, notes, partnerCode, legalName,
 * phone, address) are still accepted and preserved — nothing is deleted.
 */

import { NextResponse } from "next/server";
import { withAuth, type AuthedRequest } from "@/middleware/auth";
import { collection, safeObjectId } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { normalizeCode } from "@/lib/master-validation";

const VIEW_PERM = "rplPartners.view";
const WRITE_PERM = "rplPartners.manage";

const VALID_STATUSES = new Set(["active", "inactive"]);

const TEXT_FIELDS = [
  "companyName",
  "tradingName",
  "abn",
  "contactPerson",
  "mobileNumber",
  "whatsAppNumber",
  "emailAddress",
  "website",
  "note",
  "partnerCode",
  "legalName",
  "email",
  "phone",
  "address",
  "notes",
];

function invalidId() {
  return NextResponse.json(
    { error: { code: "INVALID_ID", message: "Invalid id format." } },
    { status: 400 },
  );
}

function trimStr(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

function mapDoc(d: any) {
  return {
    id: String(d._id),
    ...d,
  };
}

export const GET = withAuth(VIEW_PERM,
  async (req: AuthedRequest, { params }: { params?: Promise<{ id?: string }> | { id?: string } | undefined }) => {
    const resolvedParams = await (params ?? {});
    const masterId = safeObjectId(resolvedParams?.id);
    if (!masterId) return invalidId();

    const coll = await collection("rpl_partners");
    const doc = await coll.findOne({ _id: masterId });
    if (!doc) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "RTO partner not found." } },
        { status: 404 },
      );
    }
    return NextResponse.json({ rplPartner: mapDoc(doc) });
  },
);

export const PATCH = withAuth(WRITE_PERM,
  async (req: AuthedRequest, { params }: { params?: Promise<{ id?: string }> | { id?: string } | undefined }) => {
    const resolvedParams = await (params ?? {});
    const masterId = safeObjectId(resolvedParams?.id);
    if (!masterId) return invalidId();

    const auth = req.auth!;
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Invalid request body." } },
        { status: 400 },
      );
    }

    const coll = await collection("rpl_partners");
    const existing = await coll.findOne({ _id: masterId });
    if (!existing) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "RTO partner not found." } },
        { status: 404 },
      );
    }

    const before = { partnerCode: existing.partnerCode, companyName: existing.companyName, status: existing.status };
    const update: Record<string, unknown> = { updatedAt: new Date() };

    if (body.partnerCode !== undefined) {
      const code = trimStr(body.partnerCode);
      if (!code) {
        return NextResponse.json(
          { error: { code: "BAD_REQUEST", message: "Partner code must not be empty." } },
          { status: 400 },
        );
      }
      const normalized = normalizeCode(code);
      const dup = await coll.findOne({ partnerCode: normalized, _id: { $ne: masterId } });
      if (dup) {
        return NextResponse.json(
          { error: { code: "CONFLICT", message: `Partner code ${code} already exists.` } },
          { status: 409 },
        );
      }
      update.partnerCode = normalized;
    }
    for (const field of TEXT_FIELDS) {
      if (body[field] !== undefined) update[field] = trimStr(body[field]);
    }
    // Canonical -> legacy mirror (and vice versa) so neither name loses data.
    if (body.emailAddress !== undefined && body.email === undefined) update.email = update.emailAddress;
    if (body.email !== undefined && body.emailAddress === undefined) update.emailAddress = update.email;
    if (body.note !== undefined && body.notes === undefined) update.notes = update.note;
    if (body.notes !== undefined && body.note === undefined) update.note = update.notes;
    if (Array.isArray(body.qualificationIds)) {
      update.qualificationIds = body.qualificationIds
        .filter((id: unknown) => typeof id === "string" && id.trim() !== "")
        .map((id: string) => id.trim());
    }
    if (body.status !== undefined) {
      if (!VALID_STATUSES.has(String(body.status))) {
        return NextResponse.json(
          { error: { code: "BAD_REQUEST", message: "Invalid status." } },
          { status: 400 },
        );
      }
      update.status = String(body.status);
    }

    await coll.updateOne({ _id: masterId }, { $set: update });
    const updated = await coll.findOne({ _id: masterId });

    await writeAudit({
      actorId: auth.userId,
      actorEmail: auth.email,
      entityType: "rpl_partner",
      entityId: String(masterId),
      action: "update",
      before,
      after: { partnerCode: updated?.partnerCode, companyName: updated?.companyName, status: updated?.status },
    });

    return NextResponse.json({ rplPartner: mapDoc(updated!) });
  },
);

export const DELETE = withAuth(WRITE_PERM,
  async (req: AuthedRequest, { params }: { params?: Promise<{ id?: string }> | { id?: string } | undefined }) => {
    const resolvedParams = await (params ?? {});
    const masterId = safeObjectId(resolvedParams?.id);
    if (!masterId) return invalidId();

    const auth = req.auth!;
    const coll = await collection("rpl_partners");
    const existing = await coll.findOne({ _id: masterId });
    if (!existing) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "RTO partner not found." } },
        { status: 404 },
      );
    }

    // Soft delete: set status to inactive instead of removing the record,
    // preserving historical references on orders.
    await coll.updateOne({ _id: masterId }, { $set: { status: "inactive", updatedAt: new Date() } });

    await writeAudit({
      actorId: auth.userId,
      actorEmail: auth.email,
      entityType: "rpl_partner",
      entityId: String(masterId),
      action: "deactivate",
      before: { status: existing.status },
      after: { status: "inactive" },
    });

    return NextResponse.json({ ok: true });
  },
);
