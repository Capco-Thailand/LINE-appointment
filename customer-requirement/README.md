# Gathering — Codex project starter

เอกสารสำหรับเริ่มพัฒนา Gathering MVP บน Cloudflare Native Stack โดยอ้างอิง PRD v1.1 วันที่ 8 ธันวาคม 2026. ชุดนี้เป็น documentation-only starter: ยังไม่มี application code, npm project, Cloudflare resources, LINE credentials หรือผลทดสอบจริง

## Quick start
1. Extract ZIP into a new project folder, or copy the files to the root of your existing repository (review conflicts first).
2. Open that folder in Codex. `AGENTS.md` should be at repository root; Codex recognizes that filename as repository instructions. Other files are project conventions, not required Codex files.
3. Paste the phase-0 prompt in [PROMPTS.md](PROMPTS.md). Start with planning and local scaffolding only; no cloud account setup or deployment without approval.
4. Review each completed task and `PROGRESS.md` before moving to the next phase.

## Document map
| File | Purpose |
|---|---|
| [AGENTS.md](AGENTS.md) | Persistent agent instructions and guardrails |
| [PRD.md](PRD.md) | Original v1.1 product requirements, preserved verbatim |
| [PLANS.md](PLANS.md) | Phase sequence and release gates |
| [TASKS.md](TASKS.md) | Implementable backlog, AC mapping |
| [PROMPTS.md](PROMPTS.md) | Copy-ready Codex prompts |
| [PROGRESS.md](PROGRESS.md) | Actual progress and handoff log |
| [docs/TDD.md](docs/TDD.md) | Architecture, modules, critical flows |
| [docs/DATABASE.md](docs/DATABASE.md) | D1 schema and atomic write design |
| [docs/API.md](docs/API.md) | JSON REST contracts and authorization |
| [docs/UX_UI.md](docs/UX_UI.md) | Mobile Thai UX, routes and states |
| [docs/SECURITY.md](docs/SECURITY.md) | Auth, sessions, access, privacy |
| [docs/TEST_PLAN.md](docs/TEST_PLAN.md) | Acceptance traceability and race tests |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Local/staging/prod, CI, backup and runbook |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Approved decisions and pending defaults |

## Stack and boundaries
React + Vite + TypeScript, Tailwind/shadcn, Hono, Cloudflare Workers Static Assets, D1/SQLite, Drizzle, Wrangler, LINE LIFF/Login, GitHub. One repository and same-origin API. Thai UI, THB, Bangkok display time, UTC storage. No payment gateway, automatic LINE notifications, restaurant master, or other post-MVP features.

## Suggested repository layout (create in phase 0)
```text
.
├── AGENTS.md  PRD.md  README.md  PLANS.md  TASKS.md  PROMPTS.md  PROGRESS.md
├── docs/
├── src/
│   ├── client/         # React app, pages, components, LIFF adapter
│   ├── server/         # Hono routes, middleware, domain, repositories
│   └── shared/         # DTOs, validation, enums and pure utilities
├── migrations/         # reviewed D1 SQL
├── tests/              # unit, integration, e2e, fixtures
├── .github/workflows/  # CI gates
├── package.json
├── wrangler.jsonc
└── drizzle.config.ts
```
The layout, npm and exact tooling are proposed implementation defaults, not already-created code. See decisions for unresolved details. Do not mix test and production databases.

## References
- [Codex repository guidance / AGENTS.md](https://developers.openai.com/cookbook/examples/codex/iterating-development-workflows-with-codex)
- [Cloudflare SPA routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/)
- [D1 SQL transactions](https://developers.cloudflare.com/d1/sql-api/sql-statements/)
- [LINE server-side user data](https://developers.line.biz/en/docs/liff/using-user-profile/)
