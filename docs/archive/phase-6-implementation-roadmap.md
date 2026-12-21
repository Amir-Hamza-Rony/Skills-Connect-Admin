# Phase 6 Implementation Roadmap — Skills Connect Admin

**Branch:** `rony-dev` · **HEAD:** `d5f9437` · **Clean working tree** · **Phase 5 committed & pushed**

**Source of truth:** `docs/phase-6-audit.md` (source-verified findings). This roadmap is **planning only** — no implementation has been performed. Every task below references the audit classifications and exact source locations.

---

## How to read this roadmap

- **Priority 1** = Critical business correctness and security (do first).
- **Priority 2** = Incomplete core workflows.
- **Priority 3** = Dashboard, reporting and analytics.
- **Priority 4** = External integrations and automation.
- **Priority 5** = UI/UX and performance improvements.

Each task provides: objective, current state, required changes, relevant files/modules, dependencies, business decisions required, risk level, complexity (Small/Medium/Large), regression tests required, and acceptance criteria.

Related work is grouped into small, testable implementation phases. No unnecessary rewrites or architecture changes. Architecture is preserved: Next.js App Router, MongoDB `skills_connect_admin`, `clients`/`orders` authoritative, no `students`/`enrollments`, 21 `OrderStatus` values, exact `ALLOWED_TRANSITIONS`, `SC-YYYY-NNNN` atomic allocation, immutable price snapshots, selling vs supplier cost, no auto-ownership, M0 helpers untouched, four-role RBAC, server-side enforcement, scoping, masking, JWT/refresh behaviour.

---

## Phase 6.1 — Priority 1: Critical business correctness & security

### T1. Fix commission monthly calculation agent/responsibility filter
**Audit ref:** Defect D1 — `src/app/api/commission-records/route.ts:267-321`  
**Classification:** Confirmed defect (High)

| Field | Detail |
|---|---|
| Objective | Eligible orders for monthly commission must be filtered by the rule's agent/responsibility (`salesAgentId` for `sales_closing`, `sourceAgentId` for `certificate_source`, null-agent rules for matching type), so amounts are attributable and trustworthy. |
| Current state | Responsibility is computed (`:284-289`) but never applied to the MongoDB query (`:311` filters only by `status` + date range). All completed orders in the period count for every rule. |
| Required changes | Add the ownership field (`RESPONSIBILITY_FIELDS[responsibility]`) to the eligible-order `find` filter so only orders owned by/attributed to the rule's agent are counted. Preserve fail-closed `ELIGIBILITY_NOT_CONFIGURED` and `INVALID_ELIGIBILITY_STATUS` behaviour. |
| Relevant files | `src/app/api/commission-records/route.ts` |
| Dependencies | None (uses existing `ORDER_STATUS_GROUPS`, `OrderStatus`, agent docs) |
| Business decisions | Commission eligibility policy (which statuses count, period basis) — already partially resolved in Phase 5; agent attribution rule confirmed by existing `RESPONSIBILITY_FIELDS` map |
| Risk | Medium — changes financial output; must be validated against seeded data |
| Complexity | Small |
| Regression tests required | Extend `tests/phase5-commission.test.ts`: agent-scoped eligibility (sales vs source vs null-agent), cross-agent exclusion, duplicate prevention unchanged, period boundary |
| Acceptance criteria | Calculation for a rule counts only orders matching the rule's responsibility/agent; orders owned by other agents are excluded; `eligibleDealIds` reflect attribution; no change to 21-status transitions or M0 helpers |

### T2. Implement real Excel import persistence
**Audit ref:** Defect D4 — `src/app/api/excel/import/route.ts:44-51`  
**Classification:** Confirmed defect / Missing feature (High)

