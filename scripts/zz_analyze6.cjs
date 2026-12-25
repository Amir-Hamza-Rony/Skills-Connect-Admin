const fs = require("node:fs");
const d = JSON.parse(fs.readFileSync("/tmp/zz_dump.json", "utf8"));
const qids = new Set(d.qualifications.map((q) => String(q._id)));
const rids = new Set(d.rtos.map((r) => String(r._id)));
const aids = new Set(d.agents.map((a) => String(a._id)));
// cross-tab: is qual valid, is rto present, is rto valid, is sourceAgent present, is sourceAgent valid
const tab = {};
for (const o of d.orders) {
  const q = o.qualificationId ? String(o.qualificationId) : null;
  const r = o.rtoId ? String(o.rtoId) : null;
  const a = o.sourceAgentId ? String(o.sourceAgentId) : null;
  const qv = q ? qids.has(q) : false;
  const rp = r ? true : false;
  const rv = r ? rids.has(r) : false;
  const ap = a ? true : false;
  const av = a ? aids.has(a) : false;
  const k = `${qv ? "qv" : "q-"}|${rp ? "rp" : "-"}|${rv ? "rv" : "r-"}|${ap ? "ap" : "-"}|${av ? "av" : "a-"}`;
  tab[k] = (tab[k] || 0) + 1;
}
console.log("cross-tab (qualValid|rtoPresent|rtoValid|sourceAgentPresent|sourceAgentValid):");
console.log(tab);
// distinct pairs/triples with any validity
const pairs = new Set();
const triples = new Set();
for (const o of d.orders) {
  const q = o.qualificationId ? String(o.qualificationId) : null;
  const r = o.rtoId ? String(o.rtoId) : null;
  const a = o.sourceAgentId ? String(o.sourceAgentId) : null;
  if (q && r) pairs.add(q + "|" + r);
  if (q && r && a) triples.add(q + "|" + r + "|" + a);
}
console.log("distinct pairs:", pairs.size, "distinct triples:", triples.size);
// for pairs where qual valid: are rto ids valid?
let n = 0;
for (const p of pairs) { const [q, r] = p.split("|"); if (qids.has(q)) { n++; if (!rids.has(r)) console.log("pair with valid qual, invalid rto:", p); } }
console.log("pairs with valid qual:", n);
// routes validity detail
for (const r of d.routes) {
  console.log("route qvalid=" + qids.has(String(r.qualificationId)) + " rvalid=" + rids.has(String(r.rtoId)) + " avalid=" + aids.has(String(r.sourceAgentId)) + " wc=" + r.wholesaleCost);
}
for (const s of d.scopes) {
  console.log("scope qvalid=" + qids.has(String(s.qualificationId)) + " rvalid=" + rids.has(String(s.issuingRtoId)) + " partner=" + (s.intermediaryPartnerId ? (aids.has(String(s.intermediaryPartnerId)) ? "agent-exists" : "agent-missing") : "null"));
}
// price lists validity
for (const p of d.priceLists) {
  console.log("priceList qvalid=" + qids.has(String(p.qualificationId)) + " catvalid=" + d.priceCategories.some((c) => String(c._id) === String(p.priceCategoryId)) + " channel=" + p.channel);
}
