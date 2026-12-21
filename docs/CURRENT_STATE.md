# CURRENT_STATE — Skills Connect Admin

**Last updated:** 2026-12-21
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

## Baseline data counts (verified 2026-12-21 via live API)

| Entity | Endpoint | Count |
|---|---|---|
| Applications (orders) | `GET /api/orders` | 962 |
| Qualifications | `GET /api/masters/qualifications` | 192 |
| RTOs | `GET /api/masters/rtos` | 18 |
| Agents | `GET /api/masters/agents` | 27 |
| Users | `GET /api/users` | 13 |
| Applicants (clients) | `GET /api/clients` | 894 |

Final Proof (2026-12-21): typecheck exit 0; production build exit 0; 37 test
files / 436 tests passed; fresh dev server health 200; counts restored above.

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