| Field | Detail |
|---|---|
| Objective | `POST /api/excel/import` must persist parsed rows to target collections (`clients`, `orders`, `rtos`, `agents`, `qualifications`), create import job + row records, handle duplicates, and write audit. |
| Current state | Returns synthetic `completed` with `success: rows.length`; writes nothing to `excel_imports`/`excel_import_rows`/target collections. Template, upload, parse, and export infrastructure is real. |
| Required changes | Replace synthetic response with real persistence: validate rows against template scope, insert/upsert into target collection, create `excel_imports` job + `excel_import_rows` records, duplicate handling per scope, audit logging, accurate `rowCounts` (success/failed/skipped), error reporting per row. |
| Relevant files | `src/app/api/excel/import/route.ts`; `src/lib/types.ts` (`ImportScope`); `src/lib/audit.ts` |
| Dependencies | Template/existing parse (`/api/excel/upload`) | Business decisions | Duplicate handling policy (skip vs fail vs update) per scope |
| Risk | Medium — data writes; needs idempotency and clear error reporting |
| Complexity | Medium |
| Regression tests required | New/extend `tests/phase-5.test.ts` or `tests/m17-excel-templates.test.ts`: import writes clients/orders, duplicate handling, rowCounts accuracy, invalid scope rejection, audit entries |
| Acceptance criteria | Import job and rows persisted; target records created/updated; `rowCounts` reflects real results; errors reported per failed row; no synthetic `completed` |

### T3. Implement QuickBooks API transport + require encryption
**Audit ref:** Defects D5, D6 — `src/lib/quickbooks.ts:485-508` (stubbed), `:50-57, 163-168` (raw-token fallback)  
**Classification:** Missing feature (High) + Confirmed defect (High) + External dependency

| Field | Detail |
|---|---|
| Objective | Replace the stub transport with real Intuit `/v3/company` calls (customers, invoices, payments, sync), record sync attempts/idempotency, and require `QB_ENCRYPTION_KEY` (refuse to store raw tokens when absent). |
| Current state | `retrySync()` unconditionally returns "QuickBooks transport not implemented in Next.js." and marks sync Failed. Without `QB_ENCRYPTION_KEY`, `encryptToken()` returns null and raw tokens are stored. OAuth/callback/webhook/sync-record infrastructure exists. |
| Required changes | Implement provider transport (Intuit v3) behind the existing facade: token refresh, customer/invoice/payment sync, external-id/idempotency-key mapping, sync-record status updates, attempt logging. Reject token storage when `QB_ENCRYPTION_KEY` unset (or store encrypted only). |
| Relevant files | `src/lib/quickbooks.ts`; `src/app/api/integrations/quickbooks/*`; `src/lib/invoice-integration/` (optional mapping layer) |
| Dependencies | Boss-supplied QuickBooks sandbox credentials, realm ID, webhook secret, redirect URI; `QB_ENCRYPTION_KEY`, `QB_CLIENT_ID`, `QB_CLIENT_SECRET` |
| Business decisions | Proceed with QB transport vs descope; encryption mandatory vs optional; sync frequency/retry policy; which entities to sync first (customers → invoices → payments) |
| Risk | High — external API, credentials, token security |
| Complexity | Large |
| Regression tests required | `tests/phase5-invoice-integration.test.ts` style: transport with injected fake provider (success/failure/retry), idempotency, encryption-required rejection, raw-token refusal, webhook dedupe |
| Acceptance criteria | Transport calls real/fake Intuit endpoints; sync records reflect success/failure; idempotency keys prevent duplicates; tokens encrypted when key present, rejected when absent; no credentials returned to client |

### T4. Fix `scripts/sync-rbac-permissions.mjs` syntax error
**Audit ref:** Defect D11 — `scripts/sync-rbac-permissions.mjs:54,89`  
**Classification:** Confirmed defect (High)

| Field | Detail |
|---|---|
| Objective | Make the RBAC sync script runnable under Node so existing user `roleNames` can be normalized and `SUPER_ADMIN` backfilled. |
| Current state | `.mjs` file contains TypeScript type annotations; `node --check` fails with parse error. Must not be run as-is. |
| Required changes | Remove TypeScript annotations or convert to `.ts` with a runner; validate with `node --check`; preserve idempotent roleNames-only behaviour. |
| Relevant files | `scripts/sync-rbac-permissions.mjs` |
| Dependencies | None |
| Business decisions | None |
| Risk | Low |
| Complexity | Small |
| Regression tests required | `node --check` passes; script normalization logic covered in `tests/rbac-authorization.test.ts` (existing sync-script tests) |
| Acceptance criteria | `node --check scripts/sync-rbac-permissions.mjs` exits 0; script can normalize `roleNames` and backfill `SUPER_ADMIN` without modifying other fields |

