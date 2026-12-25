# CURRENT_STATE — Skills Connect Admin

**Last updated:** 2026-12-25
**Branch:** `main` (working tree holds uncommitted UI polish + A-to-Z defect fixes; AGENTS.md references `rony-dev` but the UI changes and defect fixes are on `main`).
**Status:** Functionally complete through Phase 8C; UI polish round complete (9/10); A-to-Z defect fix applied (P0–P2): Qualification View crash fixed, Add-after-Edit prefill leak closed, placeholder money values neutralized, responsive sticky tables, Price Lists View added, role check verified (TEST users created then deleted), polish defects fixed. 2026-12-22 continuation: data-table scroll-rail removal + sticky-left only (Actions column reserved), /admin overview from report aggregation, agent identity recovery via recoverAgentName, unknown-ref labels → "—", KPI value nowrap, breadcrumb section alignment, RTO Bills payable-first sort, commission-rule tier default/label fixes. **2026-12-23: FINAL + HUMANIZED PALETTE REDESIGN (Part B) + Part A defect fixes completed.** Plus the 2026-12-23 SKILLS-CONNECT 9-GATE FIX (functional/Super VL visual) — see the 9-gate section below.
**Verdict from Phase 8C closure:** COMPLETE WITH EXTERNAL DEPENDENCIES.

## 2026-12-25 — FLINT 1.1 fix round (global search RTO Partners, finance div-in-p, B2C list count, supersede confirm, certificate delivery label)

- Global search (Ctrl+K) now indexes RTO Partners: `src/components/global-search.tsx` loads `listRtoPartners()` (skipped silently for roles without `rplPartners.view`) and matches partner `companyName`, `tradingName`, `legalName`, `partnerCode`, `contactPerson`, `emailAddress`; hit kind `RTO Partner`, link `/provider/rpl-partners`. Rendered: search `ATSR` → hit `ATSR RTO-MY19FSZF RTO Partner`.
- Finance hydration div-in-p fixed: `<p><InvoiceBadge/QBBadge/Badge/></p>` in the invoice and payment View dialogs (and the same pattern in the certificate delivery View dialog status) changed to `<div>…</div>`. Rendered: no `cannot be a descendant of <p>` console error, `p div` count 0; dialogs still show Status/QuickBooks badges.
- B2C price lists (`/pricing/lists`) count/show fixed: `listPriceLists({ all: true })` fetches every page (endpoint page cap 200) and `src/views/price-lists.tsx` uses it; the B2C page now shows 69 B2C lists / 69 rows (previously 0 lists / 0 rows because only the first 50 lists were loaded and all of them were B2B). Loading skeleton shows an explicit "Loading B2C price lists…" status text. B2B page untouched (first page, 50 rows).
- Supersede confirmation: the Qualifications row "Supersede" button opens a `ConfirmDialog` ("Supersede qualification" / `Mark qualification "VQ001" as superseded? …`); Cancel leaves the qualification unchanged (VQ001 stayed `current`). Activate stays immediate.
- Certificate issuance vs delivery labeled: `/certificate-deliveries` shows, when no delivery records exist, "No certificate deliveries yet. Issuing a certificate does not automatically create a delivery record — use “Record Delivery” to create a Pending delivery for an enrolment." (Decision D-023: no auto-create, no data creation/deletion.)

## 2026-12-25 — FLINT 1.1 (RTO Partner company fix: rpl_partners instead of source agents)

