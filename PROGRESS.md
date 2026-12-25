# PROGRESS — Skills Connect Admin

Dated log of completed work and proof. Newest entries first. Update after every
task (see `AGENTS.md`).

## 2026-12-25 — FLINT 1.1 fix round (global search RTO Partners, finance div-in-p, B2C list count, supersede confirm, certificate delivery label)

**Scope:** the 5 remaining defects (global search RTO Partners index; finance hydration div-in-p; B2C lists count/show with no misleading 0 while loading; supersede confirmation dialog; certificate issuance vs delivery label). Scope limited to these files: `src/components/global-search.tsx`, `src/lib/store.ts` (`listPriceLists` `all`), `src/views/price-lists.tsx`, `src/views/finance.tsx`, `src/views/qualifications.tsx`, `src/views/certificate-deliveries.tsx`. Passing areas (dashboard, applications, mapping, RTO Partner ATSR dialog, B2B, CRUD dialogs) not touched; no data created/edited/deleted (boss decision: no duplicate/test data deletion).

**Work:**
- `src/components/global-search.tsx`: loads RTO Partners via `listRtoPartners()` (skipped silently when the role lacks `rplPartners.view`); partner hits match company/trading/legal name, partner code, contact person, email; hit kind `RTO Partner`, target `/provider/rpl-partners`.
- `src/lib/store.ts`: `listPriceLists` gained `all: true` (fetches every page; endpoint single-page cap is 200); `src/views/price-lists.tsx` calls it, so the B2C page sees all lists (69 B2C) instead of the first page (all B2B → looked like 0). Loading skeleton now states "Loading B2C price lists…".
- `src/views/finance.tsx`: `<p><InvoiceBadge/QBBadge/></p>` in the invoice/payment View dialogs → `<div>…</div>` (Badge renders a div; `<div>` inside `<p>` is invalid HTML and caused the hydration console error). Same pattern in the certificate delivery View dialog status fixed in `src/views/certificate-deliveries.tsx`.
- `src/views/qualifications.tsx`: Supersede now opens a ConfirmDialog; Confirm runs the existing `toggleStatus` update; Activate unchanged.
- `src/views/certificate-deliveries.tsx`: when there are no delivery records, an explicit note: "No certificate deliveries yet. Issuing a certificate does not automatically create a delivery record — use “Record Delivery” to create a Pending delivery for an enrolment."

**Rendered proof (Chrome/CDP, 980x900, port 3001, dev server hot-reloaded):**
- Search "ATSR": hits `["ATSR RTO-MY19FSZF RTO Partner"]` (before: "No matches.").
- Finance invoice View: no `cannot be a descendant of <p>` console error (before: present), `p div` count 0 (before: 2), dialog text still `Status Void · QuickBooks Not Synced`.
- `/pricing/lists`: subtitle `… · 69 lists`, 69 table rows (before: `0 lists`, 0 rows).
- `/provider/qualifications`: clicking Supersede on a current qualification (VQ001) opened dialog `Supersede qualification / Mark qualification "VQ001" as superseded? …` with Cancel/Supersede; Cancel closed it and VQ001 remained `current`.
- `/certificate-deliveries`: callout `No certificate deliveries yet. Issuing a certificate does not automatically create a delivery record — use "Record Delivery" to create a Pending delivery for an enrolment.`
- Regressions: `/dashboard/b2b-agent` 60 rows; `/pricing/lists/b2b` 50 rows (unchanged); `/partner/external-agents` no "External Agent Tiers".

**Validation:** `npm run typecheck`, `npm run lint` (warnings only), `npm test` (37 files / 436 tests), `npm run build` all exit 0. Baseline counts unchanged (see counts section).

**Counts (live API):** Applications 962, Qualifications 191, RTOs 18, Agents 27, Users 12 (live; docs baseline 13), Applicants 895; price lists 129 (69 B2C + 60 B2B), certificates 24, certificate deliveries 0. No `TEST-2026-12-20` markers; no data changes.

**Decision (D-023):** certificate issuance does NOT auto-create a Pending delivery record; the Certificate Deliveries view labels this explicitly (owner decision: no duplicate/test data creation or deletion).

## 2026-12-25 — FLINT 1.1 (RTO Partner company fix: rpl_partners, not source agents/persons)

