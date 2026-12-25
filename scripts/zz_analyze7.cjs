const fs = require("node:fs");
const d = JSON.parse(fs.readFileSync("/tmp/zz_dump.json", "utf8"));
const qids = new Set(d.qualifications.map((q) => String(q._id)));
const rids = new Set(d.rtos.map((r) => String(r._id)));
const aids = new Set(d.agents.map((a) => String(a._id)));
const plCatIds = new Set(d.priceCategories.map((c) => String(c._id)));
let mValid = 0;
let mInvalid = 0;
let mActive = 0;
let mActiveValid = 0;
for (const m of d.mappings) {
  const ok = qids.has(String(m.qualificationId)) && rids.has(String(m.rtoId));
  if (ok) mValid++;
  else mInvalid++;
  if (m.status === "active") { mActive++; if (ok) mActiveValid++; }
}
console.log("mappings total=" + d.mappings.length + " valid=" + mValid + " invalid=" + mInvalid + " active=" + mActive + " activeValid=" + mActiveValid);
let rValid = 0;
for (const r of d.routes) {
  if (qids.has(String(r.qualificationId)) && rids.has(String(r.rtoId)) && aids.has(String(r.sourceAgentId))) rValid++;
}
console.log("routes total=" + d.routes.length + " valid=" + rValid);
let sValid = 0;
for (const s of d.scopes) {
  if (qids.has(String(s.qualificationId)) && rids.has(String(s.issuingRtoId))) sValid++;
}
console.log("scopes total=" + d.scopes.length + " valid=" + sValid);
let plB2C = 0;
let plB2CInv = 0;
let plB2B = 0;
let plB2BInv = 0;
for (const p of d.priceLists) {
  const ok = qids.has(String(p.qualificationId)) && plCatIds.has(String(p.priceCategoryId));
  if (p.channel === "B2B") { if (ok) plB2B++; else plB2BInv++; }
  else { if (ok) plB2C++; else plB2CInv++; }
}
console.log("priceLists total=" + d.priceLists.length + " B2C valid=" + plB2C + " B2C invalid=" + plB2CInv + " B2B valid=" + plB2B + " B2B invalid=" + plB2BInv);
// order-derived pairs/triples validity
const pairs = new Set();
const triples = new Set();
for (const o of d.orders) {
  const q = o.qualificationId ? String(o.qualificationId) : null;
  const r = o.rtoId ? String(o.rtoId) : null;
  const a = o.sourceAgentId ? String(o.sourceAgentId) : null;
  if (q && r) pairs.add(q + "|" + r);
  if (q && r && a) triples.add(q + "|" + r + "|" + a);
}
let pValid = 0;
let tValid = 0;
for (const p of pairs) { const [q, r] = p.split("|"); if (qids.has(q) && rids.has(r)) pValid++; }
for (const t of triples) { const [q, r, a] = t.split("|"); if (qids.has(q) && rids.has(r) && aids.has(a)) tValid++; }
console.log("distinct order pairs=" + pairs.size + " valid=" + pValid);
console.log("distinct order triples=" + triples.size + " valid=" + tValid);
