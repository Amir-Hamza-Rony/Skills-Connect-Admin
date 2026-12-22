# PROGRESS — Skills Connect Admin

Dated log of completed work and proof. Newest entries first. Update after every
task (see `AGENTS.md`).

## 2026-12-22 - STEP 1 KITS / STEP 2 CHANNEL / STEP 3 AUDIT / STEP 4 COMMISSION / STEP 5 REGRESSION / STEP 6 VALIDATION

- Steps 1-4 fixes (root cause found, code changed, runtime proof via API and
  rendered Chrome/CDP):
  - KITS: GET /api/enrolment-kits returns active kits only; POST returns
    {kit}; PATCH persists fileName/sizeBytes; DELETE returns 200; kit
    total back to 0.
  - CHANNEL: price-categories/price-lists map the channel and validate it
    server-side; category/list channel mismatch returns 400; UI Channel
    column and edit prefill + select; category/list totals back to 0.
  - AUDIT: objectIdHex handles the single-key {id} lookup; src/lib/audit.ts
    stores sanitized changes; GET /api/audit returns changes; PATCH
    /api/clients/[id] diffs AUDIT_TRACKED_FIELDS; audit view prefers
    explicit changes; clients 894 before/after; audit changes captured
    (5 entries).
  - COMMISSION: rule PATCH allows exactly one of agentId or
    responsibility (both/neither -> 400 BAD_REQUEST "Provide either
    agentId or responsibility, not both."); role<->agent switching 200;
    UI prefill/switch to Joseph Taouk; effectiveFrom prefill
    2027-01-01; rules back to 4.
- Step 5 regression (zzstep5ui.mjs, API + Chrome/CDP rendered): 16/16
  sections PASS. Search "object" -> 0 rows for rtos/agents/qualifications;
  add dialogs have neutral placeholders (no demo data); qualification
  compliance edit persisted (Good) and reopen shows Good; price list edit
  prefill (amount 4321->5555, from/to retained, channel B2C) and cleanup;
  applicant create/edit/delete; application create (with TEST supplier
  route: price AUD 2500, supplierCostSnapshot 1000, otherCost 0,
  currency AUD) / edit (rtoContactName, notes, client phone
  0411111111) / delete; supplier route cleanup; commission rule UI edit
  (effectiveTo 2027-12-31) and cleanup; RTO partner create/View/Delete;
  bundle UI CRUD (component codes VQ001, CPP50619; delivery modes RPL,
  ONLINE) and cleanup; settings persist/restore; RTO Bills KPIs
  (unfiltered 957/15/1/$26,000.00 "Page 1 of 20"; search "Unlinked
  RTO" 53/15/1/$26,000.00 "Page 1 of 2"); FINAL_BASELINE PASS (orders
  962, qualifications 191, rtos 18, agents 27, users 13, clients 894,
  partners 0, bundles 0, kits 0, categories 0, price lists 0, commission
  rules 4, supplier routes 1); no TEST-2026-12-20 leftovers.
- Step 6 validation: .next deleted (379,442,440 bytes ~= 361.86 MB
  freed); npm run typecheck exit 0; npm run build (unfiltered) exit 0
  (171 static pages); npm test exit 0 (37 files / 436 tests);
  npm run lint exit 0 (warnings only, pre-existing); dev restarted
  on 3001, health 200; port 3000 (PID 18412) untouched; baseline
  counts re-verified (orders 962, qualifications 191, rtos 18, agents
  27, users 13, clients 894, partners 0, bundles 0, kits 0, categories
  0, price lists 0, commission rules 4, supplier routes 1); leftover
  scan clean.

## 2026-12-22 — AUTH LOOP FIX (2026-12-22)

- AUTH LOOP FIX — root cause in `src/lib/api.ts` (`apiFetch`): a 401
  triggers one silent refresh + one retry (already max one), but if the
  retried request was still 401 the session was not dropped, so the UI kept
  seeing `/api/auth/me` 401 + `/api/auth/refresh` 200 cycles (endless loop
  / blink). Fix: when the post-refresh retry is still 401, `clearSession()`
  runs (session-lost listeners fire; the auth UI goes to login once).
- Verified chain (fresh dev server, HTTP + client-logic simulation of the
  real transpiled `src/lib/api.ts`):
  login 200 `{accessToken, user}` + `refresh_token` cookie; `GET /api/auth/me`
  without token 401; `POST /api/auth/refresh` (cookie) 200 `{accessToken}`;
  `GET /api/auth/me` with the refreshed token 200 `{user}`; repeat with the
  same token 200 with no refresh (no loop).
- Terminal log (fresh `npm run dev`):
  `POST /api/auth/login 200`, `GET /api/auth/me 401`,
  `POST /api/auth/refresh 200`, `GET /api/auth/me 200`,
  `GET /api/auth/me 200` — no repeated refresh.
- Stubbed check of the new branch: refresh ok but retry 401 → accessToken
  null + session-lost fired once.
- Validation: `npm run typecheck` exit 0; `npm test` 37 files / 436 tests;
  `npm run build` exit 0; lint warnings only (pre-existing).
- Browser-rendered proof unavailable in this environment (no Chrome/CDP
  tooling); evidence is HTTP + client simulation.

## 2026-12-22 — SWEEP FIXES (2026-12-22)

- FIX 1 — Enrolment Kits unusable: `src/views/enrolment-kits.tsx` now uses
  `SearchableSelect` dropdowns for Qualification (code+title via
  `qualificationLabel`) and Issuing RTO (RTO name via `rtoLabel`) in both the
  Add and Edit kit dialogs; the raw Qualification ID / RTO ID text inputs
  (which produced "Invalid id format.") are removed. `firstOrEmpty` helper
  normalizes the select change payload.
- FIX 2 — External Broker price lists: `src/views/price-lists-b2b.tsx`
  category dropdown now only offers categories with `channel === "B2B"`, a
  create guard rejects a selected category whose channel is not B2B, and
  `POST /api/masters/price-lists` validates an optional `channel` expectation
  (store `createPriceList` payload type extended with `channel?: "B2B" | "B2C"`;
  mismatch returns 400 `VALIDATION_ERROR`). `src/app/api/masters/price-lists/route.ts`
  rejects a category/channel mismatch when `channel` is supplied.
- FIX 3 — Edit dialogs lose Effective-from date: `src/views/price-lists.tsx`
  and `src/views/commission-rules.tsx` Edit prefill now converts the stored
  ISO date to a `YYYY-MM-DD` date-input value (`slice(0, 10)`), so the
  Effective from/to inputs are prefilled and saving edit no longer blanks the
  date (update sends the prefilled date).
- FIX 4 — Bundles View/Edit: `src/views/bundles.tsx` rows now have View
  (read-only details dialog) and Edit (form prefilled from the bundle, save
  via `updateQualification`) actions; the shared bundle dialog doubles as
  Add/Edit with a dynamic title/submit label.
- FIX 6 — Demo prefill risk: `src/views/rtos.tsx` Add RTO dialog placeholders
  changed from "Demo Skills RTO Partner Pty Ltd" / "Demo Skills RTO
  Partner" / "DEMO4" to neutral "e.g. …" placeholders (no "Demo" text).
- FIX 7 (partial) — Wrong empty-dropdown text: price-category
  `SearchableSelect`s in `src/views/price-lists.tsx` and
  `src/views/price-lists-b2b.tsx` now pass
  `emptyMessage="No price categories match your search"`.
- CHECK — Qualification-RTO mappings for JHDHJ7347: 1 qualification,
  2 RTOs matching "Alpha", 2 mappings (one per RTO, no duplicate pair).
  No duplicate found for a single (qualification, RTO) pair; nothing deleted.
- TEST data: created enrolment-kit test docs (`TEST-2026-12-20_kit_cycle*`,
  `TEST-2026-12-20_try1.pdf`, `TEST-2026-12-20_direct_insert.pdf`) were
  removed; TEST temp scripts removed.
- Validation: `npm run typecheck` exit 0; `npm run lint` warnings only
  (pre-existing); `npm test` 37 files / 436 tests passed (memory-server
  teardown SIGKILL warning is a known quirk); `npm run build` exit 0.

## 2026-12-21 — LIVE A-TO-Z FIXES (Fixes 5–8) + Final Validation

- Fix 5 — RTO Partner Delete: `DELETE /api/rpl-partners/[id]` hard-deletes
  (`deleteOne`, audit action `"delete"`, returns `{ ok, id }`); UI has Delete
  buttons in row + View dialog with styled `ConfirmDialog`, success/destructive
  toasts, loading state; soft deactivate/activate kept via PATCH.
  Rendered proof (`scripts/zz_fix5.mjs`): removed only `RTO-MXXH7N58`
  (id `6b29509990131a47cdb096d4`); `/api/rpl-partners` total 0; target GET 404;
  baseline counts unchanged; audit logged `delete`. FIX5 PASS.
- Fix 6 — Add Applicant agent dropdown clipping: `SearchableSelect` popover
  viewport-constrained, positions below trigger (flips above fallback), capped
  height with scrollable option list, temporary dialog bottom padding + scroll
  trigger up when near bottom (restored on close).
  Rendered proof (`scripts/zz_fix6.mjs`): popover fully visible below trigger at
  1424×905, list scrolls to last option, Services/Address not overlapped,
  selection works, padding/scroll restored, no records created. FIX6 PASS.
- Fix 7 — Audit log rendering: legacy `{buffer}` / `{}` / `[object Object]`
  ObjectId/Date/Buffer decoded to readable hex/ISO/hex; empty-value noise
  filtered; identical snapshots render readable fallback instead of "No field
  changes recorded"; writer normalized via `src/lib/audit-values.ts` (secrets
  redacted); API normalizes snapshots on read.
  Rendered proof (`scripts/zz_fix7.mjs`): all 428 audit events across 9 pages,
  zero raw object leaks, zero "No field changes recorded"; unit test for
  normalization. FIX7 PASS.
