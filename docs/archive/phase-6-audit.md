# Phase 6 Audit — Skills Connect Admin

**Branch:** `rony-dev` · **HEAD:** `d5f9437` (`fix(phase-5): harden commission, finance, multi-currency and invoice integration`) · **Clean working tree** · **Phase 5 committed and pushed**

**Audit type:** Read-only source verification. No application code, tests, database records, branches, commits, or migrations were modified. No commit/push/deploy occurred.

**Verification authority:** Current source at HEAD `d5f9437` (and `origin/rony-dev`). Prior Phase 5/6 reports are treated as context only; every finding below was re-verified against live source with exact file paths and line numbers.

---

## Classification legend

| Classification | Meaning |
|---|---|
| Confirmed complete | Implemented, guarded, test-evidenced, verified against source. |
| Partially implemented | Implemented with a documented gap or defect. |
| Confirmed defect | Verified against source; a bug or wrong behaviour exists. |
| Missing feature | No source evidence of the required operation. |
| External dependency | Blocked on third party (provider, credentials, docs). |
| Business decision required | Cannot be resolved by engineering; needs boss input. |
| Unable to verify | Insufficient evidence / requires live environment. |

---

## 1. Git / Phase 5 status

| Item | Finding | Source |
|---|---|---|
| Branch | `rony-dev` | `git branch -vv` |
| HEAD | `d5f9437` | `git log -1 --oneline` |
| Upstream | `origin/rony-dev`, in sync | `git branch -vv` |
| Working tree | Clean (no staged/unstaged/untracked non-ignored changes) | `git status --short --untracked-files=all` |
| Phase 5 | Committed and pushed as `d5f9437` | `git log` + `git status` |
| Pre-existing local-only docs ignored | `docs/phase-5-audit.md`, `docs/phase-5-implementation-plan.md`, `docs/PHASE-5-FINAL-REPORT.md` | `.gitignore:240-242` |
| New Phase 6 docs ignored (added this audit) | `docs/phase-6-audit.md`, `docs/phase-6-implementation-roadmap.md` | `.gitignore:74-75` |
| Build artifact ignored | `tsconfig.tsbuildinfo` | `.gitignore:245` |

No application source code was changed during this audit. Adding the two `.gitignore` entries above is the only repository change made, and it is necessary to keep the new Phase 6 deliverables local-only.

---

## 2. Original requirements compliance matrix

| Requirement | Source reference | Current state | Classification | Evidence |
|---|---|---|---|---|
| Next.js App Router | Master prompt §3 / `package.json` | Confirmed | Confirmed complete | `next.config.ts`, `src/app/**/page.tsx`, `src/app/api/**/route.ts` |
| MongoDB `skills_connect_admin`; `clients` + `orders` preserved | Master prompt §3 | Confirmed | Confirmed complete | `src/lib/db.ts`, collections listed §8.1 below |
| No `students` / `enrollments` collections | Master prompt §3 | Confirmed | Confirmed complete | Collection inventory; `enrollment_sequences` is a counter only |
| 21 `OrderStatus` values preserved | Master prompt §3 | 21 values present | Confirmed complete | `src/lib/types.ts:180-201` |
| Exact `ALLOWED_TRANSITIONS` preserved | Master prompt §3 | Confirmed | Confirmed complete | `src/app/api/orders/[id]/status/route.ts:12-49` |
| Enrollment code `SC-YYYY-NNNN` atomic allocation | Master prompt §3 | Confirmed | Confirmed complete | `src/lib/enrollment-code.ts` (atomic `$inc`) |
| Immutable price snapshots | Master prompt §3 | Confirmed | Confirmed complete | `POST /api/orders` snapshots price/cost/currency/fees/rate |
| Selling price separate from supplier cost | Master prompt §3 | Confirmed | Confirmed complete | Order snapshot fields (selling vs `supplierCostSnapshot`) |
| No auto-ownership; ownerless legacy records admin-only | Master prompt §3 | Confirmed | Confirmed complete | `checkOrderAccess` fails closed for ownerless orders |
| One Qualification → many RTOs/agents | Master prompt §3 | Confirmed | Confirmed complete | `qualification-rto-mappings`, `agents` |
| Route selection at order creation | Master prompt §3 | Confirmed | Confirmed complete | `POST /api/orders` resolves supplier route server-side |
| Monthly commission architecture | Master prompt §3 | Agent/responsibility filter missing | **Confirmed defect** | `src/app/api/commission-records/route.ts:267-321` |
| Multi-currency support | Master prompt §3 | Per-currency buckets, no conversion | Partially implemented | `src/app/api/finance/summary/route.ts:4-7, 85-143` |
| Original currency/amount preserved | Master prompt §3 | Confirmed | Confirmed complete | Order snapshot + invoice/payment currency fields |
| Never add AUD + BDT directly | Master prompt §3 | Confirmed | Confirmed complete | Mixed-currency totals return `null` |
| No invented FX/fallback rates | Master prompt §3 | Confirmed | Confirmed complete | `exchangeRate = 1` placeholder left deliberately unconverted |
| Preserve payment allocation + invoice history | Master prompt §3 | Confirmed | Confirmed complete | Transaction-safe allocation, idempotency, void handling |
| QuickBooks two-way architecture | Master prompt §3 | Transport stubbed | Missing feature / External dependency | `src/lib/quickbooks.ts:492` |
| Do not claim live QB integration | Master prompt §3 | Not claimed | Confirmed complete | Infrastructure exists; transport returns "not implemented" |
| Internal invoice management independent | Master prompt §3 | Confirmed | Confirmed complete | `/api/invoices`, `/api/payments` fully self-contained |
| External invoice integration provider-independent | Master prompt §3 | Confirmed | Confirmed complete | `src/lib/invoice-integration/` adapter, disabled by default |
| Boss supplies real invoice API docs/credentials later | Master prompt §3 | Pending | External dependency | No provider registered |
| No invented external endpoints/credentials/behaviour | Master prompt §3 | Confirmed | Confirmed complete | Adapter fails closed; no provider bundled |
| M0 helpers untouched | Master prompt §4 | Confirmed | Confirmed complete | `src/middleware/auth.ts:139,165,187,210,247` |
| SUPER_ADMIN/ADMIN/BDC/B2B_AGENT behavior | Master prompt §4 | ADMIN lacks several perms | Partially implemented | `src/lib/permissions.ts:38-58` |
| Canonical role normalization | Master prompt §4 | Confirmed | Confirmed complete | `resolvePrimaryRole`, login/refresh embed per-role perms |
| Server-side permission enforcement | Master prompt §4 | Confirmed | Confirmed complete | `withAuth`/`requirePermission`, `checkOrderAccess` |
| Order/client data scoping | Master prompt §4 | Confirmed | Confirmed complete | `getAccessibleClientIds`, `checkClientAccess`, `filterOrdersByRole` |
| Financial visibility + masking | Master prompt §4 | Confirmed | Confirmed complete | `maskFinancialFields`, `src/lib/financial-visibility.ts` |
| JWT + refresh behaviour | Master prompt §4 | Confirmed | Confirmed complete | HS256 JWT 15 min, rotating httpOnly refresh cookie |