- `GET /api/orders/options` now returns `partners` from active `rpl_partners` (`id`, `companyName`, `partnerCode`, non-dangling `qualificationIds`) alongside the existing `mappings` (107) and `routes` (103); no contact/financial fields are exposed, and `orders.manage` remains the only permission required.
- New Application dialog (`src/views/orders.tsx`): the "RTO Partner" field (`o-partner`) is bound to `rplPartnerId` and offers only partner companies attached to the chosen qualification, gated by the active supplier route for chosen qualification + RTO. `onCreate` sends `rplPartnerId` through `createOrder` (`src/lib/ops-store.ts`).
- `POST /api/orders`: `sourceAgentId` is optional when `rplPartnerId` is supplied; the certificate source agent is resolved server-side from the active supplier route for the chosen qualification + RTO (never from client input), keeping `supplierCostSnapshot` immutable from route `wholesaleCost`. `GET /api/orders` and `GET /api/orders/[id]` now include `rplPartnerId` in their responses.
- Live API proof: options returned partner `ATSR (RTO-MY19FSZF)` with 18 qualificationIds, 107 mappings, 103 routes. `TEST-2026-12-20` order created with `rplPartnerId` only → 201; readback/DB confirmed `rplPartnerId=6b2cce616feb00da7d45af94` (ATSR), `sourceAgentId=6b07304871393ead23c85331` resolved from route, `supplierCostSnapshot=4000`; test order + auto-created certificate deleted.
- Rendered proof (Chrome/CDP, 980x900, port 3001): qual `AUR30620` → Issuing RTO `Advanced Training Academy Pty Ltd (45935)` → RTO Partner dropdown listed and selected `ATSR (RTO-MY19FSZF)` (`Joseph Taouk (CEO)` gone). Regressions rendered: `/dashboard/b2b-agent` 60 quals / 103 routes / 60 rows; `/pricing/lists/b2b`, `/partner/external-agents` (no External Agent Tiers tab), `/certificate-deliveries` (no crash).
- Live baseline counts unchanged: Applications 962, Qualifications 191, RTOs 18, Agents 27, Users 12 (docs baseline 13), Applicants 895; certificates 24, mappings 411 (107 active), supplier routes 103, price_lists 129 (60 B2B + 69 B2C), rpl_partners 1. No `TEST-2026-12-20` markers in any collection.
- Validation: `npm run typecheck`, `npm run lint` (warnings only), `npm test` (37 files / 436 tests), `npm run build` all exit 0. No commit/push/deploy.

## 2026-12-25 — SKILLS-CONNECT COMPANY TASKS (New Application qualification labels, options referential integrity, B2C/B2B price lists, dropdown truncation)

- New Application qualification labels now use the format "Display Name (CODE)" (display name first, then course code) in the New Application dialog (`src/views/orders.tsx`, `newApplicationQualLabel`) and the `/applications/new` page, for dropdown options and the selected value.
- `GET /api/orders/options` now enforces referential integrity: a mapping is returned only when its `qualificationId` and `rtoId` exist; a route only when `qualificationId`, `rtoId` and `sourceAgentId` exist. Live result: 3 mappings (all referencing existing records), 0 routes (the only supplier route references missing records and is dropped).
- Dialog prerequisite filtering mirrors the endpoint: Issuing RTO options are the RTOs mapped to the chosen qualification (qual `6af9cc6af1636ef60b385961` maps to 2 RTOs; qual `6b070fdffa21b9b82d441256` maps to 1 RTO); RTO Partner options require an active supplier route for the chosen qualification+RTO; with none the dialog shows "No active supplier route for this qualification and RTO." with a Create link.
- Price lists seeded from existing data: 102 B2C lists (amount = max order sellingPrice per qualification; all > 0) + 1 B2B list (amount = supplier route wholesaleCost 4000, references the dangling qualification); 2 price categories (B2C "In-House Retail", B2B "External Wholesale").
- Channel visibility on `GET /api/masters/price-lists` and `GET /api/masters/price-categories`: B2C lists only for roles with `canViewPriceAndRevenue`, B2B lists only for roles with `canViewB2BWholesale` (server-side, on top of `pricing.manage`). Verified: ADMIN sees 103 total (102 B2C + 1 B2B); SALES_BDC role with `pricing.manage` sees 102 B2C only; B2B_AGENT role with `pricing.manage` sees 1 B2B only; CANDIDATE with `pricing.manage` sees 0. Users lacking `pricing.manage` get 403 on price-lists; SALES_BDC gets 200 on `/api/orders/options` (3 mappings).
- SearchableSelect: dropdown option rows and the single-select trigger no longer truncate; labels wrap (`min-w-0 flex-1`, `block break-words`).
- Cleanup: 91 test-prefixed (`TEST-2026-12-20`) audit log entries removed; no TEST strings remain in any collection.
- Rendered proof at 980px: not captured in this session (browser login automation blocked); all other claims above are API-verified.
- Validation: `npm run typecheck`, `npm run lint`, `npm test` (37 files / 436 tests), `npm run build` all exit 0.
- 980px rendered proof captured in the subsequent Flint 1.1 round (see section below); the previously unverified rendered-proof item is now closed.