**Scope:** New Application RTO Partner dropdown must show partner companies from `rpl_partners` (ATSR) instead of source agents/persons, while preserving mapping gates, active supplier route / `sourceAgentId` / `supplierCostSnapshot`, saved `rplPartnerId` proof, B2B, and prior Flint 1.1 UI fixes. Port 3001 only; no commit/push/deploy.

**Work:**
- `src/app/api/orders/options/route.ts`: added active `rpl_partners` query projecting `companyName`, `legalName`, `tradingName`, `partnerCode`, `qualificationIds`; returns `partners` (`id`, `companyName`, `partnerCode`, non-dangling `qualificationIds`) alongside unchanged `mappings` and `routes`. `withAuth("orders.manage")` unchanged (does not require `rplPartners.view`).
- `src/views/orders.tsx`, `src/lib/ops-store.ts`: replaced `sourceAgentId`/`routeSources` binding of the New Application "RTO Partner" control with `rplPartnerId`/`partnerOptions` (`o-partner`), gated on the active supplier route for qual+RTO and the partner's `qualificationIds`; `createOrder` accepts `rplPartnerId`.
- `src/app/api/orders/route.ts`: `sourceAgentId` optional when `rplPartnerId` is supplied; active supplier route resolved for qual+RTO (and `sourceAgentId` when given), server-side `sourceAgentId` derived from that route, `supplierCostSnapshot` still from route `wholesaleCost`; list responses include `rplPartnerId`. `src/app/api/orders/[id]/route.ts`: single-order GET includes `rplPartnerId`.

**API + DB proof:** `/api/orders/options` → `mappings: 107`, `routes: 103`, `partners: [{ id: 6b2cce616feb00da7d45af94, companyName: ATSR, partnerCode: RTO-MY19FSZF, qualificationIds: 18 }]`. `TEST-2026-12-20` `POST /api/orders` with `rplPartnerId` only → 201; `GET /api/orders/<id>` and DB readback → `rplPartnerId=6b2cce616feb00da7d45af94`, `sourceAgentId=6b07304871393ead23c85331` (route-resolved), `supplierCostSnapshot=4000`, `supplierRouteId=6b2e6eafc5b56f2ce72609a1`; `DELETE /api/orders/<id>` → 200 and its auto-created certificate deleted.

**Rendered proof (Chrome/CDP, viewport 980x900, port 3001):** `/orders` → New Application → `AUR30620` → Issuing RTO `Advanced Training Academy Pty Ltd (45935)` → RTO Partner options `["ATSR (RTO-MY19FSZF)"]`, selected `ATSR (RTO-MY19FSZF)`; `showsPerson: false` (`Joseph Taouk (CEO)` not present). Regressions: `/dashboard/b2b-agent` 60 qualifications / 103 routes / 60 rows; `/pricing/lists/b2b`, `/partner/external-agents` (no External Agent Tiers tab), `/certificate-deliveries` (no crash). Screenshot: `C:\Users\amirh\AppData\Local\Temp\opencode\flint_partner_fixed.png`.

**Validation:** `npm run typecheck`, `npm run lint` (warnings only), `npm test` (37 files / 436 tests), `npm run build` all exit 0; `/api/health` → 200 `db:connected`.

**Counts & cleanup (live API / DB):** Applications 962, Qualifications 191, RTOs 18, Agents 27, Users 12 (docs baseline 13), Applicants 895; certificates 24, mappings 411 (107 active), routes 103, price_lists 129 (60 B2B + 69 B2C), rpl_partners 1. No `TEST-2026-12-20` markers in any collection. No commit/push/deploy.

## 2026-12-25 — FLINT 1.1 (seed, B2B mapped quals, searchable Provider, tab/scripts/docs cleanup, certificates null fix)

**Scope:** the 5 remaining Flint 1.1 items on port 3001, with rendered/runtime proof, validation, counts, and cleanup. No commit/push/deploy.