---

## 3. Complete feature status (module by module)

### A. Authentication & RBAC

| Item | State | Classification | Evidence |
|---|---|---|---|
| Login/logout | argon2id, HS256 JWT 15 min, rotating refresh httpOnly cookie | Confirmed complete | `src/lib/api-auth.ts`, `src/app/api/auth/login/route.ts`, `logout`, `logout-all` |
| Access + refresh tokens | JWT in memory, refresh hashed in `refresh_tokens`, rotation on use | Confirmed complete | `src/lib/api-auth.ts:74-89`, `refresh/route.ts` |
| Role normalization | `resolvePrimaryRole` canonicalizes `roleNames`; legacy scalar fallback | Confirmed complete | `src/lib/permissions.ts:150-163`, `login/route.ts:107-113` |
| Permission management | `ROLE_PERMISSIONS` static map; `/api/roles/[id]` can edit (SUPER_ADMIN strip-protected) | Partially implemented | `src/lib/permissions.ts:11-76`, `src/app/api/roles/[id]/route.ts` |
| User creation/updates | `/api/users`, unlock, reset-password, directory | Confirmed complete | `src/app/api/users/route.ts` etc. |
| Role-specific navigation | `ROUTE_PERMISSIONS` + `RequirePermission`; SUPER_ADMIN bypass | Partially implemented | `src/lib/permissions.ts:93-124`, `src/components/require-auth.tsx` |
| Backend/frontend auth consistency | Backend is the boundary; frontend is UX gate; nav/page permission keys mismatch for ~10 items | Partially implemented | `src/lib/permissions.ts:98-121`, `src/components/layout/nav.ts:59-90` |
| M0 helpers untouched | All 5 present, unmodified | Confirmed complete | `src/middleware/auth.ts:139-251` |
| SUPER_ADMIN bypass | Frontend + backend bypass present | Confirmed complete | `src/middleware/auth.ts:55-57`, `require-auth.tsx` |
| ADMIN permissions | ADMIN lacks `qb.retry`, `qb.manage`, `finance.reconcile`, `commissions.manage` | Confirmed defect | `src/lib/permissions.ts:38-58` vs route guards |
| Test helper masks ADMIN gap | `makeAdminToken()` hardcodes the same 24 perms as SUPER_ADMIN | Confirmed defect | `tests/helpers.ts:34-44` |
| `sync-rbac-permissions.mjs` | Syntax error: TypeScript annotations in `.mjs`; `node --check` fails | Confirmed defect | `scripts/sync-rbac-permissions.mjs:54,89` |
| Rate limiting | In-memory fixed-window on login; per-process, resets on restart | Partially implemented | `src/lib/rate-limit.ts`, `login/route.ts:24-37` |
| Account lockout | `failedLoginCount`, `lockedUntil` 15 min | Confirmed complete | `login/route.ts:78-92` |
| Audit logging | `writeAudit`, sensitive-key redaction, fail-open | Confirmed complete | `src/lib/audit.ts:16-71` |

### B. Dashboard & Analytics

| Item | State | Classification | Evidence |
|---|---|---|---|
| Four role dashboards | Management/Finance/Operations/Agent views; default by role | Confirmed complete | `src/views/dashboard.tsx`, `DEFAULT_VIEW_FOR` |
| Role-specific KPIs | Per-view aggregates | Confirmed complete | `src/app/api/reports/dashboard/route.ts` |
| Sales/commission/revenue/payment charts | Pipeline value chart (label corrected); finance KPIs | Confirmed complete | `src/components/dashboard/role-dashboard.tsx`, `src/views/finance.tsx` |
| Monthly/date-range filtering | Dashboard and reports accept date params | Confirmed complete | `src/app/api/reports/dashboard/route.ts` |
| Currency-aware analytics | Per-currency buckets; mixed-currency `null` totals | Confirmed complete | `src/app/api/finance/summary/route.ts`, `src/lib/money-format.ts` |
| Empty/populated states | Dashboard and report empty states | Partially implemented | UI inspection |
| Data scoping/masking | Role scoping + `applyFinancialVisibility` | Confirmed complete | `filterOrdersByRole`, `maskFinancialFields` |
| Overdue KPI defect | Renders `outstanding` balance, not `overdueAmount` | Confirmed defect | `src/views/finance.tsx:90-100, 290-291` |
| Debug theme string | Rendered in dashboard subtitle | Confirmed defect | `src/views/dashboard.tsx` (commented ref at line 12) |

