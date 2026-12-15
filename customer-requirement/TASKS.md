# Development backlog

All tasks start unchecked. Dependencies are phase-ordered unless noted. AC references are from PRD §18; test plan contains complete mapping. FR-031–033 are outside MVP.

## P0 — Foundation
- [ ] F01 — inspect repo, create npm/TS/Vite/React/Hono/Worker scaffolding, Tailwind/shadcn, strict config, lockfile, safe examples and gitignore; establish quality scripts.
- [ ] F02 — local D1 binding, Drizzle schema + reviewed SQL migration, fixtures; local migration repeatability and constraints.
- [ ] F03 — SPA hard-refresh and `/api/*` routing, JSON errors, request ID and no-store; AC-044.
- [ ] F04 — D1 batch guard, revision and capacity POC; fault injection and concurrent race tests; AC-045/046/047/050. Block further critical design if fails.
- [ ] F05 — test runner, CI quality gate and LINE mock adapter; prepare staging POC checklist, no remote provisioning without approval.

## P1 — Identity and access (FR-001–002, FR-029)
- [ ] A01 — LIFF initialization, external login redirect, server token verification; profile upsert; AC-001/002.
- [x] A02 — hashed opaque session, expiry/revocation, CSRF, logout, no token logs; auth failure UI. [Merged and deployed to staging](https://github.com/Capco-Thailand/LINE-appointment/issues/18)
- [x] A03 — event ownership/access resolution, token handling and grants; no draft/foreign event leaks; AC-042. [Merged to main and verified](../docs/implementation-plan/a03-enforce-event-access.md#verification)
- [ ] A04 — home Created/Joined/Past lists and create CTA for all authenticated users. [Implemented locally, in review](../docs/implementation-plan/a04-show-my-events-home.md#local-verification--2026-12-09)

## P2 — Organizer (FR-003–012, FR-026–028, FR-030)
- [ ] O01 — draft creation/edit, field validation and config switches, owner inferred from session; AC-003.
- [ ] O02 — restaurant/menu CRUD (disable, not destructive delete), optional exact price; AC-007/008/040.
- [ ] O03 — preview/publish with required validation, unique share token, LINE picker/copy fallback; AC-004/005/006/043.
- [ ] O04 — duplicate owned event with fresh IDs, no date/deadline/responses/share token; AC-034/035/043.
- [ ] O05 — lifecycle actions, effective deadline, closed limited edits, reopen and warning; AC-030/032/033/037/038 (complete warning finalized in P4).

## P3 — Participant (FR-013–017, FR-020)
- [ ] R01 — event details, RSVP, guest rules, capacity and status/deadline atomic guards; AC-011/012/013/014/015/029/030/032/033/045.
- [ ] R02 — select food, quantities, notes, inactive item behavior, exact totals and unknown warning; AC-009/010/016/017/040/050. [Implemented and verified locally](../docs/implementation-plan/r02-order-food-with-exact-totals.md#verification)
- [ ] R03 — own response and order edits commit atomically. Verified equivalent retries, cross-account rejection, conflict recovery with draft edits, and confirmed-save reconciliation for AC-012 and AC-013. [Local verification](../docs/implementation-plan/r03-save-and-refresh-own-response.md#verification)

## P4 — Payment and shared dashboard (FR-018–025, FR-028–029)
- [ ] P01 — exact obligation comparison, response and menu price previews and confirmation, atomic payment resets, and a private return notice. AC-022–027/041/046/047/050. Local D1 and Chromium evidence is available. Implementation PR merge and remote D1 verification with the P02 payment route remain open. [Implementation and verification](../docs/implementation-plan/p01-reset-payment-when-obligation-changes.md)
- [ ] P02 — eligible participants report PAID or UNPAID on their own response. CLOSED accepts changes, terminal events show read-only status, and stale payment revisions require a refresh. AC-019/020/021/028/031/039 and P01 integration AC-041/047. [Implementation and verification](../docs/implementation-plan/p02-report-own-payment-status.md#verification) · [Issue #29](https://github.com/Capco-Thailand/LINE-appointment/issues/29)
- [ ] P03 — shared Thai dashboard with participant paging, exact GOING food totals, self-reported payment progress, private notes, and fresh reads on entry and refresh. AC-014/017/018/029/039. [Implementation and verification](../docs/implementation-plan/p03-show-shared-event-dashboard.md#verification) · [Issue #30](https://github.com/Capco-Thailand/LINE-appointment/issues/30)
- [ ] P04 — fresh Thai summaries with a selectable copy fallback, payment review before completion, and read-only completed and cancelled dashboards from Past. AC-036/037/038. [Implementation and verification](../docs/implementation-plan/p04-copy-summaries-and-finish-events.md#verification) · [Issue #31](https://github.com/Capco-Thailand/LINE-appointment/issues/31)
- [ ] P05 — Thai recovery, keyboard and narrow-screen checks, names-only product analytics and the MVP Must coverage audit. [Local verification](../docs/implementation-plan/p05-polish-thai-accessibility-and-analytics.md#verification) · [Coverage audit](docs/MVP_COVERAGE.md) · [Issue #32](https://github.com/Capco-Thailand/LINE-appointment/issues/32)

## P5 — Release gates
- [ ] D01 — approved staging Worker/D1/LINE setup and isolated bindings; run migration/build/deploy; AC-048. Cloudflare deployment and smoke checks are verified. LINE console settings are pending. [D01 evidence](../docs/implementation-plan/d01-deploy-isolated-staging.md)
- [ ] D02 — real LIFF/device test, remote D1 race/fault tests, high fan-out load test; AC-001/006/041/044/045/046/047/050.
- [ ] D03 — security review, privacy notice, retention/data location decisions, cost/quotas, operational owner, RPO/RTO.
- [ ] D04 — staging worker rollback and D1 restore drill, smoke checks; AC-049.
- [ ] D05 — verify all 50 AC, record UAT and release approval; production deploy only after explicit authorization.
