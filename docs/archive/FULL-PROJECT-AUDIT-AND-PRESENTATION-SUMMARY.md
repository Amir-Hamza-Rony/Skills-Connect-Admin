# Full Project Audit & Presentation Summary — Skills Connect Admin

**Repository:** https://github.com/Amir-Hamza-Rony/Skills-Connect-Admin
**Branch:** `rony-dev` (HEAD `6c83d88`, in sync with `origin/rony-dev`)
**Audit date:** 2026-11-19
**Audit type:** Read-only source, documentation, Git, test and build verification
**Audience:** Company management — presentation and live demonstration preparation

> **Scope and integrity statement.** This audit did not modify application code, configuration, database records, branches, commits or existing documentation. No commits or pushes were made. The only pre-existing working-tree artefacts observed were `tsconfig.tsbuildinfo` (modified) and `tsc-errors.txt` (untracked, empty); both were left untouched. This report file was created as the sole deliverable. Running the verification commands regenerated local build artefacts under `.next/` and the TypeScript build-info file. No secret values from `.env` are reproduced in this report — only environment-variable *names* are discussed.

---

## 1. Executive Summary

Skills Connect Admin is a single-service **Next.js 16 / React 19 / TypeScript** web application that replaces a set of Excel trackers and manual QuickBooks invoice handling with one operational system of record. Its central business idea is: **one client record → many certificate orders**, with three deliberately separate relationships on every order — the **sales/closing agent**, the **certificate-source agent**, and the **issuing RTO/college**. Each order carries its own qualification, price snapshot, documents, workflow status, invoices, payment plan, payments and audit trail.

The current `rony-dev` branch contains a substantial, working system: **102 API route handlers**, **35 application page routes** (33 under `(app)`, plus `/login` and `/`), **38 view components**, roughly **37 MongoDB collections**, four application roles, five role-aware dashboard views, and **224 automated tests that all pass**. A production build succeeds and TypeScript typechecking is clean. Phase 0 (security and correctness foundations), Phase 1 (master data), Phase 2 (price lists and monthly commission) and Phase 3 (RPL partners, RTO accreditation, certificate delivery) are all represented in code and documentation, followed by a corrective RBAC fix in the latest commit.

**What management should take away:**

| Area | Verified position |
|---|---|
| Core operations (clients, orders, master data, documents, workflow, finance, reports) | Implemented and test-covered. Suitable for demonstration with seeded sample data, with the UI/reporting caveats listed below. |
| Preservation requirements | `clients` and `orders` are the authoritative collections. **No `students` or `enrollments` collections were introduced.** |
| Security | argon2id hashing, HS256 JWT access tokens (15 min), rotating refresh tokens in httpOnly cookies, role-derived permissions, order/client scoping, financial-field masking, append-only audit logs with secret redaction. Page middleware checks refresh-cookie presence, not full authorization; the rate limiter is in-memory only. |
| Phase 2 pricing/commission | Price snapshots, approval and transaction-safe payout are implemented. **Monthly calculation is defective**: eligible orders are not filtered by the target agent/responsibility, so calculated amounts are not trustworthy until fixed. |
| Phase 3 partner/certificate | Implemented, including accreditation fields, certificate upload/download and delivery status workflow. |
| RBAC fix | SUPER_ADMIN access restored and covered by 14 static / 19 runtime tests — **but the shipped `sync-rbac-permissions.mjs` script has a syntax error and cannot run**, ADMIN permissions remain incomplete, test helpers use synthetic 24-permission ADMIN tokens that mask the real gap, and several secondary permission sources are stale. |
| QuickBooks | OAuth, token encryption, webhook logging, sync records and reconciliation infrastructure exist. **The actual API transport is stubbed** with the string `"QuickBooks transport not implemented in Next.js."`; there is no verified live or sandbox sync. |
| Excel import | Parsing/template/report infrastructure exists, but `POST /api/excel/import` returns a **synthetic completed import with no target records written**. Do not present as a working bulk import. |
| Finance summary | The source comment claims reporting-currency conversion, but the route does not convert values. Treat currency totals as unconverted. |
| Multi-currency | Data model and snapshot fields exist; the exchange rate is a hard-coded **placeholder of 1** in order creation. **No live FX provider.** |
| File storage | File bytes are stored in MongoDB, not S3-compatible object storage as the original specification recommended. |
| Frontend polish | Several demo-visible defects remain: incorrect Overdue KPI value, debug theme text, a literal template string in a price-list label, native `alert`/`confirm`/`prompt` dialogs, static roles/settings screens, no toast/i18n layer and a “coming soon” notifications bell. |
| Quality gates | Tests 224/224 PASS · typecheck PASS · build PASS · lint **FAILS** (1 parse error + warnings). |

**Overall assessment:** a strong, demo-ready administrative platform for the core client→order→certificate workflow, but **not production-ready and not complete in every advertised area**. The most important corrections before any external claim of completeness are the QuickBooks transport stub, synthetic Excel import, commission calculation filter, finance-currency conversion mismatch, broken RBAC sync script, real ADMIN permission matrix, frontend demo defects and failing lint gate.

---

## 2. Project Overview and Business Objectives

### 2.1 Business problem

The original developer specification (`Skills_Connect_Admin_Software_Developer_Specification.docx`, derived from the "RTO & Onboarding Master Hub" workbook) describes a business currently running on several Excel trackers plus manual QuickBooks invoice management:

- **RTO Directory** — provider names, codes, contacts, compliance notes.
- **RTO Price Matrix** — qualification pricing across RTO/partner/supplier columns.
- **Candidate Financial Tracker** — client, fee, received, outstanding, RTO fee, margin, instalments.
- **Client Onboarding & Tracker** — sales agent, RPL agent, RTO agent, evidence, submission and file status.
- **Licensing & Skills Assessment** — industry, qualification, licensing and assessing bodies.

The specification explicitly warns against recreating wide Excel tables column-for-column; the software uses normalised records instead (one client, many orders; one order, many payments and documents; one qualification, many supplier/RTO price options).

### 2.2 Objectives

1. Single source of truth for every client and certificate order.
2. Track the exact qualification(s) a client wants.
3. Keep sales, certificate-source and issuing-RTO relationships separate and auditable.
4. Snapshot selling price and supplier cost at order time so later price changes never corrupt history.
5. Track documents/evidence, RTO submission and assessment as **separate** statuses (the old single "File Status" was a known weakness).
6. Support deposits and unlimited instalments, with invoices, payments and outstanding balances.
7. Generate/manage invoices and synchronise with QuickBooks asynchronously and auditably.
8. Provide role-specific dashboards, reports and exports.
9. Maintain an audit trail for every material status, financial, document and RTO change.

### 2.3 Role model in the source

Four canonical roles exist: `SUPER_ADMIN`, `ADMIN`, `BDC`, `B2B_AGENT` (`src/lib/types.ts:7`, `src/lib/permissions.ts:114`). The specification's broader role vocabulary (Finance, Operations, Document Reviewer, Read Only, RTO/Sourcing Manager) is **not** implemented as separate roles; those capabilities are divided among the four roles and the five dashboard views.

---

## 3. Technology Stack

| Layer | Technology | Evidence |
|---|---|---|
| Framework | Next.js 16.4.5, App Router | `package.json`, `next.config.ts`, build output |
| UI | React 19.2.8, Tailwind CSS v4, shadcn/new-york style primitives, Lucide icons | `package.json`, `components.json`, `src/components/ui/*` |
| Language | TypeScript ~6.0.2, strict config | `package.json`, `tsconfig.json` |
| Database | MongoDB native driver 6.8.0 (no ODM) | `src/lib/db.ts`, `src/lib/mongodb.ts` |
| Password hashing | argon2 0.45.1 (argon2id) | `src/lib/api-auth.ts` |
| Auth | Hand-rolled HS256 JWT with Node `crypto`; opaque rotating refresh tokens in httpOnly cookies | `src/lib/api-auth.ts`, `src/lib/api-auth.ts` cookie helpers |
| Excel | exceljs 4.4.0 — template generation, import parsing, report export | `src/app/api/excel/*`, `src/app/api/reports/[type]/export/route.ts` |
| PDF | pdfkit 0.20.2 — report export with minimal text fallback | `src/app/api/reports/[type]/export/route.ts:166-235` |
| Testing | Vitest 5.1.0 + mongodb-memory-server 11.3.0 (in-memory replica set) | `vitest.config.ts`, `tests/setup.ts` |
| Linting | oxlint 1.81.0 | `.oxlintrc.json`, `package.json` |
| Deployment | Vercel config, Render blueprint, Docker Compose (local Redis only) | `vercel.json`, `render.yaml`, `docker-compose.yml` |
| Runtime observed | Node.js v24.21.0 | local verification |

**Note on stale deployment/status documentation:** `README.md:8-11` still describes a "Day 1–5 front-end shell" with an in-memory preview store and a future Express backend. That statement is obsolete: the application now uses real MongoDB-backed API routes, real authentication and the full module set described in this report. Several other documents are historical snapshots that contradict current source: `docs/architecture/architecture.md`, `docs/development/workflow.md`, `docs/setup/DEPLOYMENT.md`, `docs/setup/HANDOVER.md`, `docs/FINAL_PRODUCTION_READINESS_AUDIT.md`, the phase-6 checklists/reports, and older phase reports citing 82/96/194/205 tests, "Lint: Clean", "READY", 92 pages or an Express `server/` directory. `render.yaml` still references `server:build` and `node server/dist/worker.js`; neither the `server/` directory nor those npm scripts exist in the current repository. `docs/rbac-authorization-audit.md` also incorrectly claims ADMIN received the same additions as SUPER_ADMIN and that lint passes. These documents should be archived as historical or corrected before being shown to management; this report uses current source and freshly executed checks as the authority.

---

## 4. System Architecture

### 4.1 Application layout

- `src/app/page.tsx` — redirects `/` to `/dashboard`.
- `src/app/login/` — public sign-in.
- `src/app/(app)/` — authenticated area; its layout wraps every page in `RequireAuth` + `AppShell` (`src/app/(app)/layout.tsx:10-15`). Route groups do not appear in URLs.
- `src/app/api/` — 102 Route Handler files (`route.ts`), all server-side.
- `src/views/` — 38 screen components containing the actual tables, forms and dialogs.
- `src/lib/` — types, permission matrix, auth context, API client, validation, stores, audit, QuickBooks facade, MongoDB helpers.
- `src/components/` — layout shell (sidebar/header/nav), UI primitives, dashboards, data table, dialogs, status badges, saved views.
- `src/middleware.ts` — lightweight route middleware that checks only for the presence of the refresh cookie; it does **not** verify the JWT or permission set. Authorization is enforced in `src/middleware/auth.ts` on API routes and in `RequirePermission` on pages.
- `src/middleware/auth.ts` — API authentication and `requirePermission` wrapper (note: Next.js 16 warns that the `middleware` file convention is deprecated in favour of `proxy`; the application builds and runs regardless).

