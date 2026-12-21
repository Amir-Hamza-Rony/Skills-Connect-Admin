# AGENTS.md — Skills Connect Admin Agent Rules

This repository is the Skills Connect Admin application on branch `rony-dev`.
Read this file, `docs/CURRENT_STATE.md`, `docs/RULES.md`, and `docs/VERIFY.md`
before changing anything. Owner instructions override these docs.

## Canonical documentation (exactly 7 files)

| File | Purpose |
|---|---|
| `AGENTS.md` | Agent operating rules, safety constraints, project snapshot |
| `docs/CURRENT_STATE.md` | What exists today: architecture, modules, baseline counts, limitations |
| `docs/RULES.md` | Business, security, data, and engineering rules |
| `docs/VERIFY.md` | Validation commands, proof steps, env var names, cleanup |
| `docs/DECISIONS.md` | Durable decisions (ADR-style log) |
| `TODO.md` | Current open work and owner decisions needed |
| `PROGRESS.md` | Dated log of completed work and proof |

Archived history lives in `docs/archive/` (index: `docs/archive/README.md`).
Archived files are historical only and never authoritative.

## Update rule (mandatory)

After any task, update ONLY these files:

1. `docs/CURRENT_STATE.md` — current facts/state that changed.
2. `TODO.md` — add/close open items.
3. `PROGRESS.md` — dated entry with what changed and proof.
4. `docs/DECISIONS.md` — only if a decision changed.

Creating any new doc file (report, audit, notes, summary) is forbidden without
explicit owner approval. Do not create extra reports; put durable facts in the
canonical files above. Never delete owner files — archive them instead.

## Hard safety rules

- NO commit, push, merge, deploy, or branch operations unless the owner
  explicitly asks.
- NEVER read or print `.env` values, secrets, passwords, tokens, or cookies.
  Use `.env.example` for variable names only. Never log secret values.
- NEVER edit or delete real records. Create test data only with prefix
  `TEST-2026-12-20` and clean it up.
- Keep baseline counts unchanged unless the task is approved data work:
  Applications 962, Qualifications 192, RTOs 18, Agents 27, Users 13,
  Applicants 894.
- Rendered/runtime proof is required for UI/API claims; never PASS from code
  inspection alone.
- Do one step at a time; stop and report if a step fails.
- Do not fabricate data or classifications; render `-` for unresolved refs.

## Project snapshot

- Next.js 16.4.5 App Router, React 19, TypeScript 6, Tailwind CSS v4,
  shadcn-style UI, MongoDB raw driver, Vitest 5, oxlint.
- Single Next.js service: pages + `/api/*` route handlers. No Express backend
  (`server/` removed). No S3: documents are MongoDB BSON Binary. No Redis
  integration: in-memory rate limiter, MongoDB `jobs` + cron endpoint.
- Branch `rony-dev`. Rounds 2–7 changes are uncommitted in the working tree;
  leave existing changes intact.

## Layout

- `src/app/` — App Router pages/layouts; `src/app/api/` — route handlers.
- `src/views/` — screen components; `src/components/` — shell, dashboard, UI.
- `src/lib/` — types, stores, auth, RBAC (`permissions.ts`), financial
  visibility (`financial-visibility.ts`), DTO sanitizer, db, jobs, quickbooks.
- `src/middleware/auth.ts` — `withAuth`, `requirePermission`, scoping, masking.
- `tests/` — Vitest suites; `scripts/` — seed/verification scripts.

## Key conventions

- Before writing code, read the relevant Next.js 16 guide in
  `node_modules/next/dist/docs/` (APIs/conventions differ from older versions).
- API routes use `withAuth`/`requirePermission`; errors are
  `{ error: { code, message } }`; validate ids and inputs.
- Enforce authorization and financial masking server-side
  (`applyFinancialVisibility`, `maskFinancialFields`); never rely on frontend
  hiding.
- Canonical roles: SUPER_ADMIN, OPS_ADMIN, ACCOUNTS, SALES_BDC,
  EXTERNAL_BROKER, CANDIDATE. Legacy aliases ADMIN/BDC/B2B_AGENT/EMPLOYEE
  normalize at the auth layer only (DB role values are not renamed).
  Portals: `/admin`, `/ops`, `/sales`, `/partner`, `/applicant`.
- Auth: argon2id; 15-min access JWT kept in memory; rotating httpOnly refresh
  cookie; reuse detection revokes the family; no tokens in localStorage.
- Mutations are audit-logged; invoices are voided, never deleted; price/cost
  snapshots are immutable after RECEIVED.
- Sidebar: 9 links across 6 sections; same-page horizontal tabs for sub-views;
  legacy routes keep resolving.
- Currency policy: AUD-only approved; never silently sum across currencies.
- Full rules: `docs/RULES.md`. Validation: `docs/VERIFY.md`.

## Commands

```powershell
npm run dev        # Next.js dev server on http://localhost:3000
npm run build      # production build (.next/)
npm run start      # serve production build
npm run typecheck  # next typegen && tsc --noEmit
npm run lint       # oxlint
npm test           # vitest run
npm run seed:admin # idempotent first Super Admin from SEED_ADMIN_* env
```

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