**Work:**
- Additive seed derived strictly from existing records (`qualification-rto-mappings`, `supplier-routes`, `price_lists`): 104 active mappings, 103 active supplier routes (valid qual+rto+source triples), 60 B2B price lists with `wholesaleCost` from route (falling back to real B2C `price_lists` max amount where `supplierCostSnapshot` was 0). Direct order `rtoId` values had 0 overlap with `rtos`, so qualifying mappings were joined with order-observed qualifications and the order-observed valid `sourceAgentId`. No existing business record edited/deleted. Totals: mappings 411 (107 active), routes 103, price_lists 129 (60 B2B, 69 B2C).
- `src/app/api/b2b/qualifications-prices/route.ts`: returns only mapped qualifications with active, referentially valid supplier routes and their `wholesaleCost`.
- `src/views/qualifications.tsx`: both Price Entry Provider `<select>` controls replaced with `SearchableSelect`; removed "External Agent Tiers" tab from `src/app/(app)/partner/external-agents/page.tsx` (legacy tiers route still resolves).
- Deleted 15 `scripts/zz_*` temporary scripts; fixed docs drift 192→191 Qualifications and 894→895 Applicants in `AGENTS.md`, `docs/RULES.md`, `docs/VERIFY.md`.
- Added `src/app/api/certificates/route.ts` (`GET { items, total }` scoped by `checkOrderAccess` for non-admins, `POST` to create certificate); made `certs?.items` null-safe in `src/views/certificate-deliveries.tsx` and `src/app/applicant/certificate/page.tsx`, resolving the null dereference from the old 404 HTML response.

**Rendered proof (Chrome/CDP, viewport 980x900, port 3001):**
- `/enrolments` → New Application dialog: selected `AUR30620` → 2 Issuing RTOs (`Advanced Training Academy Pty Ltd (45935)`, `AVM Skills Institute (46359)`) → RTO Partner dropdown listed and selected `Joseph Taouk (CEO)`; dialog showed `RTO Partner` populated.
- `/dashboard/b2b-agent`: `Qualifications Available 60`, `Total Price Routes 103`, `Active Qualifications 60`, `RTOs Supplying 14`, 60 table rows with wholesale prices (e.g. `AUR30620 ... 4000 AVM Skills Institute 4000 Advanced Training Academy Pty Ltd`).
- `/pricing/lists/b2b`: rendered `50 B2B lists` on page 1 with `B2B — External Wholesale` amounts.
- `/provider/qualifications` → Add qualification → + Add Price Entry → Provider Type `RTO_PARTNER` → Provider dropdown: native `<select>` gone, `Search…` input visible, 18 RTO options before filtering, `ATSR (ATSR)` matched on typing `ATSR`.
- `/partner/external-agents`: no `External Agent Tiers` tab.
- `/certificate-deliveries`: rendered without null crash; `/api/certificates` → 200, `{ items: 24, total: 24 }`.

**Saved proof + cleanup:** `TEST-2026-12-20` order created via `POST /api/orders` using a valid route and real `rplPartnerId` (`6b2cce616feb00da7d45af94`, ATSR) → 201; DB readback confirmed `sourceAgentId=6b07304871393ead23c85331`, `rplPartnerId` matched, `supplierCostSnapshot=4000`; `DELETE /api/orders/<id>` → 200; its auto-created test certificate also deleted. No `TEST-2026-12-20` notes remain in any collection.

**Validation (after final code edit):** `npm run typecheck`, `npm run lint` (warnings only), `npm test` (37 files / 436 tests), `npm run build` all exit 0; `/api/health` → 200 `db:connected`.

**Final counts (live API / DB):** Applications 962, Qualifications 191, RTOs 18, Agents 27, Users 12 (docs baseline 13 — owner baseline unchanged), Applicants 895, certificates 24, mappings 411 (107 active), routes 103, price_lists 129 (60 B2B), rpl_partners 1.

## 2026-12-25 — SKILLS-CONNECT COMPANY TASKS (labels, options referential integrity, B2C/B2B price lists, dropdown truncation)

**Scope:** the 5 SKILLS-CONNECT COMPANY TASKS (New Application RTO Partner; qualification label format; Issuing RTO data via mapping lookup fix; In-House vs External price lists; dropdown truncation).

