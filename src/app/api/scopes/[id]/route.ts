/**
 * GET /api/scopes/[id] — get a single scope
 * PATCH /api/scopes/[id] — update a scope (Super Admin)
 * DELETE /api/scopes/[id] — delete a scope (Super Admin)
 */

import { NextResponse } from "next/server"
import { withAuth, type AuthedRequest } from "@/middleware/auth"
import { collection, safeObjectId } from "@/lib/db"
import { isValidDate } from "@/lib/master-validation"
import type { DeliveryMode, RtoQualificationScope } from "@/lib/types"
import { applyFinancialVisibility } from "@/lib/financial-visibility"
import { writeAudit } from "@/lib/audit"

const DELIVERY_MODES = new Set<DeliveryMode>(["RPL", "ONLINE", "CLASSROOM"])

function invalidId() {
  return NextResponse.json(
    { error: { code: "INVALID_ID", message: "Invalid scope id." } },
    { status: 400 },
  )
}

function stripId(doc: Record<string, any> | null): Record<string, unknown> {
  if (!doc) return {}
  const { _id, ...rest } = doc
  return rest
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
        { error: { code: "FORBIDDEN", message: "Missing permission: scopes.manage or qualifications.manage" } },
        { status: 403 },
      )
    }

    const scopeId = safeObjectId(resolvedParams.id)
    if (!scopeId) return invalidId()

    const coll = await collection("rto_qualification_scopes")
    const doc = await coll.findOne({ _id: scopeId })
    if (!doc) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Scope not found." } },
        { status: 404 },
      )
    }
    return NextResponse.json({ scope: applyFinancialVisibility(auth as any, { id: String(doc._id), ...doc }) })
  },
)

