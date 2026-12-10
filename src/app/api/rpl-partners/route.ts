/**
 * GET /api/rpl-partners — list RTO partners with search/filter/pagination
 * POST /api/rpl-partners — create RTO partner with duplicate code prevention
 *
 * Requires `rplPartners.view` (list) or `rplPartners.manage` (create).
 *
 * Section 6 fields stored on the record: companyName, tradingName, abn,
 * contactPerson, mobileNumber, whatsAppNumber, emailAddress, website, note
 * plus qualificationIds (partner-attached qualifications, Section 4).
 * Legacy fields (partnerCode, legalName, email, phone, address, notes, status)
 * are still accepted and preserved on stored records — nothing is deleted.
 */

import { NextResponse } from "next/server";
import { withAuth, type AuthedRequest } from "@/middleware/auth";
import { collection, safeObjectId } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { normalizeCode } from "@/lib/master-validation";

const LIST_PERM = "rplPartners.view";
const WRITE_PERM = "rplPartners.manage";

const VALID_STATUSES = new Set(["active", "inactive"]);

// Canonical stored fields and every legacy alias the API still accepts.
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

export const GET = withAuth(LIST_PERM,
  async (req: AuthedRequest) => {
    const { searchParams } = req.nextUrl;
    const page = Math.max(1, Number(searchParams.get("page") ?? 1));
    const pageSize = Math.min(Math.max(1, Number(searchParams.get("pageSize") ?? 50)), 200);
    const search = (searchParams.get("search") ?? "").trim();
    const status = (searchParams.get("status") ?? "").trim();

    const coll = await collection("rpl_partners");
    const filter: Record<string, unknown> = {};
    if (status) filter.status = status;
    if (search) {
      const regex = new RegExp(String(search), "i");
      filter.$or = TEXT_FIELDS.map((field) => ({ [field]: regex }));
    }

    const [docs, total] = await Promise.all([
      coll
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray(),
      coll.countDocuments(filter),
    ]);

    return NextResponse.json({
      items: docs.map(mapDoc),
      total,
      page,
      pageSize,
      pages: Math.max(1, Math.ceil(total / pageSize)),
    });
  },
);

export const POST = withAuth(WRITE_PERM,
  async (req: AuthedRequest) => {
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

    // Partner code stays optional: generate one when the caller does not supply
    // one, so the Add RTO Partner form (9 visible fields) never needs it.
    let partnerCode = trimStr(body.partnerCode);
    if (partnerCode) partnerCode = normalizeCode(partnerCode);
    if (!partnerCode) {
      partnerCode = `RTO-${Date.now().toString(36).toUpperCase()}`;
    }

    const coll = await collection("rpl_partners");
    const existing = await coll.findOne({ partnerCode });
    if (existing) {
      return NextResponse.json(
        { error: { code: "CONFLICT", message: `Partner code ${partnerCode} already exists.` } },
        { status: 409 },
      );
    }

    // companyName is the primary Section 6 identifier, but legacy callers (and
    // existing tests) send partnerCode + legalName without it. Fall back so
    // stored data is never lost and the record always has a displayable name.
    const companyName =
      trimStr(body.companyName) ?? trimStr(body.legalName) ?? partnerCode;

    const qualificationIds = Array.isArray(body.qualificationIds)
      ? body.qualificationIds
          .filter((id: unknown) => typeof id === "string" && id.trim() !== "")
          .map((id: string) => id.trim())
      : [];

    const status = VALID_STATUSES.has(String(body.status ?? "active"))
      ? String(body.status)
      : "active";
    const now = new Date();

    const stored: Record<string, unknown> = {
      partnerCode,
      companyName,
      legalName: trimStr(body.legalName),
      tradingName: trimStr(body.tradingName),
      abn: trimStr(body.abn),
      contactPerson: trimStr(body.contactPerson),
      mobileNumber: trimStr(body.mobileNumber),
      whatsAppNumber: trimStr(body.whatsAppNumber),
      emailAddress: trimStr(body.emailAddress ?? body.email),
      website: trimStr(body.website),
      note: trimStr(body.note ?? body.notes),
      qualificationIds,
      status,
      createdAt: now,
      updatedAt: now,
    };

    // Mirror legacy aliases so pre-rename data is never lost and older
    // callers keep working.
    if (body.email !== undefined && body.emailAddress === undefined) stored.email = stored.emailAddress;
    if (body.notes !== undefined && body.note === undefined) stored.notes = stored.note;

    const result = await coll.insertOne(stored);

    await writeAudit({
      actorId: auth.userId,
      actorEmail: auth.email,
      entityType: "rpl_partner",
      entityId: String(result.insertedId),
      action: "create",
      before: null,
      after: { partnerCode, companyName, status },
    });

    return NextResponse.json(
      { rplPartner: { id: String(result.insertedId), ...stored } },
      { status: 201 },
    );
  },
);