- Fix 8 — Reports clients 343 vs Applicants 894: Reports header subtitle
  changed to "`…clients with orders`" so the orders-only metric is not
  contradicted by Applicants total of 894.
  Rendered proof (`scripts/zz_fix8.mjs`): "962 orders · 343 clients with
  orders"; API orders 962, report clients 343 (orders-only), applicants 894.
  FIX8 PASS.
- Final validation: stopped dev server; deleted `.next` (147.4 MB freed);
  `npm run typecheck` exit 0; `npm run build` exit 0 unfiltered; `npm test`
  exit 0 (37 files / 436 tests); deleted `.next` again; started ONE fresh
  `npm run dev`; `GET /api/health` HTTP 200; baseline counts verified live via
  API: Applications 962, Qualifications 191, RTOs 18, Agents 27, Users 13,
  Applicants 894. Temp scripts `scripts/zz_*.mjs` deleted; auth cache removed.
  Nothing committed or pushed.

## 2026-12-21 — Final Proof (Round 7)

- Stopped dev server; deleted `.next` (pre-build): **461.03 MB freed**.
- `npm run typecheck`: exit 0 (`next typegen` types generated, `tsc --noEmit`
  clean).
- `npm run build` (unfiltered output): exit 0; compiled in 12.8s; 170/170
  static pages generated.
