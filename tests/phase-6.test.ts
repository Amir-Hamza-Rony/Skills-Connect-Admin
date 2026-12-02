/**
 * Phase 6 — Testing & QA
 *
 * Route guard penetration testing, payload inspection (zero margin leakage),
 * B2B candidate isolation, 100-Point ID gate, immutable snapshot verification.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { ObjectId } from "mongodb";

import { getDb } from "@/lib/db";
import { ROLE_PERMISSIONS } from "@/lib/permissions";
import { signAccessToken } from "@/lib/api-auth";
import { POST as createOrder, GET as listOrders } from "@/app/api/orders/route";
import { GET as getOrder } from "@/app/api/orders/[id]/route";
import { PATCH as setStatus } from "@/app/api/orders/[id]/status/route";
import {
  authedRequest,
  clearDb,
  seedClient,
  seedInvoice,
  seedQualification,
  seedRto,
  seedAgent,
  seedPriceCategory,
  seedPriceList,
  seedSupplierRoute,
  seedMapping,
  makeSuperAdminToken,
  makeBDCToken,
  makeB2BAgentToken,
  makeToken,
} from "./helpers";
import { applyFinancialVisibility } from "@/lib/financial-visibility";

function json(res: Response) {
  return res.json() as Promise<any>;
}

async function seedBaseline() {
  const clientId = await seedClient(undefined, "Test Client", "client@test.com", {
    id_points_verified: 100,
  });
  const qId = await seedQualification();
  const rId = await seedRto();
  const aId = await seedAgent();
  const cId = await seedPriceCategory();
  await seedPriceList(new ObjectId(), qId, cId, 5000, "AUD");
  await seedSupplierRoute(qId, aId, rId, 1500);
  await seedMapping(qId, rId);
  return { clientId, qId, rId, aId };
}

async function seedOrderWithPricing(overrides: Record<string, unknown> = {}) {
  const { clientId, qId, rId, aId } = await seedBaseline();
  const orderRes = await createOrder(
    authedRequest("POST", "/api/orders", {
      clientId: String(clientId),
      qualificationId: String(qId),
      salesAgentId: String(new ObjectId()),
      sourceAgentId: String(aId),
      rtoId: String(rId),
      sellingPrice: 5000,
      trueRtoCost: 1500,
      approvedInternalCost: 3000,
      b2bWholesalePrice: 4000,
      b2cRetailPrice: 5000,
    }),
  );
  const { order } = await json(orderRes);
  return { order, ...overrides };
}

async function GETOrders(token: string) {
  const { GET } = await import("@/app/api/orders/route");
  return GET(authedRequest("GET", "/api/orders", undefined, token));
}

async function GETInvoices(token: string) {
  const { GET } = await import("@/app/api/invoices/route");
  return GET(authedRequest("GET", "/api/invoices", undefined, token));
}

function makeCandidateToken(
  userId: string,
  email: string,
  channelType: "IN_HOUSE_B2C" | "EXTERNAL_BROKER" | null,
) {
  return signAccessToken({
    userId,
    name: "Candidate",
    email,
    full_name: "Candidate",
    role: "CANDIDATE",
    roleNames: ["CANDIDATE"],
    agency_name: null,
    b2b_tier: "SILVER",
    default_commission_pct: 0,
    channelType,
    permissions: ["clients.view", "documents.view", "orders.view"],
  });
}

/* =========================================================================
 * 1. Route guard penetration testing
 * =========================================================================*/