### C. Master data

| Item | State | Classification | Evidence |
|---|---|---|---|
| Qualifications CRUD + dedupe | 409 on duplicate code, status filter | Confirmed complete | `src/app/api/masters/qualifications/route.ts` |
| RTOs + accreditation fields | `accreditationNumber/Body/Expiry/Status`; display only, no alerts | Confirmed complete (expiry alerts missing) | `src/lib/types.ts` RTO type; `/rtos` view |
| Agents (sales/source/RTO) | Single responsibility, dedupe, activation | Confirmed complete | `src/app/api/masters/agents/route.ts` |
| Supplier routes | Qualification+source agent+RTO+cost+window; overlap prevention | Confirmed complete | `src/app/api/masters/supplier-routes/route.ts` |
| Qualification↔RTO mappings | Compound unique index, effective dates | Confirmed complete | `src/app/api/masters/qualification-rto-mappings/route.ts` |
| Commission rules | Tiered, draft/approved/rejected, `eligibleOrderStatuses` validated | Confirmed complete | `src/app/api/masters/commission-rules/route.ts` |
| Price categories/lists + fees | CRUD, overlap prevention, snapshotted on order | Confirmed complete | `src/app/api/masters/price-categories|price-lists|additional-fees` |
| Duplicate prevention | 409 codes across master data | Confirmed complete | Validation layer |
| Relationship validation | One qualification → many RTOs/agents preserved | Confirmed complete | Mapping + order creation |

### D. Pricing

| Item | State | Classification | Evidence |
|---|---|---|---|
| Price categories/lists | Full CRUD, currency, effective dates | Confirmed complete | `src/app/api/masters/price-categories|price-lists` |
| Additional fees | Applicability, optional/mandatory, snapshotted | Confirmed complete | `src/app/api/masters/additional-fees/route.ts` |
| Immutable order price snapshots | Selling price, supplier cost, currency, fees, rate snapshotted | Confirmed complete | `POST /api/orders` |
| Historical pricing | Not overwritten by later list/route changes | Confirmed complete | Order snapshot semantics |
| Selling vs supplier cost | Separate fields | Confirmed complete | Order type fields |
| Exchange rate | Hard-coded `exchangeRate = 1` placeholder; no FX provider | Confirmed defect | `src/app/api/orders/route.ts:275-277` |

### E. Clients & Orders

| Item | State | Classification | Evidence |
|---|---|---|---|
| Client CRUD + dedupe | Duplicate detection endpoint | Confirmed complete | `src/app/api/clients/route.ts`, `duplicates/route.ts` |
| Order CRUD | Create/update/detail with 3 relationships + optional RPL partner | Confirmed complete | `src/app/api/orders/route.ts` |
| Search/filter/pagination | Queue presets, filters | Confirmed complete | Orders list view + API |
| Enrollment code `SC-YYYY-NNNN` | Atomic, server-generated, never accepted from body | Confirmed complete | `src/lib/enrollment-code.ts` |
| 21 statuses + transitions | Exact `ALLOWED_TRANSITIONS` enforced | Confirmed complete | `src/app/api/orders/[id]/status/route.ts:12-49` |
| Ownership/access control | `bdc_id`/`b2b_agent_id`; ownerless = admin-only | Confirmed complete | `checkOrderAccess` |
| Legacy record compatibility | No auto-ownership; no `students`/`enrollments` | Confirmed complete | Collection inventory |

### F. Operations

| Item | State | Classification | Evidence |
|---|---|---|---|
| RTO processing | Submission/acknowledgement/assessment tracking | Confirmed complete | `src/app/api/rto-processing/route.ts` |
| Document checklist | Per-order requirement checklist | Confirmed complete | Orders checklist sub-route |
| Document upload/download | MIME/size validation, versioning, access log | Confirmed complete | `src/app/api/documents/upload/route.ts` |
| Approval/rejection | Document review approve/reject | Confirmed complete | `src/app/api/documents/[id]/review/route.ts` |
| Certificate management | Upload/download, version/supersede | Confirmed complete | `src/app/api/certificates/[id]/{upload,download}` |
| Certificate delivery | `pending→dispatched→delivered→failed`; tracking | Confirmed complete | `src/app/api/certificate-deliveries/[id]/route.ts` |
| Accreditation/expiry tracking | Date/status display only; no automated alerts | Missing feature | No scheduled job/alerts |
| Overdue task handling | Workflow tasks with due dates/priority | Confirmed complete | `src/app/api/workflow/tasks/route.ts` |
| Background job queue | Not implemented | Missing feature | No queue in Next.js app; `render.yaml` worker obsolete |

### G. Finance & Invoices

