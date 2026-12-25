/**
 * GET  /api/certificates — list certificate records ({ items }) with optional
 *                          orderId / clientId filters, scoped by order access.
 * POST /api/certificates — create a certificate record for an order ({ certificate }).
 *
 * File bytes stay in MongoDB BSON on the certificate document; list responses
 * expose only file metadata (never the binary payload).
 */

import { NextResponse } from "next/server";
import { withAuth, checkOrderAccess, type AuthedRequest } from "@/middleware/auth";
import { collection, safeObjectId } from "@/lib/db";
import { resolvePrimaryRole } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";

function mapCert(c: any) {
  return {
    id: String(c._id),
    orderId: String(c.orderId ?? ""),
    status: c.status ?? "Not Issued",
    certificateNumber: c.certificateNumber ?? null,
    issuedAt: c.issuedAt ?? null,
    storageKey: c.file?.fileName ? String(c._id) : null,
    file: c.file
      ? {
          id: c.file.id,
          fileName: c.file.fileName,
          contentType: c.file.contentType,
          sizeBytes: c.file.sizeBytes,
          superseded: Boolean(c.file.superseded),
          uploadedAt: c.file.uploadedAt ?? null,
        }
      : null,
    createdAt: c.createdAt ?? null,
    updatedAt: c.updatedAt ?? null,
  };
}

export const GET = withAuth("documents.view", async (req: AuthedRequest) => {
  const auth = req.auth!;
  const url = new URL(req.url);
  const orderId = url.searchParams.get("orderId");
  const clientId = url.searchParams.get("clientId");

  const [certs, orders] = await Promise.all([
    (await collection("certificates")).find({}).sort({ createdAt: -1 }).toArray(),
    (await collection("orders")).find({}, { projection: { _id: 1, clientId: 1 } }).toArray() as any[],
  ]);
  const orderById = new Map(orders.map((o: any) => [String(o._id), o]));

  const isAdmin = resolvePrimaryRole(auth) === "SUPER_ADMIN" || resolvePrimaryRole(auth) === "ADMIN";
  const items = certs
    .filter((c: any) => {
      const order = orderById.get(String(c.orderId));
      if (!isAdmin) {
        if (!order || !checkOrderAccess(auth, order)) return false;
      }
      if (orderId && String(c.orderId) !== orderId) return false;
      if (clientId && String(order?.clientId ?? "") !== clientId) return false;
      return true;
    })
    .map(mapCert);

  return NextResponse.json({ items, total: items.length });
});

export const POST = withAuth("documents.review", async (req: AuthedRequest) => {
  const auth = req.auth!;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Invalid JSON body." } },
      { status: 400 },
    );
  }

  const orderOid = safeObjectId(body?.orderId);
  if (!orderOid) {
    return NextResponse.json(
      { error: { code: "INVALID_ID", message: "Valid orderId is required." } },
      { status: 400 },
    );
  }

  const orders = await collection("orders");
  const order = await orders.findOne({ _id: orderOid });
  if (!order) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Enrolment not found." } },
      { status: 404 },
    );
  }
  if (!checkOrderAccess(auth, order)) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Not authorized to access this order." } },
      { status: 403 },
    );
  }

  const certs = await collection("certificates");
  let cert = await certs.findOne({ orderId: orderOid });
  if (!cert) {
    const now = new Date();
    const doc = {
      orderId: orderOid,
      status: "Not Issued",
      createdAt: now,
      updatedAt: now,
    };
    const result = await certs.insertOne(doc as any);
    cert = { _id: result.insertedId, ...doc };
    await writeAudit({
      actorId: auth.userId,
      actorEmail: auth.email,
      entityType: "certificate",
      entityId: String(result.insertedId),
      action: "create",
      after: { orderId: String(orderOid), status: "Not Issued" },
    });
  }

  return NextResponse.json({ certificate: mapCert(cert) }, { status: 201 });
});