Pages wrap themselves in `RequirePermission` with a specific permission key, e.g. `/settings` → `settings.manage`, `/reports` → `reports.view`, `/workflow` → `orders.view`, `/integrations/quickbooks` → `qb.manage`. This is a UX gate only; the backend guard is the security boundary. Several nav/page permission keys are not granted to the roles that can see the links (see §9 and §12).

### 4.2 Overall system architecture

```mermaid
flowchart TB
    Browser[Browser / Staff user] --> Shell[Next.js App Router shell<br/>src/app/(app) + AppShell sidebar]
    Browser --> Login[Login page]
    Login --> AuthAPI[/api/auth/login, refresh, me, logout/]
    Shell --> Views[38 view components<br/>tables, forms, dialogs, dashboards]
    Views --> ApiClient[src/lib/api.ts fetch wrapper]
    ApiClient --> Routes[102 API Route Handlers<br/>src/app/api/**]
    Routes --> Guard[withAuth + requirePermission<br/>src/middleware/auth.ts]
    Guard --> Scoping[checkOrderAccess / getAccessibleClientIds<br/>maskFinancialFields / filterOrdersByRole]
    Scoping --> DB[(MongoDB Atlas<br/>native driver, cached client)]
    Routes --> Audit[audit_logs + document_access_logs]
    Routes --> QB[QuickBooks facade<br/>OAuth + encrypted tokens + sync records<br/>transport stubbed]
    QB --> Intuit[(Intuit OAuth / API<br/>not called by current transport)]
    Routes --> Files[Document & certificate bytes<br/>stored in MongoDB]
    Routes --> Reports[exceljs / pdfkit<br/>exports]
```

### 4.3 Data access pattern

`src/lib/db.ts` caches a single `MongoClient` and exposes `collection(name)` (dynamic name), `getClient()` for transactions, `ObjectId`, `toObjectId()` and `safeObjectId()` (returns `null` instead of throwing on malformed IDs). `src/lib/mongodb.ts` provides a separate `connectDb()` used by health checks. There is **no ODM**; collection names are string literals spread across routes. This is simple and fast but means schema is enforced in TypeScript types plus route validation rather than in the database.

### 4.4 Validation and error handling

- `src/lib/master-validation.ts` — required fields, code normalisation (uppercase), duplicate checks, date validation.
- `src/lib/client-validation.ts` — client field validation and duplicate detection.
- `src/lib/pricing-validation.ts` — price category/list validation.
- Route-level validation uses `safeObjectId` → `400 INVALID_ID`, duplicate detection → `409 CONFLICT`, authorisation failures → `401/403`, missing records → `404`.
- Financial mutations (payments, payouts) use MongoDB transactions via `getClient()`.
- Audit writes are intentionally fail-open: failures are logged to stderr but never break the primary operation (`src/lib/audit.ts:68-71`).

---

## 5. Phase 0–3 Development Summary

The Git history shows two overlapping phase numbering schemes. The documented "Phase 0–3" work is the current business-phased sequence (security → master data → pricing/commission → partner/certificate). Older commits labelled "phase 3–6" (finance, Excel migration, production readiness) are historical predecessors folded into the current application; they are covered in §5.5.

### 5.1 Phase 0 — Foundation, Security & Architecture

**Objective:** fix critical correctness defects and establish security/audit foundations.

Verified implemented work (from `docs/phase-0-implementation-report.md` and source):

- **Supplier cost snapshot fixed** — `POST /api/orders` now resolves `supplierCostSnapshot` server-side from the active supplier route (qualification + source agent + RTO + effective date window) and rejects order creation when no active route exists. Previously hard-coded to `0`.
- **Audit logging introduced** — `src/lib/audit.ts` with `writeAudit()` and `writeDocumentAccessLog()`, sensitive-key redaction (`password`, `token`, `secret`, `jwt`, …) and append-only writes to `audit_logs` / `document_access_logs`.
- **Payment integrity** — allocation validated against invoice outstanding balance inside a MongoDB transaction; over-allocation rejected; idempotency key prevents duplicate payments; invoice status updated to Paid/Part Paid.
- **Workflow task PATCH fixed** — previously computed changes without persisting them; now updates only supplied fields, validates them, records history and writes audit.
- **Payment-plan instalments** — validates plan existence, positive amounts, due dates and prevents scheduling beyond plan total.
- **Safe ID parsing** — `safeObjectId()` replaces unhandled 500s with `400 INVALID_ID`.
- **Consistent error handling** — try/catch on order creation and other mutations.
- **Invoices, void and refund** — validation, safe IDs and audit records.
- **Test foundation** — Vitest, isolated in-memory MongoDB replica set, test helpers, 16 original Phase 0 tests.
- Security hardening work in the same era (commits `982c682`, `e3b3f9a`, `1139f93`, `5912141`) added financial visibility enforcement, order authorisation and a patched Next.js release.

**Status:** Complete. Current `tests/phase-0.test.ts` contains 30 test cases (the suite grew beyond the original 16).

### 5.2 Phase 1 — Core Business Operations & Master Data

**Objective:** establish the master-data backbone and the main operational modules.

Verified implemented areas:

- **Qualifications** — CRUD, search, status filter (`current`/`superseded`), case-insensitive duplicate code prevention (409), licensing reference display.
- **RTOs / Colleges** — CRUD, RTO-code dedupe, status (`active`/`at-risk`/`suspended`/`inactive`), contacts, website, compliance notes.
- **Qualification ↔ RTO mapping** — new `qualification-rto-mappings` collection, many-to-many with effective dates and status, unique compound index, filterable UI.
- **Agents** — CRUD with single responsibility (`sales_closing`, `certificate_source`, `rto_contact`), name+contact dedupe, activation toggles.
- **Supplier routes** — qualification + source agent + RTO + cost + effective window, overlapping active-route prevention (409), expiry instead of deletion so price history survives.
- **Client management** — create/search/list/detail, duplicate detection endpoint, validation layer, timeline.
- **Orders & enrolment workflows** — order creation with three separate relationship fields, status transitions, checklist, dimensions, documents, timeline, certificate link, payment plan. Commits `2eaad54` (enrolment foundation), `52e673f` (client API), `a8c5646` (enrolment + contracts) extended this area.
- **Operations & RTO processing** — `rto-processing` collection and APIs, task queue, stage tracking.
- **Documents & certificate infrastructure** — upload, metadata, review, secure download, access log.
- **Finance, invoices, payments** — invoice creation/void, payment recording, refund, reverse-allocation, payment plans and instalments, finance summary.
- **QuickBooks infrastructure** — facade, OAuth routes, sync records, webhook, reconciliation (see §10).
- **Excel import, templates, reporting** — template CRUD, upload/parse, import-job/row tracking and Excel/PDF report exports exist. **Important:** `src/app/api/excel/import/route.ts:44-51` returns a synthetic `completed` result and writes no target records; treat execution as stubbed.
- **Dashboards and reports** — five dashboards and ~20 report endpoints.
- **Database integrity** — `scripts/migrate-master-data.mjs` creates unique indexes without modifying records.

**Note:** the Phase 1 implementation report explicitly states audit coverage for master-data mutations "can be added in a later phase". Spot checks of current master routes show they are permission-guarded, but central `writeAudit` coverage for every master mutation is not uniformly evidenced. Treat this as a partial area.

**Status:** Substantially complete for the listed CRUD/workflow features; Excel import execution is stubbed and audit logging on master-data writes is a known gap. `tests/phase-1.test.ts` has 19 cases; additional M1 test files cover contracts, enrolment and Excel/report exports.

### 5.3 Phase 2 — Pricing & Monthly Commission

**Objective:** price categories and price lists, additional fees, immutable order price snapshots, multi-currency fields, agent commission rules, monthly calculation, approval and payout.

Verified implemented work (`docs/PHASE-2-FINAL-REPORT.md`, source cross-checks):

- **Price categories** — `price_categories` collection, CRUD, code normalisation, dedupe (409), active/inactive.
- **Price lists** — `price_lists`, per qualification + category, amount, currency, effective dates, overlapping active-period prevention (409).
- **Additional fees** — `additional_fees`, applicability (qualification or price category), optional/mandatory flag, snapshotted onto orders.
- **Order price snapshot** — `POST /api/orders` resolves the selling price from an active price list (by explicit `priceListId` or by qualification + category + date window), snapshots price category/list, supplier route, currency, additional fees, exchange rate and converted amount. Client-submitted `sellingPrice` is only a fallback. Historical values are not overwritten.
- **Multi-currency** — `Currency` widened from an `"AUD"` literal to a union; snapshot fields exist. **Important limitation:** `src/app/api/orders/route.ts:275-281` sets `exchangeRate = 1` for non-AUD with the comment "placeholder 1 unless a real FX source is configured". Payments accept a client-supplied `exchangeRate` and source label with positivity validation. **There is no live exchange-rate provider.**
- **Commission rules** — `agent_commission_rules`, tiered rules, agent-or-responsibility exclusivity, draft/approved/rejected workflow.
- **Monthly commission calculation** — `commission_records`, one record per agent + period (duplicate prevention), tier-based calculation, status `calculated` (no auto-approval, no auto-pay). **Defect:** `src/app/api/commission-records/route.ts:231-243` selects eligible orders by `createdAt` and status only; it does not filter by the target agent or responsibility (`salesAgentId` / `sourceAgentId`). Every eligible order can therefore be counted for every rule, making calculated amounts unreliable.
- **Approval / rejection / payout** — dedicated approve/reject routes and `commission_payouts` with MongoDB transaction safety, duplicate-payout prevention and audit logging.
- **Permissions** — `commissions.manage` / `commissions.view` added; six management pages wired into navigation. These keys are granted to SUPER_ADMIN but **not** to the real ADMIN matrix.
- **Preservation** — no `students`/`enrollments`; `clients`/`orders` untouched; 21 `OrderStatus` values and `ALLOWED_TRANSITIONS` preserved.

