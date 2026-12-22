# CURRENT_STATE — Skills Connect Admin

**Last updated:** 2026-12-22
**Branch:** `rony-dev` (uncommitted Rounds 2–7 changes in working tree)
**Status:** Functionally complete through Phase 8C; ready for demo with external
dependencies (QuickBooks sandbox credentials, Vercel Cron enablement).
**Verdict from Phase 8C closure:** COMPLETE WITH EXTERNAL DEPENDENCIES.

## Stack and runtime

- Next.js 16.4.5 (App Router) + React 19 + TypeScript 6 + Tailwind CSS v4
- MongoDB (raw driver, `src/lib/db.ts` / `mongodb.ts`), Vitest 5, oxlint
- Single Next.js service (pages + `/api/*` route handlers); no Express backend
- Documents stored as MongoDB BSON Binary; no S3/object storage
- Background jobs: MongoDB `jobs` collection + `POST /api/cron/process-jobs`
  (Vercel-compatible); Redis is NOT integrated; rate limiter is in-memory

## Roles and portals

| Canonical role | Portal | Legacy alias (normalized) |
|---|---|---|
| SUPER_ADMIN | `/admin` | ADMIN → SUPER_ADMIN |
| OPS_ADMIN | `/ops` | EMPLOYEE → OPS_ADMIN |
| ACCOUNTS | `/ops` | — |
| SALES_BDC | `/sales` | BDC → SALES_BDC |
| EXTERNAL_BROKER | `/partner` | B2B_AGENT → EXTERNAL_BROKER |
| CANDIDATE | `/applicant` | — |

Normalization happens at the auth/comparison layer (`canonicalRole` /
`resolvePrimaryRole` in `src/lib/permissions.ts`); stored role values are not
renamed. Portal redirects use `src/lib/route-guard.ts`.

## Navigation

Sidebar "Rule of 9": 9 links across 6 sections (`src/components/layout/nav.ts`):
Overview (Dashboard); Operations (Applications `/enrolments`); Provider Module
(Qualifications `/provider/qualifications`, RTOs & Partners `/provider/rtos`);
Sales & Channels (In-House Sales Team `/sales/agents`, External Agents
`/partner/external-agents`); Pricing & Finance (Pricing `/pricing/pricing`,
Finance & Payouts `/finance/finance`); Settings (System & Settings
`/settings/users`). Legacy paths resolve via redirects/tabs (`legacyFrom`).

## Modules implemented

- **Auth/Security:** argon2id passwords; 15-min access JWT in memory; rotating
  httpOnly refresh cookie (7d); reuse detection revokes session family; login
  rate limit (5/15 min, in-memory); account lockout; logout/logout-all; magic
  link for candidates; audit log append-only (`audit_logs`).
- **Applications:** Level 1 quick intake (`/applications/new`); Level 2
  5-step AVETMISS/RPL vault (`/applications/[id]/level-2`); pipeline
  DRAFT → RECEIVED → IN_PROGRESS → DELIVERED / ON_HOLD / CANCELLED; 100-point
  ID gate before RECEIVED; immutable price snapshots; Applications hub tabs
  (All Applications / Applicant Directory).
- **Applicants:** one client → many applications; USI; 100-point ID vault;
  duplicate detection; profile tabs; unresolved references render `-`.
- **Provider masters:** Qualifications (tags, bundles, delivery modes, mapped
  colleges), RTOs (lowest True RTO Cost, scopes), qualification↔RTO mappings,
  scopes, enrolment kits, RPL partners.
- **Agents:** 27 agents across sales_closing / certificate_source /
  rto_contact; In-House Sales Team + External Agents + tier assignments.
- **Pricing:** 4-layer pricing (True RTO Cost, Approved Internal Floor, B2B
  Wholesale, B2C Retail); categories, lists, B2B lists, additional fees,
  commission rules; price matrix Excel preview/import with guard locks.
- **Finance:** invoices (void, never delete), payment plans (unlimited
  instalments), payments (oldest-due-first server allocation), refunds,
  RTO Bills derived payables, commissions/records/payouts, BDC ledger,
  reconciliation, QuickBooks sync queue, reports, ageing.
- **Documents:** upload/review/download in MongoDB BSON; versions supersede;
  access logs; document requirements/checklists.
- **Excel:** bulk imports/mappings for students/quals/RTOS, templates, price
  matrix preview/import, import history (guard docs excluded).
