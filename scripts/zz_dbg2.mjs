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
const rids = new Set((await db.collection("rtos").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
let nNull = 0;
let nVal = 0;
let nReal = 0;
const sample = [];
for await (const o of db.collection("orders").find({}, { projection: { rtoId: 1 } })) {
  if (!o.rtoId) { nNull++; continue; }
  nVal++;
  if (rids.has(String(o.rtoId))) nReal++;
  if (sample.length < 5) sample.push(String(o.rtoId));
}
log("rtoId null=" + nNull + " nonNull=" + nVal + " real=" + nReal);
log("sample nonNull rtoIds: " + sample.join(","));
fs.writeFileSync("/tmp/zz_dbg2_out.txt", out.join("\n") + "\n");
await client.close();
