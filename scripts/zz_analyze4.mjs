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
const qids = new Set((await db.collection("qualifications").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
const rids = new Set((await db.collection("rtos").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
const aids = new Set((await db.collection("agents").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
const orders = await db.collection("orders").find({}, { projection: { qualificationId: 1, rtoId: 1, sourceAgentId: 1 } }).toArray();
const orderPairs = new Map();
const orderTriples = new Map();
for (const o of orders) {
  const q = o.qualificationId ? String(o.qualificationId) : null;
  const r = o.rtoId ? String(o.rtoId) : null;
  const a = o.sourceAgentId ? String(o.sourceAgentId) : null;
  if (q && r) { const k = q + "|" + r; orderPairs.set(k, (orderPairs.get(k) ?? 0) + 1); }
  if (q && r && a) { const k = q + "|" + r + "|" + a; orderTriples.set(k, (orderTriples.get(k) ?? 0) + 1); }
}
const mappings = await db.collection("qualification-rto-mappings").find({}, { projection: { qualificationId: 1, rtoId: 1, status: 1 } }).toArray();
const routes = await db.collection("supplier-routes").find({}, { projection: { qualificationId: 1, rtoId: 1, sourceAgentId: 1, status: 1, wholesaleCost: 1 } }).toArray();
let mapValid = 0;
const mapValidList = [];
for (const m of mappings) {
  if (qids.has(String(m.qualificationId)) && rids.has(String(m.rtoId))) { mapValid++; mapValidList.push({ q: String(m.qualificationId), r: String(m.rtoId), status: m.status }); }
}
let routeValid = 0;
const routeValidList = [];
for (const r of routes) {
  if (qids.has(String(r.qualificationId)) && rids.has(String(r.rtoId)) && aids.has(String(r.sourceAgentId))) { routeValid++; routeValidList.push({ q: String(r.qualificationId), r: String(r.rtoId), a: String(r.sourceAgentId), wc: r.wholesaleCost }); }
}
log("mappings total=" + mappings.length + " valid(q&r)=" + mapValid);
log("routes total=" + routes.length + " valid(all3)=" + routeValid);
log("mapValidList: " + JSON.stringify(mapValidList));
log("routeValidList: " + JSON.stringify(routeValidList));
const validPairs = [...orderPairs.keys()].filter((k) => qids.has(k.split("|")[0]) && rids.has(k.split("|")[1]));
log("order pairs total=" + orderPairs.size + " valid=" + validPairs.length);
const validTriples = [...orderTriples.keys()].filter((k) => { const p = k.split("|"); return qids.has(p[0]) && rids.has(p[1]) && aids.has(p[2]); });
log("order triples total=" + orderTriples.size + " valid=" + validTriples.length);
const mapPairSet = new Set(mappings.map((m) => String(m.qualificationId) + "|" + String(m.rtoId)));
const overlap = [...orderPairs.keys()].filter((k) => mapPairSet.has(k));
log("order pairs already in mappings: " + overlap.length + " " + JSON.stringify(overlap.slice(0, 10)));
const mapPairSetValid = new Set(mapValidList.map((m) => m.q + "|" + m.r));
log("order pairs that are valid AND in valid mappings: " + validPairs.filter((k) => mapPairSetValid.has(k)).length);
fs.writeFileSync("/tmp/zz_analyze4_out.txt", out.join("\n") + "\n");
await client.close();
