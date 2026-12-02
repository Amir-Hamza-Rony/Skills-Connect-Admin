/**
 * Auth middleware for Next.js API routes.
 *
 * Two usage patterns:
 *   export const GET = withAuth(requirePermission("users.manage"), handler);
 *   export const GET = withAuth(handler);  // just token verification
 *
 * handler receives: (req: AuthedRequest, ctx?: { params?: { id?: string; type?: string } }) => Promise<NextResponse>
 */

import { NextRequest, NextResponse } from "next/server";
import { verifyAccessToken } from "@/lib/api-auth";
import { collection } from "@/lib/db";
import { resolvePrimaryRole } from "@/lib/permissions";
import type { RoleName } from "@/lib/types";

export interface AuthUser {
  userId: string;
  email: string;
  name: string;
  full_name?: string;
  role?: RoleName;
  roleNames: string[];
  agency_name?: string | null;
  b2b_tier?: "SILVER" | "GOLD" | "PLATINUM";
  default_commission_pct?: number;
  channelType?: "IN_HOUSE_B2C" | "EXTERNAL_BROKER" | null;
  // CANDIDATE only: the client record's _id, resolved through the user↔client
  // email link. order.clientId stores the client's _id (NOT the user's _id),
  // so scoping candidates by auth.userId would never match. Resolved once at
  // auth time so checkOrderAccess stays sync and no call site changes.
  clientId?: string | null;
  permissions: string[];
}

export interface AuthedRequest extends NextRequest {
  auth?: AuthUser;
}

export type RouteHandler = (
  req: AuthedRequest,
  ctx?: any,
) => Promise<NextResponse>;

function getToken(req: NextRequest): string | null {
  const ah = req.headers.get("authorization");
  if (!ah || !ah.startsWith("Bearer ")) return null;
  return ah.slice(7);
}

function requirePermission(permission: string) {
  return function (handler: RouteHandler): RouteHandler {
    return async (req, ctx) => {
      const authedReq = req as AuthedRequest;
      if (!authedReq.auth) {
        return NextResponse.json(
          { error: { code: "UNAUTHENTICATED", message: "Not signed in." } },
          { status: 401 },
        );
      }
      if (authedReq.auth.roleNames.includes("SUPER_ADMIN")) {
        return handler(authedReq, ctx);
      }
      if (!authedReq.auth.permissions.includes(permission)) {
        return NextResponse.json(
          { error: { code: "FORBIDDEN", message: `Missing permission: ${permission}` } },
          { status: 403 },
        );
      }
      return handler(authedReq, ctx);
    };
  };
}

function verifyToken(handler: RouteHandler): RouteHandler {
  return async (req, ctx) => {
    const token = getToken(req);
    if (!token) {
      return Promise.resolve(
        NextResponse.json(
          { error: { code: "UNAUTHENTICATED", message: "Not signed in." } },
          { status: 401 },
        ),
      );
    }
    try {
      const payload = verifyAccessToken(token);
      (req as AuthedRequest).auth = {
        userId: payload.userId,
        email: payload.email,
        name: payload.name,
        full_name: payload.full_name,
        role: resolvePrimaryRole({ role: payload.role, roleNames: payload.roleNames }) ?? undefined,
        roleNames: payload.roleNames,
        agency_name: payload.agency_name ?? null,
        b2b_tier: payload.b2b_tier,
        channelType: payload.channelType ?? null,
        default_commission_pct: payload.default_commission_pct,
        permissions: payload.permissions,
      };

      // Resolve the CANDIDATE's client record through the user↔client email link.
      // order.clientId stores the client's _id (not the user's _id), so a
      // candidate scoped by auth.userId would never match their own orders.
      // Resolve once at auth time and store on auth; checkOrderAccess stays sync.
      if (
        (req as AuthedRequest).auth!.role === "CANDIDATE" ||
        (req as AuthedRequest).auth!.roleNames.includes("CANDIDATE")
      ) {
        try {
          const clients = await collection("clients");
          const client = await clients.findOne({
            email: (req as AuthedRequest).auth!.email.toLowerCase().trim(),
          });
          if (client) (req as AuthedRequest).auth!.clientId = String(client._id);
          // fail closed: no linked client → auth.clientId stays undefined → sees nothing
        } catch {
          /* fail closed */
        }
      }

      return handler(req as AuthedRequest, ctx);
    } catch {
      return Promise.resolve(
        NextResponse.json(
          { error: { code: "UNAUTHENTICATED", message: "Invalid or expired token." } },
          { status: 401 },
        ),
      );
    }
  };
}

/**
 * withAuth(permission, handler) OR withAuth(handler)
 * Detects whether the first argument is a string (permission) or a function (handler).
 */
export function withAuth(
  a: string | RouteHandler,
  b?: RouteHandler,
): RouteHandler {
  if (typeof a === "string") {
    // withAuth(permission, handler) — verify the token first, then check the
    // permission. Composing verifyToken around requirePermission ensures
    // req.auth is populated before the permission check runs.
    if (!b) throw new Error("withAuth(permission, handler) requires a handler");
    return verifyToken(requirePermission(a)(b));
  }
  // withAuth(handler) — just token verification
  return verifyToken(a);
}

export { requirePermission };

