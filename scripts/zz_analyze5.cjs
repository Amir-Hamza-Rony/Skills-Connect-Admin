const fs = require("node:fs");
const d = JSON.parse(fs.readFileSync("/tmp/zz_dump.json", "utf8"));
const qids = new Set(d.qualifications.map((q) => String(q._id)));
const rids = new Set(d.rtos.map((r) => String(r._id)));
const aids = new Set(d.agents.map((a) => String(a._id)));
let c = { q: 0, r: 0, a: 0, qr: 0, ra: 0, qra: 0 };
for (const o of d.orders) {
  const q = o.qualificationId ? String(o.qualificationId) : null;
  const r = o.rtoId ? String(o.rtoId) : null;
  const a = o.sourceAgentId ? String(o.sourceAgentId) : null;
  if (q && qids.has(q)) c.q++;
  if (r && rids.has(r)) c.r++;
  if (a && aids.has(a)) c.a++;
  if (q && r) c.qr++;
  if (q && a) c.ra++;
  if (q && r && a) c.qra++;
}
console.log("order ref validity counts:", c);
console.log("orders with rtoId:", d.orders.filter((o) => o.rtoId).length);
console.log("orders with sourceAgentId:", d.orders.filter((o) => o.sourceAgentId).length);
console.log("sample orders with refs:", JSON.stringify(d.orders.filter((o) => o.rtoId || o.sourceAgentId).slice(0, 4), null, 1));
const mapStatus = {};
for (const m of d.mappings) { mapStatus[m.status] = (mapStatus[m.status] || 0) + 1; }
console.log("mapping status counts:", mapStatus);
console.log("active mappings:", JSON.stringify(d.mappings.filter((m) => m.status === "active")));
console.log("dangling mappings:", JSON.stringify(d.mappings.filter((m) => !(qids.has(String(m.qualificationId)) && rids.has(String(m.rtoId))))));
console.log("routes:", JSON.stringify(d.routes));
console.log("scopes:", JSON.stringify(d.scopes));
console.log("priceLists:", JSON.stringify(d.priceLists));
console.log("priceCategories:", JSON.stringify(d.priceCategories));
console.log("rplPartners:", JSON.stringify(d.rplPartners));
console.log("qual codes sample:", JSON.stringify(d.qualifications.slice(0, 5)));
console.log("rto sample:", JSON.stringify(d.rtos.slice(0, 5)));
console.log("agent sample:", JSON.stringify(d.agents.slice(0, 5)));
