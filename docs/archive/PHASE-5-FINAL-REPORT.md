# Phase 5 — Final Report

**Project:** Skills Connect Admin
**Branch:** `rony-dev`
**Baseline:** HEAD `145805a` (`fix(phase-4): complete role dashboards and test cleanup`), clean working tree at start
**Date:** 2026-11-19
**Status:** Implementation complete and verified. All changes are **uncommitted**; no commit, push, deploy, branch switch or reset was performed.

> Integrity statement: no `.env` secret values were read or reproduced. Tests used isolated per-file MongoDB databases (`sca_test_w<worker>_<pid>_<uuid>`) via `tests/global-setup.ts`; the production `skills_connect_admin` database was never used. No synthetic or test data was written to production. The five protected M0 helpers (`checkOrderAccess`, `getAccessibleClientIds`, `checkClientAccess`, `maskFinancialFields`, `filterOrdersByRole`) were not modified.

---

## 1. Initial findings

Phase 5.1 re-verified every inherited finding against current source (`docs/phase-5-audit.md`). Key results:

**Inherited issues already fixed in Phase 4 (not re-fixed here):**
- Commission calculation filters eligible orders by rule/agent responsibility (`salesAgentId`, `sourceAgentId`, `rtoContactId`).
- The agent-commission report aggregates stored approved/paid commission records only; it no longer double-counts completed orders plus commission records.
- `GET /api/finance/summary` correctly declares no conversion, returns per-currency values and `null` top-level totals for mixed currencies.

**Confirmed defects addressed in Phase 5:**

