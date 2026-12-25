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
const cols = await db.listCollections().toArray();
const names = cols.map((c) => c.name).sort();
console.log("COLLECTIONS: " + names.join(","));
for (const n of names) {
  console.log("COUNT " + n + " " + (await db.collection(n).countDocuments()));
}
const dump = (name, filter, proj) => {
  return db.collection(name).find(filter ?? {}, proj ?? {}).limit(300).toArray().then((docs) => {
    console.log("== " + name + " ==");
    for (const d of docs) console.log(JSON.stringify(d));
  });
};
await dump("qualification-rto-mappings");
await dump("supplier-routes");
await dump("rto-qualification-scopes");
await dump("rpl-partners");
await dump("price_categories");
await dump("price_lists", undefined, { amount: 1, categoryId: 1, code: 1, name: 1, currency: 1 });
await dump("orders", undefined, { qualificationId: 1, rtoId: 1, sourceAgentId: 1, sellingPrice: 1, wholesaleCost: 1, status: 1 });
await client.close();
