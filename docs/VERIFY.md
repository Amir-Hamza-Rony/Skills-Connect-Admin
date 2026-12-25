# VERIFY — Skills Connect Admin

Use these checks for every task. Never read/print `.env` values or tokens.

## Standard validation

```powershell
npm run typecheck   # next typegen && tsc --noEmit — expect exit 0
npm run lint        # oxlint — expect 0 errors (pre-existing warnings OK)
npm test            # vitest run — expect all files/tests pass, exit 0
npm run build       # production build — print unfiltered, expect exit 0
```

- Known quirk: `mongodb-memory-server` may log a child-process SIGKILL teardown warning after tests pass (not a failure).
- Dev server health: `GET http://localhost:3000/api/health` → HTTP 200 `{ "status": "ok", "db": "connected" }`. Readiness: `/api/health/ready`.
- Login rate limit is in-memory (5/15 min per IP+email); restarting dev server resets it. Avoid parallel browser refresh calls (rotation revokes the family).

## Auth for API/browser proof (no secrets printed)

- Load `.env` inside a temporary script only; send
  `POST /api/auth/login` with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`;
  keep token/cookie in memory; never echo them.
- Browser rendered proof: attach CDP to ONE existing tab, inject only the httpOnly `refresh_token` cookie via `Network.setCookie` (value not logged), navigate once, wait for rendered text, extract visible values. Close extra tabs; delete temporary scripts (`scripts/zz_*.mjs`) after use.

## Baseline counts (must stay restored)

| Entity | Endpoint (authenticated) | Expected |
|---|---|---|
| Applications | `GET /api/orders?page=1&pageSize=1` → `total` | 962 |
| Qualifications | `GET /api/masters/qualifications?page=1&pageSize=1` → `total` | 191 |
| RTOs | `GET /api/masters/rtos?page=1&pageSize=1` → `total` | 18 |
| Agents | `GET /api/masters/agents?page=1&pageSize=1` → `total` | 27 |
| Users | `GET /api/users` → `total` | 13 |
| Applicants | `GET /api/clients?page=1&pageSize=1` → `total` | 895 |

## RTO Bills regression proof (Round 7 Part A)

API (`GET /api/finance/rto-bills`, SUPER_ADMIN/ACCOUNTS only):
- Unfiltered: `total=957`, `payableCount=15`, `grandTotal=26000`,
  `totalsByRto.length=1`.
- `?search=Unlinked%20RTO&page=1`: `total=53`, `pages=2`, `payableCount=15`,
  `grandTotal=26000`.
- `?search=Unlinked%20RTO&page=2`: `total=53`, `page=2`, `payableCount=15`,
  `grandTotal=26000`.

Rendered `/finance/rto-bills` (Chrome/CDP):
- Unfiltered: Total orders 957, Payable orders 15, Payable RTO groups 1,
  Total payable $26,000.00, `957 total · 15 payable · 1 payable RTO group`,
  pager `Page 1 of 20 · 957 orders`.
- Search "Unlinked RTO" page 1: 53 total, 15 payable, 1 group, $26,000.00,
  `Page 1 of 2 · 53 orders`; page 2: 53 total, 15 payable, 1 group,
  $26,000.00, `Page 2 of 2 · 53 orders`.
- Automated: `tests/rto-bills.test.ts` (role gates 200/200/403/403, totals).

## Final proof checklist (per task/round)

1. Stop dev server; delete `.next`; record MB freed.
2. `npm run typecheck` → exit 0.
3. `npm run build` → unfiltered output, exit 0.
4. `npm test` → record exact test files and tests passed, exit 0.
5. Start ONE fresh `npm run dev`; confirm health 200 on `localhost:3000`.
6. Verify baseline counts restored via live API.
7. Remove temporary scripts/test records; confirm no secrets in output.
8. `git status --short` summary; confirm no commit/push and Part B made no
   code changes; report docs tree + line counts + archive index.

## Environment variable names (values never printed)

Required: `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`.
Optional: `MONGODB_DB`, `ACCESS_TOKEN_TTL_MIN` (15), `REFRESH_TOKEN_TTL_DAYS`
(7), `COOKIE_SECURE`, `COOKIE_SAME_SITE`, `LOGIN_RATE_LIMIT_MAX` (5),
`LOGIN_RATE_LIMIT_WINDOW_MIN` (15), `ACCOUNT_LOCK_MAX_FAILURES` (10),
`ACCOUNT_LOCK_MINUTES` (15), `NEXT_PUBLIC_API_BASE_URL`,
`NEXT_PUBLIC_APP_NAME`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`,
`SEED_ADMIN_NAME`. QuickBooks only: `QB_ENCRYPTION_KEY`, `QB_CLIENT_ID`,
`QB_CLIENT_SECRET`, `QB_REALM_ID`, `QB_WEBHOOK_SECRET`, `QB_REDIRECT_URI`,
`QB_SANDBOX`, `QB_TOKEN_URL`, `QB_AUTH_URL`, `QB_INCOME_ACCOUNT_ID`.
`REDIS_URL` is NOT referenced by application code (Redis not integrated).
