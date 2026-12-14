# Deployment and operations runbook

Source PRD §17. Cloudflare Native selected. Validate deployment commands against the installed versions and obtain approval before operating on remote resources.

## Environment matrix
| Item | Local | Staging | Production |
|---|---|---|---|
| Worker | local Vite/Wrangler | gathering-staging | gathering-prod |
| D1 | local emulator | gathering-db-staging | gathering-db-prod |
| LINE | mock / test channel via HTTPS tunnel | test channel/LIFF | production channel/LIFF |
| Git | feature/* | PR merged into `main` | Approved release from `main` |
| URL | localhost | stable staging workers.dev/custom | stable prod workers.dev/custom |
| Data | synthetic | synthetic | real |

One full-stack Worker per environment; same-origin API and assets. Explicit environment-specific DB bindings/IDs and secrets; preview must not have production access. D1 location hint apac, not a data residency guarantee. Read replication off in MVP. Custom domain optional, HTTPS mandatory for LIFF. DNS/actual URLs pending.

## Configuration blueprint
`wrangler.jsonc` (illustrative; adapt to chosen Vite plugin output and validate generated config):
```jsonc
{
  "name": "gathering-local",
  "main": "src/server/index.ts",
  "compatibility_date": "<verified-at-bootstrap>",
  "assets": {
    "directory": "<actual-client-build-dir>",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api", "/api/*"]
  },
  "env": {
    "staging": {"name":"gathering-staging", "d1_databases":[{"binding":"DB","database_name":"gathering-db-staging","database_id":"<staging-id>","migrations_dir":"migrations"}]},
    "production": {"name":"gathering-prod", "d1_databases":[{"binding":"DB","database_name":"gathering-db-prod","database_id":"<production-id>","migrations_dir":"migrations"}]}
  }
}
```
Local D1 binding must also be explicitly configured with a safe local ID and local persistence; ensure no accidental remote flag. Verify inherited/non-inherited env keys and actual Vite plugin deployment output; add public vars and enable observability per env. API must not SPA-fallback, including unknown `/api` routes.

| Config | Classification |
|---|---|
| VITE_LIFF_ID | public client build-time, separate env |
| LINE_CHANNEL_ID | server config, env-specific |
| APP_ORIGIN / LIFF_BASE_URL | public origin/base settings, strict allowlist |
| DB | runtime binding, not connection string |
| `CLOUDFLARE_API_TOKEN` | GitHub `staging` environment secret or an individual maintainer's local credential |
| `CLOUDFLARE_ACCOUNT_ID` | Public staging account ID pinned by the deployment guard |
| LINE_CHANNEL_SECRET | secret only if chosen auth flow requires it; ID-token verification may not need it |
| Session/CSRF | opaque hashed tokens; no signing key required for proposed store; if alternative chosen store signing secret in Worker secret |

Use `.dev.vars.example` with placeholders, `.dev.vars` ignored. Real credentials only via approved secret stores. No production data in preview.

## Local workflow (after scaffold)
Install pinned Node/npm and dependencies with `npm ci`. Run `npm run dev` to start the app, `npm run check` for the local quality gate, and `npm run test:routing` after installing Chromium with `npx playwright install chromium`. Generate and review migrations with `npm run d1:generate -- --name <change>`, then apply them with `npm run d1:migrate` and load synthetic records with `npm run d1:seed`.

## CI and promotion
PR checks cover installation, lint, typecheck, unit and D1 integration tests, build, and targeted browser tests. Feature previews use disposable test bindings or disabled data access. After a PR merges into `main`, GitHub Actions checks the merged revision, builds the staging Worker, validates the target, applies staging D1 migrations, deploys, and checks the live app and API. GitHub [suppresses the merge event as an Actions trigger](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow#triggering-a-workflow-from-a-workflow) if another workflow performs the merge with its default `GITHUB_TOKEN`.

Production releases require explicit human approval, verified account and database IDs, a recoverable bookmark, a compatible migration, an immutable build, and smoke checks. Configure Workers Builds to enforce approval and migration ordering for production. Preview deployments and app requests cannot run remote migrations.

Example commands (NOT executed; require approval and verified IDs):
```sh
npx wrangler d1 migrations apply gathering-db-prod --remote --env production
npx wrangler deploy --env production
```
Use the configured Vite/Wrangler build path, not unverified command assumptions. Drizzle generates SQL, Wrangler applies; use expand/contract for compatibility. Validate staging DB migration against previous version. Restrict production secrets to protected release context; check GitHub plan permissions.

### Gathering staging

The staging Worker serves `https://gathering-staging.gathering-line-c286c13e.workers.dev/` with preview URLs disabled. Its `DB` binding uses `gathering-db-staging` (`0053ba50-ac35-4a1f-83dc-58168707c60c`). The staging LINE Login channel is `2013080807` and the LIFF ID is `2013080807-9wHLOL4P`. Set the LIFF Endpoint URL to the staging URL and enable `openid` and `profile` in the LINE Developers Console.

In GitHub, open **Settings → Environments → staging**. Allow deployments from the `main` branch and add `CLOUDFLARE_API_TOKEN` as an environment secret. Create the account API token in Cloudflare for the staging account with write access to Workers Scripts and D1. The [Cloudflare GitHub Actions guide](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) covers token creation.

For team access, grant teammates individual access to the staging Cloudflare account. For manual deployment with an individual token, copy `.env.cloudflare.example` to `.env.cloudflare` and fill in the token locally. The file is ignored by Git. Load it with `node --env-file=.env.cloudflare scripts/staging.mjs OPERATION`, using `migrations`, `migrate`, or `deploy` in place of the corresponding npm command below. Keep shared credentials in the team's credential vault.

Use the guarded commands from the repository root with a staging-authorized Wrangler session.

```sh
npm run staging:build
npm run staging:dry-run
npm run staging:migrations
npm run staging:migrate
npm run staging:migrations
npm run staging:deploy
```

The build uses `CLOUDFLARE_ENV=staging` and embeds the staging LIFF ID. The migration commands use the source `staging` environment. Manual remote commands require authorization because Wrangler can initialize the migration table when listing migrations. Deployment checks the flattened Vite configuration for the approved account, Worker, origin, D1 binding, LINE channel and preview settings. The guarded Wrangler commands ignore workspace `.env` files. Smoke-test the home and event URLs, `/api/health`, and an unknown API route after deployment.

## Provisioning checklist (approved owner only)
- [ ] GitHub private repository, review policy, access owner.
- [ ] Cloudflare account, separate Workers/D1 IDs, apac hint, approved plan and budget.
- [ ] LINE Developers test/prod Login channels, LIFF IDs, scopes and stable HTTPS endpoints; verify callback/LIFF sharing on real devices.
- [ ] Set env-specific secrets, vars and CI credentials; check production isolation.
- [ ] Migrations and fixtures in staging; execute POC and all release gates.
- [ ] Privacy notice, retention/delete, data location, RPO/RTO and incident owner approved.

## Pending staging evidence

- [ ] D01 isolation. Confirm the staging Worker and preview bind only to the staging D1 database and use the staging LINE channel, credentials, and approved origin.
- [ ] D02 real LIFF. Verify sign-in, return to an intended event, and share behavior on LINE devices and external browsers against the staging HTTPS endpoint.
- [ ] D02 remote D1. Verify race, fault rollback, revision, and load scenarios on isolated staging D1 with synthetic records.

## Monitoring / cost
Workers Observability: errors, latency, CPU, D1 rows read/written/storage, quota; avoid request bodies, token paths, PII. Alert thresholds and recipients to approve. PRD baseline free dev, Workers Paid $5/month production estimate (about ฿170 at assumed 34 THB/USD), D1 within included quota; no guarantee, exclude overage/tax/domain/LINE costs. Check current pricing and D1 limits before rollout. Track high fan-out price update capacity and index efficiency. No R2/KV/Queues/DO/cron in MVP.

## Recovery
Before risky migration record D1 recovery bookmark and compatible Worker version. If incident: stop writes through approved maintenance control, assess scope, rollback Worker only if schema remains compatible; D1 restore is separate and may lose writes after recovery point. Obtain approval, restore using verified Cloudflare procedure, validate counts/FK/unique constraints/amounts/status, smoke test auth/create/RSVP/dashboard, resume traffic and communicate impact. Rehearse on staging, not production. Time Travel retention and RPO/RTO must be confirmed for plan; PRD mentions 7-day Free/30-day Paid as its estimate. Decide encrypted export need and retention. Record incident timeline without PII.

## Smoke checks
HTTPS and deep link, API 404 JSON, real LINE login, authenticated create and publish, two synthetic participants, RSVP/food/payment reset, dashboard freshness, permissions, logs, DB target. Production smoke uses approved test event/account only. If any gate fails, pause rollout, record evidence, rollback/recover as appropriate.

References: https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/ ; https://developers.cloudflare.com/workers/ci-cd/builds/ ; https://developers.cloudflare.com/d1/reference/migrations/ ; https://developers.cloudflare.com/d1/reference/time-travel/ ; https://developers.cloudflare.com/workers/platform/pricing/ ; https://developers.cloudflare.com/d1/platform/limits/