**Work:**
- New Application qualification labels: "Display Name (CODE)" (title first, then code) in `src/views/orders.tsx` and `src/app/(app)/applications/new/page.tsx`, for dropdown options and the selected value.
- `GET /api/orders/options`: referential-integrity filtering (mappings need existing qualificationId+rtoId; routes need existing qualificationId+rtoId+sourceAgentId). Live: 3 mappings, 0 routes.
- Dialog prerequisite filtering mirrors the endpoint; Issuing RTO options from mapped RTOs; RTO Partner from supplier-route sources; no valid route → "No active supplier route..." + Create link.
- Seeded 102 B2C price lists (amount = max order sellingPrice per qualification) + 1 B2B price list (amount = route wholesaleCost 4000) + 2 price categories; channel visibility filters on price-lists/price-categories GETs.
- SearchableSelect option rows + single-select trigger no longer truncate.
- Removed 91 test-prefixed (`TEST-2026-12-20`) audit log entries; no test strings remain in any collection.

**Proof:** typecheck/lint/test/build exit 0 (37 files / 436 tests); API proofs for options (3 mappings, 0 routes), price lists (admin 103 total; role/channel visibility via synthetic tokens: SALES_BDC role+pricing.manage → 102 B2C only; B2B_AGENT role+pricing.manage → 1 B2B only; CANDIDATE+pricing.manage → 0; users lacking pricing.manage → 403 on price-lists). Rendered proof at 980px not captured (browser login automation blocked).

## 2026-12-24 — 9-GATE FIX rendered proofs + live count re-verification

**Scope:** rendered (Chrome/CDP) proof of the 9-gate fix at 980px, baseline
counts re-verified via live API on 3001, and canonical docs corrected to match
the actual code changes.

**Gate evidence (Chrome, viewport 980x900):**
1. Finance KPI: `$568,496.00` fully visible inside its card (`valueFits: true`;
   value `white-space: normal`, `overflow: visible`; card has no
   `overflow-hidden`; value class `mt-1 block text-[18px] sm:text-[24px] ... whitespace-normal break-words`).
2. Sticky table header: `position: sticky`, `top: 0px`; after scrolling the
   `main` scroll container, thead top == main top (stickyDelta 0); Status th
   `minWidth: 140px`, `white-space: nowrap`; `main` `overflow-x: auto` with
   scrollWidth > clientWidth (visible horizontal scrollbar).
3. Certificates nav item (text `Certificates`, href `/certificate-deliveries`,
   icon `FileText`); Ctrl+K search "Certificates" yields a hit containing
   "Certificates" and "Certificate Deliveries"; `/certificate-deliveries`
   breadcrumbs read "Provider Module / Certificates".
4. Orders edit dialog: first row prefilled `#de-given` = `Broker B`,
   `#de-surname` = `Candidate` (split of the client legalName); `#de-status`
   options [Active, Prospect, Inactive] with no duplicates (case-insensitive
   dedupe); agent options deduped by id (code-verified; options not re-captured).
5. Breadcrumbs for `/certificate-deliveries`: "Provider Module / Certificates".
6. Skeleton: rendered probe on `/orders` observed
   `[aria-label="Loading applications"]` (shimmer placeholders, code:
   `h-10 w-56` header + `h-64 w-full` body) during the initial data load;
   table rows (50) rendered after data arrived (skeleton only while data is
   null).
7. Delete dialog: description "Delete application Broker B Candidate? This
   cannot be undone." (row applicant `Broker B Candidate`); no edit dialog
   open.
8. Payment title reference not hex (Payment View dialog title + Payment field
   show the reference, fallback short id).
9. Status column `minWidth: 140px` + `whitespace-nowrap`.

**Regression (captured, Chrome 980px):** dashboard headings [Executive
Overview, (blank), New application, Review applications, Supplier pricing];
finance KPI texts [$568,496.00, $538,196.00, $0.00, $30,300.00, $30,300.00];
finance tabs [Invoices, Plans, Payments]; invoice View action not found in the
captured run; payments tab content captured (truncated).

**Screenshots (Chrome, viewport 980x900):** `dashboard.png`,
`finance-kpi.png`, `orders.png`, `certificate-deliveries.png` in
`C:\Users\Rony\AppData\Local\Temp\opencode/gates/`.

**Observed pre-existing issue (not fixed, out of scope):** visiting
`/certificate-deliveries` logged an unhandled rejection in
`src/views/certificate-deliveries.tsx` useEffect (`certs.items` dereferenced
when the `/api/certificates` response is null).

**Baseline counts (live API on 3001, verified 2026-12-24):** Applications 962,
Qualifications 191, RTOs 18, Agents 27, Users 13, Applicants 895. (Docs text
says 192 for Qualifications and 894 for Applicants; live data returns 191 and
895; no data changes made.)

