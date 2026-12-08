# Codex prompts

Copy one prompt at a time into Codex from project root. These are instructions, not evidence of completion.

## 1. Start project (recommended first prompt)
```text
Read AGENTS.md, README.md, PRD.md (v1.1), PLANS.md, TASKS.md, PROGRESS.md and relevant docs. Inspect the repository before modifying anything. Implement Phase 0 only (F01-F05): a local React/Vite + Hono Cloudflare Worker with D1/Drizzle, strict TypeScript and quality scripts. Use synthetic fixtures. Verify current official tooling and pin compatible versions. Establish local migrations, SPA deep-link routing, JSON API errors, and proof-of-concept tests for atomic D1 rollback, capacity races and stale payment revision. Do not provision external resources, use real credentials, commit/push, run remote migrations or deploy. If a critical design fails, document it and stop rather than weakening PRD requirements. Run actual local checks, update TASKS.md and PROGRESS.md with evidence and blockers, and summarize changes. Stop at the Phase 0 gate for review.
```

## 2. Continue a phase
```text
Read AGENTS.md and current PROGRESS.md. Inspect git state and TASKS.md. Select the next uncompleted task in the approved phase; state its PRD/AC references and dependencies. Implement only that task with tests. Preserve security, atomicity and UI language. Run relevant checks, record actual evidence and blockers, and stop when the task is done. Do not proceed to the next phase without review.
```

## 3. Review before merge
```text
Review the current diff against PRD.md v1.1, AGENTS.md, docs/SECURITY.md, docs/DATABASE.md and docs/TEST_PLAN.md. Prioritize broken authorization, stale payment, capacity/deadline races, partial D1 writes, unknown-price handling, privacy leakage and regressions. Cite file/line and reproduction for findings; distinguish confirmed from suspected. Do not modify code until asked. Report missing or unrun tests.
```

## 4. Prepare staging (not deployment approval)
```text
Read docs/DEPLOYMENT.md and docs/SECURITY.md. Inspect configuration and prepare a staging-only resource and deployment checklist with exact commands using placeholders for credentials and IDs. Identify missing LINE settings, D1 binding and approval. Do not create resources, deploy, run remote migrations or access production. Report the proposed steps and what the owner must provide.
```

## 5. Release audit
```text
Audit all PRD AC-001 through AC-050 against actual test evidence and PROGRESS.md. Check staging UAT, LINE devices, remote D1 concurrency, failure rollback, privacy, cost, backups and migration compatibility. Mark each passed/failed/not run with evidence, give a go/no-go recommendation, and do not deploy or alter production.
```
