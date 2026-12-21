# Phase 4 — Role-Based Dashboards & Business Analytics — Final Report

**Branch:** `rony-dev` (never switched) · **Date:** 2026-11-19 · **Status:** complete, verified, uncommitted

> This document is intentionally Git-ignored and kept only on disk. It is an internal report, not GitHub project documentation. No `.env` value was read, reproduced, staged or committed — only variable *names* were observed where unavoidable.

---

## 1. Objective

1. Remove internal reports from GitHub tracking while keeping every file on disk.
2. Implement Phase 4 role-based dashboards and business analytics for the four real roles, fixing the Phase 4-critical audit defects first and documenting unrelated issues for later.

Both objectives are met. No commits or pushes were made.

---

## 2. Git cleanup (completed first, verified)

- **37 tracked internal reports** were removed from the index with `git rm --cached -- <exact paths>`; all 37 remain on disk.
- **1 previously untracked audit** (`docs/FULL-PROJECT-AUDIT-AND-PRESENTATION-SUMMARY.md`) was left on disk.
- **40 exact-path ignore rules** were added to `.gitignore` (lines 43–82). There is **no broad `docs/` pattern** — the only broad `docs/` rules are three pre-existing ones for `docs/reference/`, `docs/project-reassessment/` and `docs/historical/`.
- **6 essential docs remain tracked:** `docs/architecture/architecture.md`, `docs/development/design.md`, `docs/development/workflow.md`, `docs/phase-0-rpl-security/permission-matrix.md`, `docs/setup/DEPLOYMENT.md`, `docs/setup/HANDOVER.md`. `git check-ignore` confirmed none of them are ignored.
- **All 40 report paths resolve to files on disk** (including this report and the plan).
- Staged changes from cleanup are limited to `.gitignore` plus the 37 `docs/` deletions. The pre-existing `M tsconfig.tsbuildinfo` and `?? tsc-errors.txt` were left untouched.

---

## 3. Phase 4-critical audit defects fixed

| # | Defect | Fix |
|---|---|---|
| 1 | `scripts/sync-rbac-permissions.mjs` had TypeScript syntax in a `.mjs` file → hard lint parse failure | Replaced `Record<...>` annotations with plain JS; `node --check` exits 0. |
| 2 | RBAC sources of truth drifted: `/api/auth/permissions` hardcoded a stale matrix; `/api/roles/[id]` had an incomplete permission whitelist; `permissions.ts` route map had wrong/missing keys | Both endpoints now derive from `ROLE_PERMISSIONS` in `src/lib/permissions.ts` via new `ALL_PERMISSIONS` / `ALL_ROLES`. `ROUTE_PERMISSIONS` corrected (e.g. `/rtos` → `rto.manage`, `/agents` → `agents.manage`, reconciliation → `finance.reconcile`, QuickBooks → `qb.manage`, commission pages → `commissions.manage`). ADMIN gained the already-documented operational permissions `rto.manage`, `agents.manage`, `commissions.view`; `qb.manage`, `finance.reconcile`, `commissions.manage` remain SUPER_ADMIN-only pending a management decision. |
| 3 | Commission calculation counted all eligible-status orders regardless of which agent actually handled them | `POST /api/commission-records/calculate` now filters by the approved rule's responsibility: `sales_closing` → `salesAgentId`, `certificate_source` → `sourceAgentId`, `rto_contact` → `rtoContactId`. No responsibility is invented or treated as interchangeable. |
| 4 | `/api/reports/agent-commission` double-counted deals, ignored `agentId`/period filters, and included unapproved records | Rewritten: only `approved`/`paid` records, filters honoured, no double count, per-currency totals, admins-only, explicit unavailable state for agents. |
| 5 | `/api/finance/summary` summed AUD + BDT into a false total and claimed conversion using a reporting currency | Returns per-currency breakdown only, `converted: false`, `mixedCurrency` flag, and `null` top-level totals when currencies are mixed. Consumers (`client-profile.tsx`, `finance.tsx`, both old dashboard views) updated; `FinanceSummary` type and `tests/phase-4.test.ts` corrected. |
| 6 | Overdue KPI displayed total outstanding everywhere | Corrected in `src/views/finance.tsx` (now `/reports/finance.overdueAmount`), `src/components/dashboard/dashboard.tsx` and `src/views/dashboard-finance.tsx`. New dashboard endpoint computes overdue from `dueDate` minus allocated payments. |
| 7 | Funnel conversion used an unscoped denominator for agents | `total` now comes from the role-scoped order set. |
| 8 | `/api/reports/revenue-by-month` had no masking, grouped payments by a non-existent field, and did not scope invoices/payments to orders | Applies `applyFinancialVisibility`, filters by scoped order ids, uses `pay.date ?? pay.createdAt`. |
| 9 | Raw `fetch()` calls to Bearer-only APIs in `quickbooks.tsx`, `reconciliation.tsx`, `commission-records.tsx` → 401 and no refresh | Replaced with the Bearer-aware `api` client (`api.get` / `api.post`); added explicit catch/error states. |
| 10 | Literal template string rendered as text in `price-lists.tsx` | Changed `` "`${c.code} — ${c.name}`" `` to a JSX expression. |
| 11 | Debug `theme X (resolvedTheme)` string in the dashboard subtitle | Removed with the old switcher. |

None of the five protected M0 helpers in `src/middleware/auth.ts` were modified.

---

## 4. Phase 4 implementation

### 4.1 Single server-authorised analytics endpoint

New `GET /api/reports/dashboard` (`src/app/api/reports/dashboard/route.ts`):