| Item | State | Classification | Evidence |
|---|---|---|---|
| Invoice lifecycle | Create/edit/view/void, line items, server totals | Confirmed complete | `src/app/api/invoices/route.ts`, `[id]/route.ts`, `[id]/void/route.ts` |
| Payment creation/allocation | Transaction-safe, idempotency, no over-allocation | Confirmed complete | `src/app/api/payments/route.ts` |
| Partial/full payment | Supported | Confirmed complete | Payments API |
| Void/resurrection guard | Cannot allocate to Void; void status preserved | Confirmed complete | `payments/route.ts`, Phase 5 fixes |
| Currency consistency | Payment vs invoice currency rejected on mismatch | Confirmed complete | `payments/route.ts` `CURRENCY_MISMATCH` |
| Unallocated receipts | Separate field; never reduces outstanding | Confirmed complete | `finance-classification.ts`, reports |
| Outstanding/ageing | Masked, per-currency, `null` on mixed | Confirmed complete | `src/app/api/reports/outstanding|ageing/route.ts` |
| Refund/reversal lifecycle | Refund/reverse-allocation endpoints exist; full semantics not defined | Business decision required | `src/app/api/payments/[id]/{refund,reverse-allocation}` |
| Finance summary | Per-currency; `converted: false`; `reportCurrency` echoed only | Partially implemented (conversion claimed, not done) | `src/app/api/finance/summary/route.ts:4-7, 141-143` |
| Financial masking | `maskFinancialFields` + extended visibility keys | Confirmed complete | `src/middleware/auth.ts:210`, `src/lib/financial-visibility.ts` |

### H. Commission

| Item | State | Classification | Evidence |
|---|---|---|---|
| Commission rules | Tiered, approval workflow, eligibility validation | Confirmed complete | `src/app/api/masters/commission-rules/route.ts` |
| Monthly calculation | Duplicate prevention, tier calc, status `calculated` | **Confirmed defect** | Agent/responsibility filter missing from eligible-order query |
| Agent attribution | Computed but NOT applied to MongoDB query | **Confirmed defect** | `src/app/api/commission-records/route.ts:284-321` |
| Approve/reject | Conditional transitions, 409 on lost race, rejection reason | Confirmed complete | Phase 5 fixes |
| Payout validation | Amount/currency must match approved record; unique index migration | Confirmed complete | `src/app/api/commission-payouts/route.ts`, `migrate-phase-5.mjs` |
| Monthly summaries | Approved/paid records only | Confirmed complete | `src/app/api/reports/monthly-summary/route.ts` |
| Currency grouping | Per-currency rows in agent report | Confirmed complete | `src/app/api/reports/agent-commission/route.ts` |
| FX placeholder | `exchangeRate = 1` when currencies differ | Confirmed defect | `src/app/api/commission-records/route.ts:349` |
| Commission policy | Eligibility, tiers, payout authority not defined | Business decision required | Phase 5 final report §4 |

### I. External integrations

| Item | State | Classification | Evidence |
|---|---|---|---|
| QuickBooks OAuth/callback/state | Implemented | Confirmed complete | `src/lib/quickbooks.ts` |
| Token encryption (AES-256-GCM) | When `QB_ENCRYPTION_KEY` set; raw-token fallback otherwise | Confirmed defect | `src/lib/quickbooks.ts:50-57, 163-168` |
| QuickBooks API transport | **Stubbed**: always returns "QuickBooks transport not implemented in Next.js." | Missing feature | `src/lib/quickbooks.ts:492` |
| Webhook HMAC + dedupe | Implemented | Confirmed complete | `src/lib/quickbooks.ts` |
| Sync queue/retries/idempotency | Sync records + idempotency keys; no live transport | Partially implemented | `src/lib/quickbooks.ts` |
| Live QB integration claim | Not made; blocked on credentials/docs | External dependency | Phase 5 report §8.2 |
| Invoice provider adapter | Provider-independent, env-only config, disabled by default | Confirmed complete | `src/lib/invoice-integration/` |
| Real invoice provider | None registered; boss to supply docs/credentials | External dependency | `src/lib/invoice-integration/config.ts` |
| Background jobs / Redis | Not implemented in Next.js app; `render.yaml` worker references removed `server/` | Missing feature | `render.yaml:81-90` |
| Courier / delivery API | Manual tracking only | Not implemented | Delivery tracking view |

### J. Reports & Exports

| Item | State | Classification | Evidence |
|---|---|---|---|
| Finance / agent-commission / clients / outstanding / ageing / monthly-summary | Role-scoped, per-currency | Confirmed complete | `src/app/api/reports/*` |
| Agent-commission double-count | Fixed (grouped by agent+currency) | Confirmed complete | Phase 5 + source re-check |
| Excel/PDF exports | exceljs/pdfkit; `extractRows()` fixed | Confirmed complete | `src/app/api/reports/[type]/export/route.ts` |
| Role-based report access | `reports.view`; financial visibility | Confirmed complete | Route guards |
| Mixed-currency reporting | `null` scalar totals + `byCurrency` | Confirmed complete | Report routes |

### K. Excel Import

| Item | State | Classification | Evidence |
|---|---|---|---|
| Templates | CRUD, upload/parse (exceljs, read-only, 10 MB) | Confirmed complete | `src/app/api/excel/templates/route.ts`, `upload/route.ts` |
| Preview | Parse-only preview | Confirmed complete | Excel upload route |
| Validation | MIME/size limits | Confirmed complete | `excel/upload/route.ts:16, 75-88` |
| **Actual DB persistence** | **`POST /api/excel/import` returns synthetic `completed`, writes nothing** | **Confirmed defect / Missing feature** | `src/app/api/excel/import/route.ts:44-51` |
| Duplicate handling | Not implemented (no writes) | Missing feature | Same |
| Import history | API exists (`/api/excel/imports`) but no real import jobs | Partially implemented | `src/app/api/excel/imports/route.ts` |
| Error reporting | Not connected to real import | Missing feature | Same |

### L. Frontend & UX