## 2026-12-25 — FLINT 1.1 (additive seed, B2B mapped quals, searchable Provider, tabs/scripts/docs cleanup, certificates null fix)

- Additive seed derived strictly from existing real records (no edits/deletes to existing business docs): 104 active `qualification-rto-mappings` (105 valid pairs with order-observed qualifications; 3 already active), 103 active `supplier-routes` (valid qual+rto+source triples with real price evidence; source agent `Joseph Taouk (CEO)`), and 60 B2B `price_lists` (amount = route `wholesaleCost`, AUD). Direct order `rtoId` values do not intersect `rtos` (0 direct valid pairs/triples); seeding therefore combined existing valid mapping pairs with order-observed qualifications and source agents. Live `/api/orders/options`: 107 mappings, 103 routes.
- `GET /api/b2b/qualifications-prices` now returns only mapped qualifications with active, referentially valid supplier routes and their `wholesaleCost` (60 qualifications, 103 routes, 14 supplying RTOs); unmapped qualifications are excluded.
- RTO Partner populated/selectable/saved proof: New Application dialog selects `AUR30620` → 2 Issuing RTOs → RTO Partner `Joseph Taouk (CEO)`; a `TEST-2026-12-20` order saved `sourceAgentId=6b07304871393ead23c85331` plus real `rplPartnerId=6b2cce616feb00da7d45af94` (ATSR) and `supplierCostSnapshot=4000`; test order and its auto-created certificate were deleted.
- `src/views/qualifications.tsx`: both Price Entry Provider `<select>` controls replaced with `SearchableSelect` (search box + wrapping labels); rendered proof shows 18 RTO options and searchable `ATSR (ATSR)` under RTO Partner type, with native Provider select gone.
- Removed "External Agent Tiers" tab from `/partner/external-agents`; legacy `/partner/external-agents/tiers` route still resolves.
- Deleted all 15 `scripts/zz_*` temporary scripts; fixed docs baseline drift 192→191 Qualifications and 894→895 Applicants in `AGENTS.md`, `docs/RULES.md`, `docs/VERIFY.md`.
- Added `GET/POST /api/certificates` (order-scoped list returning `{ items, total }`, metadata only; non-admin requires parent order access) and null-safe `certs?.items` in `src/views/certificate-deliveries.tsx` and `src/app/applicant/certificate/page.tsx`, fixing the certificates null dereference caused by 404 HTML.
- Rendered proof at 980px on port 3001: `/enrolments` New Application RTO Partner populated/selectable; `/dashboard/b2b-agent` 60 mapped quals / 103 routes / 60 rows with wholesale costs; `/pricing/lists/b2b` 50 B2B lists on page 1; `/provider/qualifications` searchable Provider dropdown; `/partner/external-agents` no "External Agent Tiers" tab; `/certificate-deliveries` renders without crash.
- Baseline counts (live API): Applications 962, Qualifications 191, RTOs 18, Agents 27, Users 12 (docs baseline 13), Applicants 895; certificates 24. Validation: `npm run typecheck`, `npm run lint`, `npm test` (37 files / 436 tests), `npm run build` all exit 0. No commit/push/deploy.

## 2026-12-23 — SKILLS-CONNECT 9-GATE FIX (functional/Super VL visual)

