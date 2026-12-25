# TODO — FINAL + HUMANIZED PALETTE REDESIGN (Part B) + Part A defect fixes (2026-12-23) + 9-GATE rendered proofs (2026-12-24)

Branch: `main` (working tree holds uncommitted changes; AGENTS.md says rony-dev but the UI changes live on `main`). Port 3001 only; 3000 untouched. No commit/push/deploy. TEST-2026-12-20 prefix only; all test records deleted. Baseline 962/191/18/27/13/895 (live API; recorded text says 894 for Applicants) restored and verified live on 3001.

## 2026-12-25 — FLINT 1.1 fix round (global search RTO Partners, finance div-in-p, B2C list count, supersede confirm, certificate delivery label) — DONE

- [x] Global search indexes RTO Partners (ATSR): `src/components/global-search.tsx` loads `listRtoPartners()` (skipped silently for roles without `rplPartners.view`) and matches partner `companyName`/`tradingName`/`legalName`/`partnerCode`/`contactPerson`/`emailAddress`; hit kind `RTO Partner`, link `/provider/rpl-partners`. Rendered: search "ATSR" → hit `ATSR RTO-MY19FSZF RTO Partner`.
- [x] Finance hydration div-in-p fixed: `<p><InvoiceBadge/QBBadge/Badge/></p>` in the invoice/payment View dialogs changed to `<div>…</div>` (`src/views/finance.tsx`, `src/views/certificate-deliveries.tsx` View dialog status too). Rendered: no `cannot be a descendant of <p>` console error; `p div` count 0; dialog still shows Status Void / QuickBooks Not Synced.
- [x] B2C list count/show fixed: `listPriceLists({ all: true })` added (fetches every page; endpoint page cap 200) and `src/views/price-lists.tsx` uses it; B2C page now shows 69 B2C lists / 69 rows (was 0 lists / 0 rows). Loading skeleton shows an explicit "Loading B2C price lists…" status text (no misleading 0 while loading). B2B page left untouched (still first page, 50 rows) per scope.
- [x] Supersede confirmation dialog: `src/views/qualifications.tsx` Supersede button now opens a `ConfirmDialog` ("Supersede qualification" / `Mark qualification "VQ001" as superseded? …`); Cancel leaves data unchanged (VQ001 stayed `current`). Activate stays immediate. Confirm handler reuses the existing `toggleStatus` update path.
- [x] Certificate issuance vs delivery labeled: `src/views/certificate-deliveries.tsx` shows, when no delivery records exist, "No certificate deliveries yet. Issuing a certificate does not automatically create a delivery record — use “Record Delivery” to create a Pending delivery for an enrolment." Decision recorded (D-023): no auto-create Pending delivery, no test/duplicate data creation or deletion.

## 2026-12-25 — FLINT 1.1 (RTO Partner company from rpl_partners) — DONE

- [x] `GET /api/orders/options` returns `partners` from active `rpl_partners` (id, companyName, partnerCode, non-dangling qualificationIds) with `mappings` (107) and `routes` (103) intact; `orders.manage` only.
- [x] New Application dialog RTO Partner (`o-partner`) bound to `rplPartnerId` with company options filtered by qualification and active supplier route; `sourceAgentId` resolved server-side from the active supplier route when `rplPartnerId` is supplied; `rplPartnerId` returned on order reads.
- [x] Saved `rplPartnerId=6b2cce616feb00da7d45af94` (ATSR) proof via `TEST-2026-12-20` `POST /api/orders` (201) + DB readback (`sourceAgentId=6b07304871393ead23c85331`, `supplierCostSnapshot=4000`), test order + auto-created certificate deleted.
- [x] Rendered 980px proof: `ATSR (RTO-MY19FSZF)` selected, `Joseph Taouk (CEO)` gone; B2B dashboard (60/103/60), B2B price lists, external agents, certificate deliveries regressions intact.
- [x] Validation typecheck/lint/test (37/436)/build exit 0; baseline counts verified; no TEST markers; no commit/push/deploy.

## 2026-12-25 — FLINT 1.1 (seed mappings/routes/RTO Partner, B2B mapped quals, searchable Provider, tab/scripts/docs cleanup, certificates null fix) — DONE

