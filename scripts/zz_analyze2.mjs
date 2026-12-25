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

const ids = {};
for (const c of ["qualifications", "rtos", "agents", "clients"]) {
  const coll = db.collection(c);
  ids[c] = new Set((await coll.find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
}
const exists = (c, v) => !!v && ids[c] && ids[c].has(String(v));

const orders = await db.collection("orders").find({}, { projection: { qualificationId: 1, rtoId: 1, sourceAgentId: 1, rtoContactId: 1, supplierCostSnapshot: 1, sellingPrice: 1 } }).toArray();
const combos = new Map();
const pairCounts = new Map();
const tripleCounts = new Map();
for (const o of orders) {
  const qv = o.qualificationId ? String(o.qualificationId) : null;
  const rv = o.rtoId ? String(o.rtoId) : null;
  const av = o.sourceAgentId ? String(o.sourceAgentId) : null;
  const c = (exists("qualifications", qv) ? "qOK" : "qBAD") + "," + (exists("rtos", rv) ? "rOK" : "rBad") + "," + (exists("agents", av) ? "aOK" : "aBad");
  combos.set(c, (combos.get(c) ?? 0) + 1);
  if (qv && rv) {
    const k = qv + "|" + rv;
    pairCounts.set(k, (pairCounts.get(k) ?? 0) + 1);
  }
  if (qv && rv && av) {
    const k = qv + "|" + rv + "|" + av;
    tripleCounts.set(k, (tripleCounts.get(k) ?? 0) + 1);
  }
}
log("COMBOS(qOK,rBad,aBad etc):");
for (const [k, v] of [...combos.entries()].sort()) log("  " + k + " " + v);
log("PAIRS (qual|rto) counts: " + [...pairCounts.entries()].map(([k, v]) => k + ":" + v).join(" "));
log("TRIPLES (qual|rto|agent) counts: " + [...tripleCounts.entries()].map(([k, v]) => k + ":" + v).join(" "));

// rto docs: cost fields
const rtos = await db.collection("rtos").find({}, { projection: { legalName: 1, rtoCode: 1, lowestTrueRtoCost: 1, trueRtoCost: 1, approvedInternalFloor: 1, fields: 1 } }).toArray();
log("RTO sample keys: " + (rtos[0] ? Object.keys(rtos[0]).join(",") : "none"));
for (const r of rtos.slice(0, 3)) log("RTO " + JSON.stringify(r));
// agents sample
const agents = await db.collection("agents").find({}, { projection: { code: 1, name: 1, type: 1, role: 1, status: 1 } }).toArray();
log("AGENT sample: " + JSON.stringify(agents.slice(0, 5)));
// scopes
const scopes = await db.collection("rto_qualification_scopes").find({}).toArray();
log("SCOPES: " + JSON.stringify(scopes));
// partners
const partners = await db.collection("rpl_partners").find({}).toArray();
log("PARTNERS: " + JSON.stringify(partners));
// rto full first
const r0 = await db.collection("rtos").find({}).limit(1).toArray();
if (r0[0]) log("RTO0 FULL: " + JSON.stringify(r0[0]));
const a0 = await db.collection("agents").find({}).limit(1).toArray();
if (a0[0]) log("AGENT0 FULL: " + JSON.stringify(a0[0]));

fs.writeFileSync("/tmp/zz_analyze2_out.txt", out.join("\n") + "\n");
await client.close();
