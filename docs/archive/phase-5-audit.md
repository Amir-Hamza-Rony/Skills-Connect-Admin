# Phase 5 — Source and Business Rule Audit

**Project:** Skills Connect Admin  
**Branch:** `rony-dev`  
**Baseline:** HEAD `145805a` (`fix(phase-4): complete role dashboards and test cleanup`), clean working tree  
**Audit date:** 2026-11-19  
**Audit type:** Read-only source, test, documentation and Git cross-check  
**Status:** Phase 5.1 complete

> **Integrity statement.** This audit did not modify application code, configuration, database records, branches, commits or existing documentation. No tests were executed during the audit and no `.env` secret values were read or reproduced. Current source on `rony-dev` is treated as authoritative where historical documents disagree.

---

## 1. Executive summary

Phase 5 started by re-verifying every inherited finding against current source. Two widely quoted Phase 2 defects are **no longer present**:

1. Monthly commission calculation now filters eligible orders by the rule/agent responsibility (`salesAgentId`, `sourceAgentId`, `rtoContactId`) at `src/app/api/commission-records/route.ts:231-270`.
2. The agent-commission report no longer queries orders and therefore no longer double-counts completed orders plus commission records; it aggregates stored approved/paid commission records at `src/app/api/reports/agent-commission/route.ts:105-150`.

A third stale finding is also corrected: `GET /api/finance/summary` no longer advertises currency conversion or adds mixed currencies. It returns per-currency values, `converted: false`, `mixedCurrency`, and `null` top-level totals when more than one currency is present (`src/app/api/finance/summary/route.ts:1-9, 66-106`).

However, the audit found new, higher-priority defects:

- A rule created through the supported commission-rule API does **not persist** `eligibleOrderStatuses`; calculation therefore sees an empty status list and produces zero commission.
- Commission rule end dates are stored as strings but compared to BSON dates; payout amount/currency is not tied to the approved record.
- Payments can be allocated to void invoices, and refund/reverse flows leave stale invoice statuses.
- Several reports aggregate invoices/payments without role ownership scoping or financial masking, and many still add different currencies into one scalar.
- No real FX provider exists; both order and commission conversion still use a silent `exchangeRate = 1` placeholder.
- No commission rate, eligibility rule, tier policy, FX provider, fallback rate, payout approval policy or rounding convention may be invented; these remain management decisions.

The five protected M0 helpers remain present. Phase 4 changed only their role-derivation line to use canonical `resolvePrimaryRole`; ownership fields, fail-closed behavior, masking lists and return structures were not weakened. Phase 5 must not modify these helpers further.

---

## 2. Confirmed business requirements and preservation rules

| Requirement | Current verified position |
|---|---|
| Next.js App Router | Preserved; all audited behavior is in `src/app/api/**`, `src/lib/**`, `src/middleware/**` and `src/views/**`. |
| Existing `skills_connect_admin` MongoDB database | Preserved; test infrastructure uses isolated per-file databases and never targets the production DB. |
| `clients` and `orders` collections | Remain authoritative. No `students` or `enrollments` collection exists; enrolment identifiers/counters use orders and `enrollment_sequences` only. |
| 21 `OrderStatus` values | Preserved at `src/lib/types.ts:180-201`; grouped vocabulary covers all 21 once. |
| `ALLOWED_TRANSITIONS` | Preserved at `src/app/api/orders/[id]/status/route.ts:12-49`; all 21 statuses are source keys; terminal states remain terminal. |
| Immutable price snapshots | Selling price, supplier cost, currency, fees, exchange rate and converted amount are written at order creation (`src/app/api/orders/route.ts:166-345`) and not rewritten by later PATCH/status/dimension routes. |
| Selling price separate from supplier cost | Preserved; supplier cost is resolved from active supplier route, not client input. |
| Multi-currency | `Currency` union supports AUD, BDT, USD, GBP, EUR, INR (`src/lib/types.ts:123`). Original currency and amount are retained. |
| Two-way QuickBooks architecture | OAuth/webhook/sync/reconciliation infrastructure remains unchanged. Its transport stub is outside Phase 5 scope. |
| Four roles | `SUPER_ADMIN`, `ADMIN`, `BDC`, `B2B_AGENT` (`src/lib/types.ts:7`, `src/lib/permissions.ts:11-76`). |
| Protected M0 helpers | `checkOrderAccess`, `getAccessibleClientIds`, `checkClientAccess`, `maskFinancialFields`, `filterOrdersByRole` remain in `src/middleware/auth.ts:139-251`; no ownership, masking or fail-closed logic was weakened. |
| No invented financial rules | Maintained in this audit. Rate, eligibility, tier, incentive, FX, approval and payout-authority decisions remain unresolved. |

