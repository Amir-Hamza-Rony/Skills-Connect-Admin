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
        rtoId: String(o.rtoId),
        rtoName: (rto.legalName ?? rto.tradingName ?? o.rtoId) as string,
        qualificationId: String(o.qualificationId),
        qualification: (qual.code ?? qual.title ?? o.qualificationId) as string,
        applicantId: String(o.clientId),
        applicant: (client.legalName ?? o.clientId) as string,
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

    const grandTotal = items.reduce((s: number, i: BillItem) => s + i.amountPayable, 0)

    return NextResponse.json({
      items,
      totalsByRto,
      grandTotal,
      count: items.length,
    });
  },
);