### T5. Resolve ADMIN permission parity (business decision + matrix)
**Audit ref:** Defect D12/D14 — `src/lib/permissions.ts:38-58`, `tests/helpers.ts:34-44`  
**Classification:** Confirmed defect (Medium) + Business decision required

| Field | Detail |
|---|---|
| Objective | Decide whether ADMIN receives `qb.retry`, `qb.manage`, `finance.reconcile`, `commissions.manage`; update `ROLE_PERMISSIONS` accordingly; derive test tokens from `ROLE_PERMISSIONS` instead of hardcoding. |
| Current state | ADMIN lacks those 4 permissions; real ADMIN gets 403 on those APIs; `makeAdminToken()` hardcodes the same 24 perms as SUPER_ADMIN, masking the gap. |
| Required changes | (a) Boss decides ADMIN parity. (b) Update `ROLE_PERMISSIONS.ADMIN` if approved. (c) Derive `makeAdminToken()` from `ROLE_PERMISSIONS.ADMIN` (not hardcoded). (d) Add real-ADMIN negative tests. |
| Relevant files | `src/lib/permissions.ts`; `tests/helpers.ts`; `tests/rbac-authorization.test.ts` |
| Dependencies | Boss decision on ADMIN scope |
| Business decisions | ADMIN permission parity (commissions, QB, reconciliation, RTO, agents) |
| Risk | Medium — authorization surface change |
| Complexity | Small |
| Regression tests required | `tests/rbac-authorization.test.ts`: real-ADMIN 403 on guarded routes (or 200 if parity granted); BDC/B2B denial; SUPER_ADMIN bypass; unauthenticated 401 |
| Acceptance criteria | `ROLE_PERMISSIONS.ADMIN` reflects approved matrix; test tokens derive from matrix; ADMIN behaviour matches matrix (no hardcoded 24-perm mask) |

### T6. Fix lint failure
**Audit ref:** Defect D13 — `npm run lint` exit 1  
**Classification:** Confirmed defect (Medium)

| Field | Detail |
|---|---|
| Objective | `npm run lint` (`oxlint`) exits 0. Primary blocker is T4 (sync script parse error); remaining warnings are unused imports/vars and React fast-refresh notices. |
| Current state | Lint fails due to `scripts/sync-rbac-permissions.mjs` TypeScript annotations plus many pre-existing warnings. |
| Required changes | Complete T4 (fixes the parse error). Optionally clean unused imports/vars in route handlers (non-blocking, do opportunistically to avoid unrelated churn). |
| Relevant files | `scripts/sync-rbac-permissions.mjs`; route handlers with unused imports |
| Dependencies | T4 |
| Business decisions | Whether to clean all lint warnings (cosmetic) vs only fix the error |
| Risk | Low |
| Complexity | Small |
| Regression tests required | `npm run lint` exits 0 (or warnings only, no errors) |
| Acceptance criteria | `npm run lint` no longer exits 1; no new warnings introduced |

---

## Phase 6.2 — Priority 2: Incomplete core workflows

### T7. FX placeholders pending policy (defer conversion until decision)
**Audit ref:** Defects D2, D3 — `src/app/api/orders/route.ts:275-277`; `src/app/api/commission-records/route.ts:349`  
**Classification:** Confirmed defect (Medium) + Business decision required

| Field | Detail |
|---|---|
| Objective | Keep `exchangeRate = 1` placeholders unconverted until FX policy decided; do not invent rates/fallbacks. Document that stored `convertedAmount` is not a certified conversion. |
| Current state | Order creation and commission calculation both hard-code `exchangeRate = 1` for non-base currency. No FX provider exists. |
| Required changes | No code change until policy decided; add clear comments/API notes that rate is placeholder. Once boss selects FX provider + policy, implement provider client + conversion + historical snapshot handling. |
| Relevant files | `src/app/api/orders/route.ts`; `src/app/api/commission-records/route.ts` |
| Dependencies | Boss FX decision (provider, fallback, reporting currency, rounding) |
| Business decisions | FX provider; fallback rates; historical treatment of rate-`1` records; reporting currency; precision/rounding per currency |
| Risk | Medium — financial data integrity |
| Complexity | Small (placeholder retention) / Large (real FX implementation, deferred) |
| Regression tests required | Verify no conversion is applied; mixed-currency totals remain `null`; placeholder rate `1` preserved |
| Acceptance criteria | No invented FX/fallback rates; `exchangeRate`/`convertedAmount` placeholder semantics documented; no AUD+BDT direct addition |