- [x] Additive seed from existing real records: 104 active mappings (107 active total), 103 active supplier routes (valid qual+rto+source triples), 60 B2B price lists; no existing business record edited or deleted. Live `/api/orders/options`: 107 mappings, 103 routes.
- [x] RTO Partner populated/selectable/saved proof: New Application dialog qual `AUR30620` → 2 Issuing RTOs → RTO Partner `Joseph Taouk (CEO)`; `TEST-2026-12-20` order saved real `rplPartnerId` (ATSR) + `sourceAgentId` + `supplierCostSnapshot: 4000`, then deleted.
- [x] B2B lists show visible mapped qualifications from `wholesaleCost`: `GET /api/b2b/qualifications-prices` → 60 mapped qualifications, 103 routes, 14 supplying RTOs; rendered `/dashboard/b2b-agent` shows 60 qualifying rows.
- [x] Provider dropdown search (`SearchableSelect`) in both Price Entry forms of `src/views/qualifications.tsx`; removed "External Agent Tiers" tab from `/partner/external-agents` (legacy `/partner/external-agents/tiers` still resolves).
- [x] Removed all 15 `scripts/zz_*` files; fixed docs baseline count drift 192→191 Qualifications, 894→895 Applicants in `AGENTS.md`, `docs/RULES.md`, `docs/VERIFY.md`.
- [x] Certificates null bug fix: added `GET/POST /api/certificates` returning `{ items, total }` and null-safe `certs?.items` in `src/views/certificate-deliveries.tsx` and `src/app/applicant/certificate/page.tsx`.
- [x] Rendered proof at 980px on port 3001 + validation (`typecheck`, `lint`, `test` 37/436, `build` all exit 0); baseline counts verified, test records cleaned up, no commit/push/deploy.

## 2026-12-25 — SKILLS-CONNECT COMPANY TASKS (New Application qualification labels, options referential integrity, B2C/B2B price lists, dropdown truncation) — DONE

- [x] New Application qualification label "Display Name (CODE)" (title first, then code) in options+selected: `src/views/orders.tsx` (`newApplicationQualLabel`) and `src/app/(app)/applications/new/page.tsx`
- [x] `GET /api/orders/options` referential integrity: mappings need existing qualificationId+rtoId; routes need existing qualificationId+rtoId+sourceAgentId. Live: 3 mappings, 0 routes (the only supplier route and 2 mappings reference missing records; dropped)
- [x] Dialog prerequisite filtering mirrors the endpoint: Issuing RTO options = RTOs mapped to the chosen qualification (qual `6af9cc6af1636ef60b385961` → 2 RTOs; qual `6b070fdffa21b9b82d441256` → 1 RTO); RTO Partner options require an active supplier route; with none the dialog shows "No active supplier route for this qualification and RTO." with a Create link
- [x] B2C/B2B price lists seeded from existing data: 102 B2C (amount = max order sellingPrice per qualification; all > 0) + 1 B2B (amount = supplier route wholesaleCost 4000, references the dangling qualification); 2 categories (B2C "In-House Retail", B2B "External Wholesale")
- [x] Channel visibility on `GET /api/masters/price-lists` and `GET /api/masters/price-categories`: B2C only for roles with `canViewPriceAndRevenue`, B2B only for roles with `canViewB2BWholesale` (server-side; ADMIN sees 103 total, SALES_BDC+pricing.manage sees 102 B2C only, B2B_AGENT+pricing.manage sees 1 B2B only, CANDIDATE+pricing.manage sees 0)
- [x] SearchableSelect dropdown option rows and single-select trigger no longer truncate (min-w-0 flex-1 + block break-words)
- [x] Test audit leftovers (TEST-2026-12-20) removed; no TEST strings remain in any collection
- [x] Rendered proof at 980px (captured in the 2026-12-25 Flint 1.1 round below and in `PROGRESS.md`)

## 2026-12-23 — SKILLS-CONNECT 9-GATE FIX — DONE

- [x] Finance KPI full visible both themes (KpiCard: no `overflow-hidden` on card; value uses `text-[18px] sm:text-[24px]` with `whitespace-normal break-words` so `$568,496.00` is fully visible; label/caption break-words; finance KPI grid `xl:grid-cols-5`)
- [x] Sticky thead correct offset (data-table thead `sticky top-0 z-20` with `bg-card`; inner `overflow-x-auto` wrapper removed; main scroll container handles horizontal overflow; Status column `minWidth: 140px` + `whitespace-nowrap`)
- [x] Certificates nav module discoverable (nav item `Certificates` under Provider Module, href `/certificate-deliveries`; global search surfaces a synthetic `Certificates` / `Certificate Deliveries` hit for queries matching `certificat`; breadcrumbs map `/certificate-deliveries` to `Provider Module / Certificates`)
- [x] Application Edit given/surname prefill kept (split from `legalName` when given/surname missing), status options deduped case-insensitively via `uniqueStatusOptions`, agent options deduped by id; search finds directory names (courseName matched in /api/clients search and global search)
- [x] Breadcrumbs (mapping added for `/certificate-deliveries`)
- [x] Skeleton blink preserve data (shimmer slowed to 2.4s, gradient stop at 50%; rendered probe observed `[aria-label="Loading applications"]` on `/orders` while data was null)
- [x] Delete click no drawer propagation (orders.tsx Edit/Delete `e.stopPropagation()`); delete dialog description uses the applicant name; `deleteApplication` clears `drawerOrder`
- [x] Payment title reference not hex (Payment View dialog title/field show reference, fallback short id)
- [x] Applications status not clipped (Status column `minWidth: 140px` + `whitespace-nowrap`); h-scrollbar visible
- [x] Cleanup: removed untracked `REPORT.md` and `scripts/zz_contrast.mjs`