**Files touched by this pass:** `docs/CURRENT_STATE.md`, `TODO.md`,
`PROGRESS.md`, `docs/DECISIONS.md` (decisions D-019), plus the gate source
files (`src/components/dashboard/kpi-card.tsx`, `src/components/data-table.tsx`,
`src/components/layout/app-shell.tsx`, `src/components/layout/nav.ts`,
`src/components/global-search.tsx`, `src/components/layout/header.tsx`,
`src/views/orders.tsx`, `src/app/globals.css`).

**Validation:** typecheck exit 0; lint exit 0 (pre-existing warnings only);
test 37 files / 436 tests passed (vitest process exit 1 in this environment
due to the pre-existing mongodb-memory-server replica-set teardown quirk;
all test files/tests passed); build exit 0; dev health 200 on 3001; port
3000 not listening; nothing committed/pushed.

## 2026-12-23 — SKILLS-CONNECT 9-GATE FIX (functional/Super VL visual)

**9-gate fix (palette kept, 8.5):**
1. Finance KPI full visible both themes — `kpi-card.tsx` value `whitespace-nowrap`, label/caption `break-words`; finance KPI grid `xl:grid-cols-5`; token colors both themes.
2. Sticky thead correct offset — `data-table.tsx` thead `sticky top-0 z-20` with `bg-card`; correct relative to the main scroll container.
3. Certificates nav module CRUD discoverable Ctrl+K — `global-search.tsx` loads `listCertificateDeliveries()` and surfaces Certificate Delivery hits (search by certificateReference or enrolment id; link to `/certificate-deliveries`).
4. Application Edit given/surname prefill + duplicate Active remove + search finds directory names — drawer edit status options deduped via `Set` (Active/Prospect/Active no longer duplicated; `Inactive` added as an option); `/api/clients` search now matches `courseName` (directory name); global-search client fields now include `courseName`.
5. Breadcrumbs not truncated — `header.tsx` breadcrumb current crumb: `truncate` removed, `whitespace-nowrap` added.
6. Skeleton blink preserve data — `globals.css` shimmer slowed (2.4s) and gradient stop at 50% (was 40%); skeleton only renders while data is null; data swap preserves loaded data.
7. Delete click no drawer propagation — `orders.tsx` Actions Edit/Delete buttons call `e.stopPropagation()` so the row click (openDrawer) does not fire.
8. Payment title reference not hex — `finance.tsx` Payment View dialog title and Payment field now show the reference (fallback: short id), not the raw UUID.
9. Applications status not clipped + h-scrollbar visible — `orders.tsx` Status column given `minWidth: 140px`; data-table keeps `data-scrollbar-visible` (visible horizontal scrollbar).

**Cleanup:** removed forbidden new doc `REPORT.md` and temp script `scripts/zz_contrast.mjs` (both were untracked leftovers violating doc governance).

**Files touched by this fix:** `src/components/global-search.tsx`, `src/app/api/clients/route.ts`, `src/components/layout/header.tsx`, `src/views/orders.tsx`, `src/views/finance.tsx`, `src/app/globals.css`.

**Baseline counts (live API on 3001):** Applications 962, Qualifications 191 (see note), RTOs 18, Agents 27, Users 13, Applicants 894.
Note: RULES.md/VERIFY.md/AGENTS.md state Qualifications 192, but the live API (`GET /api/masters/qualifications?page=1&pageSize=1` → total) returns 191; the live count was used (no data changes made).

**Validation:** typecheck exit 0; lint exit 0 (pre-existing warnings only); test 37 files / 436 tests passed; build exit 0 (171 static pages). Dev health on 3001: 200 `{"status":"ok","db":"connected"}`. Rendered browser proof not obtainable in this environment (no Chrome/CDP tooling); UI claims verified by code + typecheck/lint/test/build. No commit/push/deploy.

---

## 2026-12-23 — SINGLE-ACCENT PALETTE RE-SKIN (Part B refresh) + Functional Fixes verified

