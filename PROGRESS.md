# PROGRESS — Skills Connect Admin

Dated log of completed work and proof. Newest entries first. Update after every
task (see `AGENTS.md`).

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