*Commission:*
1. `eligibleOrderStatuses` was dropped on rule create/update, so calculation saw an empty list and produced zero commission for UI-created rules.
2. `effectiveTo` was stored as an ISO string but compared to a BSON `Date`.
3. Rule applicability was evaluated against wall-clock `now`, not the requested commission period.
4. Rule selection used `rules[0]` with no sort or overlap handling (nondeterministic).
5. Eligibility statuses were not validated against the 21-value `OrderStatus` union.
6. Approve/reject updates were not conditional on the current status (concurrent double transitions possible).
7. Payout amount/currency was not tied to the approved commission record.
8. No unique payout index; duplicate prevention existed only in application code.
9. Agent report rows could mix currencies (first record's `commissionCurrency` labelled a summed row).
10. `monthly-summary` included `calculated` commission records, unlike the dashboard and agent report.
11. Rejection reason was stored but not returned.

*Finance / currency / reports:*
12. Payments could be allocated against `Void` invoices, and allocation status recomputation could resurrect a void invoice to `Paid`/`Part Paid`.
13. Payment currency was not checked against invoice currency (e.g. BDT allocated numerically to an AUD invoice).
14. Invoice line items were unvalidated (string/negative values could produce `NaN` or invalid totals).
15. Invoice `PATCH` accepted arbitrary status, bypassing the void endpoint and its audit event.
16. `reports/finance` and `reports/monthly-summary` scoped orders by role but aggregated invoices/payments globally, leaking business-wide totals to BDC.
17. `outstanding` and `ageing` never applied `applyFinancialVisibility`; `totalOutstanding`, `totalOverdue` and generic `amount` keys were missing from the masking list.
18. `outstanding` excluded `Paid` invoices, hiding real balances left by refunds.
19. The clients report double-counted invoiced amounts (order `sellingPrice` + invoice totals).
20. Report export treated a numeric `clients` count as row data and crashed on `.map`.
21. The dashboard read `certificate-deliveries` while delivery routes use `certificate_deliveries`, so the certificate-delivered KPI read an empty collection.
22. The dashboard chart labelled pipeline value (`sellingPrice`) as "Revenue over time"; mixed-currency `null` totals rendered as `AUD 0.00`.

**Still unfixed by design (require business decisions):** see §4.

---

## 2. Exact implementation

### 2.1 Commission correctness (Step 5.1)

- `src/app/api/masters/commission-rules/route.ts` and `[id]/route.ts`: added `normalizeEligibleStatuses()` validating against `ORDER_STATUS_GROUPS`; persist `eligibleOrderStatuses` on create and PATCH; include it in map/audit output; normalize `effectiveFrom`/`effectiveTo` to BSON `Date` (including legacy ISO-string inputs).
- `src/app/api/commission-records/route.ts`: import `ORDER_STATUS_GROUPS` / `OrderStatus`; compute rule applicability against the requested period (`start`/`end`) instead of `now`; support both BSON dates and ISO strings; fail closed with `ELIGIBILITY_NOT_CONFIGURED` for empty/unknown eligibility and `INVALID_ELIGIBILITY_STATUS` for unknown statuses; return `AMBIGUOUS_RULE` (`400`) when more than one approved rule applies instead of picking `rules[0]`.
- `src/app/api/commission-records/[id]/approve/route.ts` and `reject/route.ts`: status transitions are now conditional (`{ _id, status: "calculated" }`); a lost race returns `409 CONFLICT` instead of a silent success/400; `rejectionReason` is included in the reject response map.
- `src/app/api/commission-payouts/route.ts`: payout `amount` and `currency` must match the approved record's `commissionAmount` / `commissionCurrency` (tolerance `1e-6`) or the request is rejected with `400` and the explicit message "Payout amount and currency must match the approved commission record."
- `scripts/migrate-phase-5.mjs`: changed the `commission_payouts.commissionRecordId` index from non-unique to unique (`uniq_commission_payouts_recordId`).
- `src/app/api/reports/agent-commission/route.ts`: rows are grouped by `agentId` + currency so a row never sums different currencies; payouts are matched to the record's currency before being counted; `agentId` added to each row.
- `src/app/api/reports/monthly-summary/route.ts`: commission figures now include only approved/paid records.

### 2.2 Finance integrity and security (Step 5.2)

- `src/app/api/payments/route.ts`: reject allocation to a `Void` invoice (`INVOICE_VOID`, `400`); reject a payment whose currency differs from the invoice (`CURRENCY_MISMATCH`, `400`); never recompute a void invoice's status (no resurrection); both new error codes map to client `400` responses.
- `src/app/api/invoices/route.ts`: added `validateLineItems()` — finite, non-negative amount/quantity/taxAmount and line currency equal to invoice currency; invalid items return `INVALID_LINE_ITEM` / `CURRENCY_MISMATCH` (`400`). Server-side total computation is unchanged.
- `src/app/api/invoices/[id]/route.ts`: `PATCH` may only set `Draft` or `Sent`; other statuses (including `Void`, `Paid`, `Part Paid`, `Overdue`) return `INVALID_STATUS` (`400`), preserving the dedicated void endpoint and audit event.
- `src/lib/financial-visibility.ts`: extended the masking key list with `overdue`, `totalOutstanding`, `totalOverdue` and generic `amount`. Existing fail-closed, all-role-claim behavior is unchanged.
- `src/app/api/reports/outstanding/route.ts`: include `Paid` invoices but net allocations (so refund-related balances surface); permanently exclude `Void`; apply `applyFinancialVisibility`; add per-customer and report-level `mixedCurrency` flags with `null` totals when currencies are mixed; stable per-currency `byCurrency` data.
- `src/app/api/reports/ageing/route.ts`: apply `applyFinancialVisibility`; add per-bucket `byCurrency` maps, `mixedCurrency`, and `null` cross-currency totals; scope invoices to accessible orders (retained).
- `src/app/api/reports/finance/route.ts`: scope invoices/payments to the same role-accessible orders as the order KPIs; exclude payments linked to void invoices; compute per-currency buckets; expose `byCurrency`, `mixedCurrency` and `null` scalar totals when currencies are mixed; apply `applyFinancialVisibility`.
- `src/app/api/reports/monthly-summary/route.ts`: scope invoices/payments to accessible orders and exclude void-invoice payments.
- `src/app/api/reports/clients/route.ts`: removed the order-`sellingPrice` double count from `invoiced`; exclude payments linked to void invoices.
- `src/app/api/reports/[type]/export/route.ts`: added exported `extractRows()` that only accepts array row containers and converts `byCurrency` maps to per-currency rows; the finance export no longer passes a numeric `clients` count to `.map`.

### 2.3 Currency, labels and dashboard (Step 5.3)

- `src/app/api/reports/dashboard/route.ts`: fixed the collection name `certificate-deliveries` → `certificate_deliveries`.
- `src/components/dashboard/role-dashboard.tsx`: relabelled "Revenue over time" → "Pipeline value over time" and clarified the caption (order selling prices by month, grouped by currency; not invoiced or collected revenue). The data key `revenueOverTime` and API shape were left intact for compatibility.
- `src/views/finance.tsx`: `aud()` now renders `Unavailable` for `null`/non-finite values instead of `AUD 0.00`; the separate `/reports/finance` `overdueAmount` fetch preserves `null` (mixed currencies) instead of coercing to `0`.
- The `exchangeRate = 1` / `convertedAmount` placeholders in `src/app/api/orders/route.ts` and `src/app/api/commission-records/route.ts` were left unchanged: no FX provider, fallback rate or conversion policy was selected, and surfacing the placeholder as a real rate would invent meaning.

### 2.4 Tests

- `tests/phase5-commission.test.ts` (new, 7 tests): eligibility persistence/validation, BSON date/period rules, ambiguous/empty eligibility, conditional approve/reject, payout match, agent-report currency grouping, monthly-summary status filter.
- `tests/phase5-finance.test.ts` (new, 8 tests): void-invoice allocation rejection and no resurrection, payment/invoice currency mismatch, line-item validation, PATCH status whitelist, outstanding/ageing masking, finance/monthly-summary scoping, mixed-currency `null` totals, export row extraction.
- `tests/phase-2.test.ts`: seeded two eligible orders in the payout test so it remains valid under stricter commission validation.
- `tests/m18-reports.test.ts`: updated clients-report expectations from `10000/6000` to `5000/1000` after removing the double count.
- `tests/phase4-populated-dashboard.test.ts`: seeded certificate deliveries into the correct `certificate_deliveries` collection used by the API routes.

---

## 3. Files changed

Modified (24 source/test/script files):

```
scripts/migrate-phase-5.mjs
src/app/api/commission-payouts/route.ts
src/app/api/commission-records/[id]/approve/route.ts
src/app/api/commission-records/[id]/reject/route.ts
src/app/api/commission-records/route.ts
src/app/api/invoices/[id]/route.ts
src/app/api/invoices/route.ts
src/app/api/masters/commission-rules/[id]/route.ts
src/app/api/masters/commission-rules/route.ts
src/app/api/payments/route.ts
src/app/api/reports/[type]/export/route.ts
src/app/api/reports/ageing/route.ts
src/app/api/reports/agent-commission/route.ts
src/app/api/reports/clients/route.ts
src/app/api/reports/dashboard/route.ts
src/app/api/reports/finance/route.ts
src/app/api/reports/monthly-summary/route.ts
src/app/api/reports/outstanding/route.ts
src/components/dashboard/role-dashboard.tsx
src/lib/financial-visibility.ts
src/views/finance.tsx
tests/m18-reports.test.ts
tests/phase-2.test.ts
tests/phase4-populated-dashboard.test.ts
```

Added (5 files, all tracked intentionally):

```
docs/phase-5-audit.md
docs/phase-5-implementation-plan.md
docs/PHASE-5-FINAL-REPORT.md
tests/phase5-commission.test.ts
tests/phase5-finance.test.ts
```

`tsconfig.tsbuildinfo` is regenerated by typecheck/build and shows as modified; it is a local build artifact, not an intentional source change. No `.env`, production data, or internal/local-only artifacts were added.

---

## 4. Business decisions still required

No implementation assumed an answer to any of these:

1. **Commission policy:** exact eligible statuses and period basis (creation vs completion vs certificate/payment date); cancellation/refund exclusions; flat-per-deal vs incremental tiers and tier precedence; rule-overlap precedence; incentive criteria; rule approval and payout authority/segregation of duties; whether rejected records may be recalculated or approved/paid records amended; mixed-currency agent row presentation policy.
2. **ADMIN permissions:** ADMIN lacks `commissions.manage`, `qb.retry`, `qb.manage` and `finance.reconcile`. Test helpers fabricate a broader ADMIN token that masks this. Permission parity was **not** granted — requires management approval.
3. **FX policy:** provider, fallback rates, historical treatment of records stored with silent rate `1`, reporting currency, conversion timing, precision and rounding per currency. No provider/fallback/conversion was introduced.
4. **Cross-currency handling:** whether cross-currency payments/payouts should be converted instead of rejected; whether a reporting currency with certified rates is required.
5. **Finance lifecycle:** full void/refund reversal semantics; whether reversing an allocation should restore the prior non-payment invoice status (the existing "Draft" behavior is codified in `tests/phase-4.test.ts:249`); a single unified overdue definition (ageing uses `status: "Overdue"`, dashboard uses due-date-based unpaid); treatment of unallocated receipts that still carry positive allocations.
6. **Visibility:** who may see revenue by agent/client; whether payment-plan instalments should auto-allocate on payment (current UI copy is inaccurate, left unchanged).
7. **Data snapshots:** supplier-route currency and additional-fee currency validation/snapshotting on orders (fee totals and margin comparisons can still mix currencies); surfacing placeholder `exchangeRate`/`convertedAmount` in order list/detail APIs.
8. **Secondary reports:** `revenue`, `margin`, `revenue-by-supplier`, `revenue-by-month`, `collections`, `supplier-costs` and `orders` still sum mixed currencies into scalar totals; resolving these needs either a reporting-currency decision or a per-currency response-shape change across those endpoints.

---

## 5. Test results

Verification commands and outcomes (final run on 2026-11-19):

| Command | Result |
|---|---|
| `npm test -- --reporter=dot` | **PASS** — 21 test files, **257 tests passed** (13.59 s) |
| `npm run typecheck` | **PASS** — route types generated, `tsc --noEmit` clean |
| `npm run lint` | **PASS** — warnings only (pre-existing unused imports/unused vars and React fast-refresh notices); no errors |
| `npm run build` | **PASS** — Next.js 16.4.5 production build, 97 static pages generated |

Targeted groups run during implementation (all passing):
- Commission group: `phase5-commission`, `phase-2`, `phase-5`, `security-hotfix` — 49 tests.
- Finance integrity: `phase5-finance`, `phase-4`, `phase-0` — 45 tests.
- Finance scoping/report set (11 suites) — 125 tests.
- Post-label-change affected set (5 suites) — 34 tests.

Notes:
- The known non-fatal shutdown notice `A child-process didnt exit with signal "SIGINT"... using "SIGKILL"` appears after the full run; post-run checks found no orphaned processes or temp directories.
- `tests/global-setup.ts` and isolated per-file MongoDB databases were preserved unchanged.
- Post-run cleanup: `NO_MONGOD_PROCESSES`, `NO_MONGO_MEM_DIRS`.

---

## 6. C: free space (before / after)

| Point | Free bytes | Approx. |
|---|---:|---:|
| Before the Phase 5 testing cycle (baseline) | 35,068,452,864 | ~32.7 GiB |
| After the commission verification cycle | 38,252,105,728 | ~35.6 GiB |
| After final full verification | 38,434,234,368 | ~35.8 GiB |

Net change across the full Phase 5 testing cycle: **+3,365,781,504 bytes (~3.1 GiB) free**. No low-disk condition; temp databases were cleaned up after each run.

---

## 7. Deployment limitations

- **Nothing was committed, pushed or deployed.** All changes remain uncommitted on `rony-dev` at baseline `145805a`; explicit instruction is required before any Git or deployment action.
- **Migration must be applied deliberately.** `scripts/migrate-phase-5.mjs` changes `commission_payouts.commissionRecordId` to a unique index. On an existing database, this will fail if duplicate payout records already exist; those must be reviewed before running the migration. The script is not run by tests.
- **Eligibility is fail-closed.** Existing commission rules that lack `eligibleOrderStatuses` will now return `ELIGIBILITY_NOT_CONFIGURED` on calculation instead of silently producing zero. Rules must be configured with valid statuses before commission calculation is used in production.
- **Ambiguous rules are rejected.** Multiple applicable approved rules now produce `AMBIGUOUS_RULE`; rule data must be de-duplicated or a precedence policy approved.
- **Approve/reject now return `409 CONFLICT`** on a lost race instead of a `400`/silent success; clients should handle 409.
- **Payouts require exact amount/currency match** with the approved record; historical payout workflows that relied on mismatched values will be rejected.
- **Cross-currency payments are rejected** (`CURRENCY_MISMATCH`) until an FX policy exists; clients must send the invoice currency.
- **Mixed-currency reports now return `null` totals** plus `byCurrency` maps and `mixedCurrency: true`; report consumers must handle `null` rather than treating it as zero. UI KPIs render "Unavailable" for these cases.
- **Dashboard chart label changed** from "Revenue over time" to "Pipeline value over time"; the API field `revenueOverTime` was not renamed.
- **The `exchangeRate = 1` placeholders remain.** No production conversion is available; do not interpret stored `convertedAmount` values as certified conversions.
- **Known flaky assertion:** `tests/phase4-populated-dashboard.test.ts:329` checks that serialized JSON does not contain `999` and can fail on an ObjectId hex substring; it passed on the final run.
- **Lint warnings** are pre-existing and non-blocking; they were not cleaned up in Phase 5 to avoid unrelated churn.

---

## 8. Finalization: provider-independent invoice integration and finance reconciliation

### 8.1 Internal invoice/payment system

No internal behaviour was replaced or gated behind an external service. Invoice create/edit/view, line items, server-computed totals, status transitions, partial payments, allocation, idempotency, void handling, currency guards and role scoping continue to run entirely inside this application. The new integration layer is additive and disabled by default.

### 8.2 Provider-independent adapter

New module `src/lib/invoice-integration/`:

- `types.ts` — `ExternalInvoiceProvider`, neutral `InvoiceSyncInput`/`InvoiceSyncResult`, typed `InvoiceIntegrationError`.
- `config.ts` — environment-only configuration, disabled by default. Supported variables: `INVOICE_INTEGRATION_ENABLED`, `INVOICE_INTEGRATION_PROVIDER`, `INVOICE_INTEGRATION_BASE_URL`, `INVOICE_INTEGRATION_API_KEY`, `INVOICE_INTEGRATION_TIMEOUT_MS`.
- `registry.ts` — explicit provider registration; **no provider is bundled**. Unregistered/disabled states fail closed.
- `sync.ts` — request mapping, atomic in-flight claim, timeout, retry-safe idempotency key, external id/status persistence, and append-only `invoice_sync_attempts` log.

Invoice documents now carry an `external` sub-document: `status` (`Not Synced`/`Pending`/`Synced`/`Failed`), `provider`, `externalInvoiceId`, `idempotencyKey`, `attempts`, `lastAttemptAt`, `lastSyncedAt`, `lastError`. The list/detail APIs expose these fields. New endpoint: `GET|POST /api/invoices/[id]/sync` (requires `finance.view` / `finance.manage`). Void invoices are rejected (`INVOICE_VOID`).

Duplicate prevention: a `Synced` invoice is never re-sent; a stable `invoice-sync:<local id>` key is reused on retries; concurrent syncs are guarded by an atomic status claim (`SYNC_IN_PROGRESS`). No provider response or credential is returned to clients.

**Readiness:** the adapter contract is ready and covered by tests using an injected fake provider. **Live integration is not complete and is not claimed** — no provider, endpoint, credential or undocumented behaviour was invented. It remains blocked on the boss-supplied provider documentation and credentials.

### 8.3 Collection definitions (reconciled and documented)

`src/lib/finance-classification.ts` is now the single classifier used by `/finance/summary`, `/reports/finance`, `/reports/clients`, `/reports/monthly-summary` and the dashboard finance KPIs:

- `collected` — payments allocated to a **live** (non-void) invoice.
- `unallocated` — receipts with **no invoice link**, reported as a separate field (top level and per currency).
- Payments to a void invoice, and `Void`/`Refunded` payments, are excluded from both.

Buffer rules were not added: unallocated receipts never reduce invoice `outstanding`, and no cross-currency total is produced.

### 8.4 Finance UI currency display

`src/lib/money-format.ts` centralises currency-aware formatting. `src/views/finance.tsx` no longer prefixes every amount with `AUD`; each invoice, payment, order and instalment uses its own currency, and the summary renders both KPIs and a per-currency breakdown (including unallocated). Mixed-currency `null` totals still render as "Unavailable".

### 8.5 Security

`applyFinancialVisibility` now also hides `unallocated`/`unallocatedAmount` from B2B_AGENT (and unknown roles). No protected M0 helper was modified; role scoping, masking and immutable pricing snapshots are unchanged.

### 8.6 Regression tests added

- `tests/phase5-invoice-integration.test.ts` — disabled/unregistered providers, request mapping, external id/status persistence, duplicate prevention, failed-attempt retry with stable idempotency key, attempt log, void rejection, GET state.
- `tests/phase5-finance.test.ts` — unallocated receipts excluded from `collected` but reported consistently across `/finance/summary`, `/reports/finance` and `/reports/clients`; B2B masking of `unallocated`; currency-aware formatting.
- `tests/phase4-populated-dashboard.test.ts` — updated dashboard finance expectation: unallocated receipt is separate from collected, with a dedicated KPI.

### 8.7 Remaining boss-provided API dependencies

Still required before a live integration can be declared complete:

1. Provider name, base URL, authentication scheme and credential provisioning.
2. Invoice create/update request schema, response schema and idempotency contract.
3. External invoice identifier semantics and error/retry codes.
4. Customer/order mapping rules (which local fields map to provider customer identifiers).
5. Tax/code and line-item mapping rules, if the provider requires them.
6. Sandbox access and success/failure test fixtures.

Until then, the only supported state is integration **disabled** or **not registered**; both fail closed.