/**
 * Check whether the authenticated user may access a given order.
 *
 * Ownership lives exclusively in the USER-id space:
 *   - BDC       -> order.bdc_id === auth.userId
 *   - B2B_AGENT -> order.b2b_agent_id === auth.userId
 *
 * `salesAgentId` / `sourceAgentId` are ObjectIds in the `agents` collection,
 * NOT user ids. Comparing them to auth.userId would authorize the wrong
 * account, so those fallbacks are intentionally absent. Orders with no owner
 * (legacy records) are therefore admin-only and fail closed.
 */
export function checkOrderAccess(auth: AuthUser, order: any): boolean {
  const role = resolvePrimaryRole(auth);
  const userId = auth.userId;

  if (role === "SUPER_ADMIN" || role === "ADMIN") return true;
  if (!order) return false;

  // SALES_BDC (incl. legacy BDC alias): own orders via bdc_id
  if (role === "SALES_BDC") {
    return !!order.bdc_id && String(order.bdc_id) === userId;
  }

  // EXTERNAL_BROKER (incl. legacy B2B_AGENT alias): own orders via b2b_agent_id
  if (role === "EXTERNAL_BROKER") {
    return !!order.b2b_agent_id && String(order.b2b_agent_id) === userId;
  }

  // CANDIDATE: own applications via clientId resolved through the user↔client
  // email link (order.clientId is the client's _id, NOT the user's _id).
  if (role === "CANDIDATE") {
    const clientId = auth.clientId;
    return !!clientId && !!order.clientId && String(order.clientId) === clientId;
  }

  // OPS_ADMIN / ACCOUNTS / ADMIN / EMPLOYEE: no ownership restriction (unscoped)
  if (role === "OPS_ADMIN" || role === "ACCOUNTS" || role === "EMPLOYEE") return true;

  return false;
}

/**
 * Derive the set of client ids a non-admin user may access from the orders
 * they own. A client document has no reliable owner in the user-id space, so
 * access is always derived from verified order ownership (`bdc_id` /
 * `b2b_agent_id`), never from a client-supplied identifier.
 *
 * Returns `null` for SUPER_ADMIN / ADMIN to mean "all clients".
 */
export async function getAccessibleClientIds(auth: AuthUser): Promise<Set<string> | null> {
  const role = resolvePrimaryRole(auth);
  if (role === "SUPER_ADMIN" || role === "ADMIN") return null;

  const orders = await (await collection("orders")).find({}).toArray();
  const ids = new Set<string>();
  for (const order of orders) {
    if (checkOrderAccess(auth, order) && order.clientId) {
      ids.add(String(order.clientId));
    }
  }
  return ids;
}

/**
 * Check whether the authenticated user may access a given client.
 *
 * Client access is derived from the order-ownership set produced by
 * `getAccessibleClientIds`. When that set is not supplied the check FAILS
 * CLOSED for non-admins: a client on its own has no trustworthy owner field
 * in the user-id space.
 */
export function checkClientAccess(
  auth: AuthUser,
  client: any,
  accessibleClientIds?: Set<string> | string[] | null,
): boolean {
  const role = resolvePrimaryRole(auth);

  if (role === "SUPER_ADMIN" || role === "ADMIN") return true;
  if (!client || !accessibleClientIds) return false;

  const clientId = String(client._id ?? client.id ?? "");
  if (accessibleClientIds instanceof Set) return accessibleClientIds.has(clientId);
  return (accessibleClientIds as string[]).includes(clientId);
}

/**
 * Mask financial fields on a record based on the requesting user's role.
 * - SUPER_ADMIN / ADMIN: no masking.
 * - SALES_BDC (incl. legacy BDC alias): hides supplierCostSnapshot and any derived margin/net_profit.
 * - EXTERNAL_BROKER (incl. legacy B2B_AGENT alias): hides supplierCostSnapshot and any derived margin/net_profit.
 *
 * Mutates and returns the record (caller should apply before serialization).
 */
export function maskFinancialFields(auth: AuthUser, record: any): any {
  const role = resolvePrimaryRole(auth);
  if (role === "SUPER_ADMIN" || role === "ADMIN") return record;

  const fieldsToMask = [
    "supplierCostSnapshot",
    "supplierCost",
    "margin",
    "net_profit",
    "gross_profit",
    "grossMargin",
  ];
  for (const f of fieldsToMask) {
    if (f in record) record[f] = undefined;
  }
  // Also mask nested supplier-cost-like objects.
  if (record.byCurrency) {
    for (const cur of Object.keys(record.byCurrency)) {
      const curRec = record.byCurrency[cur];
      for (const f of ["supplierCost", "margin", "net_profit", "gross_profit"]) {
        if (f in curRec) curRec[f] = undefined;
      }
    }
  }
  if (record.totals) {
    for (const f of fieldsToMask) {
      if (f in record.totals) record.totals[f] = undefined;
    }
  }
  return record;
}

/**
 * Filter an array of orders to only those the authenticated user may access.
 * Delegates to `checkOrderAccess` so list, detail, report and mutation scoping
 * can never diverge.
 */
export function filterOrdersByRole(auth: AuthUser, orders: any[]): any[] {
  const role = resolvePrimaryRole(auth);
  if (role === "SUPER_ADMIN" || role === "ADMIN") return orders;
  return orders.filter((order: any) => checkOrderAccess(auth, order));
}