# Phase 5 — Implementation Plan

**Project:** Skills Connect Admin  
**Branch:** `rony-dev`  
**Baseline:** HEAD `145805a`, clean working tree  
**Plan date:** 2026-11-19  
**Status:** Implementation complete and verified (see §6); no commit, push or deploy performed

> This plan is based on `docs/phase-5-audit.md` and fresh source verification. It deliberately does not choose FX providers, fallback rates, commission rates, eligibility policies, tier rules, incentive criteria, payout approval policy or rounding conventions. Those are management decisions documented in §4.

---

## 1. Confirmed business requirements

- Preserve Next.js App Router, the existing `skills_connect_admin` database, `clients`/`orders`, 21 `OrderStatus` values, `ALLOWED_TRANSITIONS`, immutable order price snapshots, separate selling price and supplier cost, multi-currency support, and the two-way QuickBooks architecture.
- Keep the four canonical roles: `SUPER_ADMIN`, `ADMIN`, `BDC`, `B2B_AGENT`.
- Do not weaken `checkOrderAccess`, `getAccessibleClientIds`, `checkClientAccess`, `maskFinancialFields` or `filterOrdersByRole`. Phase 5 must not edit them at all.
- Never add amounts in different currencies directly. Preserve original currency, original amount, historical rate snapshot and converted amount where supported.
- Never seed production records or use production data in tests.
- Keep internal/local-only reports out of GitHub according to `.gitignore`; the three required Phase 5 documents use new tracked names and are not currently ignored.

---

## 2. Existing implemented functionality

| Area | Current state |
|---|---|
| Commission attribution | Fixed: rule responsibility maps to `salesAgentId`, `sourceAgentId` or `rtoContactId`. |
| Agent commission report | Fixed: aggregates stored approved/paid commission records only; no order double count. |
| Commission workflow | Calculate → approve/reject → transactional payout; duplicate calculation and payout checks exist. |
| Finance summary | Per-currency only; mixed currencies produce `null` totals and `converted: false`. |
| Payment allocation | Transactional, idempotent and over-allocation protected. |
| Dashboard | Active `/api/reports/dashboard` is scoped, masked, per-currency and has no hardcoded KPI values. |
| RBAC | Static role matrix, server-side guards and financial visibility helper are in place. |
| Tests | 19 files / 242 tests; isolated per-file MongoDB databases; shared replica set with awaited teardown. |

---

## 3. Technical defects to correct

These are confirmed implementation defects, not business-policy changes.

### 3.1 Commission

- Persist `eligibleOrderStatuses` on rule create and update.
- Normalize `effectiveFrom`/`effectiveTo` to consistent BSON dates.
- Evaluate rule applicability against the requested commission period rather than wall-clock `now`.
- Replace nondeterministic `rules[0]` selection with an explicit, deterministic outcome that fails closed when multiple applicable rules exist; do not invent a precedence policy.
- Make approve/reject updates conditional on the current `calculated` status.
- Return the stored rejection reason.
- Tie payout amount and currency to the approved commission record; reject mismatches.
- Add a unique index on `commission_payouts.commissionRecordId` and make duplicate calculation protection atomic.
- Ensure `monthly-summary` includes only approved/paid commission records.
- Ensure agent report rows never mix currencies in a single `commissionCurrency` field.

### 3.2 Finance

- Reject allocation to void invoices and never resurrect a void invoice.
- Recompute invoice status after refund and reverse allocation without corrupting prior non-payment lifecycle states.
- Exclude payments linked to void invoices from all collected/outstanding aggregates, consistent with the dashboard.
- Validate invoice line items (finite, non-negative amount/quantity/tax; currency consistency).
- Restrict invoice PATCH status changes so the void endpoint and audit event cannot be bypassed.
- Reject payment/invoice and payout/record currency mismatches until an approved FX policy exists.
- Apply `applyFinancialVisibility` to `outstanding` and `ageing`; extend the masking list for `totalOutstanding`, `totalOverdue` and report-specific amount keys.
- Apply order ownership scoping to invoice/payment aggregation in `reports/finance` and `reports/monthly-summary`.
- Replace cross-currency scalar sums with per-currency buckets and `null`/unavailable top-level totals.
- Remove the clients-report double count and repair finance/revenue/margin export row extraction.
- Clarify or correct the payment-plan instalment UI copy; do not invent automatic allocation behavior.

