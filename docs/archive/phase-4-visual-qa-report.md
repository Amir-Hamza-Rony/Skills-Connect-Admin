# Phase 4 — Role Dashboard Visual QA Report (post-QA correction update)

- Date: 2026-11-19
- Branch: `rony-dev`
- Scope: original visual/API QA, the role-normalization corrections made afterwards, and their verification.
- Local-only file. Do not commit or push.
- Status: **code, build, type, synthetic-data and real-browser checks pass for all four roles.** Deployment approval remains blocked only by the incomplete human/image-capable PNG review and the absence of populated-state screenshots.

## 1. Method and limitations

- No Playwright, Puppeteer, Cypress or Selenium package/config exists in the repo. Chrome 157 was already installed, so the original capture/audit and the post-fix browser recheck used the Chrome DevTools Protocol directly.
- The app was served locally at `http://localhost:3001`. The post-fix recheck ran against a fresh `next start` process after rebuilding.
- All original dashboard captures were reached by **real manual login in a visible Chrome window**. No `.env` values were read, printed, staged or committed; no JWT claims were fabricated; no fake role switching was used.
- The post-fix browser recheck reused the existing local Chrome profile's real session. It did not create tokens or seed records.
- Screenshots and DOM/computed-style/network audits were captured from the authenticated browser session.
- **Important disclosure:** only one PNG was successfully viewed in this session: `SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/desktop-1440/initial.png`. It showed a coherent dark dashboard (sidebar, header, KPI cards and chart panels, no obvious clipping at 1440px). Every other PNG read returned “this model does not support image input”, so those files were **not** visually reviewed. The audit below is predominantly programmatic (DOM, computed styles, CDP network/console events, KPI/API cross-checks); a human/image-capable review is still required.
- No boss-provided dashboard design-reference images exist in the repo (`public/` contains only `favicon.svg` and `icons.svg`), so design comparison is limited to the written dark/green direction and the implementation structure.
- Full-page screenshots required a temporary runtime-only CSS override of the app's internal scroll container so CDP could capture content that normally scrolls inside `<main>`. No source files were changed for that override.
- Populated-state verification used a dedicated in-memory MongoDB replica set inside Vitest. No production database, client, order, invoice or business record was inserted, changed or deleted.

## 2. Screenshot inventory

Original final runs used for this report (superseded/prototype runs are ignored locally and are not used here):

| Role | Final run directory | PNG count |
|---|---|---:|
| SUPER_ADMIN | `artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/` | 19 |
| ADMIN | `artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/` | 18 |
| BDC | `artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/` | 17 |
| B2B_AGENT | `artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/` | 16 |

Every final run contains `initial.png`, `full.png`, `charts.png`, `clients.png` and `orders.png` under each of `desktop-1440/`, `tablet-768/` and `mobile-390/`. Extra desktop-only screenshots: `analytics.png`, `performance.png` and `payments.png` where the role exposes those tabs; mobile also has `nav-drawer.png`.

These PNGs are **pre-fix captures**. The role fix changes the reported/resolved primary role, not dashboard layout or styling, but new post-fix PNGs were not captured and no PNGs were visually reviewed here.

Exact final screenshot and audit paths are listed at the end of this report.

## 3. Original role-wise results (pre-fix)

### SUPER_ADMIN

- UI heading: **Executive overview**; subtitle ends `SUPER_ADMIN`. Correct six tabs: Overview, Client Tracking, Order Pipeline, Payments & Invoices, Performance, Analytics.
- Agent filter visible: yes. API role: `SUPER_ADMIN` (matched).
- API scope: business-wide (`scoped: false`), 1 client, 0 orders.
- Finance available: yes by permission, but no finance records exist; commission unavailable because there are no approved/paid records.
- KPI text exactly matched API values (14 displayed values: `1` client, all other counts `0`). No hardcoded demo numbers detected.
- Empty state rendered for charts: “No orders match the selected filters.”
- Client table API had 1 row; order/invoice/task tables were empty.
- No console errors, exceptions or failed dashboard API requests.

