/**
 * Backfill Qualification–RTO mappings for EXISTING supplier routes.
 *
 * Idempotent: safe to run more than once. For every supplier-route document,
 * ensures a qualification-rto-mapping exists for its (qualificationId, rtoId)
 * pair with status "active". If a mapping already exists, it is activated
 * (status set to "active") but never duplicated.
 *
 * Reads MONGODB_URI and MONGODB_DB from .env / environment.
 * Never deletes or modifies existing business records beyond mapping activation.
 *
 * Usage: node scripts/backfill-qualification-rto-mappings.mjs
 */

import { MongoClient } from "mongodb";
import fs from "fs";
import path from "path";

const envPath = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    if (!(key in process.env)) process.env[key] = val;
  }
}

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB ?? "skills_connect_admin";

if (!uri) {
  console.error("MONGODB_URI is not set.");
  process.exit(1);
}

const now = new Date();

async function main() {
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db(dbName);

    const routeColl = db.collection("supplier-routes");
    const mappingColl = db.collection("qualification-rto-mappings");

    // 1. Scan all supplier routes (active and inactive).
    const routes = await routeColl.find({}, { projection: { qualificationId: 1, rtoId: 1, status: 1, effectiveFrom: 1, effectiveTo: 1 } }).toArray();
    console.log(`Routes scanned: ${routes.length}`);

    let mappingsCreated = 0;
    let mappingsAlreadyPresent = 0;
    let mappingsActivated = 0;
    let skipped = 0;
    const skipReasons = [];

    for (const route of routes) {
      const qId = route.qualificationId;
      const rId = route.rtoId;

      // Skip routes missing either side of the pair.
      if (!qId || !rId) {
        skipped++;
        skipReasons.push(`route ${route._id}: missing qualificationId or rtoId`);
        continue;
      }

      const existing = await mappingColl.findOne({ qualificationId: qId, rtoId: rId });

      if (existing) {
        mappingsAlreadyPresent++;
        if (existing.status !== "active") {
          await mappingColl.updateOne(
            { _id: existing._id },
            { $set: { status: "active", updatedAt: now } },
          );
          mappingsActivated++;
        }
      } else {
        await mappingColl.insertOne({
          qualificationId: qId,
          rtoId: rId,
          status: "active",
          effectiveFrom: route.effectiveFrom ?? null,
          effectiveTo: route.effectiveTo ?? null,
          createdAt: now,
          updatedAt: now,
        });
        mappingsCreated++;
      }
    }

    console.log(`Mappings created: ${mappingsCreated}`);
    console.log(`Mappings already present: ${mappingsAlreadyPresent}`);
    console.log(`Mappings activated (were inactive): ${mappingsActivated}`);
    console.log(`Routes skipped: ${skipped}`);
    if (skipReasons.length > 0) {
      console.log("Skip reasons:");
      for (const reason of skipReasons) {
        console.log(`  - ${reason}`);
      }
    }

    // Final verification: count total mappings.
    const totalMappings = await mappingColl.countDocuments({});
    console.log(`Total qualification-rto-mappings in DB: ${totalMappings}`);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