**Pending items:** fix the agent/responsibility filter in monthly calculation; external FX provider; management decision on commission rule approval policy and payout authorisation; any QuickBooks posting of commission (not evidenced, and the current QuickBooks transport is stubbed). `tests/phase-2.test.ts` has 17 cases.

**Status:** Pricing/snapshot/payout mechanics implemented; **monthly calculation is partial/defective** and external FX plus policy decisions remain outstanding.

### 5.4 Phase 3 — RPL Partner, RTO Accreditation & Certificate Delivery

**Objective:** partner management, partner assignment on orders, accreditation tracking, certificate files and delivery tracking.

Verified implemented work (`docs/PHASE-3-FINAL-REPORT.md`, source cross-checks):

- **RPL Partner management** — `rpl_partners` collection; CRUD APIs; uppercased partner codes; duplicate-code 409; search/filter/pagination; active/inactive; soft delete to preserve historical references; audit logging.
- **Partner assignment to orders** — optional `rplPartnerId` accepted by `POST /api/orders`, validated for existence and active status; orders without a partner remain valid; assignment changes visible through audit logs. One partner per order (cardinality decision recorded as N/A in the phase report).
- **RTO accreditation** — `Rto` type extended with `accreditationNumber`, `accreditationBody`, `accreditationExpiry`, `lastAuditDate`, `accreditationStatus`, `supportingDocumentIds`, `accreditationNotes`; optional fields preserve existing RTO data; status badges in list/detail/create/edit UI. **Expiry tracking is date/status display, not an automated alert or scheduled job.**
- **Certificate upload/download** — `POST /api/certificates/[id]/upload` with MIME/size validation; metadata and bytes stored on the certificate record; `GET /api/certificates/[id]/download` authorises via order access; audit + document access logs; upload sets order/certificate status to "Certificate File Received"; versions tracked via superseded flag.
- **Certificate delivery tracking** — `certificate_deliveries` collection with `certificateReference`, `orderId`, `deliveryStatus`, `deliveryDate`, `recipient`, `deliveryMethod`, `trackingNumber`, `confirmationDetails`, `deliveryNotes`, audit fields; validated workflow `pending → dispatched → delivered → failed` with `400 INVALID_TRANSITION` for invalid moves; tracking page and nav entry.
- **Permissions** — `rplPartners.manage` / `rplPartners.view` added; server-side page guards and nav integration.
- **No courier integration** — manual tracking only, explicitly documented as N/A.

**Status:** Complete as scoped. `tests/phase-3.test.ts` has 19 cases. No automated expiry notifications and no courier API are in scope.

### 5.5 Historical phases 4–6 (folded into the current application)

Older commits and reports document work that is now part of the baseline:

- **Phase 4 (finance and QuickBooks)** — `86cfd51`, `docs/phase-4-finance-audit.md`, `docs/phase-4-implementation-report.md`.
- **Phase 5 (Excel migration and reporting)** — `80bf401`, plus hardened Excel exports and ageing export repairs (`dbd7062`, `04c518d`). Current import execution is synthetic (`src/app/api/excel/import/route.ts:44-51`); template, parse and export infrastructure is real.
- **Phase 6 (production readiness)** — `44ae5b7`, `docs/FINAL_PRODUCTION_READINESS_AUDIT.md` and phase-6 security, database-safety, environment, FX-provider and QuickBooks-verification audits. Several of these documents explicitly classify QuickBooks and FX work as **pending verification/configuration**; current source goes further for QuickBooks — the API transport itself is stubbed at `src/lib/quickbooks.ts:492`. The "READY / lint PASS" verdict in `docs/FINAL_PRODUCTION_READINESS_AUDIT.md` is stale and contradicted by current checks.

These reports contain test counts from their own point in time (for example 194, 205). They are **stale** relative to the current verified total of 224.

---

## 6. Complete Module-wise Feature Inventory

Status legend: **Complete** = implemented, guarded and test-evidenced; **Partial** = implemented with a documented gap; **Infrastructure / stubbed** = scaffolding exists but the core operation is not implemented; **Not implemented** = no source evidence found.

| Module | What it does / why needed | Implemented functionality | Main frontend pages | Backend APIs | Key rules & validation | Status & evidence |
|---|---|---|---|---|---|---|
| **Dashboard** | One-page business overview for every role | Five switchable views: Management, Finance, Operations, Agent, RTO & Sourcing; default view by role; `?view=` bookmarking | `/dashboard` (`src/views/dashboard.tsx` + 5 dashboard components) | Aggregates via `/api/reports/*` and `/api/finance/summary` | Role determines default; all views reachable via tab switcher | **Partial** — switcher works, but Overdue KPI is mislabelled and a debug theme string is rendered (§12.1) |
| **Clients** | One record per client, deduplicated, with profile/timeline | Create, search, list, profile detail, duplicate detection, validation, timeline | `/clients`, `/clients/[id]` | `/api/clients`, `/api/clients/[id]`, `/api/clients/duplicates` | Required fields, duplicate detection, role-based client scoping derived from order ownership | **Complete** (`clients` collection preserved) |
| **Orders** | Central certificate/enrolment transaction; one client can have many | Create with qualification, sales agent, source agent, RTO, RPL partner, price/fees; filters and queue presets; status changes; checklist; dimensions; timeline; certificate link | `/orders`, `/orders/[id]` | `/api/orders`, `/api/orders/[id]` + `/status`, `/checklist`, `/documents`, `/dimensions`, `/timeline`, `/certificate`, `/payment-plan` | Three separate relationship fields; server-side cost/price snapshots; 21 statuses with allowed transitions; ownership checks; financial masking | **Complete** (`orders` collection preserved) |
| **Qualifications** | Catalogue of qualifications and licensing references | CRUD, search, status, duplicate code prevention | `/qualifications` | `/api/masters/qualifications`, `/api/masters/[type]/[id]` | `qualifications.manage`; uppercase code; 409 dedupe | **Complete** |
| **RTOs & Colleges** | Provider directory plus accreditation | CRUD, dedupe, status, contacts, accreditation fields and badges | `/rtos` | `/api/masters/rtos` etc. | `qualifications.manage` (note: `rto.manage` also exists); RTO code dedupe | **Complete**, expiry alerting **Not implemented** |
| **Qualification ↔ RTO mapping** | Approved provider options per qualification | Many-to-many mapping, effective dates, status, filters | `/qualification-rto-mappings` | `/api/masters/qualification-rto-mappings[/id]` | Existence checks, unique compound index | **Complete** |
| **Agents** | Sales, certificate-source and RTO contacts | CRUD, type filter, activation, commission rule field | `/agents` | `/api/masters/agents` etc. | `agents.manage`; name+contact dedupe | **Complete** |
| **Supplier routes** | Qualification → source agent → RTO wholesale cost history | Create, list, expire; overlapping active-window prevention | No dedicated nav page; `/pricing` includes route functionality | `/api/masters/supplier-routes[/id]`, `/expire` | `pricing.manage`; cost ≥ 0; effective window; history preserved | **Partial** — API complete, no first-class sidebar page |
| **Price categories & price lists** | Managed selling prices with categories, currencies and validity windows | Full CRUD, dedupe, overlap prevention | `/price-categories`, `/price-lists` | `/api/masters/price-categories[/id]`, `/api/masters/price-lists[/id]` | `pricing.manage`; 409 dedupe/overlap; effective dates | **Complete** |
| **Additional fees** | Optional/mandatory fees attached to qualifications or categories | CRUD, applicability, snapshot on order | `/additional-fees` | `/api/masters/additional-fees[/id]` | `pricing.manage`; applicability validation | **Complete** (some unused local state flagged by linter) |
| **Commission rules / records / payouts** | Monthly agent commission lifecycle | Tiered rules with approval workflow; monthly calculation with duplicate prevention; approve/reject; transaction-safe payouts | `/commission-rules`, `/commission-records`, `/commission-payouts` | `/api/masters/commission-rules[/id]`, `/api/commission-records[/id]`, `/approve`, `/reject`, `/api/commission-payouts[/id]` | `commissions.manage/view` (SUPER_ADMIN only in real matrix); one record per agent+period; no auto-approve; transaction-safe payout | **Partial** — calculation does not filter orders by target agent/responsibility (`src/app/api/commission-records/route.ts:231-243`), so amounts are unreliable |
| **RPL partners** | Partner directory and order assignment | CRUD, code dedupe, search, soft delete, order assignment validation | `/rpl-partners` | `/api/rpl-partners[/id]` | `rplPartners.manage/view`; inactive partners cannot be assigned | **Complete** |
| **RTO processing** | Submission and assessment operations | Processing records, status updates, order linkage | `/rto-processing` | `/api/rto-processing[/id]` | `rto.manage`; safe IDs; order-scoped checks | **Complete** |
| **Documents** | Evidence workspace per order | Upload, metadata, review approve/reject, secure download, access log | `/documents` | `/api/documents/upload`, `/api/documents/[id]` + `/download`, `/review`, `/access-log` | `documents.view/review`; order access; MIME/size validation; access logging | **Complete** (bytes in MongoDB, not object storage) |
| **Certificates & delivery** | Issued certificate files and delivery tracking | Upload/download, version/supersede, delivery record workflow | `/certificate-deliveries` (plus certificate actions on order detail) | `/api/certificates/[id]/upload`, `/download`, `/api/certificate-deliveries[/id]` | `rplPartners.*`; order-scoped authorisation; MIME/size limits; validated delivery transitions | **Complete**; courier integration **Not implemented** |
| **Workflow & tasks** | Operational queues and task assignment | Task list/create/update, stage, assignee, due date, priority, history | `/workflow` | `/api/workflow/tasks` | `orders.view`; partial-update semantics; audit | **Complete** |
| **Finance** | Invoices, payment plans, payments and collections | Invoice create/void; unlimited instalments; payment recording/allocation/refund/reverse-allocation; finance summary | `/finance` | `/api/invoices[/id][/void]`, `/api/payment-plans`, `/api/payment-plans/[id]/instalments`, `/api/payments[/id][/refund][/reverse-allocation]`, `/api/finance/summary` | `finance.view/manage`; transaction-safe allocation; no over-allocation; idempotency; financial visibility masking | **Partial** — transaction mechanics are solid, but `/api/finance/summary` claims reporting-currency conversion without performing it (`src/app/api/finance/summary/route.ts:4-7`, `98`) and the Overdue KPI shows outstanding balance (`src/views/finance.tsx:276`) |
| **Reconciliation** | Match QuickBooks/payment discrepancies | List and resolve records | `/reconciliation` | `/api/reconciliation[/id][/resolve]` | `finance.reconcile` (SUPER_ADMIN only in current matrix); audit | **Complete** |
| **Reports & exports** | Management reporting and Excel/PDF output | ~20 report endpoints; Excel export; PDF export with fallback; ageing repairs | `/reports` | `/api/reports/*`, `/api/reports/[type]/export` | `reports.view`; financial reports visibility-scoped | **Partial** — export infrastructure works, but the agent-commission report double-counts eligible deals (`src/app/api/reports/agent-commission/route.ts:67-91`) |
| **Excel import & templates** | Bulk data onboarding | Template CRUD, upload parse (exceljs, read-only, max 10 MB), import-job/row tracking APIs | `/excel/templates`, `/excel/upload`, `/excel/imports` | `/api/excel/templates[/id]`, `/api/excel/upload`, `/api/excel/import`, `/api/excel/imports[/id]` | Admin permissions; no formula evaluation/macros | **Partial** — `/api/excel/import` is synthetic success with no writes (`src/app/api/excel/import/route.ts:44-51`); template/parse/export infrastructure is real |
| **Audit** | Traceability of changes and document access | Searchable audit log and filters; document access log API | `/audit` | `/api/audit`, `/api/audit/filters`, `/api/documents/[id]/access-log` | `audit.view`; secret redaction; append-only | **Complete** |
| **Users & roles** | Staff administration | User CRUD, unlock, reset password, directory; role edit API with SUPER_ADMIN strip protection | `/users`, `/roles` | `/api/users[/id][/unlock][/reset-password]`, `/api/users/directory`, `/api/roles[/id]` | `users.manage`, `roles.manage`; `CANNOT_STRIP_SUPER_ADMIN` guard | **Partial** — user admin works; `/roles` UI is static/read-only (`src/views/roles.tsx:7,18-23`) and the role API whitelist is stale (`src/app/api/roles/[id]/route.ts:10-29`) |
| **Settings** | Application preferences | Static "Preview shell" with a readiness checklist | `/settings` | (local/preference oriented) | `settings.manage` | **Partial** — no persisted settings API; checklist contains stale "MongoDB blocked" text (`src/views/settings.tsx:5,39`) |
| **QuickBooks** | Two-way accounting sync | OAuth connect/callback, state validation, token encryption, webhook HMAC/dedup, status/disconnect, sync records and reconciliation collections | `/integrations/quickbooks` | `/api/integrations/quickbooks/*` | `qb.manage` / `qb.retry`; encrypted tokens when `QB_ENCRYPTION_KEY` is set; idempotency keys | **Infrastructure / stubbed** — actual transport always returns `"QuickBooks transport not implemented in Next.js."` (`src/lib/quickbooks.ts:492`); without an encryption key, raw tokens are stored (`src/lib/quickbooks.ts:165-168`, `251-254`) |
| **Saved views / communications** | Reusable operational queues and communication log | Saved-view CRUD; communications log API | Used from Orders and other screens | `/api/saved-views[/id]`, `/api/communications` | Scoped by user/current context | **Complete** |
| **Health checks** | Deployment readiness | Liveness and readiness endpoints | — | `/api/health`, `/api/health/ready` | Readiness checks MongoDB | **Complete** |
| **Background jobs / queue** | Spec recommended BullMQ + Redis for reminders and sync | **No job queue implementation found**; `src/lib/queues.ts` is only client-side data access for saved views/communications | — | — | — | **Not implemented** in the Next.js app; `render.yaml` still references a removed Express worker |
| **Automated expiry alerts / courier API / live FX** | Spec/phase wish-list | No source evidence | — | — | — | **Not implemented** |