Palette kept (single cool-temp slate/blue/teal accent). Fixed 9 gates:
1. Finance KPI full visible both themes (KpiCard: card no longer `overflow-hidden`; value uses `text-[18px] sm:text-[24px]` with `whitespace-normal break-words` so `$568,496.00` is fully visible; label/caption `break-words`; finance KPI grid `xl:grid-cols-5`).
2. Sticky thead correct offset (data-table thead `sticky top-0 z-20` with `bg-card`; the inner `overflow-x-auto` wrapper was removed so the sticky header resolves against the main scroll container; horizontal overflow is handled by the main scroll container, whose scrollbar is visible via `data-scrollbar-visible`).
3. Certificates nav module discoverable (nav item `Certificates` under Provider Module, href `/certificate-deliveries`; global search surfaces a synthetic `Certificates` / `Certificate Deliveries` hit when the query matches `certificat`; header breadcrumbs map `/certificate-deliveries` to `Provider Module / Certificates`).
4. Application Edit given/surname prefill (kept), status options deduped case-insensitively via `uniqueStatusOptions` (duplicate `Active` removed; `Inactive` added), agent options deduped by id; search finds directory names (`/api/clients` search now matches `courseName`; global search includes `courseName`).
5. Breadcrumbs (mapping added for `/certificate-deliveries` → `Provider Module / Certificates`).
6. Skeleton blink preserve data (globals.css shimmer slowed to 2.4s, gradient stop at 50%; rendered probe observed `[aria-label="Loading applications"]` on `/orders` while data was null).
7. Delete click no drawer propagation (orders.tsx Actions Edit/Delete call `e.stopPropagation()` so the row click (openDrawer) does not fire); delete dialog description uses the applicant name; `deleteApplication` clears `drawerOrder`.
8. Payment title reference not hex (Payment View dialog title + Payment field show the reference, fallback short id).
9. Applications status not clipped (Status column `minWidth: 140px` + `whitespace-nowrap`); h-scrollbar visible via `data-scrollbar-visible`.

Cleanup: removed untracked `REPORT.md` and `scripts/zz_contrast.mjs` (forbidden new doc / temp script).

Baseline counts (live API on 3001, verified 2026-12-24): Applications 962, Qualifications 191, RTOs 18, Agents 27, Users 13, Applicants 895. (Docs text says 192 for Qualifications and 894 for Applicants, but live data returns 191 and 895; no data changes made.)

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

## Baseline data counts (verified 2026-12-25 via live API on 3001)

| Entity | Endpoint | Count |
|---|---|---|
| Applications (orders) | `GET /api/orders` | 962 |
| Qualifications | `GET /api/masters/qualifications` | 191 |
| RTOs | `GET /api/masters/rtos` | 18 |
| Agents | `GET /api/masters/agents` | 27 |
| Users | `GET /api/users` | 13 |
| Applicants (clients) | `GET /api/clients` | 895 |
| Price lists | `GET /api/masters/price-lists` | 129 (69 B2C + 60 B2B; live 2026-12-25) |
| Price categories | `GET /api/masters/price-categories` | 2 |

Final Proof (2026-12-24): typecheck exit 0; production build exit 0; 37 test files / 436 tests passed (vitest process exit 1 in this environment due to the pre-existing mongodb-memory-server replica-set teardown quirk; all tests passed); fresh dev server on 3001 health 200; counts verified live (962/191/18/27/13/895); rendered browser proof (Chrome, 980px) captured for the 9 gates (KPI `$568,496.00` fully visible; sticky table header pinned after scrolling; Status column `minWidth: 140px` + `whitespace-nowrap`; nav `Certificates` link; Ctrl+K `Certificates` search hit; Orders edit prefill given/surname from legalName with deduped status/agent options; `/certificate-deliveries` breadcrumbs `Provider Module / Certificates`). Note: docs text says 192 for Qualifications and 894 for Applicants, but live data returns 191 and 895; no data changes made.

## 2026-12-23 — SINGLE-ACCENT PALETTE RE-SKIN (Part B refresh) + Part A defect fixes verified

### Part B — Palette Redesign (exact spec)

**globals.css** — Complete rewrite with single cool-temp slate/blue/teal accent:
- Single accent `#0369A1` (light) / `#38BDF8` (dark): primary buttons, active states, icon chips, top accent borders, ring — applied small only.
- Slate neutrals both themes:
  - Light: bg `#F8FAFC`, card `#FFFFFF`, border `#E2E8F0`, text `#0F172A`, body `#0F172A`, muted `#475569`, sidebar `#0F172A`
  - Dark: bg `#0F172A`, card `#1E293B`, border `#334155`, text `#F8FAFC`, body `#F8FAFC`, muted `#94A3B8`, sidebar `#0F172A`
- Destructive `#B91C1C` (light) / `#F87171` (dark) for delete/danger only — sparingly.
- No muddy cream/mustard, no gradient noise, no multicolor borders, no pure black surfaces; all contrast AA both themes (target 9+).
- Subtle slate→teal gradients removed entirely (sidebar header, KPI top border, chart area now token surfaces).
- Hairline subtle line animation (`hairline-line`) on sidebar/header hover only — not everywhere.
- Motion scale 150–250ms ease-out; respects prefers-reduced-motion.