- Guard: `withAuth("reports.view", …)` — held by all four roles. **Scope and structure are always derived from the verified token; frontend role checks are cosmetic only.**
- Reuses `filterOrdersByRole`, `getAccessibleClientIds`, `checkClientAccess` unchanged. Ownership is `bdc_id === userId` / `b2b_agent_id === userId`; `salesAgentId` / `sourceAgentId` / `rtoContactId` are `agents`-collection ids and are never treated as user ownership.
- Aggregates clients, orders, documents, workflow tasks, RTO/certificate records, qualifications, RTOs and agents in a bounded number of queries — no per-order N+1 HTTP calls.
- Supports `from`, `to`, `period` (week/month/quarter/year), `status` and admin-only `agentId` filters. Filters only narrow the token-derived scope.
- Returns `{ role, generatedAt, view, filters, scope, availability, currencyTotals, kpis, charts, tables }`.
- Applies `applyFinancialVisibility` to the entire response as defence in depth.
- `availability` carries explicit reasons for unavailable finance, commission and chart sections.

### 4.2 Client layer and UI

- `src/lib/dashboard.ts` — typed `getDashboardData()` using the Bearer-aware `api` client.
- `src/components/dashboard/charts.tsx` — custom SVG/CSS line, bar and donut charts with native tooltips and explicit empty states. **No chart library was added.**
- `src/components/dashboard/role-dashboard.tsx` — dark, emerald-accented responsive dashboard shell with KPI tiles, four role configurations, per-role tabs, filters, refresh, loading skeletons, empty states and unavailable panels.
- `src/views/dashboard.tsx` — replaced the ungated five-view switcher (which rendered finance views for every role) with `<RoleDashboard />`.

### 4.3 Role-specific experiences

| Role | Title / default tabs | Data scope | Finance / commission |
|---|---|---|---|
| **SUPER_ADMIN** | Executive overview — Overview, Client Tracking, Order Pipeline, Payments & Invoices, Performance, Analytics | All clients/orders; all financial fields | Per-currency finance; commission from approved/paid records only |
| **ADMIN** | Operations centre — Overview, Client Tracking, Order Pipeline, Payments & Invoices, Performance | All clients/orders | Per-currency finance available; commission-management actions remain SUPER_ADMIN-only |
| **BDC** | My assignments — Overview, Client Tracking, Order Pipeline, Analytics | Only `bdc_id`-owned orders and clients derived from them | Finance/commission sections explicit “not available”; cost/margin masked; selling price visible |
| **B2B_AGENT** | Partner overview — Overview, Client Tracking, Order Pipeline | Only `b2b_agent_id`-owned orders and clients derived from them | All price/revenue/invoice/commission fields absent; strictest masking |

Proposed `SALES_AGENT` / `SOURCE_AGENT` / `PARTNER_AGENT` names were **not** created as roles: the source of truth defines only the four roles above, and the three proposals correspond to order responsibility fields / `AgentType` values. The dashboard copy documents this mapping.

### 4.4 Financial integrity

- **Per-currency totals are authoritative; no cross-currency addition and no simulated FX conversion.** `converted: false` is explicit.
- Commission appears only from `approved` or `paid` records; `calculated` records are excluded and labelled unavailable.
- Overdue = past-due invoice balance net of allocated payments, not total outstanding.

---

## 5. Verification results

| Gate | Baseline (before Phase 4) | Final |
|---|---|---|
| `npm test` | 16 files / 224 passed | **17 files / 234 passed** (added `tests/dashboard-analytics.test.ts`, 10 tests) |
| `npm run typecheck` | PASS | **PASS** |
| `npm run lint` | FAIL — `scripts/sync-rbac-permissions.mjs:54` parse error | **PASS** (exit 0; warnings only — all new Phase 4 files warning-free) |
| `npm run build` | PASS | **PASS** — `/api/reports/dashboard` registered; 97 static pages generated |

Note: an intermediate full-suite run failed because the in-memory MongoDB server refused to start with <500 MB free disk. The cause was ~35.7 GB of stale `mongo-mem-*` temp directories from prior runs; after removing only those temp directories, the full suite passed. No application code was changed for that failure, and no source, report or user file was deleted.

New test coverage: all four roles, unauthenticated 401, missing-permission 403, agent isolation, per-currency finance, no cross-currency total, overdue net-of-payments, approved/paid-only commission, filters that cannot widen scope, and empty/unavailable states with no `NaN`.

---

## 6. Unresolved management decisions (not invented in code)

- Whether ADMIN should receive `qb.manage`, `finance.reconcile` and `commissions.manage`. Left SUPER_ADMIN-only.
- Commission approval/payout policy and responsibility-to-agent attribution beyond the verified field mapping.
- Whether to procure a certified FX provider. No conversion is simulated.
- QuickBooks transport hardening, Excel import write paths, object storage, background jobs, i18n/toasts and notifications remain outside Phase 4.
- Remaining lint warnings are pre-existing (unused imports/params, fast-refresh warnings) across unrelated files; they were not hidden or mass-edited.

---

## 7. Final Git state

- Branch: `rony-dev`; **no commits, no pushes, no branch switches, no resets, no clean, no `git rm` without `--cached`, no local report deletions**.
- Staged: `.gitignore` plus the 37 `docs/` index removals.
- Unstaged: Phase 4 source/test changes, the pre-existing `tsconfig.tsbuildinfo` modification, and the pre-existing `tsc-errors.txt` untracked file.
- Untracked (ignored): both Phase 4 internal reports — `docs/phase-4-dashboard-analytics-plan.md` and this file. `git check-ignore -v` confirms both match exact `.gitignore` rules.

**Integrity:** no `.env` secrets were read, repeated, staged or committed; no `students` / `enrollments` collections were added; all `OrderStatus` values and `ALLOWED_TRANSITIONS` remain unchanged; `/api/clients`, `/api/orders`, auth, Z-scoping, masking and historical pricing snapshots are preserved.
