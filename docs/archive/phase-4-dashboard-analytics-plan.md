# Phase 4 — Role-Based Dashboards & Business Analytics Plan

**Branch:** `rony-dev` · **Baseline:** `6c83d88` · **Status:** implementation plan (local-only working document)

> This file is intentionally ignored by Git. It is an internal plan, not project documentation for GitHub.

## 1. Scope and preserved requirements

This phase adds server-authorised, database-driven dashboards for the four **actual** roles and fixes the audit defects that directly affect dashboard accuracy or authorization.

Preserved without change:

- Next.js App Router; MongoDB `skills_connect_admin`; `clients` and `orders` as authoritative collections.
- No `students` / `enrollments` collections.
- All 21 `OrderStatus` values and `ALLOWED_TRANSITIONS`.
- The five protected M0 helpers in `src/middleware/auth.ts`: `checkOrderAccess`, `getAccessibleClientIds`, `checkClientAccess`, `maskFinancialFields`, `filterOrdersByRole`.
- `/api/clients`, `/api/orders`, existing authentication, scoping, masking, historical price snapshots, and no auto-assignment of legacy owners.
- No invented roles, commission formulas, FX rates, or management policy decisions.

## 2. Role model (source verified)

`src/lib/types.ts:7` and `src/lib/permissions.ts` define exactly four roles:

| Actual role | Proposed name in the request | Treatment |
|---|---|---|
| `SUPER_ADMIN` | SUPER_ADMIN | Used as-is. |
| `ADMIN` | ADMIN | Used as-is. |
| `BDC` | SALES_AGENT / SOURCE_AGENT / PARTNER_AGENT | No such roles exist. The three responsibilities are **fields on an order** (`salesAgentId`, `sourceAgentId`, `rtoContactId`, `src/lib/types.ts:344-356`) pointing at the `agents` collection with `AgentType` = `sales_closing` \| `certificate_source` \| `rto_contact`. BDC is the operations/agent-facing role. |
| `B2B_AGENT` | SOURCE_AGENT / PARTNER_AGENT | Used as-is; restricted to `b2b_agent_id`-owned orders and the strictest financial masking. |

No role is renamed, duplicated or invented. The dashboard copy explains the responsibility mapping instead.

## 3. Role-specific dashboard contracts

Every dashboard is rendered from one server endpoint, but each role receives a different **experience** (tabs, KPI set, tables and copy) and a different **data scope** enforced on the server.

### SUPER_ADMIN — Executive overview
- KPIs: total clients, total orders, completed/pending/cancelled, monthly sales trend, invoiced / collected / outstanding **per currency**, overdue amount, agent performance, approved commission summary, pipeline, RTO submission and certificate progress, document completion.
- Tabs: Overview, Client Tracking, Order Pipeline, Payments & Invoices, Performance, Analytics.
- Scope: all clients and orders; all financial fields; commission only from approved/paid records.

### ADMIN — Operational management
- KPIs: clients, orders, pending processing activities, document/certificate status, payment and invoice summaries per currency, RTO progress, workflow task load.
- Tabs: Overview, Client Tracking, Order Pipeline, Payments & Invoices, Performance.
- Scope: all clients and orders (same data scope as SUPER_ADMIN) but no QuickBooks/reconciliation or commission-management actions; sensitive SUPER_ADMIN-only capabilities stay excluded.

### BDC — Assigned operations/agent view
- KPIs: assigned clients, assigned orders, status distribution, current processing stage, missing documents, qualification and RTO distribution, certificate progress, follow-up task count. Selling price/revenue may be shown because `canViewPriceAndRevenue` allows BDC; supplier cost and margin stay hidden.
- Tabs: Overview, Client Tracking, Order Pipeline, Performance. No Payments & Invoices tab (no `finance.view`).

### B2B_AGENT — Partner/assigned view
- KPIs: assigned orders, sourcing/partner performance, certificate and processing progress, missing documents, follow-up tasks. No price, revenue, invoice, commission, cost or margin values.
- Tabs: Overview, Client Tracking, Order Pipeline. Per `applyFinancialVisibility`, price/revenue fields are removed server-side before the response is sent.

## 4. KPI and chart definitions (data sources)

All values come from MongoDB through the new endpoint; none are hardcoded.

| KPI | Definition / source |
|---|---|
| Total clients | `clients` filtered by `getAccessibleClientIds(auth)` (`null` for admins). |
| Total orders | `orders` after `filterOrdersByRole(auth, allOrders)`. |
| Status counts | Group scoped orders by `status` (all 21 values preserved; no merges). |
| Completed / Pending / Cancelled | Completed = `Completed`; Cancelled = `Cancelled` + `Refunded`; Pending = all other non-terminal statuses. |
| Overdue | Invoice `dueDate` < today, minus allocated payments, grouped per currency. Void/refunded invoices excluded. Never reuse `summary.outstanding`. |
| Invoiced / collected / outstanding | Per currency only from `invoices` and `payments` for scoped order ids. Mixed currencies are never summed. |
| Document completion | `documents` grouped by status for scoped orders; missing = requested/not received. |
| RTO / certificate progress | `rto-processing` and `certificates` / `certificate_deliveries` for scoped orders. |
| Agent performance | Order counts per `salesAgentId` / `sourceAgentId` / `rtoContactId`; revenue per currency for admins only. |
| Commission | Only `commission_records` with status `approved` or `paid` (never `calculated`), per commission currency. Otherwise explicit "unavailable" state. |
| Follow-ups | Open `workflow-tasks` for scoped orders. |