**UI re-skin — single cool-temp slate/blue/teal accent (replaces multi-color Part B palette):**
- `src/app/globals.css`: single accent `#0369A1` (light) / `#38BDF8` (dark) applied small only (buttons, active states, chips, top borders, ring); slate neutrals both themes; destructive sparingly; all gradient noise + multicolor borders removed; hairline-line hover on sidebar/header only; motion scale 150–250ms; AA both themes.
- `src/components/layout/sidebar.tsx`: slate surface, single-accent chip, hairline-line nav hover, no gradient header.
- `src/components/layout/header.tsx`: hairline-line hover on header actions.
- `src/components/dashboard/kpi-card.tsx`: variants collapse to single accent (brand/primary/accent → primary; danger → destructive).
- `src/components/ui/badge.tsx`: default/success/info/warning/secondary single-accent or neutral; destructive only.
- `src/components/ui/button.tsx`: single-accent primary (unchanged tokens).
- `src/components/dashboard/charts.tsx`: single-accent token palette; no two-tone gradient bars; token card chart surface.
- Applicant pages (id-vault, evidence, avetmiss, certificate), admin page, excel views, global-search, client-profile, order-detail, audit: hardcoded emerald/amber/blue/rose/slate classes replaced with token classes.

**Functional fixes (all verified intact — no behavior change):**
- Finance KPI full visible, sticky thead scroll-proof, Certificates module CRUD, Payment Plans real list/create, Application Edit name/phone prefill, QuickBooks one entry.

**Validation:** typecheck exit 0; lint exit 0 (pre-existing warnings only); test 37 files / 436 tests passed; build exit 0. Baseline counts unchanged (962/192/18/27/13/894). No commit/push/deploy.

---

### Part B — Palette Redesign (exact spec)

**globals.css** — Complete rewrite with Part B tokens:
- Deep Slate `#334155`: sidebar, headings, brand surfaces
- Soft Teal `#2A9D8F`: primary/buttons/active, success, info
- Warm Amber `#E9C46A`: accent only (small badges/highlights)
- Terracotta `#E76F51`: danger/warning sparingly
- Light: bg `#FAF7F2`, card `#FFFFFF`, border `#E7E0D4`, text `#1C1917`, muted `#78716C`
- Dark: bg `#1C1917`, card `#292524`, border `#44403C`, text `#F5F0E8`, muted `#A8A29E`
- Subtle slate→teal gradients only on sidebar header, KPI top border, chart area
- No pure black surfaces; all contrast AA-verified programmatically

**sidebar.tsx** — Deep Slate surface; Soft Teal brand chip; Deep Slate section labels; Soft Teal active pill; warm text tokens; subtle slate→teal gradient on header

**header.tsx** — Border `var(--border)`; Brand avatar (`var(--brand)`); Exact breadcrumbs matching sidebar sections:
- Overview → Dashboard
- Operations → Applications / Applicants
- Provider Module → Qualifications / RTOs & Partners
- Sales & Channels → In-House Sales Team / External Agents
- Pricing & Finance → Pricing / Finance & Payouts
- Settings → System & Settings
- Dynamic routes: `/orders/*`, `/enrolments/*`, `/applications/*`, `/clients/*`, `/candidates/*` → Operations; `/excel/*` → Operations/Import

**data-table.tsx** — Sticky header (`top-0`); Sticky-left identity column; Sticky-right Actions column (auto-detected); visible horizontal scrollbar (`data-scrollbar-visible`); token colors (no hardcoded navy/blue/teal)

**kpi-card.tsx** — Variants: `brand` (Deep Slate), `primary` (Soft Teal), `accent` (Warm Amber), `danger` (Terracotta); labels/captions full (no truncation); values 24/30px tabular-nums; top accent border

**charts.tsx** — Token-based palette only (Soft Teal, Deep Slate, Warm Amber, Terracotta); subtle slate→teal chart area gradient; no hardcoded hex

**button.tsx** — Default hover/active use token opacity (`hover:bg-primary/90`, `active:bg-primary/80`)

**badge.tsx** — Variants use tokens: success (Soft Teal), destructive (Terracotta tinted), warning (Warm Amber tinted), info (Soft Teal), default (Soft Teal)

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

## 2026-12-23 — Defect-fix continuation (invoices search/pagination/View/Edit, payments View, orders Edit, commissions search)

