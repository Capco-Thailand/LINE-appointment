# AGENTS.md — Gathering

## Mission and authority
Build the Thai, mobile-first LINE LIFF gathering MVP. `PRD.md` v1.1 is the product source of truth; Cloudflare Native Stack is selected. `docs/DECISIONS.md` distinguishes approved decisions from proposed implementation details. If documents disagree, preserve the PRD, record the conflict in `PROGRESS.md`, and obtain product-owner clarification before implementing behavior that changes scope. Do not quietly rewrite the PRD.

## Read before working
- `README.md` for navigation; `PLANS.md` and `TASKS.md` for phase boundaries; `PROGRESS.md` for actual state.
- `docs/TDD.md`, `docs/DATABASE.md`, `docs/API.md`, `docs/SECURITY.md` for backend work.
- `docs/UX_UI.md` for client work; `docs/TEST_PLAN.md` for acceptance; `docs/DEPLOYMENT.md` for infrastructure.
- Read only relevant sections of the PRD and documents after orientation. Re-read affected business rules before editing code.

## Non-negotiable behavior
- Every LINE-authenticated user may create events; organizer is event ownership, never a global role. One organizer per event; only owner edits event/menu/lifecycle or duplicates own event. Organizer can RSVP as a normal user; nobody edits other users' responses or payment statuses directly.
- Use server-side authorization and validated LINE ID tokens. Never trust user IDs, roles, totals, timestamps, or payment flags supplied by the browser outside the explicit own-payment endpoint. Shared-link access is not LINE group membership.
- One response per event/user. Count only GOING responses. Capacity, deadlines, status, and payment revision must be checked in the atomic write. D1 writes involving multiple statements use `DB.batch()`; a failed guard must throw, not silently affect zero rows. No in-memory distributed locks or interactive SQL transactions.
- Store money as integer satang; unknown price is null, not zero. Payment is self-reported; apply the exact reset rules in PRD §9. No payment processing, slips, approval, or bank integration.
- API uses same-origin `/api/*` and JSON, private/no-store; never return sensitive food notes to other participants. No real user data in test fixtures, logs or snapshots.
- Keep architecture: React/Vite/TypeScript, Tailwind/shadcn, Hono, D1, Drizzle, one Worker per environment. Do not introduce Next.js, Supabase, Prisma, external DB, microservices, KV, R2, Queues, cron or Durable Objects without approval.

## Implementation conventions
- Prefer strict TypeScript, small modules, explicit DTOs, shared validation, parameterized queries, accessible Thai UI. English identifiers and code comments; user-facing copy in Thai. Keep business calculations pure and unit-tested.
- Use npm with committed lockfile (proposed default); avoid unnecessary dependencies. Verify current supported versions in official docs, pin versions at bootstrap. Never commit secrets, `.dev.vars`, `.env*` (except safe examples), tokens or D1 state.
- Commands to establish in phase 0: `npm run dev`, `npm run lint`, `npm run typecheck`, `npm run test`, `npm run test:integration`, `npm run build`, `npm run test:e2e`. Do not claim commands exist or passed before checking.
- Generate reviewed SQL migrations via Drizzle Kit, apply through Wrangler only. Local migrations/test fixtures are allowed; remote migrations and deployment require explicit authorization.

## Working protocol
1. Inspect repository and git state; do not overwrite unrelated user changes. Read selected task and acceptance IDs; state a compact plan and assumptions.
2. Implement one task or approved phase, including tests; do not widen scope or add post-MVP features.
3. Run relevant checks, then review the diff for authorization, concurrency, privacy, and regressions. Tests that cannot run must be listed as not run, with reason.
4. Update `TASKS.md` and `PROGRESS.md` with evidence, affected files, check output summary and blockers. Do not mark incomplete work done. Do not fabricate POC or release evidence.
5. Ask before installing external services, creating remote resources, using credentials, committing/pushing, changing branches, remote migrations, or deploying. No production action just because a document contains an example command.

## Release gates
Phase 0 must prove routing/local build, D1 atomic guard/concurrency and payment revision behavior locally; staging LINE/device, remote D1, recovery/isolation tests are mandatory before release and should be performed early when resources are available. Stop feature rollout if D1 cannot preserve PRD atomicity. All AC-001–050 must be verified or explicitly blocked; no production release with unresolved critical gates.