---

## 3. Cross-check of prior findings

| Prior finding | Current source verdict | Evidence |
|---|---|---|
| Eligible orders not filtered by agent/responsibility | **Fixed in Phase 4** | `commission-records/route.ts:231-270` maps responsibility to order ownership field and matches ObjectId or legacy string IDs. |
| Agent commission report double-counts | **Fixed in Phase 4** | `reports/agent-commission/route.ts:105-150` reads commission records only; no order query remains. |
| Finance summary claims conversion but does not convert | **Comment/API corrected in Phase 4** | `finance/summary/route.ts:1-9, 91-106` states no conversion, returns `null` mixed-currency totals and `converted: false`. |
| `exchangeRate = 1` placeholder | **Still present** | `orders/route.ts:275-281`; `commission-records/route.ts:291-305`. |
| ADMIN permission gaps | **Still present** | `permissions.ts:38-59` lacks `commissions.manage`, `qb.retry`, `qb.manage`, `finance.reconcile`; test helpers fabricate a broader ADMIN token. |
| Broken RBAC sync script | **Fixed in Phase 4** | `scripts/sync-rbac-permissions.mjs` was corrected and committed in `145805a`. |
| MongoDB teardown/orphans | **Fixed in Phase 4** | `tests/global-setup.ts` provides supported Vitest `setup()`/`teardown()`, one shared replica set and memoized forced cleanup. |
| Stale audit claims that report double count persists | **Stale documentation** | `docs/FULL-PROJECT-AUDIT-AND-PRESENTATION-SUMMARY.md:463, 548, 651-653, 716-721` contradicts current source. It is retained locally but must not be used as the Phase 5 baseline. |

---

## 4. Commission audit findings

### 4.1 Confirmed implemented functionality

- Rules support agent-or-responsibility exclusivity, tiers, commission currency, incentive fields, active/inactive status and draft/approved/rejected workflow.
- Calculation uses approved + active rules and checks effective dates (`commission-records/route.ts:194-212`).
- Responsibility attribution is explicit: `sales_closing → salesAgentId`, `certificate_source → sourceAgentId`, `rto_contact → rtoContactId` (`route.ts:236-240`); unsupported responsibility returns `400 UNSUPPORTED_RESPONSIBILITY`.
- One record is created per agent + period; sequential duplicate calculation returns `409` (`route.ts:165-181`).
- Approve/reject/payout status gates exist; payout uses a MongoDB transaction (`commission-payouts/route.ts:131-182`).
- Commission API routes and pages require `commissions.manage`; `SUPER_ADMIN` has the real matrix permission and bypass. `BDC`/`B2B_AGENT` are denied.
- The agent-commission report is admin-only, uses approved/paid records, separates `totalsByCurrency`, and returns `null` top-level totals for mixed currencies.

### 4.2 Confirmed technical defects