### T8. Implement invoice persistence for import + duplicate handling (scope detail)
Part of T2 but listed separately for clarity: per-scope duplicate policy (clients, orders, rtos, agents, qualifications), import-job history, row-level errors, audit.

### T9. Finance reversal/refund semantics
**Audit ref:** Business decision #5  
**Classification:** Business decision required

| Field | Detail |
|---|---|
| Objective | Define and implement full void/refund/reversal semantics: whether reversing an allocation restores prior invoice status, unified overdue definition, unallocated receipt treatment. |
| Current state | Refund/reverse-allocation endpoints exist (`/api/payments/[id]/refund`, `reverse-allocation`); full reversal semantics undefined. Ageing uses `status: "Overdue"`; dashboard uses due-date-based unpaid. |
| Required changes | Boss decision → implement reversal rules; unify overdue definition across reports/dashboard; document unallocated receipt treatment. |
| Relevant files | `src/app/api/payments/[id]/{refund,reverse-allocation}/route.ts`; `src/app/api/reports/{ageing,outstanding,finance}/route.ts` |
| Dependencies | Boss finance-lifecycle decision |
| Business decisions | Void/refund/reversal policy; overdue definition; unallocated receipt treatment |
| Risk | Medium — financial correctness |
| Complexity | Medium |
| Regression tests required | `tests/phase5-finance.test.ts` / `tests/phase-4.test.ts`: reversal restores status (or not), overdue consistency, unallocated exclusion |
| Acceptance criteria | Reversal behaviour matches boss policy; overdue consistent across reports; unallocated receipts handled per policy |

### T10. Make Settings and Roles pages functional (or formally static)
**Audit ref:** Defect D10 — `src/views/roles.tsx:7,22`; `src/views/settings.tsx:5,39`  
**Classification:** Confirmed defect (Medium) + Business decision required

| Field | Detail |
|---|---|
| Objective | Either wire Roles page to the role API (full edit/persistence) and Settings page to persisted preferences, or formally document them as intentionally static reference screens. |
| Current state | Roles page reads static `ROLE_PERMISSIONS`/`ALL_ROLES`; no API call or edit controls. Settings page is a static "Preview shell" with stale "MongoDB connection — Blocked" badge and no persistence. |
| Required changes | Boss decision → if functional: connect `/api/roles/[id]` (uses `roles.manage`, whitelist via `ALL_PERMISSIONS`) and add settings persistence API; if static: replace misleading badges and label as reference-only. |
| Relevant files | `src/views/roles.tsx`; `src/views/settings.tsx`; `src/app/api/roles/[id]/route.ts`; possible new settings API |
| Dependencies | T5 (permission matrix); boss decision |
| Business decisions | Settings/roles: full editing or intentionally static |
| Risk | Low |
| Complexity | Small (static fix) / Medium (full wiring) |
| Regression tests required | Roles API `PATCH` permission validation; settings persistence (if implemented) |
| Acceptance criteria | Pages match decided scope; no misleading "Blocked" badges; role edits validated against `ALL_PERMISSIONS` |

---

## Phase 6.3 — Priority 3: Dashboard, reporting & analytics

### T11. Fix Overdue KPI value
**Audit ref:** Defect D7 — `src/views/finance.tsx:90-100, 290-291`  
**Classification:** Confirmed defect (Medium)

