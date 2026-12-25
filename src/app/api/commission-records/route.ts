/**
 * GET /api/commission-records — list monthly commission records
 * POST /api/commission-records/calculate — calculate commission for an agent + period
 *
 * Calculation reads approved, active commission rules from the database.
 * Records are created in "calculated" status and must be explicitly approved
 * by management before any payout. Eligibility depends on the rule's
 * configured eligibleOrderStatuses — no eligibility criteria are invented.
 */

import { NextResponse } from "next/server";
import { withAuth, type AuthedRequest } from "@/middleware/auth";
import { collection, safeObjectId } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { ORDER_STATUS_GROUPS, type OrderStatus } from "@/lib/types";
import { newTransactionCurrencyError } from "@/lib/pricing-validation";
import { applyFinancialVisibility } from "@/lib/financial-visibility";

const PERMISSION = "commissions.manage";

const VALID_ORDER_STATUSES = new Set<OrderStatus>(
  ORDER_STATUS_GROUPS.flatMap((group) => group.statuses),
);

function mapDoc(d: any) {
  return {
    id: String(d._id),
    agentId: String(d.agentId),
    periodMonth: d.periodMonth,
    periodYear: d.periodYear,
    eligibleDealCount: d.eligibleDealCount,
    eligibleDealIds: d.eligibleDealIds.map((id: any) => String(id)),
    tierApplied: d.tierApplied,
    commissionAmount: d.commissionAmount,
    commissionCurrency: d.commissionCurrency,
    exchangeRate: d.exchangeRate,
    convertedAmount: d.convertedAmount,
    additionalIncentiveAmount: d.additionalIncentiveAmount,
    status: d.status,
    calculatedBy: d.calculatedBy ? String(d.calculatedBy) : null,
    calculatedAt: d.calculatedAt,
    approvedBy: d.approvedBy ? String(d.approvedBy) : null,
    approvedAt: d.approvedAt,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

async function requireAuth(req: AuthedRequest) {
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
  async (req: AuthedRequest) => {
    const auth = req.auth!;
    const denied = await requireAuth(req);
    if (denied) return denied;

    const { searchParams } = req.nextUrl;
    const agentId = searchParams.get("agentId");
    const periodMonth = searchParams.get("periodMonth");
    const periodYear = searchParams.get("periodYear");
    const status = searchParams.get("status");
    const page = Math.max(1, Number(searchParams.get("page") ?? 1));
    const pageSize = Math.min(Math.max(1, Number(searchParams.get("pageSize") ?? 50)), 200);

    const filter: Record<string, unknown> = {};
    if (agentId) {
      const oid = safeObjectId(agentId);
      if (!oid) {
        return NextResponse.json(
          { error: { code: "INVALID_ID", message: "Invalid agent id." } },
          { status: 400 },
        );
      }
      filter.agentId = oid;
    }
    if (periodMonth) filter.periodMonth = Number(periodMonth);
    if (periodYear) filter.periodYear = Number(periodYear);
    if (status) filter.status = status;

    const coll = await collection("commission_records");
    // Fetch all matching records, apply the search filter in memory, then
    // page (same pattern as /api/payments and /api/invoices).
    const docs = await coll.find(filter).sort({ createdAt: -1 }).toArray();
    const search = (searchParams.get("search") ?? "").trim();
    let filtered = docs;
    if (search) {
      const q = search.toLowerCase();
      filtered = docs.filter((d: any) =>
        [String(d._id), String(d.agentId), String(d.status ?? ""), String(d.tierApplied ?? ""), String(d.periodMonth ?? ""), String(d.periodYear ?? "")]
          .filter((v) => v !== "")
          .some((v) => v.toLowerCase().includes(q)),
      );
    }
    const total = filtered.length;
    const start = (page - 1) * pageSize;
    const items = filtered.slice(start, start + pageSize);

    return NextResponse.json({
      items: applyFinancialVisibility(auth as any, items.map(mapDoc)),
      total,
      page,
      pageSize,
      pages: Math.max(1, Math.ceil(total / pageSize)),
    });
  },
);

function monthRange(month: number, year: number): { start: Date; end: Date } {
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0)); // exclusive
  return { start, end };
}