1. **Eligibility statuses are dropped by the rule API.** `POST` omits `eligibleOrderStatuses` from the inserted document (`masters/commission-rules/route.ts:287-302`); `PATCH` never handles it (`[id]/route.ts:121-246`); calculation falls back to `[]` (`commission-records/route.ts:227-229`). A UI-created rule therefore generates zero commission.
2. **Effective-date types are inconsistent.** `effectiveTo` is stored as an ISO string (`masters/commission-rules/route.ts:227-231, 291`) but compared to a BSON `Date` (`commission-records/route.ts:201`). `effectiveFrom` is normalized with `$dateFromString`; the two fields behave differently.
3. **Rule applicability is evaluated against `now`, not the requested period** (`commission-records/route.ts:194-208`). Historical/future-period calculation is unreliable.
4. **Rule selection is nondeterministic.** `rules[0]` is used with no sort, uniqueness or overlap handling (`route.ts:212`), so an agent-specific and responsibility-level rule can produce different results across runs.
5. **Period basis is only `createdAt`** (`route.ts:261`). Completion/certificate/payment date is never used; eligibility policy is unresolved.
6. **`eligibleOrderStatuses` is not validated** against the 21-value `OrderStatus` union before use.
7. **Approve/reject updates are not conditional on status** (`approve/route.ts:49,70`; `reject/route.ts:92,113`), allowing concurrent double transitions.
8. **Payout amount/currency is not tied to the record** (`commission-payouts/route.ts:106-129`), so a wrong-currency or wrong-amount payout can mark an approved record paid.
9. **No unique payout index exists** (`scripts/migrate-phase-5.mjs:63` uses `unique: false`); sequential duplicate prevention exists only in application code.
10. **Duplicate-calculation protection is not atomic** without the manually applied unique index; rejected records cannot be recalculated because the duplicate check ignores status.
11. **Agent report rows can mix currencies** (`agent-commission/route.ts:125,130-143`): `commissionCurrency` comes from the first record, while later records of another currency are added to the same row.
12. **`monthly-summary` includes all commission statuses**, including `calculated` (`reports/monthly-summary/route.ts:92-99`), contradicting the dashboard and agent report.
13. **Rejection reason is stored but not returned** by the reject route map function (`reject/route.ts:30-52` vs `:117-119`).
14. **FX placeholder**: when sale and commission currency differ, `exchangeRate = 1` and `convertedAmount = commissionAmount`; only the first order’s currency is considered (`commission-records/route.ts:291-305`).
15. **Real ADMIN accounts cannot use commission management.** `ADMIN` has `commissions.view` but not `commissions.manage`; all management APIs/pages require the latter. Test helpers grant synthetic ADMIN the missing permission, masking the gap.

### 4.3 Unresolved commission decisions

Exact order eligibility; period basis; cancelled/refunded exclusions; flat vs incremental tiers; tier precedence; rule validity relative to period; incentive criteria; commission currency conversion; approver/payout authority and segregation of duties; whether rejected records may be recalculated; mixed-currency agent row representation. These must not be invented.

---

## 5. Finance audit findings

### 5.1 Confirmed implemented functionality

- Invoice totals are computed server-side from line items (`amount × quantity + tax`) or from order selling price + fee total; client `total` is ignored.
- Payment allocation is transaction-safe, idempotent and rejects over-allocation.
- Reversed allocations are excluded from collected figures because consumers sum `allocatedAmount` and/or exclude `Refunded`/`Void` payments.
- `GET /api/finance/summary` now correctly refuses to add mixed currencies.
- Most report routes apply `applyFinancialVisibility` and role-based order scoping; the active dashboard masks its response and carries currency codes on KPIs.

### 5.2 Confirmed technical defects

1. **Void invoice allocation hole.** `POST /api/payments` does not reject a `Void` invoice (`payments/route.ts:171-196`) and its status recomputation can resurrect it to `Paid`/`Part Paid` (`:257-263`). Payments against void invoices remain counted as collected in finance summary and most reports; only `/api/reports/dashboard:194-227` excludes them.
2. **Refund leaves stale invoice state.** Refund only marks the payment `Refunded` (`payments/[id]/refund/route.ts:36-51`); invoice status and outstanding balance are not recomputed. A fully-paid invoice then disappears from `/api/reports/outstanding:22` despite a real balance.
3. **Reverse allocation corrupts lifecycle state.** Reversing the last allocation forces invoice status to `Draft`, even if the invoice was `Void`, `Sent` or `Overdue` (`reverse-allocation/route.ts:66-82`).
4. **Invoice/payment currency mismatch is allowed.** Payment currency is only validated as a known code (`payments/route.ts:98-105`); BDT can be numerically allocated to an AUD invoice. `exchangeRate` is stored but never used (`:126-137, 221-223`).
5. **Invoice fallback total can mix currencies.** `sellingPrice + feeTotal` is summed without checking fee currencies (`invoices/route.ts:129-138`; fee currencies at `orders/route.ts:304-312`).
6. **Invoice line items are unvalidated.** String/negative amounts can produce `NaN` or invalid totals (`invoices/route.ts:25-27, 129-138`).
7. **Invoice PATCH accepts arbitrary status**, bypassing the dedicated void endpoint and audit event (`invoices/[id]/route.ts:12, 73-93`).
8. **Cross-report ownership leaks.** `/api/reports/finance:25-35` and `/api/reports/monthly-summary:35-39, 60-83` scope orders but aggregate invoices/payments globally, so BDC can see business-wide totals.
9. **Masking gaps.** `/api/reports/outstanding:118-123` and `/api/reports/ageing:41` are reachable with `reports.view` (held by BDC/B2B_AGENT) but never call `applyFinancialVisibility`. `totalOutstanding`, `totalOverdue` and generic `amount` are also absent from the masking list (`financial-visibility.ts:40-53`).
10. **Mixed-currency scalar sums remain** in `finance`, `revenue`, `revenue-by-month`, `revenue-by-supplier`, `margin`, `ageing`, `collections`, `monthly-summary` totals, `supplier-costs` totals, `outstanding` totals and `clients` rows.
11. **Clients report double-counts invoiced** by adding order `sellingPrice` and invoice totals into the same currency bucket (`reports/clients/route.ts:74, 91`).
12. **Overdue definitions disagree.** Ageing uses only `status: "Overdue"`; dashboard uses any unpaid invoice past `dueDate`; finance report uses gross totals rather than net of payments.
13. **Report export can crash.** `reports/[type]/export/route.ts:140-148` treats a numeric `clients` count as row data for `finance`, producing a non-array passed to `.map`.
14. **Payment plans are disconnected from payments.** Instalment `paidAmount`/status is never updated by payment recording; the UI copy claiming automatic allocation is inaccurate.