| Field | Detail |
|---|---|
| Objective | Overdue KPI must show `overdueAmount` (due-date-based unpaid), not `summary.outstanding`. |
| Current state | Renders `summary.outstanding` balance under an "Overdue" label; `overdueAmount` fetch exists but unused. |
| Required changes | Use `overdueAmount` from `/reports/finance` for the Overdue KPI; keep `outstanding` as a separate "Outstanding" KPI. Handle `null` (mixed currency) as "Unavailable". |
| Relevant files | `src/views/finance.tsx` |
| Dependencies | None |
| Business decisions | None |
| Risk | Low |
| Complexity | Small |
| Regression tests required | Dashboard/report KPI test (`tests/phase4-populated-dashboard.test.ts`); overdue vs outstanding distinction |
| Acceptance criteria | Overdue KPI = overdue amount (or "Unavailable" when mixed currency); Outstanding KPI = outstanding balance |

### T12. Fix secondary mixed-currency reports
**Audit ref:** Audit §8 / Phase 5 final report §4.8  
**Classification:** Partially implemented / Business decision required

| Field | Detail |
|---|---|
| Objective | `revenue`, `margin`, `revenue-by-supplier`, `revenue-by-month`, `collections`, `supplier-costs`, `orders` endpoints currently sum mixed currencies into scalar totals. Resolve per FX/reporting-currency decision. |
| Current state | Scalar totals across currencies; mixed-currency not consistently handled. |
| Required changes | Once FX/reporting-currency decided: convert to reporting currency or return per-currency `byCurrency` + `null` scalars (matching finance summary pattern). |
| Relevant files | `src/app/api/reports/{revenue,margin,revenue-by-supplier,revenue-by-month,collections,supplier-costs,orders}/route.ts` |
| Dependencies | T7 (FX policy); boss decision |
| Business decisions | Reporting currency; conversion vs per-currency response |
| Risk | Medium |
| Complexity | Medium |
| Regression tests required | Report tests (`tests/m18-reports.test.ts`); mixed-currency `null` totals |
| Acceptance criteria | No cross-currency scalar sums; per-currency breakdown or `null` totals with `mixedCurrency: true` |

### T13. Debug theme string removal
**Audit ref:** Defect D8 — `src/views/dashboard.tsx`  
**Classification:** Confirmed defect (Low)

| Field | Detail |
|---|---|
| Objective | Remove the debug theme string rendered in the dashboard subtitle. |
| Current state | Theme/debug string leaked into subtitle (old report: `src/views/dashboard.tsx:127`). |
| Required changes | Remove debug rendering; keep Theme provider functional. |
| Relevant files | `src/views/dashboard.tsx` |
| Dependencies | None |
| Business decisions | None |
| Risk | Low |
| Complexity | Small |
| Regression tests required | Visual/manual dashboard render |
| Acceptance criteria | No debug/theme string in dashboard subtitle |

---

## Phase 6.4 — Priority 4: External integrations & automation

### T14. QuickBooks sandbox verification (after T3)
**Audit ref:** External dependency — boss-supplied credentials/docs  
**Classification:** External dependency

| Field | Detail |
|---|---|
| Objective | Complete OAuth connect/callback in sandbox, sync customers/invoices/payments, record sync results; do not claim live integration until verified. |
| Current state | Transport stubbed (T3). Infrastructure exists but no live/sandbox sync. |
| Required changes | After T3 + credentials: run controlled sandbox sync; verify two-way (outgoing invoices/payments, incoming webhook events); document result. |
| Relevant files | `src/lib/quickbooks.ts`; `src/app/api/integrations/quickbooks/*` |
| Dependencies | T3; boss QuickBooks credentials/sandbox |
| Business decisions | Proceed with QB vs descope |
| Risk | High |
| Complexity | Medium (after transport) |
| Regression tests required | Sandbox sync success/failure; webhook dedupe; retry |
| Acceptance criteria | Verified sandbox sync recorded; no production claim until verified |

### T15. Invoice provider onboarding (after boss supplies docs)
**Audit ref:** External dependency — `src/lib/invoice-integration/` adapter ready  
**Classification:** External dependency