export const POST = withAuth(
  async (req: AuthedRequest) => {
    const denied = await requireAuth(req);
    if (denied) return denied;

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Invalid request body." } },
        { status: 400 },
      );
    }

    const action = String(body.action ?? "calculate");
    if (action !== "calculate") {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Unsupported action." } },
        { status: 400 },
      );
    }

    const agentId = safeObjectId(String(body.agentId));
    const periodMonth = Number(body.periodMonth);
    const periodYear = Number(body.periodYear);
    if (!agentId) {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "agentId is required." } },
        { status: 400 },
      );
    }
    if (
      !Number.isFinite(periodMonth) ||
      periodMonth < 1 ||
      periodMonth > 12
    ) {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "periodMonth must be 1-12." } },
        { status: 400 },
      );
    }
    if (!Number.isFinite(periodYear) || periodYear < 2000) {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "periodYear is invalid." } },
        { status: 400 },
      );
    }

    const actor = (req as AuthedRequest).auth!;

    // Duplicate calculation prevention: one record per agent + period.
    const existing = await (await collection("commission_records")).findOne({
      agentId,
      periodMonth,
      periodYear,
    });
    if (existing) {
      return NextResponse.json(
        {
          error: {
            code: "CONFLICT",
            message: "A commission record already exists for this agent and period.",
          },
        },
        { status: 409 },
      );
    }

    // Find the applicable approved, active commission rule for this agent.
    // A rule matches if it targets this agent specifically, or targets the
    // agent's responsibility and the agent has that type.
    const agentDoc = await (await collection("agents")).findOne({ _id: agentId });
    if (!agentDoc) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Agent not found." } },
        { status: 404 },
      );
    }

    const now = new Date();
    const { start, end } = monthRange(periodMonth, periodYear);

    const candidateRules = await (await collection("agent_commission_rules"))
      .find({
        status: "active",
        approvalStatus: "approved",
        $or: [{ agentId }, { responsibility: agentDoc.type, agentId: null }],
      } as any)
      .toArray();

    // Rule validity is checked against the requested commission period, not
    // wall-clock time. Both BSON dates and legacy ISO strings are supported.
    const applicableRules = candidateRules.filter((candidate: any) => {
      const effectiveFrom = candidate.effectiveFrom
        ? new Date(candidate.effectiveFrom)
        : null;
      if (
        !effectiveFrom ||
        Number.isNaN(effectiveFrom.getTime()) ||
        effectiveFrom > end
      ) {
        return false;
      }
      if (candidate.effectiveTo) {
        const effectiveTo = new Date(candidate.effectiveTo);
        if (Number.isNaN(effectiveTo.getTime()) || effectiveTo < start) return false;
      }
      return true;
    });

    if (applicableRules.length === 0) {
      return NextResponse.json(
        {
          error: {
            code: "NO_ACTIVE_RULE",
            message: "No approved, active commission rule applies to this agent for the calculation period.",
          },
        },
        { status: 400 },
      );
    }
    if (applicableRules.length > 1) {
      return NextResponse.json(
        {
          error: {
            code: "AMBIGUOUS_RULE",
            message: "More than one approved rule applies to this agent and period; no precedence policy is configured.",
          },
        },
        { status: 400 },
      );
    }
    const rule = applicableRules[0];

    // New commission records must use AUD only. Reject rules configured with a
    // non-AUD (or missing) commission currency so no non-AUD commission record
    // is created.
    const commissionCurrency = rule.commissionCurrency;
    if (commissionCurrency !== "AUD") {
      return NextResponse.json(
        {
          error: {
            code: "BAD_REQUEST",
            message: `New commission records must use AUD. Commission rule currency was "${String(commissionCurrency ?? "")}".`,
          },
        },
        { status: 400 },
      );
    }

    // Aggregate eligible orders for the period. Eligibility statuses come only
    // from the stored rule; an unconfigured rule fails closed.
    if (!Array.isArray(rule.eligibleOrderStatuses) || rule.eligibleOrderStatuses.length === 0) {
      return NextResponse.json(
        {
          error: {
            code: "ELIGIBILITY_NOT_CONFIGURED",
            message: "The applicable rule has no eligible order statuses configured.",
          },
        },
        { status: 400 },
      );
    }
    const eligibleStatuses = rule.eligibleOrderStatuses.map((status: unknown) => String(status));
    if (eligibleStatuses.some((status: string) => !VALID_ORDER_STATUSES.has(status as OrderStatus))) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_ELIGIBILITY_STATUS",
            message: "The applicable rule contains an unknown order status.",
          },
        },
        { status: 400 },
      );
    }

    // Attribution comes from the approved rule's responsibility (or the
    // agent's own type for an agent-specific rule). Never count another
    // responsibility's orders: the three relationships are deliberately
    // separate and are not interchangeable.
    const responsibility = rule.responsibility ?? agentDoc.type;
    const RESPONSIBILITY_FIELDS: Record<string, string> = {
      sales_closing: "salesAgentId",
      certificate_source: "sourceAgentId",
      rto_contact: "rtoContactId",
    };
    const ownershipField = RESPONSIBILITY_FIELDS[String(responsibility)];
    if (!ownershipField) {
      return NextResponse.json(
        {
          error: {
            code: "UNSUPPORTED_RESPONSIBILITY",
            message: "The rule has no supported agent responsibility; no orders were counted.",
          },
        },
        { status: 400 },
      );
    }

    // Legacy records may store these ids as strings rather than ObjectIds.
    const agentIdValues = [agentId, String(agentId)];

    const orders = await (await collection("orders"))
      .aggregate([
        {
          $match: {
            createdAt: { $gte: start, $lt: end },
            status: { $in: eligibleStatuses },
            [ownershipField]: { $in: agentIdValues },
          },
        },
        {
          $sort: { createdAt: 1 },
        },
      ])
      .toArray();

    const eligibleDealIds = orders.map((o: any) => o._id);
    const eligibleDealCount = eligibleDealIds.length;

    // Determine tier: flat per-deal within the band the count falls into.
    const tiers = Array.isArray(rule.tiers) ? rule.tiers : [];
    let tierApplied: any = null;
    for (const t of tiers) {
      const min = t.minDeals ?? 0;
      const max = t.maxDeals;
      if (eligibleDealCount >= min && (max === null || max === undefined || eligibleDealCount <= max)) {
        tierApplied = t;
        break;
      }
    }

    const commissionPerDeal = tierApplied ? tierApplied.commissionPerDeal : 0;
    const commissionAmount = eligibleDealCount * commissionPerDeal;

    // New commission records use AUD; no currency conversion is performed and
    // the placeholder exchange-rate snapshot is not applied.
    const exchangeRate: number | null = null;
    const convertedAmount: number | null = eligibleDealCount > 0 ? commissionAmount : null;

    const additionalIncentiveAmount =
      rule.additionalIncentiveAmount && tierApplied
        ? rule.additionalIncentiveAmount
        : 0;

    const coll = await collection("commission_records");
    const result = await coll.insertOne({
      agentId,
      periodMonth,
      periodYear,
      eligibleDealCount,
      eligibleDealIds,
      tierApplied,
      commissionAmount,
      commissionCurrency,
      exchangeRate,
      convertedAmount,
      additionalIncentiveAmount,
      status: "calculated",
      calculatedBy: actor.userId,
      calculatedAt: now.toISOString(),
      approvedBy: null,
      approvedAt: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });

    const created = await coll.findOne({ _id: result.insertedId });

    await writeAudit({
      actorId: actor.userId,
      actorEmail: actor.email,
      entityType: "commission_record",
      entityId: String(created?._id),
      action: "calculate",
      before: null,
      after: {
        agentId: String(created?.agentId),
        periodMonth: created?.periodMonth,
        periodYear: created?.periodYear,
        eligibleDealCount: created?.eligibleDealCount,
        commissionAmount: created?.commissionAmount,
        status: created?.status,
      },
    });

    return NextResponse.json(
      { commissionRecord: mapDoc(created) },
      { status: 201 },
    );
  },
);