### 3.3 Currency

- Keep the existing snapshot fields unchanged; store a non-placeholder historical rate only when an approved source exists.
- Until an FX source is approved, do not add rates, fallbacks or converted totals; ensure reports expose per-currency values and unavailable aggregate totals instead.
- Snapshot or validate the supplier-route and additional-fee currencies so fee totals and margins cannot silently mix currencies.
- Surface existing `exchangeRate`/`convertedAmount` snapshot fields in order APIs without rewriting history.
- Correct currency labels in active views, including the `null` mixed-currency totals currently rendered as `AUD 0.00`.

### 3.4 Reports and dashboard

- Use approved/paid commission records consistently in every report.
- Fix the dashboard certificate-delivery collection name (`certificate_deliveries`).
- Relabel revenue-over-time as pipeline value, or change its source only after business confirmation.
- Add regression tests that compare dashboard KPIs with underlying report/finance APIs on one fixture.
- Remove hardcoded aggregated values from any dashboard component that remains mounted.

### 3.5 RBAC

- Do not grant ADMIN missing permissions without approval.
- Derive test tokens from `ROLE_PERMISSIONS` instead of hardcoding 24 permissions, and add real-ADMIN negative tests.
- Add BDC/B2B masking tests for `outstanding` and `ageing`.
- Preserve canonical role normalization and fail-closed financial visibility.

---

## 4. Unresolved business decisions

No implementation will assume answers to these:

1. Exact commission eligibility and commission-period basis.
2. Cancelled/refunded exclusions, tiers, tier precedence and incentives.
3. Rule overlap precedence and effective-date policy relative to historical periods.
4. Who may approve rules/records/payouts and whether ADMIN gets `commissions.manage`.
5. Whether rejected records can be recalculated or paid records amended.
6. FX provider, fallback rates, historical `1` rates, reporting currency and conversion timing.
7. Precision/rounding per currency.
8. Whether cross-currency payments/payouts are rejected or converted.
9. Void/refund reversal semantics and a unified overdue definition.
10. Revenue-by-agent/client visibility and treatment of unallocated receipts with positive allocations.

Where a decision is required, implementation must either preserve the current safe behavior and return an explicit unavailable/error response, or remain unimplemented and be listed in the final report.

---

## 5. Proposed implementation steps

### Step 5.0 — Documentation baseline (complete)

- Create `docs/phase-5-audit.md` and this plan.
- Cross-check every inherited finding against current source.
- No code changes or tests run during the audit.

### Step 5.1 — Commission correctness (small change group)

Files likely involved:

- `src/app/api/masters/commission-rules/route.ts`
- `src/app/api/masters/commission-rules/[id]/route.ts`
- `src/app/api/commission-records/route.ts`
- `src/app/api/commission-records/[id]/approve/route.ts`
- `src/app/api/commission-records/[id]/reject/route.ts`
- `src/app/api/commission-payouts/route.ts`
- `src/app/api/reports/agent-commission/route.ts`
- `src/app/api/reports/monthly-summary/route.ts`
- `scripts/migrate-phase-5.mjs`
- `tests/phase-2.test.ts`, new Phase 5 regression test file

Acceptance:

- An API-created rule with eligible statuses calculates the expected amount.
- A rule with an end date works consistently with the requested period.
- Multiple applicable rules do not silently select one arbitrarily.
- Approve/reject cannot race; payout matches record amount/currency.
- Agent report rows are currency-correct and monthly-summary excludes `calculated`.