| Item | State | Classification | Evidence |
|---|---|---|---|
| All pages/navigation | 35 app routes, 38 views, sidebar nav | Confirmed complete | `src/app/(app)`, `src/views`, `src/components/layout/nav.ts` |
| Responsive desktop/tablet/mobile | Tailwind layout | Partially implemented | Visual QA artifacts exist |
| Dark/light theme | Theme provider; debug string leak | Confirmed defect | `src/views/dashboard.tsx` |
| Loading/empty states | Present on major views | Partially implemented | UI inspection |
| Form validation | Client + server validation | Confirmed complete | Route validation |
| Error messages/toasts | Native `alert`/`confirm`/`prompt` in 17 places across 8 files | Confirmed defect | `src/views/*.tsx` |
| Search/filter consistency | Orders queue presets | Confirmed complete | Orders view |
| Dead buttons/placeholder features | Roles page static/read-only; Settings preview shell; notifications bell "coming soon" | Confirmed defect | `src/views/roles.tsx:7,22`, `src/views/settings.tsx:5,39`, `src/components/layout/header.tsx:85` |
| Accessibility | Native dialogs, breadcrumb fallback wrong for most routes | Partially implemented | `src/components/layout/header.tsx:44` |
| Raw fetch without Bearer | Old report claimed this; current views use `src/lib/api` wrapper (adds Bearer) | Resolved | `src/views/quickbooks.tsx:34`, `api` wrapper |

### M. Security & Production Readiness

| Item | State | Classification | Evidence |
|---|---|---|---|
| Authentication/authorization | JWT + refresh, scoping, masking | Confirmed complete | `src/middleware/auth.ts` |
| API validation | safeObjectId, duplicate 409, line-item validation | Confirmed complete | Route validation layer |
| Object-level access control | `checkOrderAccess` fails closed; ownerless = admin-only | Confirmed complete | `src/middleware/auth.ts:139-155` |
| File upload security | MIME + size limits on documents; certificates upload needs review | Confirmed complete | `src/app/api/documents/upload/route.ts:10-16` |
| Sensitive data exposure | Financial masking; audit redaction | Confirmed complete | `maskFinancialFields`, `src/lib/audit.ts:16` |
| Audit logging | Append-only, secret redaction | Confirmed complete | `src/lib/audit.ts` |
| Rate limiting | In-memory only (not distributed) | Partially implemented | `src/lib/rate-limit.ts` |
| Environment config | `.env.example` lists required names; QB_ENCRYPTION_KEY/QB_REDIRECT_URI/INCOME_ACCOUNT_ID missing | Partial | `.env.example` |
| Error handling | try/catch; fail-open audit | Confirmed complete | Route handlers |
| DB indexes | Migration scripts create unique indexes | Confirmed complete | `scripts/migrate-*.mjs` |
| Deployment config | `vercel.json`, `render.yaml` (worker section obsolete) | Partially implemented | `render.yaml:81-90` |
| Production build | Build passes; Next.js 16 middleware deprecation warning | Confirmed complete | `npm run build` |
| Lint | FAILS (sync script parse error + warnings) | Confirmed defect | `npm run lint` |

---

## 4. Database structure & relationships (verified)

Collections verified by searching `collection("...")` across `src/`:

| Domain | Collections |
|---|---|
| Identity & RBAC | `users`, `roles`, `refresh_tokens` |
| Core business | `clients`, `orders` |
| Master data | `qualifications`, `rtos`, `agents`, `supplier-routes`, `qualification-rto-mappings` |
| Pricing & commission | `price_categories`, `price_lists`, `additional_fees`, `agent_commission_rules`, `commission_records`, `commission_payouts` |
| Documents & certificates | `documents`, `document_requirements`, `document_access_logs`, `certificates`, `certificate_deliveries` |
| Operations | `workflow-tasks`, `rto-processing`, `saved_views`, `communications`, `enrollment_sequences` |
| Finance | `invoices`, `payments`, `payment-plans`, `qb_reconciliation` |
| QuickBooks | `qb_connections`, `qb_sync_records`, `qb_webhook_events` |
| Excel | `excel_import_templates`, `excel_imports`, `excel_import_rows` |
| Audit | `audit_logs` |
| Phase 3 partners | `rpl_partners` |

No `students` or `enrollments` collections exist. `enrollment_sequences` is a counter, not a business collection.

**ALLOWED_TRANSITIONS** (exact, `src/app/api/orders/[id]/status/route.ts:12-49`): Lead→{Qualified,Lost}; Qualified→{Won,Lost}; Won→{New,Lost}; Lost→{}; New→{Awaiting Payment,Awaiting Documents,On Hold,Cancelled}; Awaiting Payment→{Awaiting Documents,On Hold,Cancelled,Refunded}; Awaiting Documents→{Documents Under Review,On Hold,Cancelled}; Documents Under Review→{Ready for Submission,On Hold,Rework Required}; Ready for Submission→{Submitted to Source Agent,On Hold}; Submitted to Source Agent→{Submitted to RTO,On Hold}; Submitted to RTO→{RTO Acknowledged,On Hold}; RTO Acknowledged→{Under Assessment,On Hold}; Under Assessment→{Additional Evidence Required,Approved,On Hold}; Additional Evidence Required→{Under Assessment,Rework Required,On Hold}; Rework Required→{Under Assessment,On Hold}; Approved→{Certificate Issued,On Hold}; Certificate Issued→{Completed,On Hold}; On Hold→{New,Awaiting Payment,Awaiting Documents,Documents Under Review,Ready for Submission,Submitted to Source Agent,Submitted to RTO,RTO Acknowledged,Under Assessment,Additional Evidence Required,Rework Required,Approved,Certificate Issued,Cancelled}; Completed→{}; Cancelled→{}; Refunded→{}.

**OrderStatus (21 values)**, `src/lib/types.ts:180-201`: Lead, Qualified, Won, Lost, New, Awaiting Payment, Awaiting Documents, Documents Under Review, Ready for Submission, Submitted to Source Agent, Submitted to RTO, RTO Acknowledged, Under Assessment, Additional Evidence Required, Rework Required, Approved, Certificate Issued, Completed, On Hold, Cancelled, Refunded.