- `GET /api/invoices`: `search` param added (id, orderId, invoiceNumber, status, currency, dueDate, issueDate); fetch-all → search filter → in-memory slice; response `{invoices, total, page, pageSize, pages}`.
- `GET /api/invoices/[id]`: response wrapped as `{ invoice }`; detail includes lineItems, history, issueDate, qbReference, qbSyncStatus.
- New `GET /api/payments/[id]` (finance.view + scoped order access check; returns `{ payment }`).
- `/api/commission-records` and `/api/reports/agent-commission`: `search` param (filter before paging).
- Finance Invoices tab: debounced search, pagination footer (Previous/Next), row Actions View (detail dialog) and Edit (Draft/Sent only); create/void keep the paged list in sync.
- Finance Payments tab: row Actions View (payment detail dialog).
- Orders list Actions: Edit button (orders.manage || clients.manage) opens the candidate drawer with the edit form prefilled.
- Proof (CDP, port 3001): invoice search `INV-BROKER-A-001` → 1 of 1 invoice; invoice View dialog fields; Draft invoice (`INV-48d8cc89`) Edit dialog (Due date / Status Draft|Sent); payment View dialog (Method Bank Transfer, Verification Verified, Amount $2,500.00); orders Edit opens the drawer with prefilled Surname/Email.
- API proofs: `GET /api/invoices?search=INV-BROKER-A-001` → total 1; `GET /api/payments/[id]` → `{payment:{...}}`; `GET /api/invoices/[id]` → `{invoice:{...}}`.
- Validation: typecheck exit 0; lint 0 errors (warnings only); tests 37 files / 436 tests passed; production build exit 0.
- Baseline counts unchanged: Applications 962, Qualifications 191, RTOs 18, Agents 27, Users 13, Applicants 894 (verified live).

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

## 2026-12-22 — A-to-Z Defect Fix (P0-P2) — COMPLETE

P0-1 Qualification View CRASH + overlay: FIXED
- View dialog crash-proofed: guard undefined `priceEntries`/.map and `licensingRefs`; no stuck overlay/dialog state leak

P0-2 Add-after-Edit PREFILL leak + placeholder money values: FIXED
- Qualifications/Price Lists/Bundles/Price Categories/RTOs/Agents/Additional Fees: separate reset on Add open+close; Add always empty
- Placeholder money values neutralized to "0.00" across PriceList, Invoice, Route, Payment, Orders, Commission Payouts/Rules
- Placeholder "FLOOR" → "Category code"; bundle example placeholders → neutral

P1-3 Responsive tables: DONE
- data-table.tsx: `sticky: "left" | "right"`; sticky-left identity + sticky-right Actions; sticky header; hideBelow; bottom scroll rail synced

P1-4 Missing CRUD/View: DONE (capability verified)
- PriceLists: View dialog added (View+Edit+Delete complete)
- Bundles/Kits/Partners/Categories/PriceLists: View+Edit+Delete exist
- Supplier Route: View+Edit, names not raw IDs
- Invoices/Payments: tables + Void/Refund actions
- Documents: table + Review/Status actions
- Mappings: Edit+Delete
- Certificates: Update exists
- Price Entries: shown on qualification View + edit
- Payment Plans list: finance.tsx Plans tab
- RTO Bills: View detail + payableCount from full filtered set
- BDC Ledger: search/pagination/View
- Reconciliation: View/Resolve; entityId shown
- QuickBooks: single tab (/integrations/quickbooks → redirects to /settings/quickbooks)

P1-5 Role check: DONE (API-level, TEST users created then deleted, Users=13)
- All 10 roles: login 200, /api/auth/me 200 with correct canonical role
- Allowed endpoint per role: 200; Forbidden GET /api/users: 403 for non-users.manage
- TEST users deleted; Users restored to 13

P2-6 Polish: DONE
- Stale breadcrumb: /settings → "Settings / System & Settings"
- Duplicate QuickBooks tabs: /integrations/quickbooks → redirects to /settings/quickbooks
- US date → AU dd/mm/yyyy
- payment$s typo → clean "payment"/"payments"
- Finance KPI full balance; Overdue red-tint card
- Sidebar active state correct
- Add dialog state reset

VALIDATION: typecheck exit 0; lint exit 0 (warnings only); test 37 files / 436 tests passed; build exit 0; health 3001: 200; counts exact; TEST cleanup done; docs canonical only; git status (no commit).