---

## 7. End-to-End Business Workflows

### 7.1 Main business workflow

```mermaid
flowchart LR
    A[Master data setup<br/>qualifications, RTOs, mappings,<br/>agents, supplier routes] --> B[Pricing setup<br/>categories, price lists, fees,<br/>commission rules]
    B --> C[Client onboarding<br/>create + duplicate check]
    C --> D[Order creation<br/>qualification, sales agent,<br/>source agent, RTO, partner]
    D --> E[Server-side snapshot<br/>price, cost, currency, fees]
    E --> F[Documents & workflow<br/>request, upload, review, tasks]
    F --> G[RTO processing<br/>submission, assessment]
    G --> H[Certificate<br/>upload, download, delivery]
    D --> I[Invoice + payment plan]
    I --> J[Payments & allocation]
    H --> K[Reports & exports]
    J --> K
    J --> L[Monthly commission<br/>calculate, approve, pay]
    K --> M[Audit trail + dashboards]
    L --> M
```

### 7.2 Order-to-certificate workflow

1. **Setup (one-off):** create the qualification, the RTO, the qualification↔RTO mapping, the sales and certificate-source agents, and an active supplier route with a wholesale cost and effective window.
2. **Client:** create a client record once; duplicate detection prevents a second record for the same person.
3. **Order:** create an order against that client. The server resolves the active supplier route and the applicable price list, snapshots supplier cost, selling price, currency, fees and exchange-rate placeholder, and records the three separate relationship fields (plus optional RPL partner). No active route → order creation fails.
4. **Documents:** a requirement checklist is derived from the qualification; staff/requestors upload files; each file is reviewed (approve/reject) and every access is logged.
5. **Workflow:** status moves through the 21-value state machine with allowed transitions; tasks are created/assigned; separate RTO submission and assessment states are tracked.
6. **RTO processing:** processing records track submission/acknowledgement/assessment and turnaround.
7. **Certificate:** on issue, a certificate file is uploaded to its record, the order status advances, and authorized users download via an order-scoped route.
8. **Delivery:** a delivery record captures recipient, method, tracking number and confirmation, moving through `pending → dispatched → delivered → failed`.
9. **Visibility:** the order timeline aggregates invoices, payments, documents, certificates and status changes; reports and dashboards consume the same records.

### 7.3 Commission and finance workflow

1. Configure tiered commission rules with approval status.
2. At month end, run monthly calculation (`POST /api/commission-records`): one record per agent and period, tier amounts computed, status `calculated`, duplicate run prevented. **Caveat:** the current query does not restrict eligible orders by agent/responsibility (`src/app/api/commission-records/route.ts:231-243`), so the generated amounts should not be used for real payment until corrected.
3. Authorised user approves or rejects the record; approval is audited.
4. Payout creation uses a MongoDB transaction and prevents duplicate payouts.
5. Separately, invoices are created against orders, payment plans hold unlimited instalments, and payments are allocated to invoices with over-allocation rejection, idempotency and refund/reversal workflows.
6. Finance summary, ageing, collections, revenue, margin, supplier-cost, agent-commission and monthly-summary reports read these records; Excel/PDF exports are available.
7. QuickBooks sync, if configured, is intended to post customers/invoices/payments and write sync records; **the current transport is a stub, so no posting occurs even with credentials** (see §10).

### 7.4 Implemented vs. decision-dependent

- **Working without external input, with caveats:** master data, client/order/document/workflow/RTO/certificate flows, finance transaction mechanics, reports/exports and SUPER_ADMIN RBAC. Commission calculation, finance-summary currency conversion and Excel import execution have defects described in this report.
- **Requires implementation before configuration helps:** QuickBooks API transport and Excel import writes.
- **Requires configuration or credentials:** QuickBooks OAuth/encryption settings once the transport exists, seeded initial admin, any external API base URL.
- **Requires management decision:** commission-rule approval policy, payout authorisation limits, partner cardinality (one partner per order is currently assumed), whether to adopt an FX provider and which one, whether to invest in object storage and scheduled expiry alerts.
- **Not implemented / stubbed:** background job queue, automated expiry notifications, courier integration, live FX rates, QuickBooks API transport, Excel import record writes.

---

## 8. Database Structure and Relationships

### 8.1 Collections actually referenced in source

The following names were verified by searching `collection("...")` usages across `src/` (exact names preserved, including inconsistent hyphen/underscore naming):

| Domain | Collections |
|---|---|
| Identity & RBAC | `users`, `roles`, `refresh_tokens` |
| Core business | `clients`, `orders` |
| Master data | `qualifications`, `rtos`, `agents`, `supplier-routes`, `qualification-rto-mappings` |
| Pricing & commission | `price_categories`, `price_lists`, `additional_fees`, `agent_commission_rules`, `commission_records`, `commission_payouts` |
| Documents & certificates | `documents`, `document_requirements`, `document_access_logs`, `certificates`, `certificate_deliveries` |
| Operations | `workflow-tasks`, `rto-processing`, `saved_views`, `communications`, `enrollment_sequences` (ID counter only) |
| Finance | `invoices`, `payments`, `payment-plans`, `qb_reconciliation` |
| QuickBooks | `qb_connections`, `qb_sync_records`, `qb_webhook_events` |
| Excel | `excel_import_templates`, `excel_imports`, `excel_import_rows` |
| Audit | `audit_logs` |
| Phase 3 partners | `rpl_partners` |

No `students` or `enrollments` collection was found anywhere in source. `enrollment_sequences` is a counter used by `src/lib/enrollment-code.ts`, not an enrolment record store.

### 8.2 Explicit preservation verification

- `clients` is used by `src/app/api/clients/route.ts`, `[id]/route.ts`, `duplicates/route.ts`, `client-validation.ts`, reports and order creation — it remains authoritative.
- `orders` is the central transaction collection used by order routes, status, checklist, documents, dimensions, timeline, certificate, payments, finance, reports, access scoping and commission calculation — it remains authoritative.
- Migration scripts (`migrate-master-data.mjs`, `migrate-phase-1-m1.mjs`, `migrate-phase-5.mjs`) create indexes and seed master data; none rename or drop `clients`/`orders`, and none introduce `students`/`enrollments`.
- The RBAC fix touched permissions, frontend gating, seed/sync scripts and tests — **not** the data model.

### 8.3 Relationships

