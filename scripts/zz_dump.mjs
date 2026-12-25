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

const qids = new Set((await db.collection("qualifications").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
const rids = new Set((await db.collection("rtos").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
const aids = new Set((await db.collection("agents").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));

const orders = await db.collection("orders").find({}, { projection: { qualificationId: 1, rtoId: 1, sourceAgentId: 1 } }).toArray();
const rtos = await db.collection("rtos").find({}, { projection: { _id: 1, legalName: 1, rtoCode: 1, status: 1 } }).toArray();
const qualifications = await db.collection("qualifications").find({}, { projection: { _id: 1, code: 1, title: 1, status: 1 } }).toArray();
const agents = await db.collection("agents").find({}, { projection: { _id: 1, name: 1, type: 1, status: 1 } }).toArray();
const mappings = await db.collection("qualification-rto-mappings").find({}, { projection: { _id: 1, qualificationId: 1, rtoId: 1, status: 1, effectiveFrom: 1, effectiveTo: 1 } }).toArray();
const routes = await db.collection("supplier-routes").find({}, { projection: { _id: 1, qualificationId: 1, rtoId: 1, sourceAgentId: 1, status: 1, wholesaleCost: 1, effectiveFrom: 1, effectiveTo: 1 } }).toArray();
const scopes = await db.collection("rto_qualification_scopes").find({}, { projection: { _id: 1, qualificationId: 1, issuingRtoId: 1, intermediaryPartnerId: 1, deliveryMode: 1, status: 1, trueRtoCost: 1 } }).toArray();
const priceLists = await db.collection("price_lists").find({}, { projection: { _id: 1, qualificationId: 1, priceCategoryId: 1, amount: 1, currency: 1, channel: 1, status: 1 } }).toArray();
const priceCategories = await db.collection("price_categories").find({}, { projection: { _id: 1, code: 1, name: 1, channel: 1, status: 1 } }).toArray();
const rplPartners = await db.collection("rpl_partners").find({}, { projection: { _id: 1, companyName: 1, tradingName: 1, status: 1, qualificationIds: 1 } }).toArray();

const dump = { orders, rtos, qualifications, agents, mappings, routes, scopes, priceLists, priceCategories, rplPartners };
fs.writeFileSync("/tmp/zz_dump.json", JSON.stringify(dump, null, 1));

// console summary
const strSet = (a) => [...new Set(a.map((x) => String(x)).filter(Boolean))];
const ordQ = strSet(orders.map((o) => o.qualificationId));
const ordR = strSet(orders.map((o) => o.rtoId));
const ordA = strSet(orders.map((o) => o.sourceAgentId));
console.log("order qualificationId values: " + ordQ.length + " ; rtoId values: " + ordR.length + " ; sourceAgentId values: " + ordA.length);
console.log("rto ids: " + [...rids].length);
console.log("rto ids not in order rtoId set: " + [...rids].filter((id) => !ordR.includes(id)).length);
console.log("order rtoId values not in rto id set: " + ordR.filter((id) => !rids.has(id)));
console.log("agent ids not in order sourceAgentId set: " + [...aids].filter((id) => !ordA.includes(id)).length);
console.log("order sourceAgentId values not in agent id set: " + ordA.filter((id) => !aids.has(id)));
console.log("mappings: " + mappings.length + " routes: " + routes.length + " scopes: " + scopes.length + " priceLists: " + priceLists.length + " priceCategories: " + priceCategories.length + " rplPartners: " + rplPartners.length);
await client.close();