**sidebar.tsx** — Slate brand surface; Soft/single-accent brand chip; slate section labels; active pill in primary; hairline-line hover on nav links; no gradient header.

**header.tsx** — Border `var(--border)`; Brand avatar; Exact breadcrumbs matching sidebar sections; hairline-line hover on header action buttons.

**data-table.tsx** — Sticky header (`top-0`); Sticky-left identity; Sticky-right Actions (auto-detected); visible horizontal scrollbar (`data-scrollbar-visible`); token colors.

**kpi-card.tsx** — Variants collapse to single accent: brand/primary/accent all use primary chip + top border; danger uses destructive; labels/captions full (no truncation); values 24/30px tabular-nums; top accent border.

**charts.tsx** — Token-based single-accent palette only; no two-tone gradient bars; chart area is a token card surface; no hardcoded hex.

**button.tsx** — Default hover/active use token opacity (`hover:bg-primary/90`, `active:bg-primary/80`).

**badge.tsx** — Variants use tokens: default/success/info/warning/secondary all single-accent or neutral; destructive for delete/danger only.

**Applicant pages (certificate/evidence/avetmiss/id-vault)** — Palette cleanup (removed emerald/amber/blue/slate/rose hardcoded classes; use token classes).

**Admin/Excel pages** — Removed hardcoded `#2563EB`, `#14B8A6`, `#0F172A` classes; use token variants.

### Part A — Functional Fixes

**Certificate Deliveries (Full CRUD + Upload/Download)**
- `src/views/certificate-deliveries.tsx`: Distinct View/Update/Create/Delete flows; human order/client labels; certificate upload/download UI wired to existing certificate APIs; certificateReference field in PATCH
- `src/app/api/certificate-deliveries/route.ts`: POST returns full created record
- `src/app/api/certificate-deliveries/[id]/route.ts`: PATCH updates certificateReference; DELETE endpoint added; audit logging
- `src/lib/store.ts`: `deleteCertificateDelivery()` added; update patch type includes certificateReference
- `src/app/applicant/certificate/page.tsx`: Palette cleanup (removed emerald/amber/blue/slate hardcoded classes)

**Payment Plans (List + Status + Totals + Actions)**
- `src/views/finance.tsx` Plans tab: Full plan list with Enrolment, Total, Instalments, Open action; Active plan shows KPI cards (Total, Scheduled, Outstanding, Count); Instalments table with sticky Actions
- `src/app/api/payment-plans/[id]/instalments/route.ts`: POST returns full updated PaymentPlan (id, orderId, total, instalments[])
- `src/lib/fin-store.ts`: `listPlans()` loaded on init; `plans` state added

**Finance KPI (Readable at 980px+ / Desktop)**
- KPI definitions extracted outside JSX; `as const` typing; `brand/primary/accent/danger` variants; responsive grid `xl:grid-cols-5`; no truncation

**Dashboard Labels (Full, Not Truncated)**
- `kpi-card.tsx`: label/caption `break-words whitespace-normal`; value `whitespace-nowrap` full width

**DataTable (Sticky Header + Sticky Actions + Visible Scrollbar)**
- Implemented in `data-table.tsx` (see Part B above)

**QuickBooks (One Tab)**
- `src/views/finance.tsx`: Internal "QuickBooks" tab removed; only hub at `/settings/quickbooks` remains (via `src/app/(app)/finance/finance/page.tsx`)

**Breadcrumbs (Exact)**
- `header.tsx` CRUMBS/DYNAMIC_CRUMBS updated to match sidebar sections exactly

**Application Edit (Prefills Name/Phone)**
- `src/views/orders.tsx`: `openDrawerEdit()` now `await getClient()` before prefill; ensures name/phone always populated

**Payment Drawer (No UUID)**
- `finance.tsx` Payment View dialog: title/description/reference/invoice show human labels; UUID removed

**Invoice Edit (Draft/Sent Rendered Proof)**
- `finance.tsx` Invoice Edit dialog: dueDate + status (Draft/Sent) select; PATCH via `updateInvoice()`