```mermaid
erDiagram
    CLIENTS ||--o{ ORDERS : "clientId"
    QUALIFICATIONS ||--o{ ORDERS : "qualificationId"
    ORDERS ||--o| RPL_PARTNERS : "rplPartnerId (optional)"
    QUALIFICATIONS ||--o{ QUALIFICATION_RTO_MAPPINGS : ""
    RTOS ||--o{ QUALIFICATION_RTO_MAPPINGS : ""
    AGENTS ||--o{ SUPPLIER_ROUTES : "sourceAgentId"
    QUALIFICATIONS ||--o{ SUPPLIER_ROUTES : ""
    RTOS ||--o{ SUPPLIER_ROUTES : ""
    ORDERS ||--o{ DOCUMENTS : "orderId"
    ORDERS ||--o{ CERTIFICATES : "orderId"
    CERTIFICATES ||--o{ CERTIFICATE_DELIVERIES : "certificateReference"
    ORDERS ||--o{ INVOICES : "orderId"
    INVOICES ||--o{ PAYMENTS : "allocated payments"
    ORDERS ||--o| PAYMENT_PLANS : "paymentPlanId"
    AGENTS ||--o{ COMMISSION_RECORDS : ""
    COMMISSION_RECORDS ||--o| COMMISSION_PAYOUTS : ""
```

**Key design points:**

- Order ownership for RBAC lives in user-id fields `bdc_id` / `b2b_agent_id`; `salesAgentId` and `sourceAgentId` point to the `agents` collection and are deliberately **not** used for authorisation (`src/middleware/auth.ts:127-136`).
- Price and cost snapshots live on the order; later price-list/supplier-route changes do not rewrite them.
- Financial records use transactions where consistency matters (payment allocation, commission payout).
- File bytes for documents and certificates are stored inline in MongoDB documents rather than in an object store; access is via authenticated download routes with access logging. This is a deviation from the original specification's S3 recommendation and should be noted as a scalability consideration.

---

## 9. Authentication, Roles and Permissions

### 9.1 Authentication

- Login: `POST /api/auth/login` verifies argon2id hashes against `users`.
- Access token: HS256 JWT signed with `JWT_ACCESS_SECRET`, default 15-minute TTL, carrying `userId`, `email`, `name`, `role`, `roleNames`, `permissions` and optional agency/tier fields.
- Refresh: opaque token hashed in `refresh_tokens`, rotating on use, 7-day TTL, delivered in an httpOnly cookie (`COOKIE_SECURE` toggled by environment).
- `src/middleware.ts` checks only whether the refresh cookie is present. It does not verify the JWT, role or permission, so it is a coarse route filter rather than an authorization boundary.
- Logout, logout-all and unlock/reset-password flows exist; failed-login rate limiting and account-lock configuration are provided via environment variables. The rate-limiter state is **in-memory**, so it is per-process and resets on restart; it is not suitable as a distributed production control.
- `GET /api/auth/me` and `/api/auth/permissions` expose the current session and a permission matrix (the latter is stale — see §9.4).

### 9.2 Permission architecture

- `src/lib/permissions.ts` defines `ROLE_PERMISSIONS` (role → permission keys), `ROUTE_PERMISSIONS` (URL → required key) and `DEFAULT_VIEW_FOR`.
- **Frontend:** `RequirePermission` in `src/components/require-auth.tsx` hides pages; the sidebar filters nav items using `ROUTE_PERMISSIONS`. The source comments explicitly state this is a UX courtesy, not a security control.
- **Backend:** `withAuth(permission, handler)` in `src/middleware/auth.ts` verifies the JWT and enforces `permissions.includes(permission)`; many newer routes use inline `roleNames.includes("SUPER_ADMIN") || permissions.includes(perm)` checks instead.
- **Data scoping:** `checkOrderAccess`, `getAccessibleClientIds`, `checkClientAccess`, `maskFinancialFields`, `filterOrdersByRole` (all in `src/middleware/auth.ts`, with additional financial rules in `src/lib/financial-visibility.ts`). Non-admin access fails closed; supplier costs and margins are masked for BDC/B2B_AGENT.
- Permissions are **role-derived at login** from the static `ROLE_PERMISSIONS` map and embedded in the JWT; they are not stored per user. Editing the `roles` collection changes labels/descriptions shown by `/roles`, but it does **not** change effective permissions for newly issued tokens unless `ROLE_PERMISSIONS` in source is also changed.

### 9.3 Role capabilities

| Role | Capabilities (per `ROLE_PERMISSIONS`) |
|---|---|
| `SUPER_ADMIN` | Full set: users, roles, clients, orders, RTO, agents, qualifications, pricing, documents, finance (view/manage/reconcile), QuickBooks (`qb.retry`, `qb.manage`), reports, audit, settings, commissions (view/manage), RPL partners. Server-side `requirePermission` bypass and frontend `RequirePermission` bypass both apply. |
| `ADMIN` | Broad administration: users, roles, clients, orders, qualifications, pricing, documents, finance view/manage, reports, audit, settings, RPL partners. **Gap:** current source does not grant `rto.manage`, `agents.manage`, `commissions.*`, `qb.*` or `finance.reconcile` (see §9.4). |
| `BDC` | Clients view/manage, orders view/manage, documents view, reports view; own orders only (`bdc_id`); supplier cost and margin masked. |
| `B2B_AGENT` | Same permission set as BDC; own orders only (`b2b_agent_id`); financial fields masked. |

### 9.4 SUPER_ADMIN authorization fix — verified against commit `6c83d88`

**Why SUPER_ADMIN was getting authorization errors** (from `docs/rbac-authorization-audit.md`, cross-checked in source):

1. **Frontend gate had no role bypass.** `RequirePermission` checked only `hasPermission(permissions, perm)`, so a SUPER_ADMIN whose token lacked a specific key saw "Not authorised" before any API call.
2. **SUPER_ADMIN permission list was incomplete.** Seven keys were missing: `rto.manage`, `agents.manage`, `commissions.manage`, `commissions.view`, `qb.retry`, `qb.manage`, `finance.reconcile`.
3. **Seed script wrote a non-canonical role name** `roleNames: ["Super Admin"]`, which does not match the server-side `roleNames.includes("SUPER_ADMIN")` bypass, and has no `ROLE_PERMISSIONS` entry.

**What changed in the commit:**

- `src/components/require-auth.tsx` — added the SUPER_ADMIN short-circuit (verified at lines 58-63).
- `src/lib/permissions.ts` — added the seven missing permissions to `SUPER_ADMIN` (verified at lines 12-37).
- `scripts/seed-admin.mjs` — canonical `["SUPER_ADMIN"]` role name.
- `scripts/sync-rbac-permissions.mjs` — new idempotent script to normalise existing `roleNames` and backfill `SUPER_ADMIN` where `role === "SUPER_ADMIN"`; it claims to touch only `roleNames` and `updatedAt`.
- `tests/rbac-authorization.test.ts` (14 static `it()` declarations, expanding to **19 runtime cases** because one `it()` is inside a 6-case loop) + helper updates.

**Session requirement:** permissions are baked into the access token at login. Existing SUPER_ADMIN sessions need to log out and back in (or wait up to 15 minutes for refresh) to receive the new permission list. The sync script cannot alter already-issued tokens.

**Verification and caveats (important):**

- The frontend bypass, backend bypass and expanded permission list are all present in current source.
- **The sync script is currently unusable:** it is a `.mjs` file containing TypeScript type annotations (e.g. `const ROLE_NAME_NORMALIZATION: Record<string, string>` at line 54, `const updates: Record<string, unknown>` at line 89). `node --check scripts/sync-rbac-permissions.mjs` fails with `SyntaxError: Missing initializer in const declaration` under Node v24.21.0, and oxlint reports the same as a parse error. It must be converted to valid JavaScript (or renamed/compiled as TypeScript) before anyone attempts the existing-user repair. **Do not run it as-is.**
- `docs/rbac-authorization-audit.md §4.2` claims ADMIN received the same additions. Current `src/lib/permissions.ts:38-56` contradicts this: ADMIN still lacks `rto.manage`, `agents.manage`, commission, QuickBooks and reconciliation permissions. Because the API layer only bypasses `requirePermission` for SUPER_ADMIN (not ADMIN), an ADMIN account will receive 403 on those APIs and is blocked from `/integrations/quickbooks` by its `qb.manage` page guard. This is a **real remaining authorization gap**, not just a documentation error.
- **Test helpers mask the ADMIN gap.** `tests/helpers.ts:34-45` gives the synthetic `makeAdminToken()` the same 24 permissions as `makeSuperAdminToken()` (`tests/helpers.ts:21-32`), rather than deriving them from `ROLE_PERMISSIONS`. The "ADMIN retains access" test at `tests/rbac-authorization.test.ts:148` would therefore pass even though a real ADMIN login token would likely get 403 on `/api/masters/rtos` (route check at `src/app/api/masters/[type]/route.ts:70`).
- **Test intent/detail quirks:** `tests/rbac-authorization.test.ts:133` is titled as though stale casing "still bypasses" but asserts `403` at line 145, i.e. it tests the failure mode. The reconciliation case at line 95 targets `/api/finance/summary`, which is guarded by `finance.view` at `src/app/api/finance/summary/route.ts:21`; it does not actually exercise `finance.reconcile`. The sync-script tests at lines 245–309 duplicate the normalization logic inline rather than executing the shipped script.
- `GET /api/auth/permissions` still returns an older 15-key matrix (`src/app/api/auth/permissions/route.ts:11-27`) that omits all Phase 2/3 permissions. The SPA currently derives permissions from the JWT (`src/lib/auth.tsx:109`), so this does not break the live UI, but the endpoint is an inconsistent secondary source of truth.
- The role-management whitelist at `src/app/api/roles/[id]/route.ts:10-29` is also stale, missing `qb.manage`, `commissions.manage`, `commissions.view`, `finance.reconcile`, `rplPartners.manage` and `rplPartners.view`; line 78 still checks the legacy `"Super Admin"` string. `scripts/verify-login.mjs:72` expects 20 permissions (current SUPER_ADMIN has 24), and lines 75/90 check the legacy role name; `scripts/seed-admin.mjs:117` still logs the old `["Super Admin"]` value even though line 105 writes the canonical name. These are stale operational outputs, not additional authorization logic.
- There are **no frontend gate tests**. `RequirePermission` is not covered because `vitest.config.ts:11` uses a Node environment and no component test files exist.
- Test claim in the audit document ("lint PASS") is not reproducible today: `npm run lint` exits 1 because of the sync-script parse error (plus many non-blocking warnings).

