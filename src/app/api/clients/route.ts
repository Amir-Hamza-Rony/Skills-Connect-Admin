/**
 * GET /api/clients — list clients (requires clients.view)
 * POST /api/clients — create client (requires clients.manage)
 */

import { NextResponse } from "next/server";
import { withAuth, checkClientAccess, getAccessibleClientIds, type AuthedRequest } from "@/middleware/auth";
import { collection } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import {
  isClientEmailUnique,
  isValidDateString,
  isValidEmail,
  isValidObjectIdString,
  normalizeAddresses,
  normalizeContacts,
  normalizeEmail,
  normalizeOptionalString,
  referencedClientExists,
  toPublicClient,
} from "@/lib/client-validation"
import { unobject } from "@/lib/format";

export const GET = withAuth("clients.view",
  async (req) => {
    const auth = (req as AuthedRequest).auth!;
    const clientsColl = await collection("clients");
    const search = req.nextUrl.searchParams.get("search")?.trim() ?? "";
    const pageParam = req.nextUrl.searchParams.get("page");
    const pageSizeParam = req.nextUrl.searchParams.get("pageSize");
    const wantsPaging = pageParam !== null || pageSizeParam !== null;
    const filter: Record<string, unknown> = {};
    if (search) {
      const escape = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$and = search
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 5)
        .map((term) => {
          const rx = { $regex: escape(term), $options: "i" };
          return {
            $or: [
              { legalName: rx },
              { preferredName: rx },
              { givenNames: rx },
              { surname: rx },
              { email: rx },
              { phone: rx },
              { courseName: rx },
            ],
          };
        });
      // Never let a literal "[object Object]" garbage value be a search hit,
      // so searching "object" does not surface the 18 rows that carry it.
      filter.$nor = [
        { legalName: { $regex: /\[object object\]/i } },
        { preferredName: { $regex: /\[object object\]/i } },
        { givenNames: { $regex: /\[object object\]/i } },
        { surname: { $regex: /\[object object\]/i } },
        { email: { $regex: /\[object object\]/i } },
        { phone: { $regex: /\[object object\]/i } },
      ];
    }
    const docs = await clientsColl.find(filter).sort({ createdAt: -1 }).toArray();

    // Client access is derived from orders the user actually owns, never from
    // a client field compared against the user id (different id spaces).
    const accessibleClientIds = await getAccessibleClientIds(auth);
    const scoped = accessibleClientIds === null
      ? docs
      : docs.filter((c: any) => checkClientAccess(auth, c, accessibleClientIds));

    const page = Math.max(1, Math.floor(Number(pageParam ?? 1)) || 1);
    const pageSize = Math.min(Math.max(Math.floor(Number(pageSizeParam ?? 50)) || 50, 1), 200);
    const paged = wantsPaging ? scoped.slice((page - 1) * pageSize, page * pageSize) : scoped;

    return NextResponse.json({
      clients: paged.map((c: any) => ({
        id: String(c._id),
        legalName: c.legalName,
        preferredName: c.preferredName,
        // M2 canonical name fields.
        givenNames: c.givenNames ?? null,
        surname: c.surname ?? null,
        email: unobject(c.email),
        phone: c.phone,
        status: c.status,
        sourceAgentId: c.sourceAgentId ?? null,
        notes: c.notes,
        createdAt: c.createdAt,
        // 100-Point ID verification total (non-PII) — used by the staff drawer.
        idPointsVerified: c.id_points_verified ?? null,
        // M2 applicant profile fields.
        courseName: c.courseName ?? null,
        enrolmentDate: c.enrolmentDate ?? null,
        gender: c.gender ?? null,
        nationality: c.nationality ?? null,
        emergencyContact: c.emergencyContact ?? null,
        citizenResident: c.citizenResident ?? null,
        services: c.services ?? null,
      })),
      total: scoped.length,
      page: wantsPaging ? page : 1,
      pageSize: wantsPaging ? pageSize : scoped.length,
      pages: wantsPaging ? Math.max(1, Math.ceil(scoped.length / pageSize)) : 1,
    });
  },
);