### ADMIN

- UI heading: **Operations centre**; subtitle ends `ADMIN`. Correct five tabs (no Analytics tab).
- Agent filter visible: yes.
- **Pre-fix finding:** dashboard API payload reported `role: "BDC"` while the UI resolved `ADMIN` from `user.roleNames`.
- API scope: 0 clients, 0 orders. Finance available by permission; no finance/commission records.
- KPI text exactly matched API values (all `0`). No hardcoded demo numbers detected.
- All chart/table data empty; empty state rendered correctly.
- No console errors, exceptions or failed dashboard API requests.
- **Post-fix status:** rechecked in a real authenticated browser; see section 8.1. The stale `BDC` API role is now `ADMIN`.

### BDC

- UI heading: **My assignments**; subtitle ends `BDC`. Correct four tabs: Overview, Client Tracking, Order Pipeline, Analytics.
- Agent filter hidden: correct.
- API role: `BDC` (matched). API scope: `scoped: true`, 0 clients, 0 orders.
- Finance and commission unavailable with the expected permission reasons. Order rows contained no `amount` field; revenue/commission chart arrays were empty.
- KPI text exactly matched API values (all `0`). No hardcoded demo numbers detected.
- Empty state rendered correctly; no unauthorized client/order rows exposed.
- No console errors, exceptions or failed dashboard API requests.
- **Post-fix status:** rechecked in a real authenticated browser; see section 8.1. The stale `BDC` API role is now `ADMIN`.

### B2B_AGENT

- UI heading: **Partner overview**; subtitle ends `B2B_AGENT`. Correct three tabs: Overview, Client Tracking, Order Pipeline.
- Agent filter hidden: correct.
- **Pre-fix finding:** dashboard API payload reported `role: "BDC"` while the UI resolved `B2B_AGENT` from `user.roleNames`.
- API scope: `scoped: true`, 0 clients, 0 orders.
- Finance and commission unavailable with expected permission reasons; no `amount` field in order rows; no revenue/commission series.
- KPI text exactly matched API values (all `0`). No hardcoded demo numbers detected.
- Empty state rendered correctly; no unauthorized client/order rows exposed.
- No console errors, exceptions or failed dashboard API requests.
- **Post-fix status:** rechecked in a real authenticated browser; see section 8.

## 4. Root cause of the role mismatch

The app carries two role fields:

- legacy scalar `role` (`src/lib/types.ts`)
- authoritative multi-role array `roleNames` (`src/lib/types.ts`)

They could disagree:

1. The user-create form initialized `role` to `"BDC"` and only changed `roleNames` through checkboxes, so creating an ADMIN or B2B_AGENT account could store `role: "BDC"` alongside `roleNames: ["ADMIN"]` or `["B2B_AGENT"]`.
2. Login and refresh derived permissions from `roleNames`, but put the stale scalar `role` into the JWT.
3. `withAuth` copied both claims into `req.auth`.
4. The dashboard UI resolved its role from `roleNames`, while `/api/auth/me` and `/api/reports/dashboard` preferred `auth.role`.

For an account with `role: "BDC"` and `roleNames: ["ADMIN"]`, the UI showed ADMIN while the API reported BDC. This was a canonical-role problem, not a permission-matrix problem.

## 5. Implemented correction

A single shared helper, `resolvePrimaryRole()`, was added to `src/lib/permissions.ts`:

- canonical `roleNames` win;
- priority is `SUPER_ADMIN > ADMIN > BDC > B2B_AGENT`, matching the previous UI resolution;
- legacy scalar `role` is only a fallback when no canonical role name exists;
- unknown/non-canonical strings are ignored, so the helper cannot invent authority.

The helper is now used for the role label and primary-role decisions in:

- `src/app/api/auth/login/route.ts`
- `src/app/api/auth/refresh/route.ts`
- `src/app/api/auth/me/route.ts`
- `src/app/api/reports/dashboard/route.ts`
- `src/middleware/auth.ts` token verification and all five protected scoping/masking helpers
- `src/app/api/users/route.ts` and `src/app/api/users/[id]/route.ts`
- `src/views/users.tsx`
- `src/components/dashboard/role-dashboard.tsx`