**Security verification:** the fix did **not** weaken the protected M0 helpers (`checkOrderAccess`, `getAccessibleClientIds`, `checkClientAccess`, `maskFinancialFields`, `filterOrdersByRole`), did not change the 21 `OrderStatus` values or `ALLOWED_TRANSITIONS`, and did not add per-user permission overrides. RBAC tests cover SUPER_ADMIN access to affected modules, synthetic-ADMIN retention, BDC/B2B_AGENT denial, unauthenticated 401s and stale-role-name handling. Nav/page permission mismatches and the lack of component tests mean the UI side should be validated manually during the demo.

---

## 10. Integrations

| Integration | State | Verified detail |
|---|---|---|
| **QuickBooks two-way sync** | **OAuth/webhook infrastructure implemented; actual transport stubbed** | `src/lib/quickbooks.ts` provides OAuth URL/state binding, code exchange/refresh, AES-256-GCM encryption using `QB_ENCRYPTION_KEY`, token retrieval, status/disconnect, sync records with idempotency keys, webhook HMAC verification and dedup, and reconciliation collections. Routes exist for connect/callback/status/sync/sync-by-type/disconnect/webhook. **However**, `retrySync()` unconditionally sets `"QuickBooks transport not implemented in Next.js."` at `src/lib/quickbooks.ts:492` and records the sync as `Failed` (`:496-508`); no Intuit `/v3/company` call exists in `src`. Without `QB_ENCRYPTION_KEY`, `encryptToken()` returns `null` (`:49-57`) and plaintext tokens are stored at `:165-168` and `:251-254`, contradicting the file header claim (`:11-15`). Required names include `QB_CLIENT_ID`, `QB_CLIENT_SECRET`, `QB_REALM_ID`, `QB_WEBHOOK_SECRET`, `QB_ENCRYPTION_KEY`, `QB_REDIRECT_URI`, `QB_SANDBOX`, `QB_INCOME_ACCOUNT_ID`; the last two key names are **not listed** in `.env.example` or `render.yaml`, and the default redirect URL still points to `http://localhost:4000` (the removed Express port). **Do not present as production-ready or demo a live sync.** |
| **File storage** | **Implemented (MongoDB inline storage)** | Document and certificate bytes and metadata live in MongoDB; access via authenticated download routes and `document_access_logs`. Deviates from the spec's S3-compatible object-storage recommendation. Suitable for demo with small files. |
| **Currency exchange rates** | **Partial / placeholder** | Multi-currency fields and snapshots exist, but `src/app/api/orders/route.ts:275-281` hard-codes `exchangeRate = 1` for non-AUD "unless a real FX source is configured". No FX provider client or environment variable found. Payments accept a manually supplied rate with source label. **No live rates — do not demo conversion.** |
| **Excel import/export** | **Import execution stubbed; template/parse/export operational** | exceljs is used for read-only parsing (no formulas/macros, 10 MB limit), template CRUD and report exports; ageing export repairs are committed. However, `src/app/api/excel/import/route.ts:44-51` returns `status: "completed"` with `rowCounts.success = rows.length`, `failed: 0` and the template ObjectId as the import id, while writing nothing to `excel_imports` or `excel_import_rows`. Import history will not show these results. |
| **Commission calculation** | **Defective agent attribution** | Rules correctly match agent/responsibility at `src/app/api/commission-records/route.ts:183-210`, but the eligible-order query at `:231-243` filters only by period and status. All completed orders in the period are therefore counted for every agent. The commission FX placeholder at `:267-277` also sets `exchangeRate = 1` when currencies differ. The agent-commission report additionally double-counts deals at `src/app/api/reports/agent-commission/route.ts:67-91`. |
| **Finance summary** | **Conversion claimed but not implemented** | The header at `src/app/api/finance/summary/route.ts:4-7` promises optional reporting-currency conversion using stored rates, but the route only echoes `reportCurrency` (`:26`, `:98`) and sums raw amounts across currencies (`:81-90`). Mixed-currency totals are not comparable. |
| **PDF generation** | **Operational with fallback** | pdfkit generates report PDFs; a minimal text-PDF fallback exists if pdfkit is unavailable. |
| **Authentication** | **Core flows operational; rate limiter is process-local** | argon2id, JWT + refresh and lockout configuration work; no external identity provider. Failed-login rate limiting is in-memory (`src/lib/rate-limit.ts`), so it is not shared across processes or persistent across restarts. |
| **Background queue / Redis** | **Not implemented in Next.js app** | `docker-compose.yml` provides Redis for local dev, and `render.yaml` defines an obsolete worker using `npm run server:build` / `node server/dist/worker.js` — neither the `server/` directory nor those scripts exist in the current repository. |
| **Courier / delivery APIs** | **Not implemented** | Delivery tracking is manual with tracking numbers. |

---

## 11. Testing and Quality Assurance

### 11.1 Actual current results (executed 2026-11-19)

| Check | Command | Result |
|---|---|---|
| Automated tests | `npm test` (`vitest run`) | **16 test files passed, 224 tests passed, 0 failed** (20.74 s) |
| TypeScript | `npm run typecheck` (`next typegen && tsc --noEmit`) | **PASS** — route types generated, no type errors |
| Lint | `npm run lint` (`oxlint`) | **FAILS (exit 1)** — 1 parse error in `scripts/sync-rbac-permissions.mjs:54` plus a large number of pre-existing warnings |
| Production build | `npm run build` | **PASS** — Next.js 16.4.5, compiled in 2.8 s, 96 static pages generated, all API routes registered |

Build warning: Next.js 16 reports the `middleware` file convention as deprecated in favour of `proxy`; it does not prevent build or runtime.

### 11.2 Test files and coverage

| Test file | Cases | Area |
|---|---:|---|
| `tests/phase-0.test.ts` | 30 | Order snapshot, safe IDs, task PATCH, payment allocation, instalments, audit |
| `tests/m0-security.test.ts` | 23 | Security hardening, authorisation, financial visibility |
| `tests/m1-student-enrollment.test.ts` | 24 | Enrolment code/contract foundations (terminology in test name only — no `students` collection) |
| `tests/m1-order-enrollment.test.ts` | 10 | Order/enrolment contracts |
| `tests/m1-contracts.test.ts` | 7 | Shared contracts |
| `tests/phase-1.test.ts` | 19 | Master data CRUD, dedupe, mappings |
| `tests/phase-2.test.ts` | 17 | Pricing, snapshots, commission |
| `tests/phase-3.test.ts` | 19 | Partners, accreditation, certificates, delivery |
| `tests/phase-4.test.ts` | 11 | Finance |
| `tests/phase-5.test.ts` | 11 | Excel templates/imports/reports |
| `tests/m17-excel-templates.test.ts` | 2 | Template edge cases |
| `tests/m17-export.test.ts` | 4 | Excel export |
| `tests/m18-reports.test.ts` | 8 | Reports |
| `tests/m19-ageing-export.test.ts` | 6 | Ageing Excel/PDF repair |
| `tests/rbac-authorization.test.ts` | 19 runtime (14 static declarations) | SUPER_ADMIN fix and role regressions |
| `tests/security-hotfix.test.ts` | 14 | Security regressions |

The table lists **runtime cases**. Repository-wide there are 219 static `it(...)` declarations in the collected files; Vitest reports 224 executed cases because `tests/rbac-authorization.test.ts:100` sits inside a 6-case loop (`moduleCases` at lines 90–97), turning one declaration into six tests. **Use 224 as the authoritative current number.** `tests/debug-test.mjs` contains one Vitest test but is not collected because `vitest.config.ts:12` only includes `tests/**/*.test.ts`.

Historical documents quote different totals because they describe different commits and test-file sets. Do not mix them:

| Count | Source era | Meaning |
|---:|---|---|
| 16 | Phase 0 implementation report | Original Phase 0 test foundation |
| 19 / 35 | Phase 1 master-data report | New Phase 1 tests / phase-era total |
| 52 | Phase 2 implementation report | Phase 2 new tests |
| 60 | Older Phase 3 operations report | Older phase-era total |
| 71 | Phase 4 finance report | Finance-era total |
| 82 | Phase 5/6 and final readiness report | Production-readiness-era total |
| 96 | Phase 0.1 four-role security report | Security-track total |
| 119 | Phase 1 M1 audit | M1 audit baseline |
| 194 | Phase 2 final report | Phase 2 final total |
| 205 | Phase 3 final report | Phase 3 final total |
| **224** | Current verification | **Authoritative current total** |

### 11.3 Test environment and isolation

`tests/setup.ts` starts an **in-memory MongoDB replica set** via `mongodb-memory-server`, overrides `MONGODB_URI` and sets `MONGODB_DB=skills_connect_admin_test`. Tests never touch the production database, support transactions (needed for payouts), and avoid Atlas free-tier collection limits.

### 11.4 Remaining QA limitations

- All 224 collected cases pass; there are **no skipped, todo, only, fails, xit or xtest declarations** in the collected files.
- No browser/E2E/visual tests; all tests are API/integration style with `environment: "node"` (`vitest.config.ts:11`), so `RequirePermission` and other React components are not tested.
- `tests/helpers.ts` hardcodes permission arrays for `makeSuperAdminToken()` (24 permissions) and `makeAdminToken()` (the same 24) instead of deriving them from `ROLE_PERMISSIONS`. This masks the real ADMIN permission gap described in §9.4.
- No coverage script/config, no `.github/workflows/` CI and no Playwright/Cypress config were found.
- No test exercises a live QuickBooks tenant. QuickBooks appears only in negative cases — bad state, missing code and bad webhook signature at `tests/phase-4.test.ts:320`, `328`, `342`. There are no positive sync/retry/manage tests, and the current transport is a stub anyway.
- No dedicated tests for refresh-token rotation, rate limiting, `/api/auth/permissions`, `GET/PATCH /api/roles/[id]`, or execution of the seed/sync/migration scripts.
- `vitest.config.ts:17` sets `maxThreads: 1`, which is likely ignored by the installed Vitest 5 with `pool: "forks"`; worker controls there are `maxWorkers`/`fileParallelism`. `tests/setup.ts:40-52` starts a shared in-memory replica set with no explicit `afterAll` teardown despite `teardownTimeout: 30000`.
- `tests/debug-test.mjs` is silently excluded by the include glob. `scripts/verify-login.mjs:72-90` still expects 20 permissions and the legacy `"Super Admin"` role name, so it would likely false-fail against a correctly seeded SUPER_ADMIN.
- Lint warnings are dominated by unused imports/variables (many route handlers import `NextRequest` or `requirePermission` without using them), plus React fast-refresh and `setState`-in-effect warnings. They are non-blocking but numerous.
- The single lint **error** is a genuine defect in a shipped script, not a false positive (confirmed by `node --check`).
- No load/performance or penetration test evidence found.

