import fs from "node:fs";
import { MongoClient } from "mongodb";
const raw = fs.readFileSync(".env", "utf8");
const env = {};
for (const line of raw.split(/\r?\n/)) {
  const t = line.trim();
  if (!t || t.startsWith("#")) continue;
  const i = t.indexOf("=");
  if (i > 0) { let v = t.slice(i + 1).trim(); if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1); env[t.slice(0, i).trim()] = v; }
}
const client = new MongoClient(env.MONGODB_URI);
await client.connect();
const db = client.db(env.MONGODB_DB ?? "skills_connect_admin");
const out = [];
const log = (s) => out.push(s);
const orders = await db.collection("orders").find({}, { projection: { qualificationId: 1, rtoId: 1, sourceAgentId: 1, salesAgentId: 1 } }).limit(12).toArray();
for (const o of orders) log(JSON.stringify(o));
const qids = new Set((await db.collection("qualifications").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
const rids = new Set((await db.collection("rtos").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
const aids = new Set((await db.collection("agents").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
log("q sample: " + [...qids].slice(0, 3).join(","));
log("r sample: " + [...rids].slice(0, 3).join(","));
log("a sample: " + [...aids].slice(0, 3).join(","));
fs.writeFileSync("/tmp/zz_dbg_out.txt", out.join("\n") + "\n");
await client.close();