describe("Phase 6 — Route guard penetration testing", () => {
  beforeEach(async () => {
    await clearDb();
  });

  it("SALES_BDC cannot access qualifications management (403)", async () => {
    await seedBaseline();
    const token = makeToken(["SALES_BDC"], [
      "clients.view", "clients.manage", "orders.view", "orders.manage",
      "documents.view", "reports.view", "commissions.view",
    ]);
    const { GET } = await import("@/app/api/masters/[type]/route");
    const res = await GET(
      authedRequest("GET", "/api/masters/qualifications", undefined, token),
      { params: { type: "qualifications" } },
    );
    expect(res.status).toBe(403);
  });

  it("SALES_BDC cannot access RTO management (403)", async () => {
    await seedBaseline();
    const token = makeToken(["SALES_BDC"], [
      "clients.view", "clients.manage", "orders.view", "orders.manage",
      "documents.view", "reports.view", "commissions.view",
    ]);
    const { GET } = await import("@/app/api/masters/[type]/route");
    const res = await GET(
      authedRequest("GET", "/api/masters/rtos", undefined, token),
      { params: { type: "rtos" } },
    );
    expect(res.status).toBe(403);
  });

  it("SALES_BDC cannot access scopes management (403)", async () => {
    await seedBaseline();
    const token = makeToken(["SALES_BDC"], [
      "clients.view", "clients.manage", "orders.view", "orders.manage",
      "documents.view", "reports.view", "commissions.view",
    ]);
    const { GET } = await import("@/app/api/scopes/route");
    const res = await GET(
      authedRequest("GET", "/api/scopes", undefined, token),
      undefined,
    );
    expect(res.status).toBe(403);
  });

  it("EXTERNAL_BROKER cannot access scopes management (403)", async () => {
    await seedBaseline();
    const token = makeToken(["EXTERNAL_BROKER"], [
      "clients.view", "clients.manage", "orders.view", "documents.view", "reports.view",
    ]);
    const { GET } = await import("@/app/api/scopes/route");
    const res = await GET(
      authedRequest("GET", "/api/scopes", undefined, token),
      undefined,
    );
    expect(res.status).toBe(403);
  });

  it("SUPER_ADMIN can access all Phase 4/5 routes (not 403)", async () => {
    await seedBaseline();
    // Direct import checks that route modules exist and are guarded (not 403
    // due to missing permission). Some routes may return 404/400 for bogus
    // params, which is fine — they're not permission errors.
    const checks = [
      () => import("@/app/api/masters/[type]/route").then((m) =>
        m.GET(authedRequest("GET", "/api/test", undefined, makeSuperAdminToken()), { params: { type: "qualifications" } })
      ),
      () => import("@/app/api/masters/[type]/route").then((m) =>
        m.GET(authedRequest("GET", "/api/test", undefined, makeSuperAdminToken()), { params: { type: "rtos" } })
      ),
      () => import("@/app/api/scopes/route").then((m) =>
        m.GET(authedRequest("GET", "/api/test", undefined, makeSuperAdminToken()), undefined)
      ),
      () => import("@/app/api/enrolment-kits/route").then((m) =>
        m.GET(authedRequest("GET", "/api/test", undefined, makeSuperAdminToken()), undefined)
      ),
    ];
    for (const check of checks) {
      const res = await check();
      expect(res.status).not.toBe(403);
    }
  });

  it("Unauthenticated request returns 401 on orders API", async () => {
    await seedBaseline();
    const { GET } = await import("@/app/api/orders/route");
    const res = await GET(new Request("http://localhost/api/orders"));
    expect(res.status).toBe(401);
  });
});

/* =========================================================================
 * 2. Payload inspection — zero margin leakage
 * =========================================================================*/

