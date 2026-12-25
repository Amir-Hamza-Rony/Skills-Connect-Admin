# RULES — Skills Connect Admin

Durable business, security, data, and engineering rules. Owner instructions
override this file.

## Access control and security

- Every non-public API route uses `withAuth` + permission checks; errors are `{ error: { code, message } }`.
- 6 canonical roles: SUPER_ADMIN, OPS_ADMIN, ACCOUNTS, SALES_BDC,
  EXTERNAL_BROKER, CANDIDATE. Legacy aliases ADMIN/BDC/B2B_AGENT/EMPLOYEE map
  at auth/comparison layer only; never rename stored role values.
- 5 isolated portals: `/admin`, `/ops`, `/sales`, `/partner`, `/applicant`; `portalRedirectFor()` enforces redirects.
- SUPER_ADMIN bypasses permission checks; all other roles are checked
  server-side. Frontend visibility is display-only and never grants access.
- Data scoping is enforced in API handlers (list/detail/update/delete/search/
  export/reports): SALES_BDC/BDC sees own orders; EXTERNAL_BROKER/B2B_AGENT
  sees own agency orders; legacy ownerless orders fail closed
  (`checkOrderAccess`, `getAccessibleClientIds`, `checkClientAccess`,
  `filterOrdersByRole` are protected helpers — do not weaken).
- Financial masking is server-side (`applyFinancialVisibility`,
  `maskFinancialFields`); keys are deleted from JSON, not set undefined.
  4-layer policy:
  - SUPER_ADMIN / ACCOUNTS: all layers visible (True RTO Cost, Approved
    Internal Floor, B2B Wholesale, B2C Retail).
  - OPS_ADMIN: True RTO Cost hidden; other layers view-only.
  - SALES_BDC: True RTO Cost hidden; Approved Internal Cost view-only; B2C
    Retail visible; B2B Wholesale hidden.
  - EXTERNAL_BROKER: only assigned B2B Wholesale tier; all else hidden.
  - CANDIDATE (IN_HOUSE_B2C): own invoice only; all cost layers hidden.
  - CANDIDATE (EXTERNAL_BROKER): all pricing/fees/invoice tabs hidden.
- Auth rules: argon2id hashing; 15-min access JWT kept in memory only (never
  localStorage/sessionStorage); rotating opaque refresh token in httpOnly
  cookie (7d, SameSite=lax, Secure in production); reuse detection revokes the
  whole session family; login rate limit 5 attempts/15 min per IP+email
  (in-memory); account lockout 10 failures/15 min; logout/logout-all and admin
  password reset/unlock supported.
- CSRF/session hygiene: refresh cookie httpOnly; client sends
  `credentials: "include"`; access tokens never persisted.
- Audit: append-only `audit_logs` (update/delete blocked); mutations and
  denied permissions are logged with actor/entity/before-after/IP/request id.
  Never log secrets/tokens/passwords.

## Applications, pricing, and finance

- Order status pipeline: DRAFT → RECEIVED → IN_PROGRESS → DELIVERED, with
  ON_HOLD / CANCELLED. Status transition writes history + workflow task
  together.
- 100-Point ID gate: RECEIVED is blocked when verified ID points < 100
  (`ID_POINTS_NOT_VERIFIED`).
- Immutable snapshots: order captures wholesale cost and pricing snapshot at
  creation/RECEIVED; repricing supplier routes never rewrites history;
  snapshots remain locked through IN_PROGRESS/DELIVERED.
- One applicant/client record can have many applications; never duplicate
  identity records per application.
- Pricing layers: True RTO Cost, Approved Internal Floor, B2B Wholesale,
  B2C Retail. Historical supplier routes preserved (expire, never delete).
- Duplicate qualification codes are allowed (Round 2 A9) — do not restore the
  old 409 duplicate-code rejection.
- Invoices: server-allocated numbers; void never delete; 7-day refund window;
  payments allocated server-side oldest-due-first (client cannot steer money);
  payment plans allow unlimited instalments; overdue sweep flips past-due
  invoices/instalments to Overdue.
- Currency policy (Phase 8B): AUD-only approved base currency; historical
  multi-currency records are preserved; never silently sum across currencies
  (mixed-currency totals return `null`); currency mismatch fails closed; no
  silent AUD default when currency is missing/unsupported; exchange-rate
  provider is not approved (placeholder rate = 1 paths are flagged gaps).
- RTO Bills: derived payables from non-Draft orders = `snapTrueRtoCost`;
  KPI/subtitle counts (`payableCount`, totals) must come from the full filtered
  set, not the current page. Dangling `rtoId`s collapse into `Unlinked RTO`
  and are not reassigned.
- Commissions: commission rules/records/payouts; approval/rejection workflow;
  BDC ledger shows margin vs approved internal cost; commission currency
  conversion must not guess rates.
- Reports must reconcile with finance/dashboard totals and scope by role.

## Documents, Excel, integrations, jobs

- Documents: bytes stored as BSON Binary in MongoDB (`data` field never
  returned in JSON API responses); allowed content types enforced; uploads,
  downloads, reviews access-logged; versions supersede (no overwrite).
- Excel imports: validate before write; bulk mappings/templates; import
  history filters guard docs. Price matrix: explicit sourcing agent per
  RTO+Qualification (no guessed assignment); RTO matched by verified code;
  qualification exact normalized code; currency/effectiveFrom must not be
  silently defaulted; overlap prevention; deterministic guard
  `price_matrix_lock:<qualOid>:<rtoOid>` (insertOne unique `_id`); cleanup
  only with owner token match; failures audited; never age-delete guards.
- QuickBooks: fail closed when `QB_ENCRYPTION_KEY` missing; AES-256-GCM token
  encryption; sync queue idempotency (Mongo unique key); webhook HMAC-SHA256
  with constant-time `safeEqual`; AUD currency; never claim live integration
  works without sandbox proof.
- Background jobs: MongoDB `jobs`; atomic claim via `findOneAndUpdate` with
  10-min lock; exponential backoff capped 30s; max attempts → failed
  dead-letter; idempotency keys prevent duplicates; cron endpoint requires
  `settings.manage`; bounded batches (default 25). Do not reintroduce BullMQ/
  Redis assumptions.

## Data safety and working rules

- Never read/print `.env`, secrets, passwords, tokens, cookies. Use
  `.env.example` for names. Never commit `.env` or confidential `.docx` specs.
- Never edit/delete real records. Test records use prefix `TEST-2026-12-20`
  only, and must be cleaned up after testing.
- Baseline counts must remain: Applications 962, Qualifications 191, RTOs 18,
  Agents 27, Users 13, Applicants 895 (verify via live API).
- No commit/push/merge/deploy unless explicitly requested by the owner.
- Rendered/runtime proof required for claims; no PASS from code inspection.
- No fabricated data: unresolved references render `-`; do not invent agent
  classification or RTO links.
- Never surface `[object Object]` or raw object dumps; searches must exclude
  literal `[object Object]` garbage.
- Read Next.js 16 docs in `node_modules/next/dist/docs/` before code changes.
- Run `npm run typecheck`, `npm run lint`, `npm test` (and build when asked)
  after code changes; keep existing conventions (App Router route handlers,
  Tailwind/shadcn UI, store functions in `src/lib/`, types in `types.ts`).
- Documentation governance: exactly 7 canonical docs; after any task update
  only `docs/CURRENT_STATE.md`, `TODO.md`, `PROGRESS.md` (and
  `docs/DECISIONS.md` if a decision changed). No new doc without owner
  approval. Archive, never delete, owner files.
