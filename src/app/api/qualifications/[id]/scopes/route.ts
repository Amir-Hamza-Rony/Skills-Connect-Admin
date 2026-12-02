/**
 * GET /api/qualifications/[id]/scopes — list scopes for a qualification
 */

import { NextResponse } from "next/server"
import { withAuth, type AuthedRequest } from "@/middleware/auth"
import { collection, safeObjectId } from "@/lib/db"
import { applyFinancialVisibility } from "@/lib/financial-visibility"

function invalidId() {
  return NextResponse.json(
    { error: { code: "INVALID_ID", message: "Invalid qualification id." } },
    { status: 400 },
  )
}

export const GET = withAuth(
  async (req: AuthedRequest, { params }: { params?: Promise<{ id?: string }> | { id?: string } | undefined }) => {
    const resolvedParams = await (params ?? {})
    const auth = req.auth as { roleNames?: string[]; permissions?: string[] }
    // ACCOUNTS is granted read (GET) access to the scopes endpoints so the
    // provider matrix can be loaded with trueRtoCost AND approvedInternalCost
    // (Manual v6.0 §6 row 2a: Accounts = Full Access). No write/manage
    // permission is granted: POST/PATCH/DELETE still require SUPER_ADMIN or
    // qualifications.manage / scopes.manage, unchanged.
    const isAccounts = auth?.roleNames?.includes("ACCOUNTS")
    if (
      !auth?.roleNames?.includes("SUPER_ADMIN") &&
      !auth?.permissions?.includes("scopes.manage") &&
      !auth?.permissions?.includes("qualifications.manage") &&
      !isAccounts
    ) {
      return NextResponse.json(
        { error: { code: "FORBIDDEN", message: "Missing permission." } },
        { status: 403 },
      )
    }

    const qualificationId = safeObjectId(resolvedParams.id)
    if (!qualificationId) return invalidId()

    const coll = await collection("rto_qualification_scopes")
    const docs = await coll
      .find({ qualificationId, status: "active" })
      .sort({ createdAt: -1 })
      .toArray()

    const items = docs.map((d: any) => ({ id: String(d._id), ...d }))
    return NextResponse.json({
      items: applyFinancialVisibility(auth as any, items),
    })
  },
)
