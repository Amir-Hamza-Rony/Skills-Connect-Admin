# DECISIONS — Skills Connect Admin

Durable decisions, newest first. Update only when a decision changes.

## D-023 — Certificate issuance does not auto-create a delivery record (2026-12-25)

- Issuing a certificate (order status "Certificate Issued", or certificate status "Issued") does not automatically create a `certificate_deliveries` record. The `/certificate-deliveries` view labels this explicitly when no delivery records exist: "No certificate deliveries yet. Issuing a certificate does not automatically create a delivery record — use “Record Delivery” to create a Pending delivery for an enrolment."
- Reason: owner decision — no duplicate/test data creation or deletion in the fix round; deliveries are recorded explicitly via "Record Delivery".

## D-022 — New Application RTO Partner sourced from rpl_partners companies, source agent resolved server-side (2026-12-25)

- The New Application "RTO Partner" field is a partner-company selection from `rpl_partners` (`rplPartnerId`), not a `certificate_source` agent/person selection (`sourceAgentId`). `GET /api/orders/options` exposes active `rpl_partners` as `partners` (`id`, `companyName`, `partnerCode`, non-dangling `qualificationIds`) to any `orders.manage` role without requiring `rplPartners.view`, alongside existing `mappings` and `routes`.
- The dialog gates partner options on an active supplier route for the chosen qualification + RTO and on the partner's attached qualifications; candidates with no active route or no attached partner see an explicit guidance message rather than person options.
- `POST /api/orders` accepts `rplPartnerId` without client-supplied `sourceAgentId`; the certificate `sourceAgentId` is resolved server-side from the active supplier route (which still supplies the immutable `supplierCostSnapshot`). Requests supplying `sourceAgentId` keep the existing exact-route match. Order GET responses include `rplPartnerId`.
- Reason: RTO Partner denotes the RPL partner company (e.g. `ATSR`), while `agents` entries are certificate-source persons (e.g. `Joseph Taouk (CEO)`) used only by pricing/supplier routes.

## D-021 — Flint 1.1 additive seed derivation, B2B mapped-qualification visibility, certificates endpoint access (2026-12-25)

- Existing order `rtoId` values have zero overlap with `rtos`, so no direct order-derived qual+rto pairs/triples are referentially valid. Seeding is additive from real records only: valid `qualification-rto-mappings` pairs whose qualification appears in orders (104 inserted, 107 active total), valid qual+rto+`sourceAgentId` triples using the order-observed valid source agent `Joseph Taouk (CEO)` (103 supplier routes), and 60 B2B `price_lists` whose amount is the route `wholesaleCost` (from real `supplierCostSnapshot`, falling back to the real B2C `price_lists` max amount when snapshot = 0). No existing business record is edited or deleted.
- B2B qualification pricing lists only mapped qualifications with active, referentially valid supplier routes (`GET /api/b2b/qualifications-prices`), surfacing per-route `wholesaleCost`.
- `GET /api/certificates` returns `{ items, total }` (metadata only) and enforces `checkOrderAccess` for non-admin roles; SUPER_ADMIN/ADMIN may list all certificates because the 24 existing certificate `orderId` values do not resolve to `orders` documents. The 404 HTML previously returned by an absent index route caused the `certs?.items` null dereference in `/certificate-deliveries` and `/applicant/certificate`; both call sites are now null-safe.
- Provider `<select>` controls in `src/views/qualifications.tsx` use `SearchableSelect`; the "External Agent Tiers" tab is removed from `/partner/external-agents` while its legacy route still resolves.

## D-020 — New Application qualification label format, options endpoint referential integrity, B2C/B2B price list seeding, dropdown truncation (2026-12-25)

- New Application qualification labels use "Display Name (CODE)" (title first, then code) in `src/views/orders.tsx` and `src/app/(app)/applications/new/page.tsx`, for dropdown options and the selected value.
- `GET /api/orders/options` filters mappings/routes to referential integrity: a mapping is returned only when its qualificationId and rtoId exist; a route only when qualificationId, rtoId and sourceAgentId exist. Live result: 3 mappings (all valid), 0 routes.
- B2C price list amount = max order sellingPrice per qualification (only for qualifications with ≥1 order and max > 0); B2B price list amount = supplier route wholesaleCost. 102 B2C + 1 B2B list seeded; 2 price categories.
- Price lists / price categories GETs apply channel visibility: B2C only for roles with `canViewPriceAndRevenue`, B2B only for roles with `canViewB2BWholesale` (server-side, on top of `pricing.manage`).
- SearchableSelect option rows and the single-select trigger no longer truncate; labels wrap (`min-w-0 flex-1`, `block break-words`).
- Dangling data (missing qualification/rto/agent ids referenced by routes/scopes/mappings and the B2B price list) is left as-is (owner decision); dangling mappings/routes are dropped from `/api/orders/options`.
- Cleanup: 91 test-prefixed (`TEST-2026-12-20`) audit log entries removed; no test strings remain in any collection.

