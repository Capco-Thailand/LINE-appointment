# Implementation plan

Source: PRD v1.1 §§17–18, 22–23. Proposed task sequencing; dates and effort not committed. Complete gates sequentially; locally testable work may proceed while external credentials are pending, but no real authentication or production claim without evidence.

| Phase | Scope | Exit evidence |
|---|---|---|
| 0 — Foundation & POC | Scaffold Worker/SPA, strict TS, migration pipeline, test harness, local D1 transaction and LINE adapter seam | Build/lint/typecheck; deep-link and API JSON tests; atomic batch rollback, capacity race and stale payment POC; staging LINE/remote D1 tests queued if access unavailable |
| 1 — Authentication & access | LINE token verification, session, CSRF, event access grants, home | Real LINE staging login when authorized; mocked tests; no cross-event access; AC-001/002/042 |
| 2 — Organizer | Create/edit/draft/preview/publish/share/duplicate/menu/lifecycle configuration | All authenticated users can create; owner-only config; publish validation; independent duplicate; AC-003–008/034/035/040/043 |
| 3 — Participant | RSVP, guests, food, response edits, deadlines/capacity | AC-009–017/029/030/032/033/045; simultaneous clients without lost writes |
| 4 — Payment & dashboard | Payment reset/preview, payment toggles, shared dashboard, copy, complete/cancel/history | AC-018–028/031/036–041/046/047/050; privacy and aggregation tests |
| 5 — Release readiness | CI/CD, staging device UAT, security, quota/load, restore, privacy review, approval | AC-044/048/049 and all remaining AC verified; recovery drill; approved release checklist |

## Phase 0 POC details
Use disposable local D1 with synthetic records. Create a minimal guard table and prove that a false revision check causes a complete batch rollback (including writes before the failing statement). Simulate two callers racing for the last capacity slot. Prove price change and payment revision update commit together; stale payment update rejected. Verify `GET /api/unknown` returns JSON 404 and `/e/token` loads SPA on hard refresh. These are experiments, not yet passed.

When staging is approved, repeat atomic tests against remote D1, test actual LIFF deep links and login on iOS/Android/external browser, and validate recovery/environment isolation. Review D1 statement/parameter/batch/CPU constraints with high fan-out price changes. If one atomic operation exceeds supported limits, halt and redesign before release; do not split into partial writes.

## Definition of done for a task
Code and migrations reviewed; acceptance tests written and run; no unauthorized changes; Thai UI states/accessibility if relevant; documentation and progress updated; explicit known limitations. A task is not done just because generated code compiles.

## Release approval
Product owner approves unresolved defaults, real-resource use, UAT, privacy/data location, RPO/RTO, operating cost, and production rollout. Each release uses immutable reviewed code, compatible migration, smoke test and rollback plan. See docs/DEPLOYMENT.md.
