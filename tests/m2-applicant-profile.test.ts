/**
 * Section 2 proof — Applicant / Applicant Directory changes:
 *  1. Name fields: givenNames + surname stored; legacy legalName/preferredName
 *     used as fallback (no migration).
 *  2. USI removed from all product surfaces / API responses; stored value kept in
 *     DB but never exposed.
 *  3. New applicant fields: courseName, enrolmentDate, gender, nationality,
 *     emergencyContact (3 parts), citizenResident, services (phone/email reused).
 *  4. Services: multi-select dropdown.
 *
 * Runs against the in-memory replica set (tests/setup.ts). No production DB,
 * no migration, no backfill.
 */

import { ObjectId } from "mongodb"
import { afterEach, describe, expect, it } from "vitest"
import { getDb } from "@/lib/db"
import { POST as createClient, GET as listClients } from "@/app/api/clients/route"
import { GET as getClient } from "@/app/api/clients/[id]/route"
import {
  authedRequest,
  clearDb,
  makeSuperAdminToken,
  seedClient,
} from "./helpers"

function json(res: Response) {
  return res.json() as Promise<any>
}

const token = makeSuperAdminToken()

async function clientCount() {
  const res = await listClients(authedRequest("GET", "/api/clients", undefined, token))
  const body = await json(res)
  return Array.isArray(body.clients) ? body.clients.length : 0
}

describe("Section 2 — applicant profile", () => {
  afterEach(async () => {
    await clearDb()
  })

  it("round-trips all new fields, excludes USI from API responses, and keeps count stable", async () => {
    const baseline = await clientCount()

    const res = await createClient(
      authedRequest("POST", "/api/clients", {
        givenNames: "Sarah Jane",
        surname: "Citizen",
        email: "sarah.citizen@test.com",
        phone: "0400 000 001",
        courseName: "Certificate III in Business",
        enrolmentDate: "2026-02-01",
        gender: "Female",
        nationality: "Australian",
        emergencyContact: {
          name: "John Citizen",
          relationship: "Parent",
          mobile: "0411 222 333",
        },
        citizenResident: "Yes",
        services: ["RPL", "Visa Services"],
        dob: "1990-05-05",
        visaStatus: "Citizen",
        usiNumber: "USI123456789", // stored but must NOT be exposed
        addresses: [
          {
            label: "Home",
            street: "1 Main St",
            city: "Sydney",
            state: "NSW",
            postalCode: "2000",
            country: "Australia",
          },
        ],
        status: "Active",
        notes: "round-trip test",
      }, token),
    )
    expect(res.status).toBe(201)
    const created = await json(res)
    const client = created.client

    // Stored + returned via API (usiNumber deliberately absent).
    expect(client.givenNames).toBe("Sarah Jane")
    expect(client.surname).toBe("Citizen")
    expect(client.courseName).toBe("Certificate III in Business")
    expect(client.enrolmentDate).toBe("2026-02-01")
    expect(client.gender).toBe("Female")
    expect(client.nationality).toBe("Australian")
    expect(client.citizenResident).toBe("Yes")
    expect(client.services).toEqual(["RPL", "Visa Services"])
    expect(client.emergencyContact).toMatchObject({
      name: "John Citizen",
      relationship: "Parent",
      mobile: "0411 222 333",
    })
    expect(client.usiNumber).toBeUndefined() // USI not exposed in API response

    const id = client.id

    // GET list also excludes usiNumber.
    const listRes = await listClients(authedRequest("GET", "/api/clients", undefined, token))
    const listBody = await json(listRes)
    const listed = listBody.clients.find((c: any) => c.id === id)
    expect(listed).toBeDefined()
    expect(listed.givenNames).toBe("Sarah Jane")
    expect(listed.surname).toBe("Citizen")
    expect(listed.courseName).toBe("Certificate III in Business")
    expect(listed.services).toEqual(["RPL", "Visa Services"])
    expect(listed.usiNumber).toBeUndefined()

    // GET single excludes usiNumber.
    const singleRes = await getClient(authedRequest("GET", `/api/clients/${id}`, undefined, token), {
      params: { id },
    })
    expect(singleRes.status).toBe(200)
    const single = await json(singleRes)
    expect(single.client.usiNumber).toBeUndefined()
    expect(single.client.givenNames).toBe("Sarah Jane")

    // Direct DB: usiNumber IS still stored (never deleted from DB).
    const db = await getDb()
    const raw = await db.collection("clients").findOne({ _id: new ObjectId(id) })
    expect(raw?.usiNumber).toBe("USI123456789")
    expect(raw?.givenNames).toBe("Sarah Jane")

    // Delete the test record; count back to baseline.
    await db.collection("clients").deleteOne({ _id: new ObjectId(id) })
    expect(await clientCount()).toBe(baseline)
  })

  it("legacy client (no givenNames/surname) falls back to legalName, with no USI exposed", async () => {
    const id = await seedClient(new ObjectId(), "Existing Applicant", "existing@test.com")

    const res = await getClient(authedRequest("GET", `/api/clients/${String(id)}`, undefined, token), {
      params: { id: String(id) },
    })
    expect(res.status).toBe(200)
    const client = await json(res)
    // Legacy: givenNames/surname absent, legalName present -> display fallback = legalName.
    expect(client.client.givenNames).toBeNull()
    expect(client.client.surname).toBeNull()
    expect(client.client.legalName).toBe("Existing Applicant")
    expect(client.client.usiNumber).toBeUndefined() // USI not exposed even if stored
    const display = (client.client.givenNames || client.client.surname
      ? `${client.client.givenNames ?? ""} ${client.client.surname ?? ""}`.trim()
      : client.client.legalName) || "—"
    expect(display).toBe("Existing Applicant")
  })
})