### Step 5.2 — Finance integrity and security (small change group)

Files likely involved:

- `src/app/api/invoices/route.ts`, `[id]/route.ts`, `[id]/void/route.ts`
- `src/app/api/payments/route.ts`, `[id]/refund/route.ts`, `[id]/reverse-allocation/route.ts`
- `src/app/api/finance/summary/route.ts`
- `src/app/api/reports/finance/route.ts`, `outstanding/route.ts`, `ageing/route.ts`, `monthly-summary/route.ts`, `clients/route.ts`, `[type]/export/route.ts`
- `src/lib/financial-visibility.ts`
- `tests/phase-0.test.ts`, `tests/phase-4.test.ts`, `tests/security-hotfix.test.ts`, new Phase 5 regression test file

Acceptance:

- Void invoices cannot receive payments or be resurrected.
- Refund/reverse allocations restore correct outstanding and preserve non-payment status.
- Void-invoice payments are excluded everywhere.
- Cross-currency values are never summed into a presented total.
- BDC cannot see another owner’s finance aggregates; B2B cannot see unmasked outstanding/ageing amounts.

### Step 5.3 — Currency and labels (small change group)

Files likely involved:

- `src/app/api/orders/route.ts`, `orders/[id]/route.ts`
- `src/views/finance.tsx`, `reports.tsx`, `order-detail.tsx`, `client-profile.tsx`
- Active dashboard components where currency labels are rendered
- `src/app/api/reports/dashboard/route.ts` for the collection-name fix

Acceptance:

- Historical snapshots are unchanged.
- Non-supported conversion paths report unavailable rather than `AUD 0.00`.
- KPI/report currency codes match the underlying data.
- No provider, fallback rate or rounding convention is invented.

### Step 5.4 — Verification

After each major change group, run targeted tests. After all changes:

- `npm test -- --reporter=dot`
- `npm run typecheck`
- `npm run lint`
- `npm run build`
- Verify no MongoDB processes remain.
- Verify no `mongo-mem-*` directories remain.
- Record C: free space before and after the testing cycle.
- Preserve `tests/global-setup.ts` and isolated per-test-file databases.

### Step 5.5 — Documentation

- Update `docs/phase-5-audit.md` if source changes invalidate an audit claim.
- Keep this plan current with implemented vs deferred items.
- Create `docs/PHASE-5-FINAL-REPORT.md` with initial findings, exact changes, files changed, business decisions still required, test results, C: free-space before/after and deployment limitations.
- Do not commit, push or deploy without explicit instruction.

---

## 6. Implementation status (post-execution)

Steps 5.1–5.4 are complete. The audit document (§3–§8) remains a pre-implementation snapshot of confirmed findings; the exact fixes are recorded in `docs/PHASE-5-FINAL-REPORT.md`.

Implemented: eligible-status persistence/validation, BSON date normalization, period-based rule applicability, fail-closed ambiguous/empty eligibility, conditional approve/reject with `409 CONFLICT`, rejection reason in responses, payout amount/currency validation, unique payout index in the migration, agent-report rows grouped by agent+currency, approved/paid-only monthly-summary commission; void-invoice allocation rejection, no void resurrection, payment/invoice and payout/record currency mismatch rejection, line-item validation, PATCH status whitelist, outstanding/ageing masking and scoping, void-invoice payment exclusion, clients-report double-count removal, mixed-currency totals as `null`, export row extraction, dashboard collection-name fix, pipeline-value chart label and mixed-null KPI rendering.

Deferred (require business decisions, documented in §4 and the final report): refund/reverse-allocation lifecycle status semantics; unified overdue definition; FX provider/fallback/historical rate policy; reporting currency and precision/rounding; ADMIN permission parity; supplier-route/fee currency snapshotting; surfacing placeholder `exchangeRate`/`convertedAmount` in order APIs; payment-plan auto-allocation copy; cross-currency totals in the remaining secondary reports.
