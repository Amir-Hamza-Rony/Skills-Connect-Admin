# DECISIONS — Skills Connect Admin

Durable decisions, newest first. Update only when a decision changes.

## D-013 — Documentation consolidation (2026-12-21)

- Exactly 7 canonical docs: `AGENTS.md`, `docs/CURRENT_STATE.md`,
  `docs/RULES.md`, `docs/VERIFY.md`, `docs/DECISIONS.md`, `TODO.md`,
  `PROGRESS.md`.
- All other docs archived under `docs/archive/` with index
  `docs/archive/README.md` (file, date, why removed). Owner files are archived,
  never deleted.
- Update rule: after any task update ONLY `docs/CURRENT_STATE.md`, `TODO.md`,
  `PROGRESS.md` (and `docs/DECISIONS.md` if a decision changed). Creating any
  new doc requires owner approval.

## D-012 — Round 7 RTO Bills payable KPI (2026-12-21)

- `GET /api/finance/rto-bills` returns `payableCount` computed from the full
  filtered non-Draft set (before pagination).
- UI uses `data.payableCount`, falling back to the sum of `totalsByRto[].count`
  if absent. Reason: page-local counting showed 0 on pages without payable rows.
- Dangling order `rtoId`s remain collapsed into one `Unlinked RTO` group; no
  real-record reassignment.

## D-011 — Round 2–6 business/UI changes (2026-12-20)

- Horizontal tabs everywhere; grouped sales-agent dropdowns; "Source Agent"
  renamed "RTO Partner"; "External Agents" rename; "agent tier" wording;
  Compliance header + price-entry field; duplicate qualification codes allowed;
  global CRUD for masters; professional placeholders/toasts/error messages;
  settings editable and DB-persisted; BDC ledger shows enrolment code; global
  search includes RTOs/agents and excludes literal `[object Object]`; RTO Bills
  labels reconcile payable vs total counts. No real records altered.

## D-010 — Price matrix import concurrency guard (2026-11-23)

- Deterministic guard document `price_matrix_lock:<qualOid>:<rtoOid>` via
  `insertOne` unique `_id`; owner-token verified cleanup; explicit sourcing
  agent per RTO+Qualification; no guessed agent; no silent currency/date
  defaults; history excludes guard docs.
- Deferred: stale-writer fencing, automatic crash recovery, maintenance mode,
  import lifecycle records, automated orphan guard cleanup (require
  infrastructure beyond current scope).

## D-009 — Documents in MongoDB BSON (2026-11-xx)

- Store document bytes directly as BSON Binary in MongoDB; no S3/object
  storage, no presigned URLs. `data` is never returned in JSON responses;
  versions supersede; all access logged.

## D-008 — QuickBooks: implement but do not claim live verified (2026-12-20)

- OAuth, AES-256-GCM token encryption, sync queue, webhook HMAC (constant-time
  `safeEqual`), transport layer with retries are implemented.
- Not verified against Intuit sandbox (no credentials). Do not claim live
  integration works until sandbox OAuth + sync are proven. Fail closed when
  `QB_ENCRYPTION_KEY` is missing.

## D-007 — Background jobs: MongoDB + cron, not BullMQ/Redis (2026-12-20)

- Vercel-compatible MongoDB `jobs` collection + `POST /api/cron/process-jobs`
  with atomic claim, exponential backoff, max attempts, idempotency keys.
- Redis is not integrated; rate limiting stays in-memory (single-instance
  limitation accepted for demo; revisit for multi-instance production).

## D-006 — AUD-only finance policy (2026-12-20)

- AUD approved as the finance/reporting currency. Historical multi-currency
  records preserved; never silently sum across currencies (mixed totals return
  `null`); fail closed on currency mismatch. Exchange-rate provider not
  approved; placeholder rate = 1 paths remain flagged gaps.

## D-005 — Financial visibility enforced server-side (2026-11)

- 4-layer visibility matrix enforced via `applyFinancialVisibility` /
  `maskFinancialFields` (keys deleted from JSON). Frontend hiding is never
  security. Protected helpers (`checkOrderAccess`, `getAccessibleClientIds`,
  `checkClientAccess`, `maskFinancialFields`, `filterOrdersByRole`) unchanged.

## D-004 — Canonical roles and legacy alias normalization (2026-11-18)

- 6 canonical roles with 5 portals; legacy aliases ADMIN/BDC/B2B_AGENT/EMPLOYEE
  normalized at auth/comparison layer only. Stored DB role values not renamed.

## D-003 — Single Next.js service (2026-10-30)

- Removed separate Express backend (`server/`); Next.js App Router route
  handlers + MongoDB raw driver serve frontend and API on one port. Vercel
  native deploy compatible.

## D-002 — Auth design (2026-10-30)

- Argon2id password hashing; 15-min JWT access token kept in memory only;
  rotating opaque refresh token in httpOnly cookie (7d); reuse detection
  revokes family; per-IP+email login rate limit and account lockout.

## D-001 — Data safety and proof rules (ongoing)

- Never edit/delete real records; test data prefix `TEST-2026-12-20` only and
  cleaned up. Never read/print `.env`/secrets. No commit/push/deploy without
  explicit owner request. Rendered/runtime proof required for PASS. Baseline
  counts preserved: 962 applications, 192 qualifications, 18 RTOs, 27 agents,
  13 users, 894 applicants.