### 5.3 Unresolved finance decisions

Void/refund reversal semantics; whether cross-currency payments must be rejected or converted; source and approval of any FX rate; unified overdue definition; whether unallocated receipts with positive allocated amounts are intended; who may see revenue by agent/client. These require management input.

---

## 6. Currency and exchange-rate audit findings

### 6.1 Confirmed implemented functionality

- Original order currency and amount are captured from the active price list or fallback selling price.
- Snapshot fields include `currency`, `exchangeRate`, `convertedAmount`, `additionalFees`, `feeTotal`, `supplierCostSnapshot`, price list/category and supplier route references.
- Later order PATCH/status/dimension routes do not mutate those fields.
- Finance summary and the active `/api/reports/dashboard` avoid cross-currency top-level totals.

### 6.2 Confirmed technical defects and risks

1. `orders/route.ts:275-281` sets `exchangeRate = 1` for non-AUD and `convertedAmount = resolvedSellingPrice`; there is no placeholder marker.
2. `commission-records/route.ts:291-305` repeats the placeholder when sale currency differs from commission currency.
3. No FX provider client, provider environment variable, `fx_rates` collection or refresh job exists. Payments accept an unverified client-supplied rate (`payments/route.ts:126-137, 221-223`).
4. Fee currencies are not checked against order currency before `feeTotal` is summed (`orders/route.ts:304-312`).
5. Supplier route currency is not snapshotted on the order; only a bare wholesale cost is stored (`orders/route.ts:195`), making margin comparisons unsafe across currencies.
6. No decimal precision or rounding policy exists; all arithmetic uses raw JavaScript `Number`.
7. `exchangeRate`/`convertedAmount` are not returned by the main order list/detail responses (`orders/route.ts:55-78`; `[id]/route.ts:42-64`).
8. Hardcoded `AUD` formatters remain in active and legacy views; mixed-currency `null` totals render as `AUD 0.00` in `views/finance.tsx:38-41, 279-299`.
9. Legacy dashboard components still sum mixed currencies client-side, though they are not mounted by the active `/dashboard` page.

### 6.3 Unresolved FX decisions

Whether to block non-AUD transactions until a certified rate is available; which provider to approve; rate timestamp/effective-time and fallback policy; historical treatment of records stored with silent rate `1`; whether reporting must remain strictly per-currency; precision and rounding per currency. No provider, fallback rate or conversion policy may be selected in Phase 5 without approval.

---

## 7. Reports and dashboard consistency

### 7.1 Confirmed implemented functionality

- Active dashboard data comes from one API, `/api/reports/dashboard`, through `src/lib/dashboard.ts`; no hardcoded KPI values were found in the active path.
- Dashboard KPIs carry currency codes and use `Intl.NumberFormat`; commission is shown only to SUPER_ADMIN, finance to admins.
- Dashboard finance values net allocations, exclude void invoices, compute overdue from due date net of payments, and include only approved/paid commission records.

### 7.2 Confirmed defects

