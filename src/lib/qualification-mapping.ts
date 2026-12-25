import type { ClientSession } from "mongodb";
import { collection } from "@/lib/db";

/**
 * Ensure an ACTIVE Qualification–RTO mapping exists for a pair.
 *
 * A supplier route implies that the qualification is deliverable through the
 * RTO. Every path that creates or activates a supplier route must therefore
 * make sure the matching mapping is active, otherwise order creation later
 * fails with NO_QUALIFICATION_RTO_MAPPING even though a live route exists.
 */
export async function ensureActiveQualificationRtoMapping(input: {
  qualificationId: unknown;
  rtoId: unknown;
  effectiveFrom?: Date | string | null;
  effectiveTo?: Date | string | null;
  session?: ClientSession;
}): Promise<{ created: boolean; activated: boolean }> {
  const mappings = await collection("qualification-rto-mappings");
  const options = input.session ? { session: input.session } : undefined;
  const existing = await mappings.findOne(
    { qualificationId: input.qualificationId, rtoId: input.rtoId },
    options,
  );
  const now = new Date();
  if (existing) {
    if (existing.status === "active") return { created: false, activated: false };
    await mappings.updateOne(
      { _id: existing._id },
      { $set: { status: "active", updatedAt: now } },
      options,
    );
    return { created: false, activated: true };
  }
  const from = input.effectiveFrom ? new Date(input.effectiveFrom) : now;
  const to = input.effectiveTo ? new Date(input.effectiveTo) : null;
  await mappings.insertOne(
    {
      qualificationId: input.qualificationId,
      rtoId: input.rtoId,
      status: "active",
      effectiveFrom: Number.isNaN(from.getTime()) ? now.toISOString() : from.toISOString(),
      effectiveTo: to && !Number.isNaN(to.getTime()) ? to.toISOString() : null,
      createdAt: now,
      updatedAt: now,
    } as any,
    options,
  );
  return { created: true, activated: false };
}