- **Workflow/Audit/Reports:** workflow tasks, timeline, audit viewer, saved
  views, dashboard analytics, report exports, global search (Ctrl+K).
- **Settings:** persisted in MongoDB `settings`; system health checks.
- **QuickBooks:** OAuth/token encryption (AES-256-GCM), sync queue, webhook
  HMAC verification, transport layer with retries — implemented, NOT live
  verified (no sandbox credentials).
- **Background jobs:** MongoDB `jobs`; atomic claim (10-min lock), exponential
  backoff, max attempts dead-letter, idempotency keys; `vercel.json` cron.

## Collections (MongoDB)

`users`, `roles`, `clients`, `orders`, `qualifications`, `rtos`, `agents`,
`supplier-routes`, `rto_qualification_scopes`, `qualification-rto-mappings`,
`enrolment_kits`, `price_categories`, `price_lists`, `additional_fees`,
`agent_commission_rules`, `commission_records`, `commission_payouts`,
`invoices`, `payment-plans`, `payments`, `documents`,
`document_requirements`, `document_access_logs`, `certificate_deliveries`,
`certificates`, `rpl_partners`, `rto-processing`, `communications`,
`audit_logs`, `saved_views`, `settings`, `jobs`, `qb_connections`,
`qb_sync_records`, `enrollment_sequences` (+ `excel_imports` for imports).

## Baseline data counts (verified 2026-12-22 via live API)

| Entity | Endpoint | Count |
|---|---|---|
| Applications (orders) | `GET /api/orders` | 962 |
| Qualifications | `GET /api/masters/qualifications` | 191 |
| RTOs | `GET /api/masters/rtos` | 18 |
| Agents | `GET /api/masters/agents` | 27 |
| Users | `GET /api/users` | 13 |
| Applicants (clients) | `GET /api/clients` | 894 |

Final Proof (2026-12-21): typecheck exit 0; production build exit 0; 37 test files / 436 tests passed; fresh dev server health 200; counts restored above.

## Latest fixes (LIVE A-TO-Z FIXES, 2026-12-21 — Fixes 1–8)

Fix 1 — Commission Rule Agent dropdown `[object Object]`: uses `agentLabel(a)` with fallback `Unnamed agent <short id>`; suppressed literal `[object Object]` records via `safeString`/fixed deps; rendered proof: dropdown total 28, bad count 0, 14 unnamed agents, global search "object" → zero matches.

Fix 2 — Qualification Price Entry Compliance=Good: persisted per price entry and top-level fallback; list column + edit reopen show Good; TEST record deleted, count restored 191.

Fix 3 — New Application selling price persisted (2500): root cause was `POST /api/orders` requiring active qualification-RTO mapping AND active date-window supplier route; live DB had only 1 valid mapping, 0 valid routes. Fix added `/api/orders/options`, constrained New Application dialog options, inline guidance links, improved API errors, `ensureActiveQualificationRtoMapping` auto-creation on supplier-route PATCH / price-matrix import / import-master-hub / bulk-rtos, and sellingPrice entered at Level 1 + validated/persisted. Rendered proof: list row Price `AUD 2,500 / AUD 700`, API `sellingPrice: 2500`, cleanup restored counts/routes/mappings.

Fix 4 — Applicant list/profile Edit + Application drawer Edit: shared `ApplicantEditDialog` loads full client detail first; success toast only after API confirmation; primary email/phone synced via `PATCH /api/clients/[id]` plus non-financial order fields via `PATCH /api/orders/[id]`; list/profile/drawer all persist and survive reload; cleanup restored counts.

Fix 5 — RTO Partner Delete: DELETE now hard-deletes (`deleteOne`, audit action `"delete"`, returns `{ ok, id }`); UI has Delete buttons in row + View dialog with styled `ConfirmDialog` ("Delete RTO Partner \"…\"? This cannot be undone.", warning icon, destructive Delete button, Cancel), success/destructive toasts, loading state; soft-deactivate toggle kept via PATCH; `GET /api/orders` list + `GET /api/orders/[id]` include `rtoContactId`/`rtoContactName`. Rendered proof: removed only `RTO-MXXH7N58` (id `6b29509990131a47cdb096d4`); `/api/rpl-partners` total 0; target GET 404; baseline counts unchanged; audit logged `delete`.

