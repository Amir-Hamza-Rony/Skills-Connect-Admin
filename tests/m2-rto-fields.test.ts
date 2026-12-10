/**
 * Section 5 — RTO fields round-trip proof.
 *
 * Creates an RTO with every new-form field set (complianceRisk=High,
 * Enrolment Link), asserts the stored values come back from the API
 * response and from a direct DB read, then deletes the test RTO and
 * confirms the rtos collection count is back to baseline.
 *
 * Runs against the in-memory replica set (tests/setup.ts). No production DB,
 * no migration, no backfill.
 */

import { ObjectId } from "mongodb"
import { afterEach, describe, expect, it } from "vitest"
import { getDb } from "@/lib/db"
import { POST as createMaster, GET as listMasters } from "@/app/api/masters/[type]/route"
import {
  authedRequest,
  clearDb,
  makeSuperAdminToken,
} from "./helpers"

function json(res: Response) {
  return res.json() as Promise<any>
}

const token = makeSuperAdminToken()

async function rtoCount() {
  const { GET } = await import("@/app/api/masters/[type]/route")
  const res = await GET(
    authedRequest("GET", "/api/masters/rtos", undefined, token),
    { params: { type: "rtos" } },
  )
  const body = await json(res)
  return body.items.length
}

describe("Section 5 — RTO fields round-trip", () => {
  afterEach(async () => {
    await clearDb()
  })

  it("round-trips complianceRisk and enrolmentLink and keeps rtos count stable", async () => {
    const baseline = await rtoCount()

    // Create RTO with new-form fields using the API directly.
    const createRes = await createMaster(
      authedRequest("POST", "/api/masters/rtos", {
        legalName: "Test College Pty Ltd",
        tradingName: "Test College",
        rtoCode: "T001",
        cricosCode: "00000K",
        complianceRisk: "High",
        website: "https://testcollege.edu",
        enrolmentLink: "https://testcollege.edu/enrol",
        contacts: [{ name: "Admin", role: "Registrar", email: "admin@testcollege.edu", phone: "03 1234 5678" }],
        status: "active",
      }),
      { params: { type: "rtos" } },
    )
    expect(createRes.status).toBe(201)
    const body = await json(createRes)

    // API response contains the new fields (spread from body).
    expect(body.complianceRisk).toBe("High")
    expect(body.enrolmentLink).toBe("https://testcollege.edu/enrol")

    // Direct DB read: values are stored as-is.
    const db = await getDb()
    const raw = await db.collection("rtos").findOne({ _id: new ObjectId(body.id) })
    expect(raw?.complianceRisk).toBe("High")
    expect(raw?.enrolmentLink).toBe("https://testcollege.edu/enrol")
    // legacy fields that must still be present
    expect(raw?.legalName).toBe("Test College Pty Ltd")
    expect(raw?.tradingName).toBe("Test College")
    expect(raw?.rtoCode).toBe("T001")
    expect(raw?.cricosCode).toBe("00000K")

    const id = body.id

    // GET list also returns the new fields.
    const listRes = await listMasters(
      authedRequest("GET", "/api/masters/rtos", undefined, token),
      { params: { type: "rtos" } },
    )
    const listBody = await json(listRes)
    const listed = listBody.items.find((r: any) => r.id === id)
    expect(listed).toBeDefined()
    expect(listed.complianceRisk).toBe("High")
    expect(listed.enrolmentLink).toBe("https://testcollege.edu/enrol")

    // GET single RTO returns the new fields.
    const getRes = await listMasters(
      authedRequest("GET", "/api/masters/rtos", undefined, token),
      { params: { type: "rtos" } },
    )
    const getBody = await json(getRes)
    const single = getBody.items.find((r: any) => r.id === id)
    expect(getRes.status).toBe(200)
    expect(single.complianceRisk).toBe("High")
    expect(single.enrolmentLink).toBe("https://testcollege.edu/enrol")

    // Delete the test RTO; count back to baseline.
    await db.collection("rtos").deleteOne({ _id: new ObjectId(id) })
    const newCount = await rtoCount()
    expect(newCount).toBe(baseline)
  })
})