export const POST = withAuth("clients.manage",
  async (req) => {
    const auth = (req as AuthedRequest).auth!;
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: { code: "BAD_REQUEST", message: "Invalid request body." } }, { status: 400 });
    }

    const bodyLegalName = typeof body.legalName === "string" ? body.legalName.trim() : "";
    const givenNames = normalizeOptionalString(body.givenNames);
    const surname = normalizeOptionalString(body.surname);
    // Backward-compat: canonical givenNames/surname compose the stored legalName.
    const legalName = (givenNames || surname)
      ? [givenNames, surname].filter(Boolean).join(" ").trim()
      : bodyLegalName;
    const email = normalizeEmail(body.email);
    if (!legalName) {
      return NextResponse.json({ error: { code: "BAD_REQUEST", message: "Name and email required." } }, { status: 400 });
    }
    if (!isValidEmail(email)) {
      return NextResponse.json({ error: { code: "BAD_REQUEST", message: "Invalid email format." } }, { status: 400 });
    }

    // Objective validation only. No enum for status/visa (B6/B7), no USI regex,
    // and no DB-level email uniqueness — app-level dedupe matches B11.
    const dob = normalizeOptionalString(body.dob);
    if (dob !== null && !isValidDateString(dob)) {
      return NextResponse.json({ error: { code: "BAD_REQUEST", message: "Invalid dob." } }, { status: 400 });
    }
    const referredByStudentId = normalizeOptionalString(body.referredByStudentId);
    if (referredByStudentId !== null) {
      if (!isValidObjectIdString(referredByStudentId) || !(await referencedClientExists(referredByStudentId))) {
        return NextResponse.json({ error: { code: "BAD_REQUEST", message: "Invalid referredByStudentId." } }, { status: 400 });
      }
    }

    const clients = await collection("clients");
    if (!(await isClientEmailUnique(email))) {
      return NextResponse.json({ error: { code: "CONFLICT", message: "Applicant with this email already exists." } }, { status: 409 });
    }

    const now = new Date();
    const doc: Record<string, unknown> = {
      legalName: legalName,
      preferredName: normalizeOptionalString(body.preferredName) ?? "",
      // M2 canonical name fields.
      givenNames,
      surname,
      email,
      phone: normalizeOptionalString(body.phone) ?? "",
      contacts: normalizeContacts(body.contacts),
      addresses: normalizeAddresses(body.addresses),
      status: normalizeOptionalString(body.status) ?? "Prospect",
      sourceAgentId: normalizeOptionalString(body.sourceAgentId),
      notes: typeof body.notes === "string" ? body.notes : "",
      // PII persisted; not returned until B8 decides role visibility.
      dob,
      usiNumber: normalizeOptionalString(body.usiNumber),
      visaStatus: normalizeOptionalString(body.visaStatus),
      referredByStudentId,
      externalReferrerName: normalizeOptionalString(body.externalReferrerName),
      // M2 applicant profile fields.
      courseName: normalizeOptionalString(body.courseName),
      enrolmentDate: normalizeOptionalString(body.enrolmentDate),
      gender: body.gender === "Male" || body.gender === "Female" || body.gender === "Other" ? body.gender : null,
      nationality: normalizeOptionalString(body.nationality),
      emergencyContact: (() => {
        const ec = body.emergencyContact;
        if (!ec || typeof ec !== "object") return null;
        return {
          name: normalizeOptionalString((ec as any).name),
          relationship: normalizeOptionalString((ec as any).relationship),
          mobile: normalizeOptionalString((ec as any).mobile),
        };
      })(),
      citizenResident: body.citizenResident === "Yes" || body.citizenResident === "No" ? body.citizenResident : null,
      services: Array.isArray(body.services) ? body.services.filter((s: unknown) => typeof s === "string") : null,
      createdAt: now,
      updatedAt: now,
    };

    let insertedId;
    try {
      const result = await clients.insertOne(doc);
      insertedId = result.insertedId;
    } catch (err: any) {
      // The M1.2 unique partial index on usiNumber can reject a duplicate value.
      if (err?.code === 11000) {
        return NextResponse.json({ error: { code: "CONFLICT", message: "A client with this email or USI already exists." } }, { status: 409 });
      }
      throw err;
    }

    const client = toPublicClient({ _id: insertedId, ...doc });
    await writeAudit({
      actorId: auth.userId,
      actorEmail: auth.email,
      entityType: "client",
      entityId: String(insertedId),
      action: "create",
      after: client,
    });

    return NextResponse.json({ client }, { status: 201 });
  },
);