describe("Phase 6 — Payload inspection (zero margin leakage)", () => {
  beforeEach(async () => {
    await clearDb();
  });

  it("trueRtoCost absent from JSON under SALES_BDC", async () => {
    const { order } = await seedOrderWithPricing();
    const token = makeToken(["SALES_BDC"], [
      "clients.view", "clients.manage", "orders.view", "orders.manage",
      "documents.view", "reports.view", "commissions.view",
    ]);
    const res = await GETOrders(token);
    expect(res.status).toBe(200);
    const body = await json(res);
    for (const o of body.orders) {
      expect(o.trueRtoCost).toBeUndefined();
      expect(o.snapTrueRtoCost).toBeUndefined();
      expect(o.supplierCostSnapshot).toBeUndefined();
    }
  });

  it("trueRtoCost absent from JSON under EXTERNAL_BROKER", async () => {
    const { order } = await seedOrderWithPricing();
    const token = makeToken(["EXTERNAL_BROKER"], [
      "clients.view", "clients.manage", "orders.view", "documents.view", "reports.view",
    ]);
    const res = await GETOrders(token);
    expect(res.status).toBe(200);
    const body = await json(res);
    for (const o of body.orders) {
      expect(o.trueRtoCost).toBeUndefined();
      expect(o.snapTrueRtoCost).toBeUndefined();
      expect(o.supplierCostSnapshot).toBeUndefined();
    }
  });

  it("trueRtoCost present under SUPER_ADMIN", async () => {
    const { order } = await seedOrderWithPricing();
    const res = await GETOrders(makeSuperAdminToken());
    const body = await json(res);
    const found = body.orders.find((o: any) => o.id === order.id);
    expect(found.trueRtoCost).toBe(1500);
    expect(found.snapTrueRtoCost).toBeNull(); // not yet RECEIVED
  });

  it("trueRtoCost present under ACCOUNTS", async () => {
    const { order } = await seedOrderWithPricing();
    const token = makeToken(["ACCOUNTS"], [
      "finance.view", "finance.manage", "qb.retry", "qb.manage",
      "reports.view", "orders.view", "documents.view", "commissions.view",
    ]);
    const res = await GETOrders(token);
    const body = await json(res);
    const found = body.orders.find((o: any) => o.id === order.id);
    expect(found.trueRtoCost).toBe(1500);
  });

  it("applyFinancialVisibility removes true_rto_cost from SALES_BDC", async () => {
    const auth: any = {
      userId: "bdc-1",
      email: "bdc@test.com",
      name: "BDC User",
      role: "SALES_BDC",
      roleNames: ["SALES_BDC"],
      channelType: "IN_HOUSE_B2C",
      permissions: [],
    };
    const item: any = {
      trueRtoCost: 1500,
      snapTrueRtoCost: 1500,
      supplierCostSnapshot: 1500,
      approvedInternalCost: 3000,
      sellingPrice: 5000,
      b2cRetailPrice: 5000,
    };
    const sanitized = applyFinancialVisibility(auth, item);
    expect(sanitized.trueRtoCost).toBeUndefined();
    expect(sanitized.snapTrueRtoCost).toBeUndefined();
    expect(sanitized.supplierCostSnapshot).toBeUndefined();
    expect(sanitized.approvedInternalCost).toBe(3000);
  });

  it("applyFinancialVisibility removes ALL cost layers except B2B wholesale from EXTERNAL_BROKER", async () => {
    const auth: any = {
      userId: "broker-1",
      email: "broker@test.com",
      name: "Broker User",
      role: "EXTERNAL_BROKER",
      roleNames: ["EXTERNAL_BROKER"],
      channelType: null,
      permissions: [],
    };
    const item: any = {
      trueRtoCost: 1500,
      approvedInternalCost: 3000,
      b2bWholesalePrice: 4000,
      b2cRetailPrice: 5000,
      sellingPrice: 5000,
    };
    const sanitized = applyFinancialVisibility(auth, item);
    expect(sanitized.trueRtoCost).toBeUndefined();
    expect(sanitized.approvedInternalCost).toBeUndefined();
    // EXTERNAL_BROKER sees assigned B2B wholesale tier
    expect(sanitized.b2bWholesalePrice).toBe(4000);
    expect(sanitized.b2cRetailPrice).toBeUndefined();
    expect(sanitized.sellingPrice).toBeUndefined();
  });
});

/* =========================================================================
 * 3. B2B candidate isolation
 * =========================================================================*/