- `npm test`: exit 0; **37 test files passed (37), 436 tests passed (436)**
  (known mongodb-memory-server teardown SIGKILL warning only).
- Deleted `.next` after build: **146.6 MB freed**.
- Started ONE fresh `npm run dev`; `GET http://localhost:3000/api/health` →
  HTTP 200 `{"status":"ok","db":"connected"}`.
- Re-ran rendered Part A proof on fresh server (Chrome/CDP, single tab):
  unfiltered 957 / 15 payable / 1 group / $26,000.00 (Page 1 of 20); search
  "Unlinked RTO" page 1: 53 / 15 / 1 / $26,000.00 (Page 1 of 2); page 2:
  53 / 15 / 1 / $26,000.00 (Page 2 of 2); document requests: 1.
- Baseline counts restored via live API: Applications 962, Qualifications 192,
  RTOs 18, Agents 27, Users 13, Applicants 894.
- API RTO bills proof: unfiltered `total=957, payableCount=15, grandTotal=26000`;
  search pages 1–2 `total=53, payableCount=15, grandTotal=26000`.
- Cleanup: temp scripts `scripts/zz_*.mjs` deleted; headless Chrome stopped;
  temp profile removed; no test records created.
- Part B changed no code files; nothing committed or pushed.

## 2026-12-21 — Round 7 Part A: RTO Bills payable KPI fix

- `src/app/api/finance/rto-bills/route.ts`: added `payableCount` computed from
  the full filtered non-Draft list before response slicing.
