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
const qids = new Set((await db.collection("qualifications").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
const rids = new Set((await db.collection("rtos").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
const rows = [];
for await (const o of db.collection("orders").find({ rtoId: { $ne: null } }, { projection: { qualificationId: 1, rtoId: 1, sourceAgentId: 1 } })) {
  rows.push({ q: o.qualificationId ? String(o.qualificationId) : null, qOk: o.qualificationId ? qids.has(String(o.qualificationId)) : false, r: o.rtoId ? String(o.rtoId) : null, rOk: o.rtoId ? rids.has(String(o.rtoId)) : false, a: o.sourceAgentId ? String(o.sourceAgentId) : null });
}
log("orders with rtoId: " + rows.length);
for (const r of rows.slice(0, 60)) log(JSON.stringify(r));
fs.writeFileSync("/tmp/zz_dbg4_out.txt", out.join("\n") + "\n");
await client.close();