describe("Phase 6 — B2B candidate isolation", () => {
  beforeEach(async () => {
    await clearDb();
  });

  it("CANDIDATE with EXTERNAL_BROKER channelType sees no pricing/invoice", async () => {
    const auth: any = {
      userId: "cand-1",
      email: "cand@test.com",
      name: "Candidate",
      role: "CANDIDATE",
      roleNames: ["CANDIDATE"],
      channelType: "EXTERNAL_BROKER",
      permissions: ["clients.view", "documents.view", "orders.view"],
    };
    const result = applyFinancialVisibility(auth, {
      trueRtoCost: 1500,
      sellingPrice: 5000,
      invoices: [{ invoiceNumber: "INV-1", total: 5000 }],
    });
    expect(result.trueRtoCost).toBeUndefined();
    expect(result.sellingPrice).toBeUndefined();
    expect(result.invoices).toBeUndefined();
  });

  it("CANDIDATE with IN_HOUSE_B2C channelType sees own invoice", async () => {
    const auth: any = {
      userId: "cand-1",
      email: "cand@test.com",
      name: "Candidate",
      role: "CANDIDATE",
      roleNames: ["CANDIDATE"],
      channelType: "IN_HOUSE_B2C",
      permissions: ["clients.view", "documents.view", "orders.view"],
    };
    const result = applyFinancialVisibility(auth, {
      trueRtoCost: 1500,
      sellingPrice: 5000,
      invoices: [{ invoiceNumber: "INV-1", total: 5000 }],
    });
    expect(result.trueRtoCost).toBeUndefined();
    expect(result.invoices).toBeDefined();
  });

  it("EXTERNAL_BROKER order gets EXTERNAL_B2B channelType", async () => {
    const { clientId, qId, rId, aId } = await seedBaseline();
    const token = makeToken(["EXTERNAL_BROKER"], [
      "clients.view", "clients.manage", "orders.view", "orders.manage",
      "documents.view", "reports.view",
    ]);
    const res = await createOrder(
      authedRequest("POST", "/api/orders", {
        clientId: String(clientId),
        qualificationId: String(qId),
        salesAgentId: String(new ObjectId()),
        sourceAgentId: String(aId),
        rtoId: String(rId),
        sellingPrice: 5000,
      }, token),
    );
    expect(res.status).toBe(201);
    const body = await json(res);
    expect(body.order.channelType).toBe("EXTERNAL_B2B");
  });
});

/* =========================================================================
 * 4. 100-Point ID gate
 * =========================================================================*/

describe("Phase 6 — 100-Point ID gate", () => {
  beforeEach(async () => {
    await clearDb();
  });

  it("RECEIVED transition blocked when id_points_verified < 100", async () => {
    const clientId = await seedClient(undefined, "Test Client", "client@test.com", {
      id_points_verified: 70,
    });
    const qId = await seedQualification();
    const rId = await seedRto();
    const aId = await seedAgent();
    const cId = await seedPriceCategory();
    await seedPriceList(new ObjectId(), qId, cId, 5000, "AUD");
    await seedSupplierRoute(qId, aId, rId, 1500);
    await seedMapping(qId, rId);

    const orderRes = await createOrder(
      authedRequest("POST", "/api/orders", {
        clientId: String(clientId),
        qualificationId: String(qId),
        salesAgentId: String(new ObjectId()),
        sourceAgentId: String(aId),
        rtoId: String(rId),
        sellingPrice: 5000,
      }),
    );
    const { order } = await json(orderRes);

    const res = await setStatus(
      authedRequest("PATCH", `/api/orders/${order.id}/status`, { status: "RECEIVED" }),
      { params: { id: order.id } },
    );
    expect(res.status).toBe(400);
    const body = await json(res);
    expect(body.error.code).toBe("ID_POINTS_NOT_VERIFIED");
  });

  it("RECEIVED transition allowed when id_points_verified >= 100", async () => {
    const clientId = await seedClient(undefined, "Test Client", "client@test.com", {
      id_points_verified: 100,
    });
    const qId = await seedQualification();
    const rId = await seedRto();
    const aId = await seedAgent();
    const cId = await seedPriceCategory();
    await seedPriceList(new ObjectId(), qId, cId, 5000, "AUD");
    await seedSupplierRoute(qId, aId, rId, 1500);
    await seedMapping(qId, rId);

    const orderRes = await createOrder(
      authedRequest("POST", "/api/orders", {
        clientId: String(clientId),
        qualificationId: String(qId),
        salesAgentId: String(new ObjectId()),
        sourceAgentId: String(aId),
        rtoId: String(rId),
        sellingPrice: 5000,
      }),
    );
    const { order } = await json(orderRes);

    const res = await setStatus(
      authedRequest("PATCH", `/api/orders/${order.id}/status`, { status: "RECEIVED" }),
      { params: { id: order.id } },
    );
    expect(res.status).toBe(200);
  });

  it("id_points_verified defaults below 100 for new client", async () => {
    const clientId = await seedClient();
    const db = await getDb();
    const client = await db.collection("clients").findOne({ _id: new ObjectId(clientId) });
    const idPoints = client?.id_points_verified ?? 0;
    expect(idPoints).toBeLessThan(100);
  });
});

