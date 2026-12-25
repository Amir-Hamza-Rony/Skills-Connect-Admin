import fs from "node:fs";
import { MongoClient } from "mongodb";

const raw = fs.readFileSync(".env", "utf8");
const env = {};
for (const line of raw.split(/\r?\n/)) {
  const t = line.trim();
  if (!t || t.startsWith("#")) continue;
  const i = t.indexOf("=");
  if (i > 0) {
    let v = t.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    env[t.slice(0, i).trim()] = v;
  }
}
const client = new MongoClient(env.MONGODB_URI);
await client.connect();
const db = client.db(env.MONGODB_DB ?? "skills_connect_admin");
const out = [];
const log = (s) => out.push(s);

const collList = await db.listCollections();
const collNames = (typeof collList.toArray === "function" ? await collList.toArray() : collList).map((c) => c.name).sort();
log("COLLECTIONS: " + collNames.join(","));
for (const n of collNames) log("COUNT " + n + " " + (await db.collection(n).countDocuments()));

const count = async (n) => db.collection(n).countDocuments();

// schema info for orders
const orderKeys = new Set();
let sample = await db.collection("orders").find({}).limit(5).toArray();
for (const d of sample) for (const k of Object.keys(d)) orderKeys.add(k);
log("ORDER_KEYS: " + [...orderKeys].join(","));

const dumpColl = async (name, opts) => {
  const docs = await db.collection(name).find(opts?.filter ?? {}, opts?.proj ?? {}).limit(50).toArray();
  log("== " + name + " ==");
  for (const d of docs) log(JSON.stringify(d));
};

await dumpColl("qualification-rto-mappings");
await dumpColl("supplier-routes");
await dumpColl("rto-qualification-scopes");
await dumpColl("rpl-partners");
await dumpColl("price_categories");
await dumpColl("price_lists", { proj: { amount: 1, categoryId: 1, code: 1, name: 1, currency: 1 } });
await dumpColl("qualifications", { proj: { code: 1, name: 1, active: 1 } });
await dumpColl("rtos", { proj: { code: 1, name: 1, active: 1, lowestTrueRtoCost: 1, effectiveFrom: 1, effectiveTo: 1 } });
await dumpColl("agents", { proj: { code: 1, name: 1, active: 1, type: 1 } });

// order field distribution
const orders = await db.collection("orders").find({}, { projection: { qualificationId: 1, rtoId: 1, sourceAgentId: 1, rtoContactId: 1, supplierRouteId: 1, status: 1, sellingPrice: 1, supplierCostSnapshot: 1 } }).toArray();
const qIds = new Set((await db.collection("qualifications").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
const rIds = new Set((await db.collection("rtos").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
const aIds = new Set((await db.collection("agents").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
log("orderCount " + orders.length);
const pairs = new Map(); // qualId|rtoId -> count
const triples = new Map();
const invalidPairs = new Map();
let withQ = 0, withR = 0, withA = 0;
for (const o of orders) {
  const q = o.qualificationId ? String(o.qualificationId) : null;
  const r = o.rtoId ? String(o.rtoId) : null;
  const a = o.sourceAgentId ? String(o.sourceAgentId) : null;
  if (q && qIds.has(q)) withQ++;
  if (r && rIds.has(r)) withR++;
  if (a && aIds.has(a)) withA++;
  if (q && r && qIds.has(q) && rIds.has(r)) {
    const k = q + "|" + r;
    pairs.set(k, (pairs.get(k) ?? 0) + 1);
  }
  if (q && r && a && qIds.has(q) && rIds.has(r) && aIds.has(a)) {
    const k = q + "|" + r + "|" + a;
    triples.set(k, (triples.get(k) ?? 0) + 1);
  }
}
log("orders with valid qualId: " + withQ + " valid rtoId: " + withR + " valid sourceAgentId: " + withA);
log("distinct valid (qual|rto) pairs: " + [...pairs.entries()].map(([k, c]) => k + "=" + c).join(" "));
log("distinct valid (qual|rto|agent) triples: " + [...triples.entries()].map(([k, c]) => k + "=" + c).join(" "));
const existingM = await db.collection("qualification-rto-mappings").find({}, { projection: { qualificationId: 1, rtoId: 1, status: 1 } }).toArray();
log("EXISTING MAPPINGS: " + JSON.stringify(existingM));
const existingR = await db.collection("supplier-routes").find({}, { projection: { qualificationId: 1, rtoId: 1, sourceAgentId: 1, status: 1, wholesaleCost: 1 } }).toArray();
log("EXISTING ROUTES: " + JSON.stringify(existingR));

fs.writeFileSync("/tmp/zz_analyze_out.txt", out.join("\n"));
await client.close();
