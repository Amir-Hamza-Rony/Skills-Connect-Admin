# TODO — Skills Connect Admin

Current open work only. Updated after every task (see `AGENTS.md`).
Last updated: 2026-12-21.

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