/* =========================================================================
 * 5. Immutable snapshot verification
 * =========================================================================*/

describe("Phase 6 — Immutable snapshot verification", () => {
  beforeEach(async () => {
    await clearDb();
  });

  it("snapshots locked on RECEIVED are not altered by master price edits", async () => {
    const { order } = await seedOrderWithPricing();

    const statusRes = await setStatus(
      authedRequest("PATCH", `/api/orders/${order.id}/status`, { status: "RECEIVED" }),
      { params: { id: order.id } },
    );
    expect(statusRes.status).toBe(200);

    const orderRes = await GETOrders(makeSuperAdminToken());
    const body = await json(orderRes);
    const received = body.orders.find((o: any) => o.id === order.id);
    expect(received.snapTrueRtoCost).toBe(1500);
    expect(received.snapApprovedInternalCost).toBe(3000);
    expect(received.snapSalePrice).toBe(5000);
    expect(received.snapTotalBilled).toBe(5000);

    const db = await getDb();
    await db.collection("supplier-routes").updateOne(
      { qualificationId: new ObjectId(order.qualificationId) },
      { $set: { wholesaleCost: 9999 } },
    );

    const orderRes2 = await GETOrders(makeSuperAdminToken());
    const body2 = await json(orderRes2);
    const received2 = body2.orders.find((o: any) => o.id === order.id);
    expect(received2.snapTrueRtoCost).toBe(1500);
    expect(received2.snapApprovedInternalCost).toBe(3000);
    expect(received2.snapSalePrice).toBe(5000);
    expect(received2.snapTotalBilled).toBe(5000);
  });

  it("snapshots not present before RECEIVED status", async () => {
    const { order } = await seedOrderWithPricing();
    const orderRes = await GETOrders(makeSuperAdminToken());
    const body = await json(orderRes);
    const draft = body.orders.find((o: any) => o.id === order.id);
    expect(draft.snapTrueRtoCost).toBeNull();
    expect(draft.snapSalePrice).toBeNull();
  });

  it("IN_PROGRESS preserves RECEIVED snapshots", async () => {
    const { order } = await seedOrderWithPricing();

    await setStatus(
      authedRequest("PATCH", `/api/orders/${order.id}/status`, { status: "RECEIVED" }),
      { params: { id: order.id } },
    );
    await setStatus(
      authedRequest("PATCH", `/api/orders/${order.id}/status`, { status: "IN_PROGRESS" }),
      { params: { id: order.id } },
    );

    const orderRes = await GETOrders(makeSuperAdminToken());
    const body = await json(orderRes);
    const inProgress = body.orders.find((o: any) => o.id === order.id);
    expect(inProgress.status).toBe("IN_PROGRESS");
    expect(inProgress.snapTrueRtoCost).toBe(1500);
    expect(inProgress.snapSalePrice).toBe(5000);
  });

  it("DELIVERED preserves RECEIVED snapshots", async () => {
    const { order } = await seedOrderWithPricing();

    await setStatus(
      authedRequest("PATCH", `/api/orders/${order.id}/status`, { status: "RECEIVED" }),
      { params: { id: order.id } },
    );
    await setStatus(
      authedRequest("PATCH", `/api/orders/${order.id}/status`, { status: "IN_PROGRESS" }),
      { params: { id: order.id } },
    );
    await setStatus(
      authedRequest("PATCH", `/api/orders/${order.id}/status`, { status: "DELIVERED" }),
      { params: { id: order.id } },
    );

    const orderRes = await GETOrders(makeSuperAdminToken());
    const body = await json(orderRes);
    const delivered = body.orders.find((o: any) => o.id === order.id);
    expect(delivered.status).toBe("DELIVERED");
    expect(delivered.snapTrueRtoCost).toBe(1500);
    expect(delivered.snapSalePrice).toBe(5000);
  });
});

/* =========================================================================
 * 5. Candidate invoice scoping
 * =========================================================================*/