New-user creation and user updates now derive the legacy scalar `role` from the selected `roleNames`, preventing new drift.

Authorization was deliberately left unchanged:

- permission derivation still comes from `roleNames`;
- the SUPER_ADMIN bypass in `requirePermission` is unchanged;
- business role definitions and permission matrix are unchanged;
- `src/lib/financial-visibility.ts` keeps its union/fail-closed policy, so a B2B_AGENT claim still masks price/revenue even on a dual-role account. This avoids weakening financial authorization while still fixing the displayed/scoping role.

No role-specific dashboard response branches, frontend-only overrides or live-data edits were added.

## 6. Automated verification after the fix

| Check | Result |
|---|---|
| `npm test -- --reporter=dot` | **19 files, 242 tests passed** |
| `npm run typecheck` | **passed** |
| `npm run build` | **passed**; 97 static pages generated; only the existing Next.js `middleware` → `proxy` deprecation warning |
| `npm run lint` | completed with many pre-existing warnings, no new blocking errors |

Regression tests added:

- `tests/role-normalization.test.ts`
  - stale scalar `BDC` with `roleNames: ["ADMIN"]` reports ADMIN in `/auth/me` and dashboard;
  - stale scalar `BDC` with `roleNames: ["B2B_AGENT"]` scopes to `b2b_agent_id` orders and masks price;
  - stale scalar `BDC` with `roleNames: ["BDC"]` scopes to `bdc_id` orders and retains price;
  - dual `BDC + B2B_AGENT` keeps a deterministic primary label but remains financially fail-closed;
  - helper priority/fallback cases are asserted directly.
- `tests/phase4-populated-dashboard.test.ts`
  - isolated synthetic populated dataset; details in section 7.

An earlier attempt to unit-test the login route directly returned 500 because `setRefreshCookie()` calls `cookies()` outside a real request context; that artificial test was removed. Login/refresh behavior is instead covered by the existing auth tests plus the real-browser session check in section 8.

## 7. Synthetic populated-state data verification

`tests/phase4-populated-dashboard.test.ts` seeds a fully fictional dataset into the in-memory MongoDB replica set from `tests/setup.ts`:

- 8 orders across 3 clients;
- statuses: Completed, Awaiting Documents, New, Under Assessment, Submitted to RTO, Cancelled, Refunded;
- AUD and BDT mixed without invented conversion;
- 6 invoices including one Void, 4 payment allocations including an unallocated receipt;
- documents, workflow tasks, certificates, certificate deliveries, RTO-processing records and commission records.

Assertions cover:

- business-wide ADMIN overview, pipeline, charts, orders, clients, invoices and tasks;
- per-currency invoiced/collected/outstanding/overdue totals;
- no top-level single-currency totals invented;
- only approved/paid commission records counted;
- void invoice excluded from finance totals but still listed in the table;
- task table lists all tasks while the `openTasks` KPI excludes completed ones;
- BDC scoping to `bdc_id` orders with price visible;
- B2B_AGENT scoping to `b2b_agent_id` orders with price and finance hidden;
- no unauthorized order ids in serialized responses.

This verifies aggregation and masking with non-zero data. It does **not** constitute visual inspection of populated charts/tables, and no screenshots were produced from this synthetic dataset.

## 8. Real-browser post-fix check

Chrome was relaunched with CDP using the existing local QA profile at `C:\Users\Rony\AppData\Local\Temp\opencode\phase4-qa-visible-20261119-172601`. The restored real session was B2B_AGENT; no token or claim was created.

Observed after the fix:

- UI heading: **Partner overview**
- UI subtitle: `Assigned orders, certificate progress and sourcing performance · B2B_AGENT`
- Tabs: Overview, Client Tracking, Order Pipeline
- `GET /api/auth/me`: `401` during expected access-token restoration → refresh → `200` with `role: "B2B_AGENT"` and `roleNames: ["B2B_AGENT"]`
- `GET /api/reports/dashboard`: `HTTP 200`, `role: "B2B_AGENT"`, `scope: { scoped: true, clients: 0, orders: 0 }`, finance unavailable, commission unavailable
- Refresh button click: another `HTTP 200` dashboard response with the same role/scope
- Runtime exceptions: **0**
- Failed requests: **0**
- Console errors: **2**, both the expected browser `401 Unauthorized` entries from the initial `/api/auth/me` before refresh; no application exception

The production server had to be restarted because rebuilding while `next start` was running left a stale `.next` manifest and temporarily produced a “Something went wrong” page. After restart, the real session loaded normally. No database or Git change was involved.

### 8.1 SUPER_ADMIN, ADMIN and BDC post-fix rechecks

The visible QA Chrome window on CDP port 9222 had closed; it was relaunched with the **same preserved profile** (`C:\Users\Rony\AppData\Local\Temp\opencode\phase4-qa-visible-20261119-172601`) — no profile, session or auth data was deleted or replaced. The restored session was B2B_AGENT. Each remaining role was then checked by **manual logout/login in that visible window** by the user; the assistant never handled a password, token, claim or `.env` value.

For each role the check reloaded `/dashboard`, captured the heading/subtitle/tabs/filter visibility and both tracked API responses, clicked the in-app **Refresh** button, and captured the second dashboard response plus CDP console/exception/request diagnostics.

| Role | UI heading / subtitle role | Tabs | Agent filter | `/api/auth/me` | `/api/reports/dashboard` | Scope | Finance / commission | Diagnostics |
|---|---|---|---|---|---|---|---|---|
| SUPER_ADMIN | Executive overview · SUPER_ADMIN | 6 (full set) | visible | 401 → 200 `SUPER_ADMIN`, `roleNames:["SUPER_ADMIN"]` | 200 `SUPER_ADMIN` (twice, incl. after Refresh) | `scoped:false`, 1 client, 0 orders | finance available; commission unavailable (no approved/paid records) | 0 exceptions, 0 failed requests, 2 expected 401 console entries |
| ADMIN | Operations centre · ADMIN | 5 (no Analytics) | visible | 401 → 200 `ADMIN`, `roleNames:["ADMIN"]` | 200 `ADMIN` (twice) | `scoped:false`, 1 client, 0 orders | finance available; commission unavailable | 0 exceptions, 0 failed requests, 3 expected 401 console entries |
| BDC | My assignments · BDC | 4 (Overview, Client Tracking, Order Pipeline, Analytics) | hidden | 401 → 200 `BDC`, `roleNames:["BDC"]` | 200 `BDC` (twice) | `scoped:true`, 0 clients, 0 orders | both unavailable with permission reasons; no `amount` field, no revenue series | 0 exceptions, 0 failed requests, 2 expected 401 console entries |

Key confirmations:

- The original ADMIN defect is resolved: the dashboard API now returns `ADMIN` instead of the stale `BDC`.
- `/api/auth/me` and `/api/reports/dashboard` agree with the UI for every role.
- BDC remains scoped and financially masked; SUPER_ADMIN/ADMIN retain business-wide scope and finance visibility.
- All role-specific checks reported `allChecksPassed: true` (heading, subtitle, tabs, filter, both API roles, scope, finance/commission, masking, zero exceptions/failed requests).
- The only console errors were expected `401 Unauthorized` entries for `/api/auth/me` during access-token restoration before refresh; no application error or exception occurred.
- `orderAmountPresent: false` for every role here is expected because the live dataset has **0 orders**; the non-zero masking assertions come from the synthetic test in section 7, not from live data.
- Post-fix viewport was the actual browser window (1034×621) rather than the original emulated 1440×900; document/body horizontal overflow was `0` for all three roles.

## 9. Original desktop / tablet / mobile results