## D-019 — KPI value wrapping, main scroll container, Status column nowrap, Certificates module, orders edit prefill, delete dialog (2026-12-24)

- KpiCard: the Card no longer has `overflow-hidden`; the value uses
  `text-[18px] sm:text-[24px]` with `whitespace-normal break-words` (label and
  caption also `break-words`), so long values like `$568,496.00` are fully
  visible at 980px instead of being clipped.
- DataTable: the inner `overflow-x-auto` wrapper was removed; horizontal
  overflow is handled by the main scroll container (`main` is
  `overflow-auto` with `data-scrollbar-visible`; the `[data-scrollbar-visible]`
  scrollbar width is 10px), so the sticky thead resolves against the main
  scroll container.
- Orders Status column: `minWidth: "140px"` and `className: "whitespace-nowrap"`
  (header + cells).
- Nav/global search/header: a `Certificates` item (href
  `/certificate-deliveries`, icon `FileText`) was added under Provider
  Module; global search emits a synthetic `Certificates` / `Certificate
  Deliveries` hit when the query matches `certificat`; header breadcrumbs map
  `/certificate-deliveries` to `Provider Module / Certificates`.
- Orders edit prefill: `splitLegalName` backfills given name(s) and surname
  from `legalName` when the client record lacks them; status options are
  deduped case-insensitively (`uniqueStatusOptions`); agent options are deduped
  by id.
- Delete dialog description uses the applicant name; `deleteApplication`
  sets `drawerOrder` to null.
- Baseline counts recorded from live API: Applications 962, Qualifications 191,
  RTOs 18, Agents 27, Users 13, Applicants 895 (docs text says 192 and 894).

## D-018 — Search before paging; wrapped single-entity GET responses (2026-12-23)

- `search` params on `/api/invoices`, `/api/commission-records` and
  `/api/reports/agent-commission` filter before paging (fetch-all → JS
  filter → in-memory slice), matching the existing `/api/payments` pattern.
- Single-entity GET routes return wrapped objects (`{ invoice }`,
  `{ payment }`) for consistency with list routes and PATCH responses.
- Payments expose View only (new `GET /api/payments/[id]`); no edit
  endpoint exists.
- Invoice Edit is available only while the invoice is Draft or Sent
  (`PATCH /api/invoices/[id]` allows `dueDate` and status ∈ {Draft, Sent}).
- Orders list Edit button is gated on `orders.manage || clients.manage`
  and reuses the drawer-edit prefill.

## D-017 — DataTable sticky semantics + unresolved-ref label policy (2026-12-22)

- `src/components/data-table.tsx`: the bottom sticky scroll rail and its
  onScroll sync are removed; only the identity column is pinned
  (`sticky: "left"`). The Actions column is reserved via a default
  `minWidth: 150px` on its header and cells instead of sticky-right, so
  middle columns are not covered at scroll-0 and no double scrollbar
  appears.
- Unresolved reference ids render "—" (em dash), not "Unknown X" labels,
  in views and report APIs (revenue, margin, dashboard, orders,
  outstanding, agent-commission) and in order-detail's qualification
  heading.

## D-016 — B2B price list channel validation (2026-12-22)

- The External Broker (B2B) price list UI only offers price categories with
  `channel === "B2B"`; a create guard rejects a selected non-B2B category.
- `POST /api/masters/price-lists` accepts an optional `channel`
  (`"B2B" | "B2C"`) expectation and returns 400 `VALIDATION_ERROR` when the
  referenced category's channel does not match. Existing payloads without
  `channel` are unaffected (category may be channel-less).

## D-015 — Reports clients label reconciliation (Fix 8, 2026-12-21)

- `GET /api/reports/clients` counts only clients with orders (orders-only
  subset, e.g. 343) and is unchanged; `GET /api/clients` counts all applicants
  (894).
- Reports page header subtitle changed from "`…clients`" to
  "`…clients with orders`" so the orders-only metric is not contradicted by the
  Applicants directory total. No client data was altered; no real records
  created or deleted.

## D-014 — RTO Partner hard-delete (Fix 5, 2026-12-21)

- `DELETE /api/rpl-partners/[id]` now hard-deletes via `deleteOne` and audits
  action `"delete"` (returns `{ ok, id }`), instead of soft-setting `status:
  inactive` with action `"deactivate"`.
- Soft-deactivate/activate remains available via PATCH `status` toggle.
- UI added Delete buttons in the partner row and View dialog, with a styled
  `ConfirmDialog` ("Delete RTO Partner \"…\"? This cannot be undone."), warning
  icon, destructive Delete button, Cancel, success/destructive toasts and
  loading state.
- Reason: the only leftover TEST partner was already inactive; soft-delete left
  `/api/rpl-partners` total at 1, so hard-delete was required to prove Partners
  count 0. Only the owner-approved TEST partner id `6b29509990131a47cdb096d4`
  was deleted; baseline counts unchanged.

## D-013 — Documentation consolidation (2026-12-21)