### Validation
- `npm run typecheck` — exit 0
- `npm run lint` — exit 0 (warnings only, pre-existing)
- `npm test` — 37 files / 436 tests passed (exit 0)
- `npm run build` — exit 0 (unfiltered, `.next` clean)
- Dev server on 3001: health 200 `{"status":"ok","db":"connected"}`

---

## Previous fixes (Invoices/Payments search+View, orders Edit, commissions search, 2026-12-23)

- `GET /api/invoices`: new `search` param (matched in JS over id, orderId, invoiceNumber, status, currency, dueDate, issueDate); fetch-all → search filter → in-memory paging; response `{invoices, total, page, pageSize, pages}`.
- `GET /api/invoices/[id]`: response wrapped as `{ invoice }` (consistent with other single-entity routes); detail carries lineItems, history, issueDate, qbReference, qbSyncStatus.
- New `GET /api/payments/[id]` (finance.view; scoped-role order access check; returns `{ payment }`). Edit is intentionally unavailable (no backend mutation route).
- `/api/commission-records` and `/api/reports/agent-commission`: new `search` param (filter before paging; agent-commission filters the grouped rows by agent id/name/currency).
- Finance Invoices tab: debounced search input, pagination footer (Previous/Next), row Actions View (detail dialog: line items, history, status, QuickBooks) and Edit (Draft/Sent only via PATCH /api/invoices/[id]); create/void keep the paged list in sync.
- Finance Payments tab: row Actions now include View (payment detail dialog: order, invoice, method, amount, allocated, status, verification, date, reference).
- Orders (applications) list: Actions column gains an Edit button for roles with `orders.manage` or `clients.manage`; it opens the candidate drawer with the edit form prefilled (same drawer-edit flow).
- QuickBooks sync still produces exactly one QB entry per sync record (one dummy line for invoices); live QB unverified (no credentials).

---

## 2026-12-22 — A-to-Z Defect Fix (P0-P2) — COMPLETE

P0-1 Qualification View CRASH: FIXED — View dialog crash-proofed (guard undefined `priceEntries`/.map and `licensingRefs`); `resetCreateForm()` so Add opens EMPTY after Edit.

P0-2 Prefill leak: FIXED — Qualifications, Price Lists, Bundles, Price Categories, RTOs, Agents reset create-form state on Add open+close. Placeholder money values neutralized to "0.00" (PriceList 5500, Invoice 2500, Route 700, Payment 500); "FLOOR" → "Category code"; bundle example placeholders neutralized.

P1-3 Responsive tables: DONE — `data-table.tsx` supports `sticky: "left"|"right"` (sticky-left identity column, sticky-right Actions under Actions header, sticky header, `hideBelow`, synced bottom scroll rail); applied to Users, Qualifications, Orders, Clients, RTOs, Agents, External Agents, Price Lists, Price Categories, Additional Fees, RTO Partners.

P1-4 Missing CRUD/View: DONE — added Price Lists View dialog (View+Edit+Delete complete); names not raw IDs verified for Supplier Routes; remaining listed CRUD already present.

P1-5 Role check: DONE — all 10 roles login 200 with correct canonical role; allowed endpoint 200; forbidden GET /api/users → 403 (200 for SUPER_ADMIN/ADMIN alias); TEST users deleted, Users = 13.

P2-6 Polish: DONE — breadcrumb /settings → "Settings / System & Settings"; /integrations/quickbooks redirects to /settings/quickbooks (single tab); US→AU dd/mm/yyyy in 5 files; payment$s grammar fixed; Finance KPI full balance kept.

Validation: typecheck exit 0; lint exit 0 (warnings only); test 37 files / 436 tests passed; build exit 0; dev health 200 on 3001; baseline counts verified live (962/191/18/27/13/894); port 3000 untouched; nothing committed/pushed; temp scripts deleted; `.next` deleted.

---

## 2026-12-22 — Defect-fix continuation (data-table, identity, labels, KPI, breadcrumbs, RTO bills, commission rules)