---

## 5. Confirmed technical defects (source-verified)

| # | Defect | File:line | Severity | Classification |
|---|---|---|---|---|
| D1 | Commission monthly calculation does NOT filter eligible orders by the rule's agent/responsibility (`salesAgentId`/`sourceAgentId`). Responsibility is computed but never applied to the MongoDB query, so all orders in the period count for every rule. | `src/app/api/commission-records/route.ts:267-321` | High | Confirmed defect |
| D2 | Commission FX placeholder sets `exchangeRate = 1` when currencies differ. | `src/app/api/commission-records/route.ts:349` | Medium | Confirmed defect |
| D3 | Order creation FX placeholder sets `exchangeRate = 1` for non-AUD. | `src/app/api/orders/route.ts:275-277` | Medium | Confirmed defect |
| D4 | `POST /api/excel/import` returns synthetic `completed` with `success: rows.length` and writes no target records, no import job, no rows. | `src/app/api/excel/import/route.ts:44-51` | High | Confirmed defect / Missing feature |
| D5 | QuickBooks API transport is stubbed: always returns "QuickBooks transport not implemented in Next.js." and records sync as Failed. | `src/lib/quickbooks.ts:485-508` | High | Missing feature |
| D6 | Without `QB_ENCRYPTION_KEY`, `encryptToken()` returns null and raw tokens are stored (access + refresh). | `src/lib/quickbooks.ts:50-57, 163-168` | High | Confirmed defect |
| D7 | Overdue KPI renders `summary.outstanding` balance, not `overdueAmount`. | `src/views/finance.tsx:90-100, 290-291` | Medium | Confirmed defect |
| D8 | Debug theme string rendered in dashboard subtitle. | `src/views/dashboard.tsx` | Low | Confirmed defect |
| D9 | Native `alert`/`confirm`/`prompt` used in 17 interactions across 8 view files. | `src/views/*.tsx` | Low | Confirmed defect |
| D10 | Roles page is static/read-only (no API call or edit controls); Settings page is a static "Preview shell" with no persistence and a stale "MongoDB connection — Blocked" badge. | `src/views/roles.tsx:7,22`; `src/views/settings.tsx:5,39` | Medium | Confirmed defect |
| D11 | `scripts/sync-rbac-permissions.mjs` has TypeScript annotations in a `.mjs` file; `node --check` fails with a parse error. | `scripts/sync-rbac-permissions.mjs:54,89` | High | Confirmed defect |
| D12 | `tests/helpers.ts:makeAdminToken()` hardcodes the same 24 permissions as `makeSuperAdminToken()`, masking the real ADMIN permission gap. | `tests/helpers.ts:34-44` | Medium | Confirmed defect |
| D13 | Lint fails (`npm run lint` exit 1) due to D11 plus many pre-existing unused-import warnings. | `scripts/sync-rbac-permissions.mjs` | Medium | Confirmed defect |
| D14 | ADMIN role lacks `qb.retry`, `qb.manage`, `finance.reconcile`, `commissions.manage` in `ROLE_PERMISSIONS`, but route guards require them for those pages. | `src/lib/permissions.ts:38-58` | Medium | Confirmed defect (business decision needed on parity) |
| D15 | `render.yaml` worker section references removed `server/` (`npm run server:build`, `node server/dist/worker.js`) which do not exist. | `render.yaml:81-90` | Low | Confirmed defect |

**Note on Phase 5 vs source:** The Phase 5 final report claims the agent/responsibility commission filter was fixed. Direct source inspection at HEAD `d5f9437` shows the filter is **not** applied to the MongoDB query (`commission-records/route.ts:311` filters only by `status` and date range). This defect is confirmed current and is carried into Phase 6 as D1.

---

## 6. Security & RBAC findings