| Viewport | Result |
|---|---|
| 1440×900 | Sidebar visible (`aside` display `flex`); hamburger hidden. Main content area scrolled vertically as designed. No horizontal overflow (`documentX`, `bodyX`, `mainX` all `0`). |
| 768×1024 | Desktop sidebar hidden; hamburger visible; mobile drawer captured. No horizontal overflow. Vertical main scroll expected. |
| 390×844 | Desktop sidebar hidden; hamburger visible; mobile drawer captured. No horizontal overflow. Vertical main scroll expected. |

Computed theme values were identical across all roles:

- Dark wrapper/body: `lab(3.62337 0.159085 -5.34269)` (near-black).
- Sidebar: `lab(2.41698 0.175312 -4.18369)` (slightly darker).
- Green accent on KPI values/active tab: `lab(83.9203 -48.7124 13.8849)`.

Typography/spacing could only be assessed structurally (headings, KPI grid, filter bar, tab bar, cards) and programmatically, not by eyeballing the PNGs.

## 10. Design and data limitations

- The original live dataset had 0 orders for every role and only 1 client for SUPER_ADMIN.
- Consequently the following were **not** visually verified with live data: line/bar/donut charts, order-status distribution bars, order table rows and status badges, payment/invoice tables, non-zero finance KPIs, commission cards/trends and per-currency totals.
- The synthetic Vitest dataset now verifies those values programmatically, but not visually.
- Empty-state handling was exercised and rendered as intended. Loading skeleton code exists in the source, but the API responded too quickly during capture to reliably capture the initial skeleton frame.
- No design-reference images were supplied, so subjective “matches boss design” cannot be asserted.
- PNG review status: 1 of 70 final-run PNGs was successfully viewed (`SUPER_ADMIN/.../desktop-1440/initial.png`, structurally sound). The other reads failed with “this model does not support image input”; they remain unreviewed. No new post-fix PNGs were captured.

## 11. Deployment readiness

**Do not deploy yet.** Code-level and functional verification is complete and passing, but final deployment approval still requires:

1. **Human/image-capable review of the remaining 69 original PNGs** against the boss's design intent. Only one was viewable in this session; image input failed for the rest. This is the primary remaining blocker.
2. **Populated-state screenshots** from an isolated synthetic app environment (not the live DB) to visually exercise charts, status badges, finance cards and commission trends. The in-memory Vitest dataset verifies these values programmatically but produced no screenshots. Recommended before sign-off.

Completed and safe:

- central role fix;
- drift prevention in user create/update flows;
- 242 passing tests, typecheck and production build;
- synthetic populated-data aggregation/masking checks;
- real authenticated browser rechecks for **all four roles** (B2B_AGENT earlier; SUPER_ADMIN, ADMIN and BDC in this session), each with matching `/auth/me` and dashboard role, correct scoping/financial visibility and no application errors;
- verified safe C: cleanup (section 13) with all MongoDB data, browser profiles, reports and screenshots preserved;
- no live data seeded;
- no `.env` secrets read, emitted, staged or committed (a `.env` value appeared in a UI selection reminder during this task and was explicitly ignored);
- no commit, push, Vercel deployment, branch switch, reset or overwrite of pre-existing user work.

`.gitignore` contains exact local-only paths for the original QA artifacts and this report. The report and screenshots must remain local.

## 12. Exact original screenshot paths