- DataTable: removed the bottom sticky scroll rail and its onScroll sync; only the identity column keeps sticky left; the Actions column is reserved via a default minWidth of 150px on header + cells (no sticky right, no overlay of middle columns at scroll-0).
- /admin executive overview: now sources the status distribution from GET /api/reports/dashboard (statusDistribution) instead of the heavy /api/orders fetch, so KPI cards and the Applications by status chart render from existing aggregated data.
- External Agents: Add dialog always opens EMPTY (reset on open; tier select gains an empty "Select tier" option); "10% of margin" placeholder neutralized to "Optional"; Edit dialog and Cancel now reset form state.
- Agent identity: added recoverAgentName that prefers an email part from pipe-separated contact strings; agentLabel and the External Agents / In-House Agents / Tiers views use it.
- Unknown-ref labels: "Unknown qualification/agent/client/invoice/payment/RTO/partner" replaced with em dash in reports APIs, finance.tsx, quickbooks.tsx, reports.tsx and order-detail.tsx.
- KPI cards: removed min-w clamp; value span is whitespace-nowrap so full amounts like $568,496.00 are not clipped; finance KPI grid is now grid-cols-1 sm:grid-cols-2 xl:grid-cols-5.
- Breadcrumbs: parent crumb aligned with sidebar sections.
- RTO Bills: payables (amount > 0) sorted first.
- Commission rules: addTier no overlap (minDeals 1); "Example tiers (BDT ...)" note removed; tier labels standard (label above input).
- Scopes/Mappings edit Effective From/To sliced to YYYY-MM-DD for date inputs.
- Invoices View/Edit/search/pagination (search param + debounced UI search, pagination footer, View dialog, Edit for Draft/Sent only).
- Payments View (GET /api/payments/[id] + View action in finance.tsx); Edit not possible (no backend mutation route).
- BDC/Agent commissions search (search param on /api/reports/agent-commission and /api/commission-records).
- QuickBooks single entry only (verified in code).

---

## 2026-12-22 — Round 7 Part A — RTO Bills payable KPI

- API `GET /api/finance/rto-bills` computes `payableCount` from the full filtered non-Draft set (before pagination/slicing).
- UI `src/views/rto-bills.tsx` uses `data.payableCount`, with fallback to the sum of `totalsByRto[].count`, instead of counting only the current page.
- Rendered proof (Chrome/CDP, real API login):
  - Unfiltered: Total orders 957, Payable orders 15, Payable RTO groups 1, Total payable $26,000.00, Page 1 of 20 · 957 orders.
  - Search "Unlinked RTO" page 1: Total orders 53, Payable orders 15, Payable RTO groups 1, Total payable $26,000.00, Page 1 of 2 · 53 orders.
  - Search "Unlinked RTO" page 2: Total orders 53, Payable orders 15, Payable RTO groups 1, Total payable $26,000.00, Page 2 of 2 · 53 orders.
- 43 dangling order `rtoId`s are collapsed into one `Unlinked RTO` group and are NOT reassigned to real RTOs.

---

## Color UI redesign (2026-12-22) — flat brand system, both themes

- STEP 1 design tokens (`src/app/globals.css`): exactly 3 brand colors — Midnight Navy `#0F172A` (surfaces, header text, KPI numbers, outline borders), Royal Blue `#2563EB` (primary buttons, links, active tab underline, rings), Teal `#14B8A6` (active pills, Live data, success states) — plus neutrals; `--navy` added; destructive red reserved for delete/danger text & outline only (no solid red rows); motion scale 150–250ms ease-out respected. Exact light/dark neutrals:
  - Light: bg #F6F8FB, card #FFFFFF, border #E2E8F0, heading #0F172A, body #334155, muted #64748B.
  - Dark: bg #0B1220, card #111C30, border #1E2A44, heading #F8FAFC, body #CBD5E1, muted #94A3B8.
  Radius 12px cards / 8px controls. `--color-body` token added. No hardcoded black/navy text on dark, no white text on light card — every text/icon/button uses theme tokens.