Charts are custom lightweight SVG (no new dependency): line/area (orders and revenue over time), bars (status distribution, agent performance), donut (qualification / RTO distribution). Each chart has a tooltip/hover state and an explicit empty/unavailable rendering.

Filters: date range (`from`, `to`), period preset (week/month/quarter/year), status, and agent id (admins only). Filter values are passed to the API and echoed in the response.

## 5. API changes

### New: `GET /api/reports/dashboard`
- Guard: `withAuth("reports.view", …)` — held by all four roles. Auth is re-verified server-side on every call; frontend role checks are cosmetic only.
- Reuses `filterOrdersByRole`, `getAccessibleClientIds`, `checkClientAccess`, and `applyFinancialVisibility` (defence in depth). No protected helper is modified.
- Response: `{ role, generatedAt, filters, scope, availability, kpis, charts, tables }`.
- `availability.finance` is false for BDC/B2B_AGENT; `availability.commission` is false unless verified approved/paid records exist. Unavailable sections carry a human-readable reason.
- Aggregation is performed in MongoDB queries (`$match`/`$group`) with a bounded number of queries — no per-order N+1 HTTP fan-out.
- `?view=` is accepted for narrow responses but does **not** grant data; the server always derives scope from the token.

### Corrected existing APIs
- `/api/finance/summary`: remove the false conversion claim. Return per-currency totals as authoritative; `converted: false`; no cross-currency sum; top-level totals are `null` when currencies are mixed.
- `/api/reports/agent-commission`: remove double-counting of eligible deals; honour `agentId`, `periodMonth`, `periodYear`; use approved/paid records; per-currency totals only.
- `/api/commission-records`: filter eligible orders by the rule's responsibility/agent (`sales_closing` → `salesAgentId`, `certificate_source` → `sourceAgentId`, `rto_contact` → `rtoContactId`).
- `/api/auth/permissions`: derive the matrix from `ROLE_PERMISSIONS` (one source of truth).
- `/api/roles/[id]`: derive the permission whitelist from the canonical matrix and accept the canonical `SUPER_ADMIN` name.
- `/api/reports/funnel`: scope the conversion denominator with `filterOrdersByRole`.
- `/api/reports/revenue-by-month`: apply `applyFinancialVisibility`.

## 6. Authorization and accuracy rules

- `requirePermission("reports.view")` is the floor; finance/commission sections are additionally gated by `canViewAllFinancials` / `canViewPriceAndRevenue` **on the server**.
- BDC ownership is `bdc_id === auth.userId`; B2B ownership is `b2b_agent_id === auth.userId`. `salesAgentId`/`sourceAgentId` are `agents` ids and are never treated as user ownership.
- Agent filters in the UI cannot widen scope — the server intersects them with the scoped order set.
- No `exchangeRate = 1` conversion is presented as real. Mixed-currency totals are never added.
- Commission amounts shown in dashboards come only from approved/paid records; calculated records are excluded and labelled unavailable.

## 7. UI changes

- Replace the ungated five-tab dashboard with a role-aware shell that selects tabs and content from the authenticated role, while keeping the existing sidebar navigation and theme support.
- Dark, green-accented visual treatment using the existing Tailwind theme tokens (`--primary` is a teal-green in both themes) plus explicit dark surfaces on the dashboard canvas; responsive grid for KPI cards, charts and tables.
- Reuse `Card`, `Badge`, `Skeleton`, `DataTable` primitives and the `api` client (Bearer + single-flight refresh). Add `src/components/dashboard/charts.tsx` for SVG charts.
- Explicit loading skeletons, empty states, and "Unavailable" panels for finance/commission/error cases.
- Remove the debug theme string from the dashboard subtitle.

## 8. Test cases

New `tests/dashboard-analytics.test.ts`:
1. SUPER_ADMIN receives all KPI groups, all financials and commission availability.
2. ADMIN receives operational/finance data but no commission-management action.
3. BDC sees only `bdc_id`-owned orders and clients; supplier cost/margin fields absent.
4. B2B_AGENT sees only `b2b_agent_id`-owned orders; all price/revenue/invoice fields absent.
5. Unauthenticated and wrong-permission requests are rejected (401/403).
6. Overdue uses due-date minus allocations, not total outstanding.
7. Mixed-currency finance data is not summed; `converted: false`.
8. Commission only includes approved/paid records; calculated records are excluded.
9. Date/status/agent filters narrow results without widening scope.
10. Empty database returns empty/unavailable states, not errors or `NaN`.

Also: update affected phase-4 and report tests for corrected currency/commission behaviour; keep all existing tests passing unless a test explicitly encodes a fixed defect (then change it and document why).

## 9. Unresolved management decisions (not invented in code)

- Whether ADMIN should gain `qb.manage`, `finance.reconcile` and `commissions.manage`; this plan leaves them SUPER_ADMIN-only and records the rationale.
- Commission approval/payout policy and responsibility-to-agent attribution beyond the verified field mapping.
- Whether to procure an FX provider and how historical rates are certified (no conversion is simulated).
- QuickBooks transport, Excel import writes, object storage, background jobs, i18n/toasts and notifications remain out of Phase 4 scope and are documented in the final report.

## 10. Verification gates

Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`; fix introduced issues; report pre-existing failures accurately. No commits, pushes, branch changes, resets, or local report deletions.
