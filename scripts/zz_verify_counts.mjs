/**
 * TEMP verification script (zz_ prefix) — loads .env for SEED_ADMIN_* only,
 * logs in, and prints baseline counts from live API. Never prints secrets.
 */
import fs from "node:fs";

const envPath = ".env";
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq === -1) continue;
    const key = t.slice(0, eq).trim();
    let val = t.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (!(key in process.env)) process.env[key] = val;
  }
}
const BASE = "http://localhost:3001";
const email = process.env.SEED_ADMIN_EMAIL;
const password = process.env.SEED_ADMIN_PASSWORD;

async function main() {
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const loginBody = await login.json();
  if (!login.ok) throw new Error("login failed " + login.status);
  const token = loginBody.accessToken;
  const H = { Authorization: `Bearer ${token}` };
  const get = async (path) => {
    const r = await fetch(`${BASE}${path}`, { headers: H });
    return { status: r.status, body: await r.json() };
  };
  const show = async (name, path) => {
    const { status, body } = await get(path);
    if (status !== 200) { console.log(`${name}: status=${status}`); return; }
    let total = null;
    if (Array.isArray(body.total !== undefined ? body.total : body.total)) total = body.total;
    if (total === undefined && body.total !== undefined) total = body.total;
    if (total === undefined && Array.isArray(body)) total = body.length;
    if (total === undefined && body.items) total = body.items.length;
    console.log(`${name}: total=${total} status=${status}`);
    if (body.total !== undefined) console.log(`${name} raw total=${JSON.stringify(body.total)}`);
  };
  await show("Applications", "/api/orders?page=1&pageSize=1");
  await show("Qualifications", "/api/masters/qualifications?page=1&pageSize=1");
  await show("RTOs", "/api/masters/rtos?page=1&pageSize=1");
  await show("Agents", "/api/masters/agents?page=1&pageSize=1");
  await show("Users", "/api/users");
  await show("Applicants", "/api/clients?page=1&pageSize=1");
  await show("Mappings", "/api/masters/qualification-rto-mappings");
  await show("Routes", "/api/masters/supplier-routes");
  await show("Price lists", "/api/masters/price-lists");
  await show("Price categories", "/api/masters/price-categories");
  await show("RTO partners", "/api/masters/rto-partners");
  await show("Orders/options", "/api/orders/options");
}
main().catch((e) => { console.error("ERR " + (e && e.message ? e.message : e)); process.exit(1); });