describe("Phase 6 — Candidate invoice scoping", () => {
  beforeEach(async () => {
    await clearDb();
  });

  async function seedInvoiceOrder(
    clientEmail: string,
    total: number,
  ): Promise<{ clientId: ObjectId; orderId: ObjectId }> {
    const clientId = await seedClient(undefined, "Test Client", clientEmail, {
      id_points_verified: 100,
    });
    const qId = await seedQualification();
    const rId = await seedRto();
    const aId = await seedAgent();
    const cId = await seedPriceCategory();
    await seedPriceList(new ObjectId(), qId, cId, 5000, "AUD");
    await seedSupplierRoute(qId, aId, rId, 1500);
    await seedMapping(qId, rId);
    const orderRes = await createOrder(
      authedRequest("POST", "/api/orders", {
        clientId: String(clientId),
        qualificationId: String(qId),
        salesAgentId: String(new ObjectId()),
        sourceAgentId: String(aId),
        rtoId: String(rId),
        sellingPrice: 5000,
      }),
    );
    const { order } = await json(orderRes);
    await seedInvoice(new ObjectId(), order.id, total);
    return { clientId, orderId: order.id };
  }

  it("B2C candidate gets own invoices with amounts", async () => {
    await seedInvoiceOrder("cand-b2c@test.com", 5000);
    const token = makeCandidateToken(
      "u1",
      "cand-b2c@test.com",
      "IN_HOUSE_B2C",
    );
    const res = await GETInvoices(token);
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.invoices.length).toBe(1);
    expect(body.invoices[0].invoiceNumber).toBeDefined();
    expect(body.invoices[0].total).toBe(5000);
  });

  it("B2B-channel candidate gets no invoice data", async () => {
    await seedInvoiceOrder("cand-b2b@test.com", 5000);
    const token = makeCandidateToken(
      "u2",
      "cand-b2b@test.com",
      "EXTERNAL_BROKER",
    );
    const res = await GETInvoices(token);
    expect(res.status).toBe(403);
    const body = await json(res);
    expect(body.error?.code).toBe("FORBIDDEN");
    // No invoice payload should be returned.
    expect(body.invoices).toBeUndefined();
  });

  it("candidate A cannot see candidate B invoices (cross-candidate denied)", async () => {
    await seedInvoiceOrder("cand-a@test.com", 5000);
    await seedInvoiceOrder("cand-b@test.com", 3000);

    const tokenA = makeCandidateToken(
      "uA",
      "cand-a@test.com",
      "IN_HOUSE_B2C",
    );
    const resA = await GETInvoices(tokenA);
    expect(resA.status).toBe(200);
    const bodyA = await json(resA);
    expect(bodyA.invoices).toHaveLength(1);
    expect(bodyA.invoices[0].total).toBe(5000);
    // Candidate A must not receive candidate B's invoice total.
    expect(bodyA.invoices.some((i: any) => i.total === 3000)).toBe(false);

    const tokenB = makeCandidateToken(
      "uB",
      "cand-b@test.com",
      "IN_HOUSE_B2C",
    );
    const resB = await GETInvoices(tokenB);
    expect(resB.status).toBe(200);
    const bodyB = await json(resB);
    expect(bodyB.invoices).toHaveLength(1);
    expect(bodyB.invoices[0].total).toBe(3000);
    expect(bodyB.invoices.some((i: any) => i.total === 5000)).toBe(false);
  });
});

/* =========================================================================
 * Fix C — ACCOUNTS read access to scopes endpoints (Manual v6.0 §6 row 2a)
 * Fix D — Staff-view margin = Tbilled − Capproved from the immutable snapshot
 * =========================================================================*/

