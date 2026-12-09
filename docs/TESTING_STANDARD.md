# Project testing guide

Follow the [shared testing standard](../foundation/docs/TESTING_STANDARD.md) for coverage, test-first work, and evidence.

| Check | Command and scope |
| --- | --- |
| Clean install | `npm ci` installs the pinned tree before local checks. |
| Required baseline | `npm run build`, `npm run lint`, and `npm run typecheck` validate the Worker, SPA, and strict TypeScript. |
| Scaffold integration | `npm run test:scaffold` starts a disposable Vite/Worker server and checks the same-origin SPA and health endpoints and Git ignore rules. |
| Local D1 integration | `npm run test:d1` applies migrations, loads synthetic fixtures, and verifies repeatability and SQLite constraints in a disposable Wrangler state directory. |
| Browser E2E | Run `npx playwright install chromium` once, then `npm run test:routing` against a built Worker preview. The HTML report and its attached screenshot are under `playwright-report/`. |
| Fixtures and evidence | Use synthetic records only. Keep per-criterion evidence in the corresponding [implementation plan](implementation-plan/). |