## Part B — Palette Redesign (exact spec) — DONE

### globals.css (Complete rewrite — single cool-temp slate/blue/teal accent)
- [x] Single accent `#0369A1` (light) / `#38BDF8` (dark): primary buttons, active states, icon chips, top borders, ring — applied small only
- [x] Slate neutrals both themes: Light bg `#F8FAFC` card `#FFFFFF` border `#E2E8F0` text `#0F172A` muted `#475569` sidebar `#0F172A`; Dark bg `#0F172A` card `#1E293B` border `#334155` text `#F8FAFC` muted `#94A3B8` sidebar `#0F172A`
- [x] Destructive `#B91C1C`/`#F87171` for delete/danger only — sparingly
- [x] No muddy cream/mustard, no gradient noise, no multicolor borders, no pure black surfaces; AA both themes (target 9+)
- [x] Gradients removed entirely (sidebar header, KPI top border, chart area now token surfaces)
- [x] Hairline subtle line animation on sidebar/header hover only — not everywhere
- [x] Motion scale 150–250ms ease-out; respects prefers-reduced-motion

### sidebar.tsx
- [x] Slate brand surface; single-accent brand chip; slate section labels; active pill in primary; hairline-line hover on nav links; no gradient header

### header.tsx
- [x] Border `var(--border)`; Brand avatar; Exact breadcrumbs matching sidebar sections; hairline-line hover on header actions

### data-table.tsx
- [x] Sticky header (`top-0`); Sticky-left identity; Sticky-right Actions (auto-detected); visible horizontal scrollbar; token colors

### kpi-card.tsx
- [x] Variants collapse to single accent: brand/primary/accent use primary chip + top border; danger uses destructive; labels/captions full; values 24/30px tabular-nums; top accent border

### charts.tsx
- [x] Token-based single-accent palette only; no two-tone gradient bars; chart area is token card surface; no hardcoded hex

### button.tsx
- [x] Default hover/active use token opacity (`hover:bg-primary/90`, `active:bg-primary/80`)

### badge.tsx
- [x] Variants use tokens: default/success/info/warning/secondary single-accent or neutral; destructive for delete/danger only

### Applicant pages (certificate/evidence/avetmiss/id-vault)
- [x] Removed hardcoded emerald/amber/blue/slate/rose classes; use token classes

### Admin/Excel pages
- [x] Removed hardcoded `#2563EB`, `#14B8A6`, `#0F172A` classes; use token variants

## Part A — Functional Fixes — DONE

### Certificate Deliveries (Full CRUD + Upload/Download)
- [x] `src/views/certificate-deliveries.tsx`: Distinct View/Update/Create/Delete flows; human order/client labels; certificate upload/download UI
- [x] `src/app/api/certificate-deliveries/route.ts`: POST returns full created record
- [x] `src/app/api/certificate-deliveries/[id]/route.ts`: PATCH updates certificateReference; DELETE endpoint added; audit logging
- [x] `src/lib/store.ts`: `deleteCertificateDelivery()` added; update patch type includes certificateReference
- [x] `src/app/applicant/certificate/page.tsx`: Palette cleanup (removed emerald/amber/blue/slate hardcoded classes)

### Payment Plans (List + Status + Totals + Actions)
- [x] `src/views/finance.tsx` Plans tab: Full plan list with Enrolment, Total, Instalments, Open action; Active plan KPI cards; Instalments table
- [x] `src/app/api/payment-plans/[id]/instalments/route.ts`: POST returns full updated PaymentPlan
- [x] `src/lib/fin-store.ts`: `listPlans()` loaded on init; `plans` state added

### Finance KPI (Readable at 980px+ / Desktop)
- [x] KPI definitions extracted outside JSX; `as const` typing; `brand/primary/accent/danger` variants; responsive grid `xl:grid-cols-5`; no truncation

