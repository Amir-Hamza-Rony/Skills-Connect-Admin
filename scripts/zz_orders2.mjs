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
const orders = await db.collection("orders").find({ rtoId: { $ne: null } }, { projection: { status: 1, qualificationId: 1, rtoId: 1, sourceAgentId: 1, clientId: 1, sellingPrice: 1, otherCost: 1, createdAt: 1 } }).limit(6).toArray();
console.log("ORDERS WITH RT0ID:");
console.log(JSON.stringify(orders, null, 1));
const one = await db.collection("orders").findOne({}, { projection: { status: 1, qualificationId: 1, rtoId: 1, sourceAgentId: 1, clientId: 1, sellingPrice: 1, otherCost: 1, createdAt: 1 } });
console.log("ONE ORDER:");
console.log(JSON.stringify(one, null, 1));
await client.close();
