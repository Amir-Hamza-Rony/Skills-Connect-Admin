/**
 * GET /api/orders — list orders (requires orders.view)
 * POST /api/orders — create order (requires orders.manage)
 *
 * The supplier cost snapshot is captured server-side from the active supplier
 * route at order creation time. The client never sends a supplier cost, so it
 * cannot be invented or overwritten. Existing orders retain their original
 * snapshot; supplier price changes (new/expired routes) never touch them.
 */

import { NextResponse } from "next/server";
import { withAuth } from "@/middleware/auth";
import type { AuthedRequest } from "@/middleware/auth";
import { collection, safeObjectId } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import type { Currency } from "@/lib/types";
import { applyFinancialVisibility } from "@/lib/financial-visibility";
import { nextEnrollmentCode } from "@/lib/enrollment-code";
import { newTransactionCurrencyError } from "@/lib/pricing-validation";

function invalidId() {
  return NextResponse.json(
    { error: { code: "INVALID_ID", message: "Invalid id format." } },
    { status: 400 },
  );
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export const GET = withAuth("orders.view",
  async (req) => {
    const authedReq = req as AuthedRequest;
    const auth = authedReq.auth!;
    const orders = await collection("orders");
    const { searchParams } = req.nextUrl;
    const status = searchParams.get("status");
    const clientId = searchParams.get("clientId");
    const qualificationId = searchParams.get("qualificationId");
    const agentId = searchParams.get("agentId");
    const rtoId = searchParams.get("rtoId");
    const channelType = searchParams.get("channelType");
    const paymentStatusFilter = searchParams.get("paymentStatus");
    const search = (searchParams.get("search") ?? "").trim();
    const pageParam = searchParams.get("page");
    const pageSizeParam = searchParams.get("pageSize");
    const wantsPaging = pageParam !== null || pageSizeParam !== null;

    const filter: Record<string, unknown> = {};
    const andClauses: Record<string, unknown>[] = [];
    if (status) filter.status = status;
    if (clientId) {
      const oid = safeObjectId(clientId);
      if (!oid) return invalidId();
      filter.clientId = oid;
    }
    if (qualificationId) {
      const oid = safeObjectId(qualificationId);
      if (!oid) return invalidId();
      filter.qualificationId = oid;
    }
    if (rtoId) {
      const oid = safeObjectId(rtoId);
      if (!oid) return invalidId();
      filter.rtoId = oid;
    }
    if (agentId) {
      const oid = safeObjectId(agentId);
      if (!oid) return invalidId();
      andClauses.push({ $or: [{ salesAgentId: oid }, { sourceAgentId: oid }] });
    }
    if (channelType) filter.channel_type = channelType;
    if (search) {
      const rx = { $regex: escapeRegex(search), $options: "i" };
      const [matchingClients, matchingQuals] = await Promise.all([
        (await collection("clients"))
          .find({ $or: [{ legalName: rx }, { preferredName: rx }, { givenNames: rx }, { surname: rx }, { email: rx }] })
          .project({ _id: 1 })
          .toArray(),
        (await collection("qualifications"))
          .find({ $or: [{ code: rx }, { title: rx }] })
          .project({ _id: 1 })
          .toArray(),
      ]);
      const searchOr: Record<string, unknown>[] = [
        { enrollmentCode: rx },
        { clientId: { $in: matchingClients.map((c: any) => c._id) } },
        { qualificationId: { $in: matchingQuals.map((q: any) => q._id) } },
      ];
      const oid = safeObjectId(search);
      if (oid) searchOr.push({ _id: oid });
      andClauses.push({ $or: searchOr });
    }
    if (andClauses.length) filter.$and = andClauses;

    // --- Data scoping: scoped roles only see orders they own ---
    // Fields bdc_id / b2b_agent_id / clientId are used for ownership.
    // Handles both canonical roles (SALES_BDC, EXTERNAL_BROKER, CANDIDATE)
    // and legacy aliases (BDC, B2B_AGENT).
    // Note: bdc_id / b2b_agent_id / clientId are stored as strings (from auth.userId),
    // so we compare as strings, not ObjectIds.
    const role = auth.role;
    const roleNames = auth.roleNames ?? [];
    if (
      role === "SALES_BDC" ||
      role === "BDC" ||
      roleNames.includes("SALES_BDC") ||
      roleNames.includes("BDC")
    ) {
      filter.bdc_id = auth.userId;
    } else if (
      role === "EXTERNAL_BROKER" ||
      role === "B2B_AGENT" ||
      roleNames.includes("EXTERNAL_BROKER") ||
      roleNames.includes("B2B_AGENT")
    ) {
      filter.b2b_agent_id = auth.userId;
    } else if (
      role === "CANDIDATE" ||
      roleNames.includes("CANDIDATE")
    ) {
      // order.clientId stores the client's _id; auth.clientId is resolved from
      // the user↔client email link at auth time (see middleware/auth.ts).
      // Real records store clientId as an ObjectId; legacy records may store a
      // string. Match both, but never fall back to an unscoped query.
      if (!auth.clientId) {
        return NextResponse.json({ orders: [] });
      }
      const candidateClientOid = safeObjectId(auth.clientId);
      filter.clientId = candidateClientOid
        ? { $in: [candidateClientOid, auth.clientId] }
        : auth.clientId;
    }
    // SUPER_ADMIN, OPS_ADMIN, ACCOUNTS, ADMIN, EMPLOYEE see all (no filter added).

    const docs = await orders.find(filter).sort({ createdAt: -1 }).toArray();

    // Derive payment status server-side from invoices + payments so the
    // Applications table never renders an empty status cell.
    const orderOidList = docs.map((o: any) => o._id);
    const [invoiceDocs, paymentDocs] = await Promise.all([
      orderOidList.length
        ? (await collection("invoices")).find({ orderId: { $in: orderOidList } }).toArray()
        : [],
      (await collection("payments")).find({}).toArray(),
    ]);
    const invoiceTotals = new Map<string, number>();
    const invoiceOverdue = new Set<string>();
    const now = Date.now();
    for (const inv of invoiceDocs as any[]) {
      if (inv.status === "Void") continue;
      const key = String(inv.orderId);
      invoiceTotals.set(key, (invoiceTotals.get(key) ?? 0) + Number(inv.total ?? 0));
      const due = inv.dueDate ? new Date(inv.dueDate).getTime() : NaN;
      if (Number.isFinite(due) && due < now && inv.status !== "Paid") invoiceOverdue.add(key);
    }
    const paidByOrder = new Map<string, number>();
    for (const p of paymentDocs as any[]) {
      if (p.status === "Void" || p.status === "Refunded") continue;
      const key = String(p.orderId);
      paidByOrder.set(key, (paidByOrder.get(key) ?? 0) + Number(p.allocatedAmount ?? 0));
    }
    const paymentStatusOf = (o: any): string => {
      if (o.status === "Refunded") return "Refunded";
      const key = String(o._id);
      const billed = invoiceTotals.get(key) ?? 0;
      const paid = paidByOrder.get(key) ?? 0;
      if (billed > 0 && paid >= billed) return "Paid";
      if (paid > 0) return "Part Paid";
      if (invoiceOverdue.has(key)) return "Overdue";
      return "Unpaid";
    };

    const mappedAll: Record<string, unknown>[] = docs.map((o: any) => {
      {
        const item: Record<string, unknown> = {
          id: String(o._id),
          clientId: String(o.clientId),
          qualificationId: String(o.qualificationId),
          salesAgentId: String(o.salesAgentId),
          sourceAgentId: String(o.sourceAgentId),
          rplPartnerId: o.rplPartnerId ? String(o.rplPartnerId) : null,
          rtoId: String(o.rtoId),
          status: o.status,
          evidenceStatus: o.evidenceStatus ?? "Not Started",
          rtoSubmissionStatus: o.rtoSubmissionStatus ?? "Not Ready",
          sellingPrice: o.sellingPrice,
          otherCost: o.otherCost,
          currency: o.currency,
          priceCategoryId: o.priceCategoryId ? String(o.priceCategoryId) : null,
          priceListId: o.priceListId ? String(o.priceListId) : null,
          supplierRouteId: o.supplierRouteId ? String(o.supplierRouteId) : null,
          feeTotal: o.feeTotal,
          certificateStatus: o.certificateStatus ?? "Not Issued",
          paymentStatus: paymentStatusOf(o),
          createdAt: o.createdAt,
          updatedAt: o.updatedAt ?? o.createdAt ?? null,
          history: Array.isArray(o.history) ? o.history : [],
          notes: o.notes ?? null,
          rtoContactId: o.rtoContactId ? String(o.rtoContactId) : null,
          rtoContactName: o.rtoContactName ?? null,
          bdc_id: o.bdc_id ?? null,
          b2b_agent_id: o.b2b_agent_id ?? null,
          // M1.4 (D2): canonical API-facing names for the stored fields.
          enrollmentCode: o.enrollmentCode ?? null,
          channelType: o.channel_type ?? null,
          // 4-Layer Controlled Pricing Matrix (docs v5.1 §2, v5.0 §2).
          trueRtoCost: o.trueRtoCost ?? null,
          snapTrueRtoCost: o.snapTrueRtoCost ?? null,
          approvedInternalCost: o.approvedInternalCost ?? null,
          snapApprovedInternalCost: o.snapApprovedInternalCost ?? null,
          b2bWholesalePrice: o.b2bWholesalePrice ?? null,
          snapB2bWholesalePrice: o.snapB2bWholesalePrice ?? null,
          b2cRetailPrice: o.b2cRetailPrice ?? null,
          snapB2cRetailPrice: o.snapB2cRetailPrice ?? null,
          snapSalePrice: o.snapSalePrice ?? null,
          snapAdditionalFees: o.snapAdditionalFees ?? null,
          snapDiscount: o.snapDiscount ?? null,
          snapTotalBilled: o.snapTotalBilled ?? null,
          commissionAmount: o.commissionAmount ?? null,
          statusReasonNote: o.statusReasonNote ?? null,
          // M2: applicant-supplied context fields (optional on legacy records).
          countryOfOrigin: o.countryOfOrigin ?? null,
          leadSource: o.leadSource ?? null,
        };
        // --- Financial field masking ---
        // partner_cost_price (supplierCostSnapshot) hidden from BDC / B2B_AGENT
        if (auth.role === "SUPER_ADMIN" || auth.role === "ADMIN" ||
            auth.roleNames.includes("SUPER_ADMIN") || auth.roleNames.includes("ADMIN")) {
          item.supplierCostSnapshot = o.supplierCostSnapshot;
        }
        // Security hotfix: sellingPrice is hidden from B2B_AGENT; BDC and
        // admins retain it. supplierCostSnapshot stays admin-only above.
        return applyFinancialVisibility(auth, item) as Record<string, unknown>;
      }
    });

    const filteredAll = paymentStatusFilter
      ? mappedAll.filter((o) => o.paymentStatus === paymentStatusFilter)
      : mappedAll;

    if (!wantsPaging) {
      return NextResponse.json({
        orders: filteredAll,
        total: filteredAll.length,
      });
    }
    const page = Math.max(1, Math.floor(Number(pageParam ?? 1)) || 1);
    const pageSizeRaw = Math.floor(Number(pageSizeParam ?? 50)) || 50;
    const pageSize = Math.min(Math.max(pageSizeRaw, 1), 200);
    const start = (page - 1) * pageSize;
    return NextResponse.json({
      orders: filteredAll.slice(start, start + pageSize),
      total: filteredAll.length,
      page,
      pageSize,
      pages: Math.max(1, Math.ceil(filteredAll.length / pageSize)),
    });
  },
);

export const POST = withAuth("orders.manage",
  async (req) => {
    const actor = (req as AuthedRequest).auth!;
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Invalid request body." } },
        { status: 400 },
      );
    }

    const {
      clientId,
      qualificationId,
      salesAgentId,
      sourceAgentId,
      rtoId,
      sellingPrice,
      otherCost = 0,
      priceCategoryId,
      priceListId,
      rtoContactId,
      rtoContactName,
      rplPartnerId,
      trueRtoCost,
      approvedInternalCost,
      b2bWholesalePrice,
      b2cRetailPrice,
      channelType,
    } = body;

    if (
      !clientId || !qualificationId || !salesAgentId || !rtoId ||
      sellingPrice === undefined ||
      (!sourceAgentId && !rplPartnerId)
    ) {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Missing required fields." } },
        { status: 400 },
      );
    }

    const submittedPrice = Number(sellingPrice);
    if (!Number.isFinite(submittedPrice) || submittedPrice < 0) {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Selling price must be a non-negative number." } },
        { status: 400 },
      );
    }

    const clientOid = safeObjectId(clientId);
    const qualificationOid = safeObjectId(qualificationId);
    const salesAgentOid = safeObjectId(salesAgentId);
    // sourceAgentId is optional when rplPartnerId is supplied: the certificate
    // source agent is then resolved server-side from the active supplier route
    // for the chosen qualification and RTO (never accepted from the client).
    const sourceAgentOid = sourceAgentId ? safeObjectId(sourceAgentId) : null;
    const rtoOid = safeObjectId(rtoId);
    if (
      !clientOid || !qualificationOid || !salesAgentOid || !rtoOid ||
      (sourceAgentId && !sourceAgentOid)
    ) {
      return invalidId();
    }

    const clients = await collection("clients");
    const client = await clients.findOne({ _id: clientOid });
    if (!client) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Applicant not found." } }, { status: 404 });

    // Validate the Qualification–RTO mapping exists and is active.
    const mapping = await (await collection("qualification-rto-mappings")).findOne({
      qualificationId: qualificationOid,
      rtoId: rtoOid,
      status: "active",
    });
    if (!mapping) {
      return NextResponse.json(
        {
          error: {
            code: "NO_QUALIFICATION_RTO_MAPPING",
            message: "No active Qualification–RTO mapping exists for this qualification and RTO. Add the mapping in Qualification–RTO Mappings or create a supplier route for this pair.",
          },
        },
        { status: 400 },
      );
    }

    const now = new Date();

    // Resolve the supplier cost snapshot server-side from the active route.
    const routes = await collection("supplier-routes");
    const routeQuery: Record<string, unknown> = {
      qualificationId: qualificationOid,
      rtoId: rtoOid,
      status: "active",
      $or: [
        { effectiveTo: null },
        { effectiveTo: { $gte: now } },
      ],
      $expr: {
        $lte: [
          { $dateFromString: { dateString: "$effectiveFrom", onError: "$effectiveFrom" } },
          now,
        ],
      },
    };
    if (sourceAgentOid) routeQuery.sourceAgentId = sourceAgentOid;
    const route = await routes.findOne(routeQuery, { sort: { _id: 1 } } as any);
    if (!route) {
      return NextResponse.json(
        {
          error: {
            code: "NO_ACTIVE_SUPPLIER_ROUTE",
            message: "No active supplier route exists for this qualification, source agent and RTO. Add one in Pricing → Supplier routes.",
          },
        },
        { status: 400 },
      );
    }
    const resolvedSourceAgentOid = sourceAgentOid ?? safeObjectId(String(route.sourceAgentId));
    if (!resolvedSourceAgentOid) return invalidId();
    const supplierCostSnapshot = Number(route.wholesaleCost ?? 0);
    const supplierRouteId = String(route._id);

    // Validate optional RPL Partner reference: must exist and be active.
    let resolvedRplPartnerId: string | null = null;
    if (rplPartnerId) {
      const rplPartnerOid = safeObjectId(String(rplPartnerId));
      if (!rplPartnerOid) {
        return NextResponse.json(
          { error: { code: "INVALID_ID", message: "Invalid RPL partner id format." } },
          { status: 400 },
        );
      }
      const rplPartners = await collection("rpl_partners");
      const rplPartner = await rplPartners.findOne({ _id: rplPartnerOid });
      if (!rplPartner) {
        return NextResponse.json(
          { error: { code: "NOT_FOUND", message: "RPL partner not found." } },
          { status: 404 },
        );
      }
      if (String(rplPartner.status) !== "active") {
        return NextResponse.json(
          { error: { code: "BAD_REQUEST", message: "RPL partner is not active." } },
          { status: 400 },
        );
      }
      resolvedRplPartnerId = String(rplPartner._id);
    }

    // Resolve the client selling price from the price list (server-side).
    // Client-submitted sellingPrice is only a fallback when no price list applies.
    let resolvedPriceListId: string | null = null;
    let resolvedPriceCategoryId: string | null = null;
    let resolvedSellingPrice = submittedPrice;

    const priceListIdOid = priceListId ? safeObjectId(String(priceListId)) : null;
    const priceCategoryIdOid = priceCategoryId ? safeObjectId(String(priceCategoryId)) : null;

    if (priceListIdOid) {
      const priceLists = await collection("price_lists");
      const pl = await priceLists.findOne({ _id: priceListIdOid, status: "active" });
      if (!pl) {
        return NextResponse.json(
          { error: { code: "NOT_FOUND", message: "Price list not found or not active." } },
          { status: 404 },
        );
      }
      resolvedPriceListId = String(pl._id);
      resolvedPriceCategoryId = String(pl.priceCategoryId);
      resolvedSellingPrice = Number(pl.amount);
    } else if (priceCategoryIdOid) {
      const priceLists = await collection("price_lists");
      const pl = await priceLists.findOne({
        qualificationId: qualificationOid,
        priceCategoryId: priceCategoryIdOid,
        status: "active",
        $or: [
          { effectiveTo: null },
          { effectiveTo: { $gte: now } },
        ],
        $expr: {
          $lte: [
            { $dateFromString: { dateString: "$effectiveFrom", onError: "$effectiveFrom" } },
            now,
          ],
        },
      } as any);
      if (pl) {
        resolvedPriceListId = String(pl._id);
        resolvedPriceCategoryId = String(pl.priceCategoryId);
        resolvedSellingPrice = Number(pl.amount);
      }
    }

    // New orders must use AUD only.
    const currencyError = newTransactionCurrencyError("AUD");
    if (currencyError) {
      return NextResponse.json(
        { error: { code: currencyError.code, message: currencyError.message } },
        { status: 400 },
      );
    }

    // Capture additional fees applicable to the qualification (snapshot).
    const additionalFees: Array<{
      feeId: string;
      description: string | null;
      amount: number;
      currency: Currency;
      isOptional: boolean;
    }> = [];
    let feeTotal = 0;
    if (qualificationOid) {
      const fees = await (await collection("additional_fees"))
        .find({
          applicability: "qualification",
          referenceId: qualificationOid,
          status: "active",
          $or: [
            { effectiveTo: null },
            { effectiveTo: { $gte: now } },
          ],
        } as any)
        .toArray();
      for (const f of fees) {
        additionalFees.push({
          feeId: String(f._id),
          description: f.description,
          amount: Number(f.amount),
          currency: "AUD",
          isOptional: f.isOptional !== false,
        });
        feeTotal += Number(f.amount);
      }
    }

    const orders = await collection("orders");
    const insertDoc: Record<string, unknown> = {
      clientId: clientOid,
      qualificationId: qualificationOid,
      salesAgentId: salesAgentOid,
      sourceAgentId: resolvedSourceAgentOid,
      rtoId: rtoOid,
      status: "DRAFT",
      evidenceStatus: "Not Started",
      rtoSubmissionStatus: "Not Ready",
      certificateStatus: "Not Issued",
      sellingPrice: resolvedSellingPrice,
      supplierCostSnapshot,
      otherCost: Number(otherCost),
      currency: "AUD",
      priceCategoryId: resolvedPriceCategoryId,
      priceListId: resolvedPriceListId,
      supplierRouteId,
      rtoContactId: rtoContactId ? safeObjectId(String(rtoContactId)) : null,
      rtoContactName: rtoContactName ? String(rtoContactName).trim() || null : null,
      rplPartnerId: resolvedRplPartnerId,
      additionalFees,
      feeTotal,
      completedAt: null,
      history: [{ timestamp: now, field: "status", before: "—", after: "DRAFT" }],
      createdAt: now,
      updatedAt: now,
      // 4-Layer Controlled Pricing Matrix (docs v5.1 §2, v5.0 §2).
      trueRtoCost: trueRtoCost !== undefined ? Number(trueRtoCost) : null,
      approvedInternalCost: approvedInternalCost !== undefined ? Number(approvedInternalCost) : null,
      b2bWholesalePrice: b2bWholesalePrice !== undefined ? Number(b2bWholesalePrice) : null,
      b2cRetailPrice: b2cRetailPrice !== undefined ? Number(b2cRetailPrice) : null,
      channel_type: channelType ?? null,
    };
    // Tag enrollment with the creating agent for Phase 1 data scoping.
    if (actor.role === "BDC" || actor.roleNames.includes("BDC")) {
      insertDoc.bdc_id = actor.userId;
      insertDoc.channel_type = "IN_HOUSE_B2C";
    } else if (
      actor.role === "B2B_AGENT" ||
      actor.roleNames.includes("B2B_AGENT") ||
      actor.role === "EXTERNAL_BROKER" ||
      actor.roleNames.includes("EXTERNAL_BROKER")
    ) {
      insertDoc.b2b_agent_id = actor.userId;
      insertDoc.channel_type = "EXTERNAL_B2B";
    }
    // M1.4 (D2): the enrollment code is allocated server-side immediately
    // before insert. A bounded retry handles a legacy/manual collision with
    // the unique partial index; codes are never reused silently.
    const MAX_CODE_ATTEMPTS = 5;
    let result: Awaited<ReturnType<typeof orders.insertOne>> | null = null;
    let enrollmentCode: string | null = null;
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
      const candidateCode = await nextEnrollmentCode();
      try {
        result = await orders.insertOne({ ...insertDoc, enrollmentCode: candidateCode });
        enrollmentCode = candidateCode;
        break;
      } catch (err: any) {
        if (err?.code !== 11000) throw err;
        if (attempt === MAX_CODE_ATTEMPTS - 1) {
          return NextResponse.json(
            {
              error: {
                code: "ENROLLMENT_CODE_EXHAUSTED",
                message: "Could not allocate a unique enrollment code.",
              },
            },
            { status: 500 },
          );
        }
      }
    }
    if (!result) {
      return NextResponse.json(
        { error: { code: "ENROLLMENT_CODE_EXHAUSTED", message: "Could not allocate an enrollment code." } },
        { status: 500 },
      );
    }

    const orderId = String(result.insertedId);

    // Attach the RTO-specific enrolment kit (auto-attaching upon application creation).
    if (rtoId && qualificationId) {
      const kits = await (await collection("enrolment_kits")).find({
        issuingRtoId: safeObjectId(rtoId)!,
        qualificationId: safeObjectId(qualificationId)!,
      }).toArray();
      for (const kit of kits) {
        await (await collection("documents")).insertOne({
          clientId: clientOid,
          orderId: result.insertedId,
          type: "RTO Enrolment Kit",
          version: 1,
          fileName: kit.fileName ?? "enrolment-kit.pdf",
          contentType: kit.contentType ?? "application/pdf",
          sizeBytes: kit.sizeBytes ?? 0,
          status: "Not Received",
          receivedAt: null,
          reviewedAt: null,
          reviewedBy: null,
          rejectionReason: null,
          storageKey: kit.storageKey ?? null,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    await writeAudit({
      actorId: actor.userId,
      actorEmail: actor.email,
      entityType: "order",
      entityId: orderId,
      action: "create",
      before: null,
      after: {
        status: "DRAFT",
        sellingPrice: resolvedSellingPrice,
        supplierCostSnapshot,
        otherCost: Number(otherCost),
        priceListId: resolvedPriceListId,
        priceCategoryId: resolvedPriceCategoryId,
        supplierRouteId,
        feeTotal,
        enrollmentCode,
        channelType: insertDoc.channel_type ?? null,
        trueRtoCost: insertDoc.trueRtoCost,
        approvedInternalCost: insertDoc.approvedInternalCost,
        b2bWholesalePrice: insertDoc.b2bWholesalePrice,
        b2cRetailPrice: insertDoc.b2cRetailPrice,
        rplPartnerId: resolvedRplPartnerId,
      },
    });

    const docReqs = await collection("document_requirements");
    await docReqs.insertMany([
      "Identity (passport / licence)", "USI transcript", "Employment evidence", "Reference letter", "Photos / skills evidence", "RTO enrolment kit"
    ].map((t) => ({ orderId: result.insertedId, type: t, status: "Not Received", createdAt: now })));

    const certs = await collection("certificates");
    await certs.insertOne({ orderId: result.insertedId, status: "Not Issued", createdAt: now });

    return NextResponse.json(
      { order: { id: orderId, enrollmentCode, channelType: insertDoc.channel_type ?? null } },
      { status: 201 },
    );
  },
);
