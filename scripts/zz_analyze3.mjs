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

const qualDocs = await db.collection("qualifications").find({}, { projection: { _id: 1, code: 1, title: 1 } }).toArray();
const rtoDocs = await db.collection("rtos").find({}, { projection: { _id: 1, legalName: 1, rtoCode: 1 } }).toArray();
const agentDocs = await db.collection("agents").find({}, { projection: { _id: 1, name: 1 } }).toArray();
const qMap = new Map(qualDocs.map((d) => [String(d._id), d]));
const rMap = new Map(rtoDocs.map((d) => [String(d._id), d]));
const aMap = new Map(agentDocs.map((d) => [String(d._id), d]));

const orders = await db.collection("orders").find({}, { projection: { qualificationId: 1, rtoId: 1, sourceAgentId: 1, supplierCostSnapshot: 1, sellingPrice: 1 } }).toArray();
const pairAgg = new Map();
const tripleAgg = new Map();
for (const o of orders) {
  const qv = o.qualificationId ? String(o.qualificationId) : null;
  const rv = o.rtoId ? String(o.rtoId) : null;
  const av = o.sourceAgentId ? String(o.sourceAgentId) : null;
  if (qv && rv && qMap.has(qv) && rMap.has(rv)) {
    const k = qv + "|" + rv;
    if (!pairAgg.has(k)) pairAgg.set(k, { count: 0, agents: new Set(), maxCost: 0, maxPrice: 0 });
    const p = pairAgg.get(k);
    p.count++;
    if (av && aMap.has(av)) p.agents.add(av);
    p.maxCost = Math.max(p.maxCost, Number(o.supplierCostSnapshot) || 0);
    p.maxPrice = Math.max(p.maxPrice, Number(o.sellingPrice) || 0);
  }
  if (qv && rv && av && qMap.has(qv) && rMap.has(rv) && aMap.has(av)) {
    const k = qv + "|" + rv + "|" + av;
    if (!tripleAgg.has(k)) tripleAgg.set(k, { count: 0, maxCost: 0, maxPrice: 0 });
    const t = tripleAgg.get(k);
    t.count++;
    t.maxCost = Math.max(t.maxCost, Number(o.supplierCostSnapshot) || 0);
    t.maxPrice = Math.max(t.maxPrice, Number(o.sellingPrice) || 0);
  }
}
log("PAIRS:");
for (const [k, v] of [...pairAgg.entries()].sort()) {
  const [q, r] = k.split("|");
  log("  " + (qMap.get(q)?.code ?? "?") + " | " + (rMap.get(r)?.legalName ?? "?") + " | orders=" + v.count + " agents=" + v.agents.size + " maxCost=" + v.maxCost + " maxPrice=" + v.maxPrice);
}
log("TRIPLES:");
for (const [k, v] of [...tripleAgg.entries()].sort()) {
  const [q, r, a] = k.split("|");
  log("  " + (qMap.get(q)?.code ?? "?") + " | " + (rMap.get(r)?.legalName ?? "?") + " | agent=" + (aMap.get(a)?.name ?? "?") + " | orders=" + v.count + " maxCost=" + v.maxCost + " maxPrice=" + v.maxPrice);
}
// existing mappings for these pairs
const mapDocs = await db.collection("qualification-rto-mappings").find({}, { projection: { qualificationId: 1, rtoId: 1, status: 1 } }).toArray();
const mapSet = new Set(mapDocs.map((d) => String(d.qualificationId) + "|" + String(d.rtoId)));
log("EXISTING MAPPING STATUS for pair order: ");
for (const k of pairAgg.keys()) {
  const d = mapDocs.find((m) => String(m.qualificationId) + "|" + String(m.rtoId) === k);
  log("  pair " + k + " -> " + (d ? d.status : "none"));
}
// scopes for these pairs
const scopeDocs = await db.collection("rto_qualification_scopes").find({}, { projection: { qualificationId: 1, issuingRtoId: 1, intermediaryPartnerId: 1 } }).toArray();
log("SCOPES: " + JSON.stringify(scopeDocs));
fs.writeFileSync("/tmp/zz_analyze3_out.txt", out.join("\n") + "\n");
await client.close();
