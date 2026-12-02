/**
 * Phase 6b — GET /api/finance/rto-bills regression tests.
 *
 * Separate it() blocks: SUPER_ADMIN 200 with totals, ACCOUNTS 200,
 * SALES_BDC 403, EXTERNAL_BROKER 403. Grand total must equal the sum of
 * snapTrueRtoCost over non-Draft orders in the fixture.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { ObjectId } from "mongodb";

import { getDb } from "@/lib/db";
import { signAccessToken } from "@/lib/api-auth";
import { GET as rtoBills } from "@/app/api/finance/rto-bills/route";
import {
  authedRequest,
  clearDb,
  seedClient,
  seedOrder,
  seedRto,
  seedQualification,
  makeSuperAdminToken,
  makeBDCToken,
  makeB2BAgentToken,
} from "./helpers";

function json(res: Response) {
  return res.json() as Promise<any>;
}

function makeAccountsToken() {
  return signAccessToken({
    userId: "test-accounts-1",
    name: "Accounts User",
    email: "accounts@test.com",
    full_name: "Accounts User",
    role: "ACCOUNTS",
    roleNames: ["ACCOUNTS"],
    agency_name: null,
    b2b_tier: null,
    default_commission_pct: 0,
    permissions: ["finance.view", "finance.manage", "reports.view"],
  });
}

async function seedBaseline() {
  const db = await getDb();
  const clientId = await seedClient(undefined, "RB Client", "rb@test.com");
  const rtoId = await seedRto();
  const qualId = await seedQualification();
  return { clientId, rtoId, qualId };
}

async function call(token: string) {
  return rtoBills(authedRequest("GET", "/api/finance/rto-bills", undefined, token));
}

describe("GET /api/finance/rto-bills", () => {
  beforeEach(async () => {
    await clearDb();
  });

  it("SUPER_ADMIN: 200 with grand total equal to sum of snapTrueRtoCost over non-Draft orders", async () => {
    const { clientId, rtoId, qualId } = await seedBaseline();
    const db = await getDb();

    const nonDraft1 = new ObjectId();
    const nonDraft2 = new ObjectId();
    const draftOrder = new ObjectId();
    await db.collection("orders").insertMany([
      {
        _id: nonDraft1,
        clientId,
        qualificationId: qualId,
        rtoId,
        status: "DELIVERED",
        sellingPrice: 5000,
        supplierCostSnapshot: 2000,
        snapTrueRtoCost: 1800,
        currency: "AUD",
        history: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        _id: nonDraft2,
        clientId,
        qualificationId: qualId,
        rtoId,
        status: "IN_PROGRESS",
        sellingPrice: 4000,
        supplierCostSnapshot: 1500,
        snapTrueRtoCost: 1200,
        currency: "AUD",
        history: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        _id: draftOrder,
        clientId,
        qualificationId: qualId,
        rtoId,
        status: "DRAFT",
        sellingPrice: 9000,
        supplierCostSnapshot: 3000,
        snapTrueRtoCost: 5000,
        currency: "AUD",
        history: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const res = await call(makeSuperAdminToken());
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.count).toBe(2);
    expect(body.grandTotal).toBe(3000); // 1800 + 1200, Draft excluded
    expect(body.items.length).toBe(2);
    for (const item of body.items) {
      expect(item.status).not.toBe("DRAFT");
    }
  });

  it("ACCOUNTS: 200 with totals", async () => {
    await seedBaseline();
    const db = await getDb();
    const [clientId, rtoId, qualId] = [
      (await db.collection("clients").findOne({}))!._id,
      (await db.collection("rtos").findOne({}))!._id,
      (await db.collection("qualifications").findOne({}))!._id,
    ];
    await db.collection("orders").insertOne({
      _id: new ObjectId(),
      clientId,
      qualificationId: qualId,
      rtoId,
      status: "DELIVERED",
      sellingPrice: 5000,
      supplierCostSnapshot: 2000,
      snapTrueRtoCost: 1800,
      currency: "AUD",
      history: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await call(makeAccountsToken());
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.grandTotal).toBe(1800);
  });

  it("SALES_BDC: 403 (True RTO Cost is full-financial-access only)", async () => {
    await seedBaseline();
    const res = await call(makeBDCToken());
    expect(res.status).toBe(403);
  });

  it("EXTERNAL_BROKER: 403 (True RTO Cost is full-financial-access only)", async () => {
    await seedBaseline();
    const res = await call(makeB2BAgentToken());
    expect(res.status).toBe(403);
  });
});