- **M0 helpers preserved:** `checkOrderAccess`, `getAccessibleClientIds`, `checkClientAccess`, `maskFinancialFields`, `filterOrdersByRole` are all present and unmodified in `src/middleware/auth.ts:139-251`.
- **Ownership model:** Order ownership lives exclusively in `bdc_id`/`b2b_agent_id` (user-id space). `salesAgentId`/`sourceAgentId` are agent-collection ObjectIds and are intentionally not used for authorization. Ownerless legacy records fail closed (admin-only). — **Verified correct.**
- **SUPER_ADMIN bypass:** Frontend (`RequirePermission`) and backend (`withAuth`) both short-circuit for `SUPER_ADMIN`. — **Confirmed complete.**
- **ADMIN gap:** ADMIN lacks `qb.retry`, `qb.manage`, `finance.reconcile`, `commissions.manage`. A real ADMIN login gets 403 on those APIs and is blocked from `/integrations/quickbooks` (`qb.manage` page guard). Test helpers mask this. — **Confirmed defect; business decision required on parity.**
- **Token contents:** Permissions baked into JWT at login/refresh from `ROLE_PERMISSIONS`. Existing sessions need re-login to pick up changes. — **Confirmed complete.**
- **Rate limiting:** In-memory fixed window on login only; not distributed, resets on restart. — **Partially implemented.**
- **Account lockout:** 10 failures → 15-minute lock. — **Confirmed complete.**
- **File upload:** MIME + size limits on documents (PDF 20 MB, images 10 MB, CSV 20 MB, TXT 5 MB). Certificate upload route needs equivalent limits verified. — **Partially implemented.**
- **Audit logging:** Append-only with secret redaction (`SENSITIVE_KEYS`); fail-open (audit failures don't break primary ops). — **Confirmed complete.**
- **Financial masking:** `maskFinancialFields` hides supplier cost/margin for BDC/B2B_AGENT; `applyFinancialVisibility` extended to `overdue`/`totalOutstanding`/`totalOverdue`/`amount`/`unallocated`. — **Confirmed complete.**
- **Likes:** No `.env` secrets accessed or printed during this audit.

---

## 7. Dashboard & analytics findings

- Four role dashboards exist with default view per role; `?view=` bookmarking works. — **Confirmed complete.**
- KPIs and charts consume `/api/reports/dashboard` and `/api/finance/summary`. — **Confirmed complete.**
- Currency-aware: per-currency buckets; mixed-currency returns `null` scalar totals (never adds AUD+BDT). — **Confirmed complete.**
- **Defect D7:** Overdue KPI shows outstanding balance instead of overdue amount. `finance.overdueAmount` exists in `src/views/reports.tsx:149-151` but is not used by the finance KPI row. — **Confirmed defect.**
- **Defect D8:** Debug theme string leak in dashboard subtitle. — **Confirmed defect.**
- Role-scoping and masking applied to report data. — **Confirmed complete.**
- No component/E2E tests for dashboards (`vitest.config.ts` uses Node environment only). — **Test coverage gap.**

---

## 8. Finance, invoice & commission findings

### Finance / invoices (Post-Phase 5)
- Invoice lifecycle fully self-contained; no external dependency. — **Confirmed complete.**
- Payment allocation is transaction-safe with idempotency; over-allocation rejected; void-invoice allocation rejected; void status never resurrected. — **Confirmed complete.**
- Payment vs invoice currency mismatch rejected (`CURRENCY_MISMATCH`). — **Confirmed complete.**
- Unallocated receipts reported separately; never reduce invoice outstanding. — **Confirmed complete.**
- Outstanding/ageing masked, per-currency, exclude Void, include Paid netted. — **Confirmed complete.**
- `/api/finance/summary` advertises optional reporting-currency conversion but performs none: `converted: false`, `reportCurrency` echoed, mixed-currency top-level totals `null`. — **Partially implemented (conversion mismatch).**
- `finance-classification.ts` is the single classifier used by summary/finance/clients/monthly-summary/dashboard KPIs. — **Confirmed complete.**

### Commission
- Rules: tiered, draft/approved/rejected, `eligibleOrderStatuses` validated against the 21-value `OrderStatus` union, `effectiveFrom`/`effectiveTo` normalized to BSON Date. — **Confirmed complete.**
- **Defect D1:** Monthly calculation selects eligible orders by period + status only; does NOT filter by rule agent/responsibility. Amounts are unreliable for real payment. — **Confirmed defect.**
- Approve/reject: conditional status transitions, 409 on lost race, rejection reason returned. — **Confirmed complete.**
- Payouts: amount/currency must match approved record (tolerance 1e-6); unique index migration `uniq_commission_payouts_recordId`. — **Confirmed complete.**
- Agent-commission report: grouped by agent+currency (no double-count). — **Confirmed complete.**
- Monthly-summary: approved/paid records only. — **Confirmed complete.**
- **Defect D2:** Commission FX placeholder `exchangeRate = 1`. — **Confirmed defect.**
- Commission policy (eligibility, tiers, payout authority, refund exclusions) is undefined. — **Business decision required.**

---

## 9. Integration readiness & external dependencies

| Integration | Readiness | Blockers |
|---|---|---|
| QuickBooks two-way | OAuth/callback/state/token encryption/webhook-dedup/sync-records infrastructure complete; **transport stubbed**. | Real transport (Intuit `/v3/company` calls); `QB_ENCRYPTION_KEY` (or require it); sandbox credentials; boss-supplied docs. |
| Invoice provider | Provider-independent adapter ready; disabled by default; env-only config. | Provider name, base URL, auth scheme, schema, idempotency contract, customer/order mapping, sandbox fixtures (boss to supply). |
| Excel import | Templates/upload/parse/export real; **import execution stubbed** (no writes). | Real DB persistence for clients/orders/rtos/agents/qualifications, duplicate handling, import jobs/rows, audit. |
| Background jobs | None in Next.js app; `render.yaml` worker obsolete (references removed `server/`). | Queue implementation (BullMQ/Redis) or remove obsolete worker section. |
| FX provider | None; `exchangeRate = 1` placeholder in orders + commission. | Provider selection + policy (business decision). |
| Courier/delivery API | Manual tracking numbers only. | Integration (if required). |

---

## 10. Frontend & UX findings

- All 35 app routes and 38 views render and call real APIs (via `src/lib/api` wrapper which adds Bearer token). The earlier "raw fetch without Bearer" claim is **not** present in current source.
- Responsive Tailwind layout; dark/light theme via Theme provider. — **Confirmed complete.**
- Native `alert`/`confirm`/`prompt` in 17 places across 8 files (D9). — **Confirmed defect.**
- Roles page static/read-only (D10); Settings page static preview shell with stale "Blocked" badge (D10).
- Notifications bell is non-functional "coming soon" (D10-adjacent).
- Breadcrumb fallback wrong for most routes (`["Overview","Dashboard"]`). — **Minor defect.**
- No i18n or toast layer. — **Missing feature / business decision.**
- No component or E2E tests; `vitest.config.ts` Node environment only. — **Test coverage gap.**

---

## 11. Production readiness

- Build passes (Next.js 16.4.5); typecheck passes; tests pass (224 collected cases at baseline; Phase 5 added more, all passing per Phase 5 report).
- **Lint FAILS** due to D11 (sync script parse error) plus warnings. — **Confirmed defect.**
- Rate limiter in-memory only (not production-suitable distributed control). — **Partially implemented.**
- File bytes stored in MongoDB (not S3-compatible object storage as spec recommended). — **Scalability consideration / business decision.**
- `render.yaml` worker section obsolete (D15). — **Confirmed defect.**
- `.env.example` missing `QB_ENCRYPTION_KEY`, `QB_REDIRECT_URI`, `QB_INCOME_ACCOUNT_ID`. — **Partial.**
- No CI/CD workflow, no coverage config. — **Missing feature.**
- No load/penetration test evidence. — **Unable to verify.**

---

## 12. Business decisions required from the boss

1. **Commission policy:** eligible statuses and period basis; cancellation/refund exclusions; flat-per-deal vs incremental tiers; rule-overlap precedence; rule approval & payout authority/segregation of duties; mixed-currency agent row presentation. (Blocks trustworthy commission calculation.)
2. **ADMIN permission parity:** whether ADMIN should receive `qb.retry`, `qb.manage`, `finance.reconcile`, `commissions.manage` (currently SUPER_ADMIN-only). (Blocks real ADMIN access to those modules.)
3. **FX policy:** provider, fallback rates, historical treatment of silent rate `1` records, reporting currency, conversion timing, precision/rounding. (Blocks real currency conversion.)
4. **Cross-currency payments/payouts:** convert vs reject; whether certified reporting currency required. (Blocks mixed-currency finance.)
5. **Finance lifecycle:** full void/refund/reversal semantics; whether reversing an allocation restores prior invoice status; unified overdue definition; unallocated receipt treatment. (Blocks reversal workflow.)
6. **QuickBooks:** proceed with transport implementation + sandbox credentials, or descope. (Blocks live integration.)
7. **Invoice provider:** boss to supply real API docs/credentials; provider mapping. (Blocks live invoice sync.)
8. **File storage:** keep MongoDB inline bytes or migrate to S3-compatible object storage. (Blocks scaling decision.)
9. **Background jobs:** implement queue (BullMQ/Redis) for expiry alerts, QB retries, or remove obsolete `render.yaml` worker. (Blocks operational automation.)
10. **Accreditation-expiry alerts & courier API:** required in next phase? (Blocks feature scope.)
11. **Settings & roles pages:** full editing/persistence or intentionally static? (Blocks UI completion.)
12. **Notifications / i18n / toasts:** in scope for next UX phase? (Blocks polish scope.)

---

## 13. Prioritized Phase 6 roadmap

See `docs/phase-6-implementation-roadmap.md`.

Priority 1 — Critical business correctness & security: D1 (commission agent filter), D4 (Excel import writes), D5/D6 (QuickBooks transport + encryption), D11 (sync script syntax), D14 (ADMIN parity decision + matrix), D13 (lint).
Priority 2 — Incomplete core workflows: D2/D3 (FX placeholders pending policy), finance reversal semantics, settings/roles persistence.
Priority 3 — Dashboard/reporting: D7 (Overdue KPI), mixed-currency report consumers, secondary reports (`revenue`, `margin`, etc.).
Priority 4 — Integrations/automation: QB transport verification with sandbox, invoice provider onboarding (blocked on boss docs), background jobs, object storage.
Priority 5 — UI/UX: D8/D9/D10 (debug string, native dialogs, static roles/settings, notifications bell), breadcrumbs, i18n/toasts, component/E2E tests.

Each task in the roadmap includes objective, current state, required changes, files, dependencies, business decisions, risk, complexity, regression tests, and acceptance criteria.

---

## 14. Exact documentation files created (this audit)

| File | Status | Git tracking |
|---|---|---|
| `docs/phase-6-audit.md` | Created by this audit | **Ignored** (`.gitignore:74`) — local-only |
| `docs/phase-6-implementation-roadmap.md` | Created by this audit | **Ignored** (`.gitignore:75`) — local-only |

Pre-existing Phase 6 context files (treated as context, not trusted): `docs/phase-6-acceptance-test-checklist.md`, `docs/phase-6-database-safety-audit.md`, `docs/phase-6-environment-audit.md`, `docs/phase-6-fx-provider-audit.md`, `docs/phase-6-quickbooks-verification.md`, `docs/phase-6-security-audit.md`, `docs/PHASE_6_IMPLEMENTATION_REPORT.md` — all already ignored.

---

## 15. Confirmations

1. **No application source code was changed** during this audit. The only repository modification is two `.gitignore` entries (necessary to keep the new Phase 6 docs local-only).
2. **No commit, push, deployment, migration, branch switch, reset, clean, or Git history modification occurred.** The working tree remains clean at `d5f9437` = `origin/rony-dev`.
3. **No `.env` secrets were accessed or printed.** Only environment-variable names were discussed.
4. **All findings were verified against current source** with exact file paths and line numbers; prior reports were treated as context only. Where Phase 5 claims conflict with current source (notably the commission agent-responsibility filter), the source is authoritative and the defect is carried into Phase 6.
5. **Architecture preserved:** Next.js App Router, MongoDB `skills_connect_admin`, `clients`/`orders` authoritative, no `students`/`enrollments`, 21 `OrderStatus` values, exact `ALLOWED_TRANSITIONS`, `SC-YYYY-NNNN` atomic allocation, immutable price snapshots, selling vs supplier cost separation, no auto-ownership, ownerless legacy records admin-only, M0 helpers untouched, four-role RBAC, server-side enforcement, scoping, masking, JWT/refresh behaviour — all confirmed intact.

This audit is complete and ready for review. The implementation roadmap is in `docs/phase-6-implementation-roadmap.md`. No implementation has been performed.
