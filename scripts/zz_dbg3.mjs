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
const collNames = ((await db.listCollections()).toArray ? await (await db.listCollections()).toArray() : []).map((c) => c.name).sort();
// build set of all ids
const allIds = new Set();
for (const n of collNames) {
  for await (const d of db.collection(n).find({}, { projection: { _id: 1 } })) allIds.add(String(d._id));
}
log("total distinct ids: " + allIds.size);
// collect dangling order refs
const orders = await db.collection("orders").find({}, { projection: { qualificationId: 1, rtoId: 1, sourceAgentId: 1 } }).toArray();
const qIds = new Set((await db.collection("qualifications").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
const rIds = new Set((await db.collection("rtos").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
const aIds = new Set((await db.collection("agents").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
const danglingQ = new Set(); const danglingR = new Set(); const danglingA = new Set();
for (const o of orders) {
  if (o.qualificationId && !qIds.has(String(o.qualificationId))) danglingQ.add(String(o.qualificationId));
  if (o.rtoId && !rIds.has(String(o.rtoId))) danglingR.add(String(o.rtoId));
  if (o.sourceAgentId && !aIds.has(String(o.sourceAgentId))) danglingA.add(String(o.sourceAgentId));
}
log("dangling qualificationIds: " + [...danglingQ].join(","));
log("dangling rtoIds: " + [...danglingR].join(","));
log("dangling sourceAgentIds: " + [...danglingA].join(","));
for (const id of [...danglingQ, ...danglingR, ...danglingA]) {
  if (allIds.has(id)) log("  id exists somewhere: " + id);
}
fs.writeFileSync("/tmp/zz_dbg3_out.txt", out.join("\n") + "\n");
await client.close();