describe("Fix C/D — ACCOUNTS scopes read + staff-view margin formula", () => {
  beforeEach(async () => {
    await clearDb();
  });

  async function seedScope(
    qualificationId: ObjectId,
    issuingRtoId: ObjectId,
    trueRtoCost = 1000,
    approvedInternalCost = 2000,
  ) {
    const db = await getDb();
    const result = await db.collection("rto_qualification_scopes").insertOne({
      qualificationId,
      issuingRtoId,
      deliveryMode: "CLASSROOM",
      trueRtoCost,
      approvedInternalCost,
      currency: "AUD",
      status: "active",
      effectiveFrom: new Date("2026-01-01"),
      effectiveTo: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return String(result.insertedId);
  }

  function accountsToken() {
    return makeToken(["ACCOUNTS"], ROLE_PERMISSIONS.ACCOUNTS);
  }

  /* ---------- Fix C: ACCOUNTS read access to the three scopes endpoints ---------- */

  it("ACCOUNTS GET /api/scopes returns 200 with trueRtoCost and approvedInternalCost", async () => {
    const qId = await seedQualification();
    const rId = await seedRto();
    const scopeId = await seedScope(qId, rId);
    const token = accountsToken();
    const { GET } = await import("@/app/api/scopes/route");
    const res = await GET(authedRequest("GET", "/api/scopes", undefined, token));
    expect(res.status).toBe(200);
    const body = await json(res);
    const item = (body.items ?? []).find((i: any) => i.id === scopeId);
    expect(item).toBeDefined();
    expect(item.trueRtoCost).toBe(1000);
    expect(item.approvedInternalCost).toBe(2000);
  });

  it("ACCOUNTS GET /api/scopes/[id] returns 200 with trueRtoCost and approvedInternalCost", async () => {
    const qId = await seedQualification();
    const rId = await seedRto();
    const scopeId = await seedScope(qId, rId);
    const token = accountsToken();
    const { GET } = await import("@/app/api/scopes/[id]/route");
    const res = await GET(
      authedRequest("GET", `/api/scopes/${scopeId}`, undefined, token),
      { params: { id: scopeId } },
    );
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.scope.trueRtoCost).toBe(1000);
    expect(body.scope.approvedInternalCost).toBe(2000);
  });

  it("ACCOUNTS GET /api/qualifications/[id]/scopes returns 200 with trueRtoCost and approvedInternalCost", async () => {
    const qId = await seedQualification();
    const rId = await seedRto();
    await seedScope(qId, rId);
    const token = accountsToken();
    const { GET } = await import("@/app/api/qualifications/[id]/scopes/route");
    const res = await GET(
      authedRequest("GET", `/api/qualifications/${qId}/scopes`, undefined, token),
      { params: { id: qId } },
    );
    expect(res.status).toBe(200);
    const body = await json(res);
    const item = (body.items ?? []).find((i: any) => i.approvedInternalCost === 2000);
    expect(item).toBeDefined();
    expect(item.trueRtoCost).toBe(1000);
    expect(item.approvedInternalCost).toBe(2000);
  });

  /* ---------- Fix D: staff-view margin = Tbilled − Capproved from snapshot ---------- */

  it("staff-view margin = Tbilled − Capproved from snapshot (5000 − 3000 = 2000)", async () => {
    const { order } = await seedOrderWithPricing();

    // Lock the order so the snapshot fields are written:
    // snapTotalBilled = sellingPrice + feeTotal = 5000,
    // snapApprovedInternalCost = 3000.
    await setStatus(
      authedRequest("PATCH", `/api/orders/${order.id}/status`, { status: "RECEIVED" }),
      { params: { id: order.id } },
    );

    const token = accountsToken();
    const res = await getOrder(
      authedRequest("GET", `/api/orders/${order.id}`, undefined, token),
      { params: { id: order.id } },
    );
    expect(res.status).toBe(200);
    const body = await json(res);
    // Staff-view margin follows Manual v6.0 §6 Channel B: Tbilled − Capproved.
    expect(body.grossMargin).toBe(2000);
  });

  it("staff-view margin for DRAFT order = live Tbilled − live Capproved (5000 + 0 − 3000 = 2000)", async () => {
    const { order } = await seedOrderWithPricing();

    // DRAFT order: no snapshot fields yet. Live Tbilled = sellingPrice + feeTotal = 5000 + 0 = 5000.
    // Live Capproved = approvedInternalCost = 3000. Margin = 5000 − 3000 = 2000.
    // (Snapshot fields are only populated on the orders list route / after RECEIVED.)

    const token = accountsToken();
    const res = await getOrder(
      authedRequest("GET", `/api/orders/${order.id}`, undefined, token),
      { params: { id: order.id } },
    );
    expect(res.status).toBe(200);
    const body = await json(res);
    // DRAFT branch: live Tbilled − live Capproved, NOT supplierCostSnapshot.
    expect(body.grossMargin).toBe(2000);
  });
});