- `src/views/rto-bills.tsx`: KPI/subtitle uses `data.payableCount` with fallback
  to sum of `totalsByRto[].count` (was counting current page items only).
- `npm run typecheck`: exit 0.
- Rendered proof: see Final Proof entry above (reproduced on fresh server).

## 2026-12-21 — Part B: documentation consolidation

- B0: analyzed actual codebase (routes, views, components, lib, tests, env
  names, roles/portals, collections).
- B1: inventoried 95 doc files (`.md/.docx/.pdf/.txt` outside
  node_modules/.next/.git) with size/date/purpose/classification.
- B2: wrote 7 canonical docs (`AGENTS.md`, `docs/CURRENT_STATE.md`,
  `docs/RULES.md`, `docs/VERIFY.md`, `docs/DECISIONS.md`, `TODO.md`,
  `PROGRESS.md`).
- B3: archived all other 93 docs under `docs/archive/` with index
  `docs/archive/README.md` (file, date, why removed); owner files preserved.
- B4: added mandatory update rule to `AGENTS.md`.
- Part B made no code changes; nothing committed/pushed.

## 2026-12-20 — Rounds 2–6 boss changes and fixes

- Round 2: horizontal tabs, grouped agent dropdowns, "RTO Partner" rename,
  Compliance spelling/section, remove Licensing JSON and Effective dates,
  duplicate qualification codes allowed, global master CRUD, External Agents
  renames, agent tier dropdown, dropdown/toast/error polish, `[object Object]`
  search fix, edit-user crash and reports join fixes, temp/test cleanup.
- Round 3: safe rendering (no `[object Object]`/raw IDs), agent dropdown names,
  Supplier Pricing + Additional Fees CRUD, RTO Bills unresolved RTO collapse,
  role login proof, rendered CDP proof, settings static shell blockers.
- Round 4: SearchableSelect popover flip/positioning, consistent dropdown data,
  Qualifications scrollbar, "wholesale tier" → "agent tier", Add Qualification
  code starts empty, finance display consistency, settings editable/persisted.
- Round 5–6: settings save fixed, BDC ledger enrolment column, RTO Bills
  labeling reconciliation, global search includes RTOs/agents, Compliance in
  Price Entry, search "object" zero rows.
- Baseline counts preserved each round: Applications 962, Qualifications 192,
  RTOs 18, Agents 27, Users 13, Applicants 894.
- Verification each round: typecheck exit 0; production build exit 0
  (unfiltered); `npm test` 37 files / 436 tests passed; `.next` deleted after
  build; one fresh dev server health 200. Details archived in
  `docs/archive/root/FIXES_REPORT.md`.

## 2026-12-20 — Phase 8C: background jobs, QuickBooks transport, UAT, Vercel

- MongoDB-backed background jobs + cron endpoint; QuickBooks Online transport
  layer with retry; webhook `safeEqual` fix; full UAT (53 pass, 1 blocked,
  2 not tested); Vercel readiness assessment. Verdict: COMPLETE WITH EXTERNAL
  DEPENDENCIES (QB live unverified, Vercel Cron not enabled).

## 2026-11-23 — Phase 7: controlled price matrix import

- Price matrix preview/import with explicit sourcing agent, verified RTO code
  and qualification matching, deterministic guard lock, overlap prevention,
  import history filtering. Tests 25 files / 327 tests at that closure.
- Deferred: stale-writer fencing, crash recovery, maintenance mode.

## 2026-11-19 — Phases 4–6: dashboard, finance, Excel, QuickBooks, QA

- Dashboards/analytics, finance & FX audit, Excel migration/import/templates,
  QuickBooks integration/encryption/webhook, security/RBAC audits, reports,
  ageing, acceptance test checklists; phase closure reports archived.

## 2026-11-18 — Phases 1–3: roles, portal foundation, applications, pricing

- RBAC/portal guards, candidate/applicant model, Level 1/Level 2 AVETMISS
  pipeline, 100-point ID gate, immutable snapshots, pricing/commission,
  operations pipeline, bidirectional qualification↔RTO sync.

## 2026-10-27 → 2026-11-04 — Phases 0–0.1: security foundation

- Auth (argon2id, JWT access + rotating refresh cookie, reuse detection),
  append-only audit log, RBAC matrix, field masking, data scoping, backend
  plan, master data audits, initial production readiness audit.
