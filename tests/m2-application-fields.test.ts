/**
 * Section 3 proof — Country of Origin + Lead Source round-trip on an Application.
 *
 * Creates a Level 1 application with both fields set, asserts the stored values
 * come back from the API response and from GET /api/orders, then deletes the
 * test record and confirms the orders collection count is back to baseline.
 *
 * Runs against the in-memory replica set (tests/setup.ts). No production DB,
 * no migration, no backfill.
 */

import { ObjectId } from "mongodb"
import { afterEach, describe, expect, it } from "vitest"
import { getDb } from "@/lib/db"
import { POST as createLevel1 } from "@/app/api/applications/level-1/route"
import { GET as listOrders } from "@/app/api/orders/route"
import { authedRequest, clearDb, makeSuperAdminToken, seedClient, seedQualification, seedRto } from "./helpers"

function json(res: Response) {
  return res.json() as Promise<any>
}

const token = makeSuperAdminToken()

async function orderCount() {
  const res = await listOrders(authedRequest("GET", "/api/orders", undefined, token))
  const body = await json(res)
  return Array.isArray(body.orders) ? body.orders.length : 0
}

describe("M2 — countryOfOrigin + leadSource on applications", () => {
  afterEach(async () => {
    await clearDb()
  })

  it("round-trips the two new fields and leaves the collection count unchanged", async () => {
    const baseline = await orderCount()

    const clientId = await seedClient(new ObjectId(), "Applicant One", "applicant.one@test.com")
    const qualificationId = await seedQualification(new ObjectId(), "AUR32120")
    const rtoId = await seedRto(new ObjectId(), "R001")

    const body = {
      legalGivenNames: "Applicant",
      familyName: "One",
      email: "applicant.one@test.com",
      mobile: "0400 000 000",
      interestedQualification: String(qualificationId),
      issuingRtoId: String(rtoId),
      countryOfOrigin: "Philippines",
      leadSource: "Referral",
    }

    const createRes = await createLevel1(
      authedRequest("POST", "/api/applications/level-1", body, token),
    )
    expect(createRes.status).toBe(201)
    const created = await json(createRes)
    expect(created.application.countryOfOrigin).toBe("Philippines")
    expect(created.application.leadSource).toBe("Referral")
    const orderId = created.application.id

    const listRes = await listOrders(authedRequest("GET", "/api/orders", undefined, token))
    const listBody = await json(listRes)
    const stored = listBody.orders.find((o: any) => o.id === orderId)
    expect(stored).toBeDefined()
    expect(stored.countryOfOrigin).toBe("Philippines")
    expect(stored.leadSource).toBe("Referral")

    // Direct store check as well.
    const db = await getDb()
    const raw = await db.collection("orders").findOne({ _id: new ObjectId(orderId) })
    expect(raw?.countryOfOrigin).toBe("Philippines")
    expect(raw?.leadSource).toBe("Referral")

    // Delete the test record.
    await db.collection("orders").deleteOne({ _id: new ObjectId(orderId) })

    const after = await orderCount()
    expect(after).toBe(baseline)
  })

  it("renders legacy records without the fields gracefully (graceful nulls)", async () => {
    const clientId = await seedClient(new ObjectId(), "Legacy Applicant", "legacy@test.com")
    const qualificationId = await seedQualification(new ObjectId(), "AUR32120")
    const rtoId = await seedRto(new ObjectId(), "R002")

    const res = await createLevel1(
      authedRequest("POST", "/api/applications/level-1", {
        legalGivenNames: "Legacy",
        familyName: "Applicant",
        email: "legacy@test.com",
        mobile: "0400 000 001",
        interestedQualification: String(qualificationId),
        issuingRtoId: String(rtoId),
      }, token),
    )
    expect(res.status).toBe(201)
    const created = await json(res)

    const listRes = await listOrders(authedRequest("GET", "/api/orders", undefined, token))
    const listBody = await json(listRes)
    const stored = listBody.orders.find((o: any) => o.id === created.application.id)
    expect(stored.countryOfOrigin).toBeNull()
    expect(stored.leadSource).toBeNull()
  })
})
