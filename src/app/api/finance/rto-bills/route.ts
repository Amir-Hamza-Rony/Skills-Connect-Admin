/**
 * GET /api/finance/rto-bills — derived RTO payables.
 *
 * One row per non-Draft order showing RTO, qualification, applicant and the
 * amount payable (= the order's snapTrueRtoCost), plus a per-RTO total.
 *
 * Gate: full-financial-access roles only (SUPER_ADMIN, ACCOUNTS). Every other
 * role receives 403 because the endpoint exposes True RTO Cost.
 */

import { NextResponse } from "next/server";
import { withAuth, type AuthedRequest } from "@/middleware/auth";
import { collection } from "@/lib/db";
import { resolvePrimaryRole } from "@/lib/permissions";

interface RtoDoc {
  _id: any
  legalName?: string | null
  tradingName?: string | null
}

interface QualDoc {
  _id: any
  code?: string | null
  title?: string | null
}

interface ClientDoc {
  _id: any
  legalName?: string | null
}

interface OrderDoc {
  _id: any
  rtoId: any
  qualificationId: any
  clientId: any
  snapTrueRtoCost?: number | null
  currency?: string | null
  status: string
  createdAt: string
}

const ALLOWED_ROLES = new Set(["SUPER_ADMIN", "ACCOUNTS"]);

export const GET = withAuth(
  async (req: AuthedRequest) => {
    const auth = req.auth;
    const role = resolvePrimaryRole(auth as any);
    if (!role || !ALLOWED_ROLES.has(role)) {
      return NextResponse.json(
        { error: { code: "FORBIDDEN", message: "Full financial access required." } },
        { status: 403 },
      );
    }

    const [orders, rtos, quals, clients] = await Promise.all([
      (await collection("orders")).find({ status: { $ne: "DRAFT" } }).toArray() as unknown as OrderDoc[],
      (await collection("rtos")).find({}).toArray() as unknown as RtoDoc[],
      (await collection("qualifications")).find({}).toArray() as unknown as QualDoc[],
      (await collection("clients")).find({}).toArray() as unknown as ClientDoc[],
    ]);

    const rtoById = new Map(rtos.map((r) => [String(r._id), r]));
    const qualById = new Map(quals.map((q) => [String(q._id), q]));
    const clientById = new Map(clients.map((c) => [String(c._id), c]));

    interface BillItem {
      orderId: string
      rtoId: string
      rtoName: string
      qualificationId: string
      qualification: string
      applicantId: string
      applicant: string
      amountPayable: number
      currency: string
      status: string
      createdAt: string
    }

    const items: BillItem[] = orders.map((o: OrderDoc) => {
      const rto = (rtoById.get(String(o.rtoId)) ?? {}) as RtoDoc
      const qual = (qualById.get(String(o.qualificationId)) ?? {}) as QualDoc
      const client = (clientById.get(String(o.clientId)) ?? {}) as ClientDoc
      const amount = Number(o.snapTrueRtoCost ?? 0)
      return {
        orderId: String(o._id),
        rtoId: o.rtoId != null ? String(o.rtoId) : "",
        rtoName: (rto.legalName ?? rto.tradingName ?? "Unassigned RTO") as string,
        qualificationId: String(o.qualificationId),
        qualification: (qual.code ?? qual.title ?? "Unqualified") as string,
        applicantId: String(o.clientId),
        applicant: (client.legalName ?? "Unknown applicant") as string,
        amountPayable: amount,
        currency: o.currency ?? "AUD",
        status: o.status,
        createdAt: o.createdAt,
      }
    })

    interface RtoTotal {
      rtoId: string
      rtoName: string
      total: number
      count: number
    }

    const totalsByRto: RtoTotal[] = Array.from(
      new Map(
        items
          .filter((i) => i.amountPayable > 0)
          .reduce(
            (acc: Map<string, RtoTotal>, i: BillItem) => {
              const cur = acc.get(i.rtoId) ?? {
                rtoId: i.rtoId,
                rtoName: i.rtoName,
                total: 0,
                count: 0,
              }
              cur.total += i.amountPayable
              cur.count += 1
              acc.set(i.rtoId, cur)
              return acc
            },
            new Map<string, RtoTotal>(),
          ),
      ).values(),
    ).sort((a: RtoTotal, b: RtoTotal) => b.total - a.total)

    const grandTotal = items.reduce((s: number, i: BillItem) => s + (Number.isFinite(i.amountPayable) ? i.amountPayable : 0), 0)

    const params = req.nextUrl.searchParams
    const search = (params.get("search") ?? "").trim().toLowerCase()
    const status = (params.get("status") ?? "").trim()
    const pageParam = params.get("page")
    const pageSizeParam = params.get("pageSize")
    const wantsPaging = pageParam !== null || pageSizeParam !== null

    let filtered = items
    if (search) {
      filtered = filtered.filter((i) =>
        [i.rtoName, i.qualification, i.applicant, i.orderId, i.rtoId]
          .filter((v) => v != null)
          .some((v) => String(v).toLowerCase().includes(search)),
      )
    }
    if (status) filtered = filtered.filter((i) => i.status === status)

    const filteredTotals: RtoTotal[] = Array.from(
      new Map(
        filtered
          .filter((i) => i.amountPayable > 0)
          .reduce((acc: Map<string, RtoTotal>, i: BillItem) => {
            const cur = acc.get(i.rtoId) ?? {
              rtoId: i.rtoId,
              rtoName: i.rtoName,
              total: 0,
              count: 0,
            }
            cur.total += i.amountPayable
            cur.count += 1
            acc.set(i.rtoId, cur)
            return acc
          }, new Map<string, RtoTotal>()),
      ).values(),
    ).sort((a: RtoTotal, b: RtoTotal) => b.total - a.total)
    const filteredGrand = filtered.reduce(
      (s: number, i: BillItem) => s + (Number.isFinite(i.amountPayable) ? i.amountPayable : 0),
      0,
    )

    const page = Math.max(1, Math.floor(Number(pageParam ?? 1)) || 1)
    const pageSize = Math.min(Math.max(Math.floor(Number(pageSizeParam ?? 50)) || 50, 1), 200)
    const paged = wantsPaging ? filtered.slice((page - 1) * pageSize, page * pageSize) : filtered

    return NextResponse.json({
      items: paged,
      totalsByRto: filteredTotals,
      grandTotal: filteredGrand,
      count: filtered.length,
      total: filtered.length,
      page: wantsPaging ? page : 1,
      pageSize: wantsPaging ? pageSize : filtered.length,
      pages: wantsPaging ? Math.max(1, Math.ceil(filtered.length / pageSize)) : 1,
    });
  },
);