---

## 12. Current Implementation Status

**Ready to demonstrate:** authentication and SUPER_ADMIN role-based navigation; dashboard switcher; client and order management; master data; pricing screens; documents and workflow; RTO processing; certificate upload/delivery tracking; finance transaction entry; report viewing and Excel/PDF export; audit; user administration. Use SUPER_ADMIN and synthetic data; avoid the known UI defects listed below.

**Implemented but needing implementation work before configuration matters:** QuickBooks API transport, Excel import record writes, commission agent-attribution filter, finance-summary currency conversion, agent-commission report double-count fix.

**Complete but needing configuration before production:** initial admin seeding (`npm run seed:admin`), production JWT secrets, MongoDB URI, cookie security settings, and deployment environment variables. QuickBooks credentials/encryption settings would be needed **after** the transport is implemented.

**Complete with documented gaps:** multi-currency (placeholder FX), object storage (MongoDB inline), master-data audit coverage, automated accreditation-expiry alerts, first-class supplier-routes navigation page, settings persistence, i18n/toast layer, notification centre.

**Broken/corrective action required:** `scripts/sync-rbac-permissions.mjs` syntax; real ADMIN permission matrix; stale `/api/auth/permissions` and role-management whitelist; stale `scripts/verify-login.mjs`; lint failure; stale `README.md`, `render.yaml` worker section and other historical docs; demo-visible frontend defects (Overdue KPI, debug theme string, literal price-list template string, native dialogs, static roles/settings screens, “coming soon” notifications bell).

**Not implemented / stubbed:** QuickBooks transport, Excel import writes, background job queue, live FX provider, courier integration, automated expiry notifications, E2E/component tests.

**Preservation guarantees verified:** `clients` and `orders` remain the authoritative collections; no `students`/`enrollments` collections; no changes to order-status state machine or protected data-scoping helpers in the RBAC fix.

### 12.1 Frontend demo-visible defects (source-verified)

| Defect | Evidence | Demo impact |
|---|---|---|
| Overdue KPI displays the outstanding balance, not overdue amount | `src/views/finance.tsx:276`, `src/components/dashboard/dashboard.tsx:85`, `src/views/dashboard-finance.tsx:67` — all render `summary.outstanding` under an "Overdue" label; a correct `finance.overdueAmount` exists in `src/views/reports.tsx:149-151` but is not used here | Finance dashboards show a misleading KPI |
| Debug theme string rendered in dashboard subtitle | `src/views/dashboard.tsx:127` renders `` {" · "}theme {theme} ({resolvedTheme})`` | Looks unfinished in a live demo |
| Literal template string in price-list dropdown | `src/views/price-lists.tsx:233` renders `` `${c.code} — ${c.name}` `` as JSX text; correct interpolation appears at line 354 | Dropdown visibly shows backticks/`${…}` |
| Nav/page permission mismatches | `ROUTE_PERMISSIONS` at `src/lib/permissions.ts:83-103` has no key for 10 nav items (price categories/lists/fees, qualification↔RTO mappings, import templates, commission rules/records/payouts, RTO processing, Excel import), while their pages guard with `pricing.manage`, `qualifications.manage`, `finance.manage`, `commissions.manage` or `rto.manage` (`src/components/layout/nav.ts:59-79`, page guards at each `page.tsx:6`). `/agents` (`qualifications.manage` vs `agents.manage`), `/rtos` (`qualifications.manage` vs `rto.manage`), `/reconciliation` (`finance.manage` vs `finance.reconcile`) and `/integrations/quickbooks` (`finance.manage` vs `qb.manage`) also differ. | Non-SUPER_ADMIN users see links that lead to "Not authorised" |
| Roles page is static/read-only | `src/views/roles.tsx:7,18-23` reads static `ROLE_PERMISSIONS`/`ALL_ROLES`; no API call or edit controls. The edit API at `src/app/api/roles/[id]/route.ts:10-29` omits six Phase 2/3 permissions and would reject them; `src/app/api/roles/route.ts:10,18` uses `users.manage` rather than `roles.manage`. | "Role/permission assignment" cannot actually be demonstrated in the UI |
| Settings page is a static "Preview shell" | `src/views/settings.tsx:39` badge and static checklist at lines 4–12, 14–22, 42–61; no persistence. It also says "MongoDB connection — Blocked — no access yet" at line 5 while live-data screens exist. | Contradictory readiness narrative if shown |
| Native `alert`/`confirm`/`prompt` used for 17 interactions across 8 files | `src/views/commission-records.tsx:112`; `commission-rules.tsx:202`; `excel-templates.tsx:45,52,58`; `excel-upload.tsx:49,64,70,90,92,99,104,106`; `price-lists.tsx:153`; `price-categories.tsx:124`; `rto-processing.tsx:153`; `qualification-rto-mappings.tsx:126` | Browser-native dialogs undermine UI polish |
| Raw `fetch` to protected APIs without the Bearer token | `src/views/quickbooks.tsx:32,33,44,64`, `commission-records.tsx:121`, `reconciliation.tsx:90` bypass `src/lib/api.ts:135-145`; `withAuth` requires `Authorization: Bearer` (`src/middleware/auth.ts:38-42`). | QuickBooks status/sync queue may render error JSON; commission reject and reconciliation resolve will 401 |
| Account avatar always links to `/users` | `src/components/layout/header.tsx:91-98`; BDC/B2B_AGENT lack `users.manage` | Non-admin users land on "Not authorised" |
| Breadcrumb fallback is wrong for most routes | `src/components/layout/header.tsx:44` defaults to `["Overview","Dashboard"]`; `CRUMBS` at lines 11–27 covers only 15 of ~35 pages | Many screens show "Overview / Dashboard" |
| No i18n or toast layer | No toast/i18n packages in `package.json:15-27`; `src/app/providers.tsx:9-17` has Theme/ErrorBoundary/Auth only; `src/app/layout.tsx:47` hard-codes `lang="en"` | Fixed-English UI and inconsistent feedback |
| Notifications bell is a non-functional "coming soon" button | `src/components/layout/header.tsx:83-89` has `aria-label="Notifications (coming soon)"` and no handler | Should be omitted or explained in a demo |

---

## 13. Remaining Work and Management Decisions

### 13.1 Technical cleanup (defects, not policy)

1. Fix `scripts/sync-rbac-permissions.mjs` so it runs under Node (remove TypeScript annotations or convert to `.ts` with a runner). Verify with `node --check`.
2. Add the missing Phase 2/3 permissions to `ADMIN` if the business intends ADMIN to administer RTOs, agents, commissions, QuickBooks and reconciliation — or formally document that these are SUPER_ADMIN-only.
3. Update `GET /api/auth/permissions`, the `src/app/api/roles/[id]/route.ts` whitelist, `scripts/verify-login.mjs` and `scripts/seed-admin.mjs` log output to use the canonical matrix/role name.
4. Derive test tokens from `ROLE_PERMISSIONS` rather than hardcoding 24 permissions in `tests/helpers.ts`; add a real-ADMIN negative test and frontend gate/component tests.
5. Implement the QuickBooks API transport (Intuit `/v3/company` calls) and remove the raw-token fallback or require `QB_ENCRYPTION_KEY` for any stored token.
6. Implement real Excel import writes (`excel_imports`, `excel_import_rows`, target collections, audit) instead of returning synthetic success.
7. Filter monthly commission eligibility by the rule's agent/responsibility; fix the agent-commission report double-count; fix commission FX placeholder.
8. Implement reporting-currency conversion in `/api/finance/summary` or remove the misleading comment/parameter.
9. Fix demo-visible frontend defects: Overdue KPI value, debug theme text, literal price-list option label, native dialogs, static roles/settings screens, notifications bell text; align nav/page permission keys with the real matrix.
10. Remove unused imports/variables to make `oxlint` exit 0; consider addressing React fast-refresh warnings opportunistically.
11. Remove or repair the obsolete Express worker section in `render.yaml` (`server:build` script and `server/dist/worker.js` do not exist); refresh `README.md`, `docs/setup/DEPLOYMENT.md`, `docs/setup/HANDOVER.md`, `docs/architecture/architecture.md` and other stale status docs, or mark them historical.
12. Add `QB_ENCRYPTION_KEY` and `QB_REDIRECT_URI` to `.env.example`/deployment blueprint and update the default redirect URI to the Next.js origin/path.
13. Decide whether to keep file bytes in MongoDB or migrate to S3-compatible storage.

### 13.2 Credentials and configuration

- `MONGODB_URI`, `MONGODB_DB`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `SEED_ADMIN_*` for each environment.
- QuickBooks: client ID/secret, realm ID, webhook secret, encryption key, redirect URI, sandbox flag, income account ID.
- Any external `NEXT_PUBLIC_API_BASE_URL` only if splitting the single service.

### 13.3 Management decisions (not software defects)

- Commission rule approval policy and who may authorise payouts.
- Partner cardinality per order (currently one optional `rplPartnerId`).
- Whether to procure an FX data provider and how rates are certified for historical snapshots.
- Whether automated accreditation-expiry alerts and courier tracking are required in the next phase.
- Which roles may access finance and QuickBooks in production, given the current four-role model.
- Whether "Settings" and the roles page require full editing/persistence or are intentionally static screens.
- Whether notifications/i18n/toasts are in scope for the next UX phase.
- Whether the QuickBooks OAuth/webhook infrastructure is worth completing, or should be descoped from the near-term roadmap.

### 13.4 Recommended next development phase

1. **Stabilisation (immediate):** fix the sync script, real ADMIN permission matrix, commission eligibility filter, Excel import writes, finance conversion mismatch and demo-visible UI defects; clean lint; align docs/config; re-run full verification.
2. **Integration implementation and verification:** implement the QuickBooks transport and secure token handling, then obtain sandbox credentials, complete OAuth, run a controlled invoice/payment sync and record the result before any production claim.
3. **Operational hardening:** object storage for files, background jobs for expiry/reminder/QuickBooks retries, automated accreditation alerting, distributed rate limiting and i18n/toast UX.
4. **Assurance:** add E2E browser and component tests for the top five demo flows and `RequirePermission`, plus a documented production rollback/backup procedure.

---

## 14. Recommended Live Demo Sequence