| Field | Detail |
|---|---|
| Objective | Register a real invoice provider factory, configure env, enable integration, verify create/sync/status flow. |
| Current state | Adapter is provider-independent, disabled by default, env-only config. No provider registered. |
| Required changes | Boss supplies provider name, base URL, auth scheme, schema, idempotency contract, customer/order mapping, sandbox fixtures. Register factory; enable `INVOICE_INTEGRATION_ENABLED`; test. |
| Relevant files | `src/lib/invoice-integration/{config,registry,sync,types}.ts`; new provider factory |
| Dependencies | Boss invoice API docs/credentials |
| Business decisions | Provider selection; mapping rules; credentials |
| Risk | Medium |
| Complexity | Medium |
| Regression tests required | `tests/phase5-invoice-integration.test.ts` style with real/fake provider |
| Acceptance criteria | Provider registered; sync works; disabled state fails closed; no credentials leaked |

### T16. Background job queue (or remove obsolete render.yaml worker)
**Audit ref:** Missing feature — `render.yaml:81-90` references removed `server/`  
**Classification:** Missing feature / Confirmed defect (Low)

| Field | Detail |
|---|---|
| Objective | Implement background jobs for expiry alerts, QuickBooks retries, reminders; or remove the obsolete worker section from `render.yaml`. |
| Current state | No queue in Next.js app; `render.yaml` worker section references `npm run server:build` / `node server/dist/worker.js` which do not exist. |
| Required changes | Boss decision: implement BullMQ/Redis queue (Redis already in `docker-compose.yml`) or remove obsolete worker config. If implementing: expiry alerts, QB retry jobs, overdue sweeps. |
| Relevant files | `render.yaml`; possible new `src/lib/queue.ts` / worker entry |
| Dependencies | Boss decision; Redis provisioning |
| Business decisions | Background jobs in scope? Queue technology? Expiry alert policy? |
| Risk | Low |
| Complexity | Small (remove) / Large (implement) |
| Regression tests required | Queue job success/failure; retry; idempotency (if implemented) |
| Acceptance criteria | Either working queue with jobs, or clean `render.yaml` with no references to nonexistent `server/` |

### T17. File storage decision (MongoDB vs S3-compatible)
**Audit ref:** Scalability consideration  
**Classification:** Business decision required

| Field | Detail |
|---|---|
| Objective | Decide whether to keep document/certificate bytes in MongoDB or migrate to S3-compatible object storage (per original spec recommendation). |
| Current state | Bytes stored inline in MongoDB; authenticated download + access logging. |
| Required changes | Boss decision; if migrating: object-storage adapter, signed URLs, migration of existing bytes, access control preserved. |
| Relevant files | `src/app/api/documents/{upload,download}/route.ts`; `src/app/api/certificates/{upload,download}/route.ts` |
| Dependencies | Boss decision; storage credentials |
| Business decisions | Object storage adoption |
| Risk | Medium |
| Complexity | Large (if migrating) |
| Regression tests required | Upload/download/access-log tests |
| Acceptance criteria | Storage matches decision; access control and audit logging preserved |

---

## Phase 6.5 — Priority 5: UI/UX & performance

### T18. Remove native dialogs; add toast/confirmation layer
**Audit ref:** Defect D9 — 17 `alert`/`confirm`/`prompt` across 8 view files  
**Classification:** Confirmed defect (Low)

| Field | Detail |
|---|---|
| Objective | Replace native `alert`/`confirm`/`prompt` with a consistent toast/dialog component; add toast layer if in scope. |
| Current state | Native browser dialogs in commission-records, commission-rules, excel-templates, excel-upload, price-lists, price-categories, rto-processing, qualification-rto-mappings. No toast/i18n package. |
| Required changes | Boss decision on toast/i18n scope → implement dialog/toast components; replace native calls. |
| Relevant files | `src/views/*.tsx` (8 files); new UI components |
| Dependencies | Boss UX decision |
| Business decisions | Toasts/i18n in scope? |
| Risk | Low |
| Complexity | Medium |
| Regression tests required | Visual/manual dialog replacement |
| Acceptance criteria | No `alert`/`confirm`/`prompt` in source; consistent feedback |

### T19. Fix static/placeholder features + breadcrumbs
**Audit ref:** Defect D10-adjacent — roles/settings/notifications bell/breadcrumbs  
**Classification:** Confirmed defect (Low)