- Exactly 7 canonical docs: `AGENTS.md`, `docs/CURRENT_STATE.md`,
  `docs/RULES.md`, `docs/VERIFY.md`, `docs/DECISIONS.md`, `TODO.md`,
  `PROGRESS.md`.
- All other docs archived under `docs/archive/` with index
  `docs/archive/README.md` (file, date, why removed). Owner files are archived,
  never deleted.
- Update rule: after any task update ONLY `docs/CURRENT_STATE.md`, `TODO.md`,
  `PROGRESS.md` (and `docs/DECISIONS.md` if a decision changed). Creating any
  new doc requires owner approval.

## D-012 — Round 7 RTO Bills payable KPI (2026-12-21)

- `GET /api/finance/rto-bills` returns `payableCount` computed from the full
  filtered non-Draft set (before pagination).
- UI uses `data.payableCount`, falling back to the sum of `totalsByRto[].count`
  if absent. Reason: page-local counting showed 0 on pages without payable rows.
- Dangling order `rtoId`s remain collapsed into one `Unlinked RTO` group; no
  real-record reassignment.

## D-011 — Round 2–6 business/UI changes (2026-12-20)

- Horizontal tabs everywhere; grouped sales-agent dropdowns; "Source Agent"
  renamed "RTO Partner"; "External Agents" rename; "agent tier" wording;
  Compliance header + price-entry field; duplicate qualification codes allowed;
  global CRUD for masters; professional placeholders/toasts/error messages;
  settings editable and DB-persisted; BDC ledger shows enrolment code; global
  search includes RTOs/agents and excludes literal `[object Object]`; RTO Bills
  labels reconcile payable vs total counts. No real records altered.

## D-010 — Price matrix import concurrency guard (2026-11-23)

- Deterministic guard document `price_matrix_lock:<qualOid>:<rtoOid>` via
  `insertOne` unique `_id`; owner-token verified cleanup; explicit sourcing
  agent per RTO+Qualification; no guessed agent; no silent currency/date
  defaults; history excludes guard docs.
- Deferred: stale-writer fencing, automatic crash recovery, maintenance mode,
  import lifecycle records, automated orphan guard cleanup (require
  infrastructure beyond current scope).

## D-009 — Documents in MongoDB BSON (2026-11-xx)

- Store document bytes directly as BSON Binary in MongoDB; no S3/object
  storage, no presigned URLs. `data` is never returned in JSON responses;
  versions supersede; all access logged.

## D-008 — QuickBooks: implement but do not claim live verified (2026-12-20)

- OAuth, AES-256-GCM token encryption, sync queue, webhook HMAC (constant-time
  `safeEqual`), transport layer with retries are implemented.
- Not verified against Intuit sandbox (no credentials). Do not claim live
  integration works until sandbox OAuth + sync are proven. Fail closed when
  `QB_ENCRYPTION_KEY` is missing.

## D-007 — Background jobs: MongoDB + cron, not BullMQ/Redis (2026-12-20)

- Vercel-compatible MongoDB `jobs` collection + `POST /api/cron/process-jobs`
  with atomic claim, exponential backoff, max attempts, idempotency keys.
- Redis is not integrated; rate limiting stays in-memory (single-instance
  limitation accepted for demo; revisit for multi-instance production).

## D-006 — AUD-only finance policy (2026-12-20)

- AUD approved as the finance/reporting currency. Historical multi-currency
  records preserved; never silently sum across currencies (mixed totals return
  `null`); fail closed on currency mismatch. Exchange-rate provider not
  approved; placeholder rate = 1 paths remain flagged gaps.

## D-005 — Financial visibility enforced server-side (2026-11)

- 4-layer visibility matrix enforced via `applyFinancialVisibility` /
  `maskFinancialFields` (keys deleted from JSON). Frontend hiding is never
  security. Protected helpers (`checkOrderAccess`, `getAccessibleClientIds`,
  `checkClientAccess`, `maskFinancialFields`, `filterOrdersByRole`) unchanged.

## D-004 — Canonical roles and legacy alias normalization (2026-11-18)

- 6 canonical roles with 5 portals; legacy aliases ADMIN/BDC/B2B_AGENT/EMPLOYEE
  normalized at auth/comparison layer only. Stored DB role values not renamed.

## D-003 — Single Next.js service (2026-10-30)

- Removed separate Express backend (`server/`); Next.js App Router route
  handlers + MongoDB raw driver serve frontend and API on one port. Vercel
  native deploy compatible.

## D-002 — Auth design (2026-10-30)

- Argon2id password hashing; 15-min JWT access token kept in memory only;
  rotating opaque refresh token in httpOnly cookie (7d); reuse detection
  revokes family; per-IP+email login rate limit and account lockout.

## D-001 — Data safety and proof rules (ongoing)

- Never edit/delete real records; test data prefix `TEST-2026-12-20` only and
  cleaned up. Never read/print `.env`/secrets. No commit/push/deploy without
  explicit owner request. Rendered/runtime proof required for PASS. Baseline
  counts preserved: 962 applications, 192 qualifications, 18 RTOs, 27 agents,
  13 users, 894 applicants.