### Dashboard Labels (Full, Not Truncated)
- [x] `kpi-card.tsx`: label/caption `break-words whitespace-normal`; value uses `text-[18px] sm:text-[24px]` with `whitespace-normal break-words` (full visibility; see 9-GATE fix section above)

### DataTable (Sticky Header + Sticky Actions + Visible Scrollbar)
- [x] Implemented in `data-table.tsx` (see Part B above)

### QuickBooks (One Tab)
- [x] `src/views/finance.tsx`: Internal "QuickBooks" tab removed; only hub at `/settings/quickbooks`

### Breadcrumbs (Exact)
- [x] `header.tsx` CRUMBS/DYNAMIC_CRUMBS updated to match sidebar sections exactly

### Application Edit (Prefills Name/Phone)
- [x] `src/views/orders.tsx`: `openDrawerEdit()` now `await getClient()` before prefill

### Payment Drawer (No UUID)
- [x] `finance.tsx` Payment View dialog: title/description/reference/invoice show human labels; UUID removed

### Invoice Edit (Draft/Sent Rendered Proof)
- [x] `finance.tsx` Invoice Edit dialog: dueDate + status (Draft/Sent) select; PATCH via `updateInvoice()`

## Validation — DONE
- [x] `npm run typecheck` — exit 0
- [x] `npm run lint` — exit 0 (warnings only, pre-existing)
- [x] `npm test` — 37 files / 436 tests passed (all test files/tests green; vitest process may exit 1 in this environment due to the pre-existing mongodb-memory-server replica-set teardown quirk; see docs/VERIFY.md known quirk)
- [x] `npm run build` — exit 0 (unfiltered, `.next` clean)
- [x] Dev server on 3001: health 200 `{"status":"ok","db":"connected"}`

---

## Previous A-to-Z Defect Fix (2026-12-22) — COMPLETE

P0-1 Qualification View CRASH + overlay: FIXED
- [x] View dialog crash-proofed: guard undefined `priceEntries`/.map and `licensingRefs`; no stuck overlay/dialog state leak

P0-2 Add-after-Edit PREFILL leak + placeholder money values: FIXED
- [x] Qualifications/Price Lists/Bundles/Price Categories/RTOs/Agents/Additional Fees: separate reset on Add open+close; Add always empty
- [x] Placeholder money values neutralized to "0.00" across PriceList, Invoice, Route, Payment, Orders, Commission Payouts/Rules
- [x] Placeholder "FLOOR" → "Category code"; bundle example placeholders → neutral

P1-3 Responsive tables: DONE
- [x] data-table.tsx: `sticky: "left" | "right"`; sticky-left identity + sticky-right Actions; sticky header; hideBelow; bottom scroll rail synced

P1-4 Missing CRUD/View: DONE (capability verified)
- [x] PriceLists: View dialog added (View+Edit+Delete complete)
- [x] Bundles/Kits/Partners/Categories/PriceLists: View+Edit+Delete exist
- [x] Supplier Route: View+Edit, names not raw IDs
- [x] Invoices/Payments: tables + Void/Refund actions
- [x] Documents: table + Review/Status actions
- [x] Mappings: Edit+Delete
- [x] Certificates: Update exists
- [x] Price Entries: shown on qualification View + edit
- [x] Payment Plans list: finance.tsx Plans tab
- [x] RTO Bills: View detail + payableCount from full filtered set
- [x] BDC Ledger: search/pagination/View
- [x] Reconciliation: View/Resolve; entityId shown
- [x] QuickBooks: single tab (/integrations/quickbooks → redirects to /settings/quickbooks)

P1-5 Role check: DONE (API-level, TEST users created then deleted, Users=13)
- [x] All 10 roles: login 200, /api/auth/me 200 with correct canonical role
- [x] Allowed endpoint per role: 200; Forbidden GET /api/users: 403 for non-users.manage
- [x] TEST users deleted; Users restored to 13

P2-6 Polish: DONE
- [x] Stale breadcrumb: /settings → "Settings / System & Settings"
- [x] Duplicate QuickBooks tabs: /integrations/quickbooks → redirects to /settings/quickbooks
- [x] US date → AU dd/mm/yyyy
- [x] payment$s typo → clean "payment"/"payments"
- [x] Finance KPI full balance; Overdue red-tint card
- [x] Sidebar active state correct
- [x] Add dialog state reset

VALIDATION: typecheck exit 0; lint exit 0 (warnings only); test 37 files / 436 tests passed; build exit 0; health 3001: 200; counts exact; TEST cleanup done; docs canonical only; git status (no commit).
