/**
 * GET /api/documents — single-endpoint scoping (Phase 4).
 *
 * Separate it() blocks: SUPER_ADMIN sees all, BDC sees only own,
 * broker sees only own. Each block seeds its own orders/documents and
 * calls the route handler directly (in-memory test DB via tests/setup.ts).
 */

import { NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import {
  clearDb,
  makeBDCToken,
  makeB2BAgentToken,
  makeSuperAdminToken,
} from "./helpers";

const BDC_1 = "dl-bdc-1";
const BDC_2 = "dl-bdc-2";
const BROKER_1 = "dl-broker-1";

async function seedClient(id: ObjectId) {
  const db = await getDb();
  await db.collection("clients").insertOne({
    _id: id,
    legalName: "Applicant",
    email: `client-${id.toString().slice(-6)}@test.com`,
    contacts: [],
    addresses: [],
    status: "active",
    sourceAgentId: null,
    notes: "",
    createdAt: new Date(),
  });
  return id;
}

async function seedOrder(
  owner: "bdc" | "broker" | "admin",
  userId: string,
): Promise<{ id: ObjectId; clientId: ObjectId }> {
  const db = await getDb();
  const clientId = await seedClient(new ObjectId());
  const _id = new ObjectId();
  const order: Record<string, unknown> = {
    _id,
    clientId,
    qualificationId: new ObjectId(),
    salesAgentId: new ObjectId(),
    sourceAgentId: new ObjectId(),
    rtoId: new ObjectId(),
    status: "New",
    evidenceStatus: "Not Started",
    rtoSubmissionStatus: "Not Ready",
    certificateStatus: "Not Issued",
    sellingPrice: 5000,
    supplierCostSnapshot: 0,
    otherCost: 0,
    currency: "AUD",
    history: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  if (owner === "bdc") order.bdc_id = userId;
  if (owner === "broker") order.b2b_agent_id = userId;
  await db.collection("orders").insertOne(order);
  return { id: _id, clientId };
}

async function seedDocument(orderId: ObjectId, clientId: ObjectId): Promise<ObjectId> {
  const db = await getDb();
  const _id = new ObjectId();
  await db.collection("documents").insertOne({
    _id,
    orderId,
    clientId,
    type: "Identification",
    version: 1,
    fileName: "id.pdf",
    contentType: "application/pdf",
    sizeBytes: 4,
    status: "Received",
    receivedAt: new Date(),
    createdAt: new Date(),
  });
  return _id;
}

function req(token: string) {
  return new NextRequest("http://localhost/api/documents", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function docIds(res: Response) {
  const body = await res.json();
  return (body.documents as { orderId: string }[]).map((d) => d.orderId);
}

beforeEach(async () => {
  await clearDb();
});

describe("GET /api/documents — single-endpoint scoping", () => {
  it("SUPER_ADMIN sees all documents across all orders", async () => {
    const o1 = await seedOrder("bdc", BDC_1);
    const o2 = await seedOrder("bdc", BDC_2);
    const o3 = await seedOrder("broker", BROKER_1);
    const o4 = await seedOrder("admin", "nobody"); // ownerless: admin-only
    await seedDocument(o1.id, o1.clientId);
    await seedDocument(o1.id, o1.clientId);
    await seedDocument(o2.id, o2.clientId);
    await seedDocument(o3.id, o3.clientId);
    await seedDocument(o4.id, o4.clientId);

    const { GET } = await import("@/app/api/documents/route");
    const res = await GET(req(makeSuperAdminToken()));
    expect(res.status).toBe(200);
    expect(await docIds(res)).toHaveLength(5);
  });

  it("BDC sees only documents on its own orders", async () => {
    const own1 = await seedOrder("bdc", BDC_1);
    const own2 = await seedOrder("bdc", BDC_1);
    const other = await seedOrder("bdc", BDC_2);
    await seedDocument(own1.id, own1.clientId);
    await seedDocument(own2.id, own2.clientId);
    await seedDocument(other.id, other.clientId);

    const { GET } = await import("@/app/api/documents/route");
    const res = await GET(req(makeBDCToken(BDC_1)));
    expect(res.status).toBe(200);
    const ids = await docIds(res);
    expect(ids).toHaveLength(2);
    expect(ids).toEqual(expect.arrayContaining([String(own1.id), String(own2.id)]));
    expect(ids).not.toContain(String(other.id));
  });

  it("broker sees only documents on its own orders; other-owned orders absent", async () => {
    const own = await seedOrder("broker", BROKER_1);
    const otherBdc = await seedOrder("bdc", BDC_2);
    await seedDocument(own.id, own.clientId);
    await seedDocument(otherBdc.id, otherBdc.clientId);

    const { GET } = await import("@/app/api/documents/route");
    const res = await GET(req(makeB2BAgentToken(BROKER_1)));
    expect(res.status).toBe(200);
    const ids = await docIds(res);
    expect(ids).toHaveLength(1);
    expect(ids[0]).toBe(String(own.id));
    // Spot check: a known other-owned order id is absent.
    expect(ids).not.toContain(String(otherBdc.id));
  });
});