export const PATCH = withAuth(
  async (req: AuthedRequest, { params }: { params?: Promise<{ id?: string }> | { id?: string } | undefined }) => {
    const resolvedParams = await (params ?? {})
    const auth = req.auth as { roleNames?: string[]; permissions?: string[] }
    if (!auth?.roleNames?.includes("SUPER_ADMIN")) {
      return NextResponse.json(
        { error: { code: "FORBIDDEN", message: "Super Admin required." } },
        { status: 403 },
      )
    }

    const scopeId = safeObjectId(resolvedParams.id)
    if (!scopeId) return invalidId()

    let body: Record<string, unknown>
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Invalid request body." } },
        { status: 400 },
      )
    }

    const coll = await collection("rto_qualification_scopes")
    const existing = await coll.findOne({ _id: scopeId })
    if (!existing) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Scope not found." } },
        { status: 404 },
      )
    }

    const update: Record<string, unknown> = { updatedAt: new Date() }

    if (body.deliveryMode !== undefined) {
      const mode = String(body.deliveryMode)
      if (!DELIVERY_MODES.has(mode as DeliveryMode)) {
        return NextResponse.json(
          { error: { code: "BAD_REQUEST", message: "Invalid delivery mode." } },
          { status: 400 },
        )
      }
      update.deliveryMode = mode
    }
    if (body.trueRtoCost !== undefined) {
      const cost = Number(body.trueRtoCost)
      if (!Number.isFinite(cost) || cost < 0) {
        return NextResponse.json(
          { error: { code: "BAD_REQUEST", message: "True RTO cost must be a non-negative number." } },
          { status: 400 },
        )
      }
      update.trueRtoCost = cost
    }
    if (body.approvedInternalCost !== undefined) {
      const cost = body.approvedInternalCost === null ? null : Number(body.approvedInternalCost)
      if (cost !== null && (!Number.isFinite(cost) || cost < 0)) {
        return NextResponse.json(
          { error: { code: "BAD_REQUEST", message: "Approved internal cost must be a non-negative number." } },
          { status: 400 },
        )
      }
      update.approvedInternalCost = cost
    }
    if (body.status !== undefined) {
      const status = String(body.status)
      if (status !== "active" && status !== "inactive") {
        return NextResponse.json(
          { error: { code: "BAD_REQUEST", message: "Invalid scope status." } },
          { status: 400 },
        )
      }
      update.status = status
    }
    if (body.effectiveFrom !== undefined) {
      const from = body.effectiveFrom === null || body.effectiveFrom === "" ? null : String(body.effectiveFrom)
      if (from === null || !isValidDate(from)) {
        return NextResponse.json(
          { error: { code: "BAD_REQUEST", message: "Invalid effective-from date." } },
          { status: 400 },
        )
      }
      update.effectiveFrom = new Date(from).toISOString()
    }
    if (body.effectiveTo !== undefined) {
      const to = body.effectiveTo === null || body.effectiveTo === "" ? null : String(body.effectiveTo)
      if (to !== null && !isValidDate(to)) {
        return NextResponse.json(
          { error: { code: "BAD_REQUEST", message: "Invalid effective-to date." } },
          { status: 400 },
        )
      }
      update.effectiveTo = to ? new Date(to).toISOString() : null
    }
    if (body.intermediaryPartnerId !== undefined) {
      if (body.intermediaryPartnerId === null || body.intermediaryPartnerId === "") {
        update.intermediaryPartnerId = null
      } else {
        const partnerOid = safeObjectId(body.intermediaryPartnerId)
        if (!partnerOid) {
          return NextResponse.json(
            { error: { code: "INVALID_ID", message: "Invalid intermediary partner id." } },
            { status: 400 },
          )
        }
        update.intermediaryPartnerId = partnerOid
      }
    }
    if (body.issuingRtoId !== undefined) {
      const rtoOid = safeObjectId(body.issuingRtoId)
      const rtos = await collection("rtos")
      const rto = rtoOid ? await rtos.findOne({ _id: rtoOid }) : null
      if (!rto) {
        return NextResponse.json(
          { error: { code: "NOT_FOUND", message: "Issuing RTO not found." } },
          { status: 404 },
        )
      }
      update.issuingRtoId = rtoOid
    }

    await coll.updateOne({ _id: scopeId }, { $set: update })
    const updated = await coll.findOne({ _id: scopeId })
    await writeAudit({
      actorId: (req as AuthedRequest).auth?.userId ?? null,
      actorEmail: (req as AuthedRequest).auth?.email ?? null,
      entityType: "qualification-scope",
      entityId: String(scopeId),
      action: "update",
      before: stripId(existing as Record<string, any>),
      after: stripId(updated as Record<string, any>),
    })
    return NextResponse.json({ scope: applyFinancialVisibility(auth as any, { id: String(updated?._id), ...updated }) })
  },
)

export const DELETE = withAuth(
  async (req: AuthedRequest, { params }: { params?: Promise<{ id?: string }> | { id?: string } | undefined }) => {
    const resolvedParams = await (params ?? {})
    const auth = req.auth as { roleNames?: string[]; permissions?: string[] }
    if (
      !auth?.roleNames?.includes("SUPER_ADMIN") &&
      !auth?.permissions?.includes("qualifications.manage")
    ) {
      return NextResponse.json(
        { error: { code: "FORBIDDEN", message: "Super Admin or qualifications.manage required." } },
        { status: 403 },
      )
    }

    const scopeId = safeObjectId(resolvedParams.id)
    if (!scopeId) return invalidId()

    const coll = await collection("rto_qualification_scopes")
    const existing = await coll.findOne({ _id: scopeId })
    if (!existing) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Scope not found." } },
        { status: 404 },
      )
    }

    await coll.deleteOne({ _id: scopeId })
    await writeAudit({
      actorId: (req as AuthedRequest).auth?.userId ?? null,
      actorEmail: (req as AuthedRequest).auth?.email ?? null,
      entityType: "qualification-scope",
      entityId: String(scopeId),
      action: "delete",
      before: stripId(existing as Record<string, any>),
    })
    return NextResponse.json({ ok: true })
  },
)