Fix 6 — Add Applicant agent dropdown clipping: `SearchableSelect` popover now viewport-constrained, positions below trigger (flips above only as fallback), caps height at 356px with scrollable option list, temporarily adds bottom padding to scrollable dialog ancestor + scrolls trigger up when near bottom (restored on close). Rendered proof: popover fully visible in viewport below trigger at 1424×905, list scrolls to last option, Services/Address not overlapped, selection updates trigger, padding/scroll restored, no records created.

Fix 7 — Audit log rendering: legacy `{buffer}` / `{}` / `[object Object]` ObjectId/Date/Buffer values decoded to readable hex/ISO/hex; empty-value bookkeeping noise filtered; identical-before/after snapshots render readable fallback ("Updated — no tracked field differences captured") instead of "No field changes recorded"; writer normalized via `src/lib/audit-values.ts` (secrets redacted); API normalizes snapshots on read. Rendered proof: all 428 audit events across 9 pages, zero raw object leaks, zero "No field changes recorded"; legacy delete/create/update rows show decoded fields.

Fix 8 — Reports clients 343 vs Applicants 894: changed Reports header subtitle from "`…clients`" to "`…clients with orders`" so the orders-only metric is not contradicted by the Applicants directory total of 894. Rendered proof: "Revenue, collections, margin, pipeline · 962 orders · 343 clients with orders"; Applicants total remains 894 via API.

## Latest fix (AUTH LOOP FIX, 2026-12-22)

- Root cause in `src/lib/api.ts` (`apiFetch`): a 401 triggers one silent
  refresh + one retry (already max one), but if the retried request was still
  401 the session was not dropped, so the UI kept seeing `/api/auth/me` 401
  + `/api/auth/refresh` 200 cycles (endless loop / blink).
- Fix: in `apiFetch`, when the post-refresh retry is still 401, call
  `clearSession()` (session-lost listeners fire; the auth UI goes to login
  once).
- Verified chain (fresh dev server; HTTP + client simulation of the real
  transpiled `src/lib/api.ts`): login 200 `{accessToken, user}` + refresh
  cookie; `GET /api/auth/me` without token 401; `POST /api/auth/refresh`
  (cookie) 200 `{accessToken}`; `GET /api/auth/me` with the refreshed token
  200 `{user}`; repeat with the same token 200 with no refresh. Terminal log:
  `POST /api/auth/login 200`, `GET /api/auth/me 401`,
  `POST /api/auth/refresh 200`, `GET /api/auth/me 200`,
  `GET /api/auth/me 200` — no repeated refresh.
- Browser-rendered proof unavailable in this environment (no Chrome/CDP
  tooling); evidence is HTTP + client simulation.

## Latest fixes (SWEEP FIXES, 2026-12-22)

- FIX 1 — Enrolment Kits unusable: Add/Edit kit dialogs now use `SearchableSelect`
  dropdowns (Qualification code+title, Issuing RTO name) instead of raw
  Qualification ID / RTO ID text inputs that produced "Invalid id format.".
- FIX 2 — External Broker price lists: B2B page category dropdown only offers
  `channel === "B2B"` categories; create guard rejects a non-B2B category;
  `POST /api/masters/price-lists` validates an optional `channel` expectation
  (400 `VALIDATION_ERROR` on mismatch).
- FIX 3 — Price List / Commission Rule edit dialogs prefill Effective from/to
  as `YYYY-MM-DD` (`slice(0, 10)` of the stored ISO value) in
  `src/views/price-lists.tsx` and `src/views/commission-rules.tsx`.
- FIX 4 — Bundles View/Edit: bundle rows gained View (read-only dialog) and
  Edit (prefilled form, save via `updateQualification`); shared dialog is
  Add/Edit with dynamic title/submit label.
- FIX 6 — RTO Add dialog placeholders no longer say "Demo …"
  (`src/views/rtos.tsx`).
- FIX 7 (partial) — price-category dropdowns pass
  `emptyMessage="No price categories match your search"`.
- CHECK — JHDHJ7347 mappings: 1 qualification, 2 RTOs matching "Alpha",
  2 mappings (one per RTO); no duplicate (qualification, RTO) pair; nothing
  deleted. TEST enrolment-kit docs removed.

## Latest fix (Round 7 Part A — RTO Bills payable KPI)

- API `GET /api/finance/rto-bills` computes `payableCount` from the full
  filtered non-Draft set (before pagination/slicing).