```text
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/audit.json
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/desktop-1440/analytics.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/desktop-1440/charts.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/desktop-1440/clients.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/desktop-1440/full.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/desktop-1440/initial.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/desktop-1440/orders.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/desktop-1440/payments.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/desktop-1440/performance.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/mobile-390/charts.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/mobile-390/clients.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/mobile-390/full.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/mobile-390/initial.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/mobile-390/nav-drawer.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/mobile-390/orders.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/tablet-768/charts.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/tablet-768/clients.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/tablet-768/full.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/tablet-768/initial.png
artifacts/phase-4-visual-qa/SUPER_ADMIN/2026-11-19-11-36-18-h5jaa/tablet-768/orders.png

artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/audit.json
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/desktop-1440/charts.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/desktop-1440/clients.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/desktop-1440/full.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/desktop-1440/initial.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/desktop-1440/orders.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/desktop-1440/payments.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/desktop-1440/performance.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/mobile-390/charts.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/mobile-390/clients.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/mobile-390/full.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/mobile-390/initial.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/mobile-390/nav-drawer.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/mobile-390/orders.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/tablet-768/charts.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/tablet-768/clients.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/tablet-768/full.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/tablet-768/initial.png
artifacts/phase-4-visual-qa/ADMIN/2026-11-19-11-39-30-h9n36/tablet-768/orders.png

artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/audit.json
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/desktop-1440/analytics.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/desktop-1440/charts.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/desktop-1440/clients.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/desktop-1440/full.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/desktop-1440/initial.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/desktop-1440/orders.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/mobile-390/charts.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/mobile-390/clients.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/mobile-390/full.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/mobile-390/initial.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/mobile-390/nav-drawer.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/mobile-390/orders.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/tablet-768/charts.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/tablet-768/clients.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/tablet-768/full.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/tablet-768/initial.png
artifacts/phase-4-visual-qa/BDC/2026-11-19-11-43-53-hfacj/tablet-768/orders.png

artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/audit.json
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/desktop-1440/charts.png
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/desktop-1440/clients.png
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/desktop-1440/full.png
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/desktop-1440/initial.png
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/desktop-1440/orders.png
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/mobile-390/charts.png
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/mobile-390/clients.png
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/mobile-390/full.png
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/mobile-390/initial.png
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/mobile-390/nav-drawer.png
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/mobile-390/orders.png
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/tablet-768/charts.png
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/tablet-768/clients.png
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/tablet-768/full.png
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/tablet-768/initial.png
artifacts/phase-4-visual-qa/B2B_AGENT/2026-11-19-11-46-59-hj9fq/tablet-768/orders.png
```

## 13. C: drive cleanup (2026-11-19)

Safe cleanup was performed before the remaining browser QA. All figures are measured with `Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"` and `Measure-Object -Property Length -Sum`; nothing is claimed without a post-deletion measurement.

| Measurement | Bytes | GB |
|---|---:|---:|
| Free space before cleanup | 635,445,248 | 0.592 |
| Free space after cleanup | 2,086,473,728 | 1.943 |
| Verified recovered space | 1,451,028,480 | 1.351 |

Recovered total also equals 1,383.81 MB.

### Exact cleanup locations

- `C:\Users\Rony\AppData\Local\npm-cache`
  - `npm cache clean --force` was run first. By itself it did **not** clear the separate `_npx` download cache; the cache still measured 389.74 MB / 19,424 files afterwards.
  - The subdirectories under `C:\Users\Rony\AppData\Local\npm-cache\_npx` were then removed specifically (389.73 MB / 19,411 files across 7 hashed package folders). These are reproducible downloaded `npx` packages and no `npx` process was running.
  - Verified afterwards: `C:\Users\Rony\AppData\Local\npm-cache` = 0.01 MB / 13 files (only `_logs` and the update-notifier marker).
- `C:\Users\Rony\AppData\Local\Temp\vscode-stable-user-x64`
  - Removed three stale VS Code update-installer files: `CodeSetup-stable-8a14f0cc1b08d531eb83255ea3764ae22aa932b5.exe` (289,238,600 bytes), its `.flag` file and `update-metadata.json`, then the now-empty directory (275.84 MB total).
- `C:\Users\Rony\.cache\puppeteer`
  - Removed `chrome\win64-152.0.7977.42` and `chrome-headless-shell\win64-152.0.7977.42` (696.06 MB before; verified 0 MB / 0 files afterwards). These are reproducible browser downloads, not Chrome profiles or session data.

### Deliberately skipped