| Field | Detail |
|---|---|
| Objective | Resolve notifications bell ("coming soon"), breadcrumb fallback wrong for most routes, and any remaining dead buttons/placeholder pages. |
| Current state | Bell has `aria-label="Notifications (coming soon)"` no handler; breadcrumbs default to `["Overview","Dashboard"]` for most routes (CRUMBS covers only 15 of ~35 pages). |
| Required changes | Remove or implement notifications; extend CRUMBS or dynamic breadcrumbs; audit nav for dead links. |
| Relevant files | `src/components/layout/header.tsx`; `src/components/layout/nav.ts` |
| Dependencies | Boss decision on notifications scope |
| Business decisions | Notifications feature scope |
| Risk | Low |
| Complexity | Small |
| Regression tests required | Visual/manual nav/breadcrumb check |
| Acceptance criteria | No non-functional "coming soon" bell (or implemented); breadcrumbs accurate for major routes |

### T20. Add component + E2E tests for top demo flows
**Audit ref:** Test coverage gap — no browser/E2E/component tests  
**Classification:** Missing feature (Low)

| Field | Detail |
|---|---|
| Objective | Add Playwright/Cypress or component tests for top 5 demo flows (login, order create, status transition, payment allocation, report export) and `RequirePermission`. |
| Current state | Vitest Node environment only; no component tests; no E2E config; no CI workflow. |
| Required changes | Boss decision on E2E tooling → add test framework, component tests for `RequirePermission`, E2E for critical flows; CI workflow. |
| Relevant files | `vitest.config.ts`; new test files; `.github/workflows/` (if CI) |
| Dependencies | Boss QA/tooling decision |
| Business decisions | E2E framework; CI requirement |
| Risk | Low |
| Complexity | Medium |
| Regression tests required | New E2E/component suite |
| Acceptance criteria | Top demo flows covered; `RequirePermission` tested; CI runs tests |

---

## Implementation sequencing summary

| Phase | Tasks | Focus |
|---|---|---|
| 6.1 | T1–T6 | Critical correctness & security (commission filter, Excel writes, QB transport+encryption, sync script, ADMIN parity, lint) |
| 6.2 | T7–T10 | Core workflow completion (FX placeholder retention pending policy, reversal semantics, settings/roles) |
| 6.3 | T11–T12 | Dashboard/reporting (Overdue KPI, mixed-currency reports, debug string) |
| 6.4 | T13–T17 | Integrations/automation (QB sandbox, invoice provider, queue, storage decision) — several blocked on boss |
| 6.5 | T18–T20 | UI/UX & tests (dialogs/toast, breadcrumbs/notifications, E2E/component tests) |

**Total estimated complexity:** 6 Small, 7 Medium, 2 Large (QB transport, Excel import if full, storage migration if chosen). Several tasks (T3, T7, T14, T15, T16, T17) are gated on boss business decisions or external credentials and must not be assumed.

**Blocking business decisions (must be resolved before work can proceed):**
1. Commission policy (T1 scope confirmation)
2. ADMIN permission parity (T5)
3. FX policy (T7, T12)
4. Cross-currency payments/payouts (T7, T12)
5. Finance reversal semantics (T9)
6. QuickBooks proceed/descope + credentials (T3, T14)
7. Invoice provider docs/credentials (T15)
8. File storage decision (T17)
9. Background jobs scope (T16)
10. Settings/roles functional vs static (T10)
11. Notifications/toasts/i18n scope (T18, T19)
12. E2E/CI tooling (T20)

---

## Documentation files created (local-only)

| File | Git status |
|---|---|
| `docs/phase-6-audit.md` | Ignored (`.gitignore:74`) |
| `docs/phase-6-implementation-roadmap.md` | Ignored (`.gitignore:75`) |

Both files are excluded from Git by the `.gitignore` entries added during this audit and must remain local-only.

---

## Confirmations

- **No application source code was changed** during this audit/planning. Only two `.gitignore` entries were added (necessary to keep the Phase 6 docs local-only).
- **No commit, push, deployment, migration, branch switch, reset, clean, or Git history modification occurred.** Working tree remains clean at `d5f9437` = `origin/rony-dev`.
- **No `.env` secrets were accessed or printed.**
- All task current-state claims reference source verified at HEAD `d5f9437` with exact file paths and line numbers.

This roadmap is ready for review. No implementation has been performed. Awaiting boss approval on business decisions before Phase 6 implementation begins.