1. `revenueOverTime` sums `sellingPrice` for all statuses, including Cancelled/Refunded, but is labelled “Revenue over time” (`reports/dashboard/route.ts:267-293`; `role-dashboard.tsx:388`). It is pipeline value.
2. `/api/reports/dashboard:113` reads `certificate-deliveries`, while delivery routes use `certificate_deliveries`; the certificate-delivered KPI normally reads an empty collection.
3. `monthly-summary` commission includes `calculated` records; `agent-commission` and dashboard exclude them.
4. `clients` report double-counts invoiced; several reports sum currencies directly; some aggregate payments on void invoices.
5. No regression test compares dashboard KPIs with underlying report endpoints on the same fixture.
6. Legacy/unmounted dashboard views still contain hardcoded AUD and client-side mixed-currency sums.

---

## 8. Security and RBAC verification

- Real matrix: SUPER_ADMIN has all 24 permissions; ADMIN lacks `commissions.manage`, `qb.retry`, `qb.manage`, `finance.reconcile`; BDC and B2B_AGENT have the same limited view/manage set for clients/orders/documents/reports.
- `withAuth` enforces permissions and bypasses only for SUPER_ADMIN. Commission routes additionally perform a local check with the same bypass.
- `commissions.view` is granted to ADMIN but never checked anywhere; commission management is effectively SUPER_ADMIN-only.
- Test helpers fabricate a 24-permission ADMIN token, so existing “ADMIN retains access” assertions do not reflect a real login.
- `financial-visibility.ts` checks every role claim and fails closed for B2B_AGENT; it is not a modification of the protected M0 helpers.
- Confirmed policy violations: `outstanding` and `ageing` do not apply financial visibility; generic `amount`, `totalOutstanding`, `totalOverdue` keys survive the current masking list.
- The five protected helpers remain structurally unchanged relative to M0 except for canonical role resolution added by the already-pushed Phase 4 commit. Phase 5 must not alter them.

---

## 9. Testing infrastructure baseline

- `tests/global-setup.ts` registers Vitest 5-compatible `setup()`/`teardown()`, starts one `MongoMemoryReplSet`, publishes a shared URI, and memoizes `stop({ doCleanup: true, force: true })`.
- `tests/setup.ts` assigns a unique database name per test file (`sca_test_w<worker>_<pid>_<uuid>`); `tests/helpers.ts` drops collections per test. Production `skills_connect_admin` is never used by tests.
- Recorded verification baseline from Phase 4: **19 test files / 242 tests passing**, typecheck PASS, lint warnings-only, build PASS; 0 MongoDB processes and 0 `mongo-mem-*` directories after cleanup.
- Known non-fatal shutdown notice: `A child-process didnt exit with signal "SIGINT"... SIGKILL`; post-run checks found no orphans.
- Known time-dependent assertion: `tests/phase4-populated-dashboard.test.ts:329` checks that serialized JSON does not contain `999`; ObjectId hex can occasionally contain that substring.
- Phase 5 coverage gaps: API-created commission rule → calculation; responsibility attribution; payout amount/currency; void allocation; refund/outstanding interaction; masking of outstanding/ageing; cross-endpoint dashboard/report consistency; non-null FX snapshots; dashboard certificate-delivery collection name.

---

## 10. Unresolved business decisions — do not implement by assumption

1. Commission eligibility statuses and whether the period is based on creation, completion, certificate issue or payment.
2. Cancelled/refunded order exclusion and incentive criteria.
3. Flat-per-deal vs incremental tiers, tier precedence and rule overlap policy.
4. Rule approval, payout authorization, segregation of duties and whether ADMIN receives `commissions.manage`.
5. Whether rejected commission records may be recalculated and how approved/paid records are amended.
6. FX provider, fallback rates, rate timestamp source, historical rate `1` treatment and conversion currency.
7. Reporting currency policy and precision/rounding per currency.
8. Whether cross-currency payments/payouts are rejected or converted.
9. Void/refund reversal semantics and a single overdue definition.
10. Who may see revenue by agent/client and whether unallocated receipts with positive allocated amounts are intended.

No code was written for these items during Phase 5.1.

---

## 11. Conclusion

Phase 5.1 is complete. The inherited commission attribution and double-count findings are fixed; the finance conversion comment is corrected. Phase 5 implementation should now address only confirmed technical defects that do not require new business policy. FX provider selection, commission rule policy, payout authority, and any conversion/rounding policy remain blocked pending management decisions and must be documented rather than guessed.