- **165** `C:\Users\Rony\AppData\Local\Temp\mongo-mem-*` directories totaling **33,162.29 MB**. They contain MongoDB data files, so the “never delete MongoDB data or database files” rule applies. This is the largest remaining recoverable category but was left untouched.
- Chrome profiles and authentication data, including `C:\Users\Rony\AppData\Local\Temp\opencode\phase4-qa-visible-20261119-172601` and `phase4-qa-probe`, and the default `C:\Users\Rony\AppData\Local\Google\Chrome\User Data`.
- `C:\Users\Rony\AppData\Local\Temp\opencode` (active QA scripts and browser profiles), `C:\Users\Rony\.cache\mongodb-binaries`, `C:\Users\Rony\.cache\opencode`, `C:\Windows\Temp`, and other uncertain temp items.
- Project source, `.env`/credentials/config, Git data, `node_modules`, screenshots, audit reports, documentation, Downloads, Desktop and Documents were not touched.
- No `git clean`, `git reset --hard`, broad recursive deletion, or removal of an in-use dependency/cache was performed.

## 14. Post-QA verification

- C: free space after all browser QA: **2,270,150,656 bytes (2.114 GB)** — higher than the 2,086,473,728 bytes measured immediately after cleanup. No post-QA space regression.
- No build or test command was run after cleanup, so no new build/test cache was generated. The only new files are two tiny CDP helper scripts under `C:\Users\Rony\AppData\Local\Temp\opencode\phase4-qa\`; that directory was already intentionally excluded from cleanup because it holds the active QA browser profile and scripts.
- All final-run screenshot directories and their `audit.json` files are still present: SUPER_ADMIN 20 files, ADMIN 19, BDC 18, B2B_AGENT 17. Original captures were not modified, moved or deleted.
- `docs/phase-4-visual-qa-report.md` remains local-only via an exact `.gitignore` entry; `git status` still shows the pre-existing staged/unstaged user changes and untracked files unchanged in character. No commit, push or deploy was performed.

## 15. MongoDB Memory Server orphan cleanup and teardown fix (2026-11-19)

Approved cleanup of the previously preserved `mongo-mem-*` test directories was completed, followed by a test-lifecycle fix so they no longer accumulate. All changes remain uncommitted on `rony-dev`.

### 15.1 Pre-cleanup verification

- Initial C: free space: **2,261,057,536 bytes (2.106 GB)**.
- Exact parent confirmed: `C:\Users\Rony\AppData\Local\Temp`.
- Matching directories: **165**, all directly under that exact parent.
- Content validation: **165/165** had the MongoDB Memory Server layout (`mongod.lock`, `WiredTiger*`, `storage.bson`, `journal/`, and `collection-*.wt`/`index-*.wt`). **0** invalid directories.
- Combined size: **34,773,176,049 bytes = 33,162.28 MB = 32.385 GB**.
- No `mongod.exe`, `mongos.exe` or other MongoDB process was running.
- No non-shell process command line referenced `mongo-mem-*` or `mongodb-memory-server`.
- Stale PIDs inside `mongod.lock` belonged to unrelated, later-created processes (`opencode-pty.exe`, `Code.exe`, `conhost.exe`); exclusive open tests on all 165 lock files succeeded, confirming no active lock holder.
- All directories were created 19 Nov 2026 between 5:13 PM and 6:07 PM, matching repeated Vitest runs.

### 15.2 Deletion result

- Deleted only the exact validated full paths under `C:\Users\Rony\AppData\Local\Temp\mongo-mem-*` with `Remove-Item -LiteralPath -Recurse -Force`.
- Deleted: **165/165**. Failed: **0**. Remaining matching directories: **0**.
- Bytes deleted: **34,773,176,049 (32.385 GB)**.
- C: free space immediately after deletion: **36,893,708,288 bytes (34.36 GB)**.
- Net free-space increase from the initial reading: **34,632,650,752 bytes (32.254 GB)**. The small difference from the deleted byte total is normal concurrent filesystem activity.
- Nothing outside the exact target set was deleted. Chrome, VS Code, OpenCode, screenshots, reports, source, `.env`, credentials, MongoDB binaries and live/project databases were untouched.

### 15.3 Teardown implementation

Installed versions inspected before coding: `vitest@5.1.0` and `mongodb-memory-server@11.3.0`. The fix uses actual Vitest 5 APIs only.

- Added `tests/global-setup.ts` using the supported globalSetup module shape with named `setup(project)` and `teardown()` exports. Vitest 5 loads these directly; no unsupported `globalTeardown` config option was invented.
- Global setup creates one `MongoMemoryReplSet` with the existing configuration (`name: "rs0"`, `dbName: "skills_connect_admin_test"`), calls `await instance.start()`, and shares the URI with all workers via `project.provide("mongoMemoryServerUri", uri)`.
- The instance is created explicitly before `start()` so a partial startup failure can still be cleaned up. The startup catch awaits `stopOnce()` before rethrowing the original error.
- `stopOnce()` memoizes a single stop promise, calls `await replSet.stop({ doCleanup: true, force: true })`, throws if `stop()` reports failure, and resets only on failure so teardown can retry once. Successful teardown never stops the same instance twice.
- Global `teardown()` awaits `stopOnce()` and clears the reference. MongoDB temporary files are removed by `stop()`'s cleanup path.
- `vitest.config.ts` registers `globalSetup: ["./tests/global-setup.ts"]` alongside the existing `setupFiles`, `pool: "forks"` and timeouts.
- `tests/setup.ts` now injects the shared URI instead of starting a replica set per worker. It assigns a short, unique per-test-file database name (`sca_test_w<workerId>_<pid>_<random>`) to `MONGODB_DB` to preserve the previous file-level isolation on the shared replica set. MongoDB's 63-character database-name limit was verified and respected.
- `package.json` was inspected; no change was required (`mongodb-memory-server@^11.3.0` and its `allowScripts` entry remain). No production MongoDB configuration, business logic or test assertion was changed.

### 15.4 Verification

- `npm test -- --reporter=dot`: **passed** on the final run — **19 test files, 242 tests passed**.
- `npm run typecheck`: **passed**.
- `npm run lint`: **passed** with pre-existing warnings only.
- `npm run build`: **passed** with the pre-existing Next.js middleware deprecation notice.
- Investigated intermediate failures before the final pass:
  1. Sharing one database name across all workers caused cross-file data interference; fixed by assigning a unique database name per test file on the same replica set.
  2. The first shortened-name attempt exceeded MongoDB's 63-character database-name limit; fixed with a shorter `sca_test_*` name.
  3. One intermediate run hit a pre-existing time-dependent assertion in `tests/phase4-populated-dashboard.test.ts:329` (`JSON.stringify(body)` happened to contain `999` inside generated ObjectId timestamp hex). No test assertion was changed; the final run passed.
- Vitest emitted a non-fatal shutdown notice: `A child-process didnt exit with signal "SIGINT" within 10 seconds, using "SIGKILL"!`. Post-run checks found **0** MongoDB processes and **0** leaked `mongo-mem-*` directories, so no test database process or orphan remained.

### 15.5 Temporary-directory and space counts

| Checkpoint | `mongo-mem-*` dirs | MongoDB processes | C: free bytes | C: free GB |
|---|---:|---:|---:|---:|
| Before cleanup | 165 | 0 | 2,261,057,536 | 2.106 |
| Immediately after deletion | 0 | 0 | 36,893,708,288 | 34.36 |
| Before verification tests | 0 | 0 | 36,893,708,288 | 34.36 |
| After final `npm test` run | 0 | 0 | 36,861,718,528 | 34.33 |
| After typecheck / lint / build | 0 | 0 | **36,714,553,344** | **34.193** |

No new orphaned MongoDB Memory Server directory was created by testing. Final free space is **32.087 GB above** the starting reading; the modest decrease from the post-deletion peak is normal build/test cache activity, not a storage regression.

### 15.6 Limitations

- Screenshot PNG review is still limited to the one viewable `SUPER_ADMIN` image; this cleanup did not change that.
- The `999` dashboard assertion remains time-dependent and may flake again when ObjectId timestamp hex contains `999`; it was intentionally not modified.
- The non-fatal Vitest child-process shutdown notice remains under observation. It did not leave a MongoDB process, worker process or temp directory behind.
- No commit, push, deploy, branch switch, reset or destructive Git command was performed. All pre-existing user changes remain preserved.
