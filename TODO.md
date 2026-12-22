# TODO — Skills Connect Admin

Current open work only. Updated after every task (see `AGENTS.md`).
Last updated: 2026-12-22.

## Owner decisions / external dependencies (blocking production sign-off)

- [ ] **QuickBooks sandbox verification:** obtain QB sandbox credentials and
  `QB_ENCRYPTION_KEY`; run OAuth + invoice/payment sync + webhook end-to-end
  before claiming live integration works.
- [ ] **Vercel Cron:** enable cron in project settings for
  `/api/cron/process-jobs`; resolve cron auth without bearer token.
- [ ] **Agent classification:** decide how In-House vs External agents are
  marked in data (`agent_group` / `is_external`); currently both dropdown
  groups list all 27 active agents with a transparent note.
- [ ] **FX policy:** confirm AUD base currency and an exchange-rate provider;
  resolve placeholder rate = 1 paths (orders/commissions) and historical
  multi-currency treatment.
- [ ] **Dangling references:** decide whether to repair 43 non-Draft orders
  with dangling `rtoId` and 526 orders without resolvable applicant (519 null
  `clientId`, 7 dangling). Do not fabricate links; UI renders `Unlinked RTO`
  / `-` meanwhile.
- [ ] **Excel master hub / deployment:** confirm production MongoDB Atlas
  settings and any remaining migration workbook requirements.

## Technical follow-ups (non-blocking for demo)

- [ ] In-memory rate limiter → shared store (e.g. Redis) for multi-instance
  deployments; Redis is currently not integrated.
- [ ] Consolidate MongoDB client connection pattern for cold starts / scale.
- [ ] Re-audit financial masking coverage on remaining endpoints (e.g.
  enrolment-kits and any master sub-routes) before production.
- [ ] Price matrix deferred hardening: stale-writer fencing, automatic crash
  recovery, maintenance mode with atomic admission, import lifecycle records,
  automated orphan guard cleanup (manual owner-verified cleanup only).
- [ ] Document version history records (current model: versions supersede,
  no separate history collection).
- [ ] Confirm lint warnings cleanup (0 errors, pre-existing warnings only).

## Recently completed

- [x] STEP FIXES + FULL REGRESSION + FINAL VALIDATION (2026-12-22):
  KITS (active filter, {kit} POST, PATCH fileName/sizeBytes, DELETE
  200), CHANNEL (server-side channel validation, UI Channel prefill/
  select, mismatch 400), AUDIT (objectIdHex single-key fix, sanitized
  changes, client PATCH diffs), COMMISSION (agentId XOR
  responsibility, 400 on both/neither), Step 5 regression 16/16
  sections PASS, Step 6 validation (typecheck/build/test/lint exit
  0, .next freed 361.86 MB, dev on 3001 health 200, baseline counts
  restored, no TEST leftovers).
- [x] AUTH LOOP FIX (2026-12-22): after a 401 the client does one silent
  refresh + one retry; if the retry is still 401 the session is now dropped
  (clearSession) so the UI goes to login once instead of looping.
  Verified: login 200; /api/auth/me 401 without token; /api/auth/refresh
  200; /api/auth/me 200 with the refreshed token; repeat 200 (no refresh).
- [x] SWEEP FIXES (2026-12-22) — partial pass: FIX 1 enrolment-kit
  Qualification/RTO selects (SearchableSelect), FIX 2 B2B price-list
  category channel filtering + server-side channel validation, FIX 3
  Effective-from prefill on price list / commission rule edit dialogs,
  FIX 4 bundle View/Edit, FIX 6 RTO demo placeholders, FIX 7 price-category
  empty-dropdown text; JHDHJ7347 mapping check (no duplicate); typecheck 0,
  test 436/436, build 0.
- [x] LIVE A-TO-Z FIXES (Fixes 5–8) + Final Validation (2026-12-21): Fix 5
  RTO Partner hard-delete (partners total 0); Fix 6 Add Applicant agent
  dropdown popover fully visible; Fix 7 Audit log no raw objects / no "No field
  changes recorded"; Fix 8 Reports "clients with orders" label; typecheck 0,
  build 0, test 436/436 pass, fresh dev health 200, baseline counts verified.
- [x] Round 7 Part A: RTO Bills payable KPI/subtitle now counts from full
  filtered set (`payableCount`); rendered proof passed (15 payable,
  $26,000.00 on unfiltered and search pages 1–2). (2026-12-21)
- [x] Part B: 7 canonical docs consolidated; all other docs archived under
  `docs/archive/` with index; update rule added to `AGENTS.md`. (2026-12-21)
- [x] Rounds 2–6 boss changes and fixes (see `PROGRESS.md`). (2026-12-20)

## Rules reminder

- Update only `docs/CURRENT_STATE.md`, `TODO.md`, `PROGRESS.md` (and
  `docs/DECISIONS.md` if a decision changed) after a task.
- No new docs without owner approval; no commit/push unless asked.