All URLs below are derived from actual App Router files (route groups excluded). Prerequisites: a running app (`npm run dev` or `npm run start`), a seeded SUPER_ADMIN (`npm run seed:admin`), login credentials, and synthetic sample data (client, qualification, RTO, agents, supplier route, active price list, order, invoice, payment, uploaded document, certificate and delivery record). Use **demo/synthetic data only** — never production client records.

| # | Page / URL | Action | Result to show | Business value | Prerequisites |
|---|---|---|---|---|---|
| 1 | `/login` | Sign in as SUPER_ADMIN | Successful redirect to `/dashboard`; role-driven landing | Real server-verified authentication, not a mock | Seeded admin |
| 2 | `/dashboard` | Switch between Management, Finance, Operations, Agent, RTO tabs (`?view=…`) | Five coherent views over the same data | "One dashboard for the whole business, tailored per role" | Sample orders/invoices/documents; avoid the debug theme string until fixed |
| 3 | `/qualifications` → `/rtos` → `/qualification-rto-mappings` | Show a qualification and RTO, then the mapping between them | Approved provider linkage with effective dates | Clean master data replaces the RTO Directory spreadsheet | Seeded master data |
| 4 | `/agents` | Show a sales agent and a certificate-source agent | Two distinct responsibility types | Prevents the spreadsheet's conflation of relationships | Seeded agents |
| 5 | `/price-categories` → `/price-lists` → `/additional-fees` | Show an active price list and a fee | Category, currency, validity window and fee applicability | Governed pricing instead of ad-hoc Excel columns | Seeded price data; avoid the price-list dropdown label until fixed |
| 6 | `/clients` → `/clients/[id]` | Open a client with multiple orders | One client record, several certificate orders, timeline | Single source of truth | Sample client |
| 7 | `/orders` | Filter using queue presets (Documents Missing, Ready for RTO, Under Assessment, etc.); open create form showing separate sales/source/RTO pickers | Operational queues and the three-relationship model | Shows day-to-day operational control | Sample orders + master data |
| 8 | `/orders/[id]` | Walk status changes, checklist, documents, timeline, certificate link | End-to-end order lifecycle and audit trail | "From order to certificate in one record" | Sample order in mid-workflow |
| 9 | `/documents` | Upload a small demo file, review it, show access log | Review status and logged access | Evidence control and accountability | Small sample PDF |
| 10 | `/rto-processing` → `/certificate-deliveries` | Show submission status, then a certificate file and a delivery record moving to `dispatched`/`delivered` | Certificate upload and delivery tracking | Closes the certificate loop | Certificate file on sample order |
| 11 | `/finance` | Show an invoice, payment plan and allocated payment; show outstanding/margin | Transaction-safe allocation and calculated balances | Cash-flow visibility | Sample invoice/payment; avoid the mislabelled Overdue KPI until fixed |
| 12 | `/commission-rules` → `/commission-records` → `/commission-payouts` | Show the rule/approval/payout structure; **do not rely on calculated amounts** | Commission lifecycle design and approval gate | Agent commission roadmap | Rule + orders for the period |
| 13 | `/reports` | Run a report, export Excel and PDF | Real generated files | Management reporting without Excel copy-paste | Report data |
| 14 | `/audit` | Show audit entries from the actions above | Who changed what and when | Compliance and traceability | Actions from steps 8–12 |
| 15 | `/users` → `/roles` | Show user admin; explain `/roles` is currently a read-only permission reference | Four-role RBAC model | Controlled staff access | SUPER_ADMIN session |
| 16 | `/integrations/quickbooks` | **Show status/sync UI only**; explain the OAuth scaffolding exists but the API transport is stubbed | Status screen and sync record structure (if any) | Integration roadmap — explicitly not live | No credentials required |
| 17 | `/reconciliation` | Show record structure only, if sample data exists | Reconciliation workflow design | Finance control roadmap | Sample record or empty state |

### Features that should NOT be demonstrated

- A live QuickBooks connection, invoice sync or payment sync — **the transport is a stub**, so nothing is posted to Intuit even with credentials.
- Excel import as a working bulk-import flow — the current route returns synthetic success and writes no records.
- Commission calculation results as authoritative — eligible orders are not filtered by agent/responsibility; the agent-commission report also double-counts.
- Mixed-currency finance totals — `/api/finance/summary` claims conversion but performs none; order FX is a hard-coded placeholder of 1.
- Live currency conversion — exchange rate is a hard-coded placeholder of 1.
- Automated accreditation-expiry alerts, courier tracking or background jobs — not implemented.
- Running `scripts/sync-rbac-permissions.mjs` live — it has a syntax error.
- Direct URL navigation as a non-SUPER_ADMIN to RTO/agent/commission/QuickBooks pages — ADMIN currently lacks those permissions, so it would show "Not authorised" and undermine the demo. Use SUPER_ADMIN.
- The debug theme string, the literal price-list option label or the mislabelled Overdue KPI until fixed; native dialogs and "coming soon" notifications also reduce polish.
- Production data or real client documents.

### Demo risk control

Log out and back in immediately before the demo so the SUPER_ADMIN token contains the post-fix permissions. Use a dedicated demo database or freshly seeded synthetic records. Have a rollback copy of the demo data if the demo includes mutations (status changes, approvals, uploads).

---

## 15. Suggested Presentation Outline

1. **Business problem (2 min)** — Excel trackers, manual QuickBooks, fragmented client/order/agent/RTO data; the three-relationship problem.
2. **Solution vision (2 min)** — one client, many orders, normalised records, one operational system of record.
3. **Platform tour (3 min)** — Next.js/React/TypeScript/MongoDB, single-service architecture diagram, security model.
4. **Core workflow demo (8 min)** — steps 1–10 of the demo sequence; emphasise order-to-certificate and audit trail.
5. **Finance & commission demo (5 min)** — steps 11–12; emphasise allocation integrity and approval gates, and explicitly label calculation/reporting caveats.
6. **Insight & control demo (3 min)** — dashboards, reports/export, audit log, users/roles.
7. **Phase journey (2 min)** — Phase 0 foundations → Phase 1 operations → Phase 2 pricing/commission → Phase 3 partners/certificates → RBAC fix; show how each phase reduced a specific business risk.
8. **Quality & security (2 min)** — 224 passing tests, clean typecheck, successful production build, argon2id/JWT/RBAC/audit; be transparent about the lint error, stubbed integrations and the known calculation defects.
9. **Roadmap and decisions (3 min)** — QuickBooks transport, Excel import writes, commission/finance fixes, credentials, management decisions, object storage and background jobs; clearly separate "pending decision" from "defect".
10. **Close (1 min)** — business outcomes: faster onboarding, traceable certificates, governed prices, reliable commission, management-ready reporting.

**Presentation tone:** lead with business value, use the diagrams in §4 and §7, demonstrate only verified flows, and explicitly label anything awaiting configuration or approval. That credibility will matter more than claiming every roadmap item is finished.

---

### Appendix A — Git and verification provenance

- `git status --short --branch` → `## rony-dev...origin/rony-dev`; `M tsconfig.tsbuildinfo`; `?? tsc-errors.txt` (pre-existing); `?? docs/FULL-PROJECT-AUDIT-AND-PRESENTATION-SUMMARY.md` (this report, created by the audit).
- `git log -1` → `6c83d88 fix(rbac): restore SUPER_ADMIN access to all administrative modules` (2026-11-18).
- `git show --stat 6c83d88` → 7 files: RBAC audit doc, seed script, new sync script, frontend gate, permission matrix, test helpers, RBAC tests.
- Verification commands executed locally: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, plus read-only `git` and `node --check` calls.
- No commits, pushes, branch changes, application-code edits, configuration edits or database writes were performed by this audit. Only this report file was created; pre-existing working-tree artefacts were left untouched.

### Appendix B — Concise terminal summary

```text
SKILLS CONNECT ADMIN — READ-ONLY AUDIT SUMMARY (rony-dev @ 6c83d88)

VERIFICATION
  tests        16 files / 224 tests PASS (0 skipped, 0 todo)
  typecheck    PASS
  build        PASS (Next.js 16.4.5, 96 static pages; middleware deprecation warning)
  lint         FAIL — scripts/sync-rbac-permissions.mjs:54 parse error
               (TypeScript annotation in .mjs; also many unused-import warnings)

WHAT IS REAL
  102 API routes, 35 pages, 38 views, ~37 collections, 4 roles, 5 dashboards
  Core clients/orders/master data/documents/workflow/finance/report flows implemented
  clients + orders preserved; NO students/enrollments collections
  argon2id + JWT + rotating refresh + scoping/masking + audit logging
  SUPER_ADMIN RBAC fix present (frontend/backend bypass + 7 permissions)

WHAT IS NOT COMPLETE
  QuickBooks: OAuth/webhook infra exists, but transport is stubbed
    "QuickBooks transport not implemented in Next.js." (src/lib/quickbooks.ts:492)
    Raw token fallback without QB_ENCRYPTION_KEY (unsafe)
  Excel import: synthetic "completed" result, no records written
    (src/app/api/excel/import/route.ts:44-51)
  Commission: eligible orders not filtered by agent/responsibility
    (src/app/api/commission-records/route.ts:231-243)
    Agent-commission report double-counts (src/app/api/reports/agent-commission/route.ts:67-91)
  Finance summary: conversion advertised, not performed
    (src/app/api/finance/summary/route.ts:4-7, 98)
  FX: exchangeRate = 1 placeholder (src/app/api/orders/route.ts:275-281)
  RBAC: ADMIN still lacks 7 permissions; tests use hardcoded 24-perm ADMIN tokens
    /api/auth/permissions and role whitelist stale; sync script broken
  Frontend: Overdue KPI wrong, debug theme text, literal template label,
    native dialogs, static roles/settings screens, no i18n/toasts, Bell "coming soon"
    Raw fetch without Bearer in QuickBooks/commission/reconciliation views
  Ops: no background queue, live FX, courier API, expiry alerts or object storage

DEMO GUIDANCE
  Use SUPER_ADMIN + synthetic data + fresh login. Demo core order-to-certificate,
  finance entry, reports/export and audit. Do NOT demo live QuickBooks, Excel import
  writes, commission amounts, mixed-currency totals or the known UI defects.

DELIVERABLE
  docs/FULL-PROJECT-AUDIT-AND-PRESENTATION-SUMMARY.md created.
  No application code/config/DB/branch/commit changes; no commits or pushes.
```