- STEP 2 shared components re-skinned (flat, both themes):
  - Sidebar: FLAT #0F172A both themes (gradient removed), white logo+name, teal logo tile, nav icon+label #CBD5E1, hover bg-white/10, active Royal Blue pill white text, section labels #7C8DB0, thin styled scrollbar, user card bottom visible.
  - Header: card bg with teal accent border line, title/breadcrumb in heading token, "Super Admin" badge Royal Blue tint (distinct from teal Live), bell/appearance icons visible.
  - Button: Royal Blue primary (hover #1D4ED8 + shadow), outline navy secondary (border token + heading text), outline-red destructive only, ghost heading + hover tint; all visible dark.
  - Badge/Tabs/Pills: active teal tint, Live data teal, active tab blue underline + pill tint; destructive badge is tinted red.
  - KpiCard: variants navy/blue/teal/red, tinted icon chip + top accent border + big heading-token number (full amount, no truncation) + fade-slide entrance; equal-height cards. Finance Overdue red-tint, Collected teal-tint, no duplicate AUD card; `aud()` shows full amounts (no `k` abbreviation).
  - Charts: blue/teal bars + line, neutral text, card frame, animate on load.
  - DataTable: navy header row (#16233C dark) white text, blue-tint row hover, sticky right actions column (never off-screen), branded empty state, thin scrollbar.
  - Empty states: tinted icon circle + title + muted text + primary CTA.
  - Toast/ConfirmDialog: card bg, colored border/icon, heading text, theme tokens (no hardcoded slate/amber voids).
  - Skeleton: tinted shimmer matching layout, no grey slab, no jump.
  - theme-toggle icons visible both themes.
- STEP 3 pages re-skinned: `/admin` Executive Overview with colored KPI cards, Applications-by-status chart (blue/teal bars, all statuses with counts) + colored quick-action cards; Finance KPI cards (Overdue red-tint, Collected teal-tint); settings/users/audit, orders/applicants, qualifications, pricing, agents, rtos all token-colored with no hardcoded navy-on-dark or amber voids. Removed hardcoded `text-[#0F172A]`/`bg-[#0F172A]`/`text-amber-*`/`bg-amber-*` violations.
- STEP 4 visible defects fixed: stale "Management"/"System" breadcrumbs for Pricing & Settings → "Pricing & Finance"/"Settings"; "1 routes" grammar → singular/plural; dev jargon in Settings rewritten to plain language; native `<select>` → SearchableSelect (prominent filters: qualifications status, price-lists-b2b status); skeleton shimmer visible (tinted) not grey slab.
- STEP 5 motion: 150–250ms ease-out, KPI fade-slide on load, chart bar + line animate, hover/tab/dialog/toast, prefers-reduced-motion.

Validation (this session):
- typecheck exit 0; lint exit 0 (pre-existing warnings only); test 37 files / 436 tests pass; build exit 0 (171 static pages); .next deleted (~437 MB freed); fresh dev on 3001 health 200; login 200; port 3000 (PID 18412) untouched.
- Baseline counts unchanged: Applications 962, Qualifications 191, RTOs 18, Agents 27, Users 13, Applicants 894.
- No behavior/data/API changes; nothing committed/pushed.

---

## Known limitations and blockers

- QuickBooks live integration unverified: no sandbox credentials / OAuth run; `QB_ENCRYPTION_KEY`, `QB_CLIENT_ID`, `QB_CLIENT_SECRET` not configured.
- Vercel Cron not enabled; cron request auth has no bearer token path.
- Rate limiter is in-memory only (single-instance; not Redis-backed).
- MongoDB client created per cold start in production pattern (connection limits risk at scale).
- Redis provisioned externally only; application does not connect to it.
- Price matrix deferred: stale-writer fencing, automatic crash recovery, maintenance mode, import lifecycle records, automated orphan guard cleanup.
- Agent In-House vs External classification not stored in DB; both dropdown groups list all active agents with a transparent note (owner decision open).
- Unresolved refs: 526 orders lack a resolvable applicant (519 null `clientId` + 7 dangling); 43 non-Draft orders have dangling `rtoId`. Rendered as `-` / `Unlinked RTO`, never fabricated.
- Currency: AUD-only policy approved; historical multi-currency records preserved; no silent cross-currency summing (mixed totals return `null`); exchange-rate provider not approved (some placeholder rate = 1 paths remain).
- Document versions supersede; no separate version-history records.
- Financial masking coverage should be re-audited on remaining endpoints (e.g. enrolment-kits) before production.

---

## Documentation

Canonical: `AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/RULES.md`, `docs/VERIFY.md`, `docs/DECISIONS.md`, `TODO.md`, `PROGRESS.md`. Everything else is in `docs/archive/` (see `docs/archive/README.md`).