- UI `src/views/rto-bills.tsx` uses `data.payableCount`, with fallback to the
  sum of `totalsByRto[].count`, instead of counting only the current page.
- Rendered proof (Chrome/CDP, real API login):
  - Unfiltered: Total orders 957, Payable orders 15, Payable RTO groups 1,
    Total payable $26,000.00, Page 1 of 20 · 957 orders.
  - Search "Unlinked RTO" page 1: Total orders 53, Payable orders 15,
    Payable RTO groups 1, Total payable $26,000.00, Page 1 of 2 · 53 orders.
  - Search "Unlinked RTO" page 2: Total orders 53, Payable orders 15,
    Payable RTO groups 1, Total payable $26,000.00, Page 2 of 2 · 53 orders.
- 43 dangling order `rtoId`s are collapsed into one `Unlinked RTO` group and
  are NOT reassigned to real RTOs.

## Latest fixes (STEP 1 KITS / STEP 2 CHANNEL / STEP 3 AUDIT / STEP 4 COMMISSION / STEP 5 REGRESSION / STEP 6 VALIDATION, 2026-12-22)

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
  responsibility (both/neither 400 BAD_REQUEST "Provide either
  agentId or responsibility, not both."); role<->agent switching 200;
  UI prefill/switch to Joseph Taouk; effectiveFrom prefill
  2027-01-01; rules back to 4.
- STEP 5 REGRESSION: zzstep5ui.mjs (API + Chrome/CDP rendered) 16/16
  sections PASS; search "object" 0 rows for rtos/agents/qualifications;
  neutral add-dialog placeholders; qualification compliance edit
  persisted; price list edit prefill (amount 4321->5555, from/to
  retained, channel B2C) and cleanup; applicant/application create,
  edit, delete; supplier route create/cleanup; commission rule edit
  (effectiveTo 2027-12-31) and cleanup; RTO partner create/View/Delete;
  bundle UI CRUD (component codes VQ001, CPP50619; delivery modes RPL,
  ONLINE) and cleanup; settings persist/restore; RTO Bills
  KPIs (unfiltered 957/15/1/$26,000.00; search "Unlinked RTO"
  53/15/1/$26,000.00); FINAL_BASELINE PASS (orders 962,
  qualifications 191, rtos 18, agents 27, users 13, clients 894,
  partners 0, bundles 0, kits 0, categories 0, price lists 0,
  commission rules 4, supplier routes 1); no TEST-2026-12-20
  leftovers.
- STEP 6 VALIDATION: .next deleted (379,442,440 bytes ~= 361.86 MB
  freed); typecheck exit 0; build (unfiltered) exit 0 (171 static
  pages); test exit 0 (37 files / 436 tests); lint exit 0 (warnings
  only); dev restarted on 3001, health 200; port 3000 (PID 18412)
  untouched.

## Known limitations and blockers

- QuickBooks live integration unverified: no sandbox credentials / OAuth run;
  `QB_ENCRYPTION_KEY`, `QB_CLIENT_ID`, `QB_CLIENT_SECRET` not configured.
- Vercel Cron not enabled; cron request auth has no bearer token path.
- Rate limiter is in-memory only (single-instance; not Redis-backed).
- MongoDB client created per cold start in production pattern (connection
  limits risk at scale).
- Redis provisioned externally only; application does not connect to it.
- Price matrix deferred: stale-writer fencing, automatic crash recovery,
  maintenance mode, import lifecycle records, automated orphan guard cleanup.
- Agent In-House vs External classification not stored in DB; both dropdown
  groups list all active agents with a transparent note (owner decision open).
- Unresolved refs: 526 orders lack a resolvable applicant (519 null `clientId`
  + 7 dangling); 43 non-Draft orders have dangling `rtoId`. Rendered as `-` /
  `Unlinked RTO`, never fabricated.
- Currency: AUD-only policy approved; historical multi-currency records
  preserved; no silent cross-currency summing (mixed totals return `null`);
  exchange-rate provider not approved (some placeholder rate = 1 paths remain).
- Document versions supersede; no separate version-history records.
- Financial masking coverage should be re-audited on remaining endpoints
  (e.g. enrolment-kits) before production.

## Documentation

Canonical: `AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/RULES.md`,
`docs/VERIFY.md`, `docs/DECISIONS.md`, `TODO.md`, `PROGRESS.md`.
Everything else is in `docs/archive/` (see `docs/archive/README.md`).
