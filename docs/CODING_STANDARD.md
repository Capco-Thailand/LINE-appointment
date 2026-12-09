# Project coding standard

## Stack and tooling

Gathering uses React, Vite, TypeScript, Tailwind CSS and shadcn/ui for the SPA. Hono runs the API in a Cloudflare Worker on the same origin using Workers Static Assets. D1 and Drizzle are the selected storage and migration tools. Wrangler and the Cloudflare Vite plugin provide the local Worker runtime. [Approved stack](../customer-requirement/docs/DECISIONS.md) · [Technical design](../customer-requirement/docs/TDD.md)

Use Node.js 24 or 26 and npm 11. Install the pinned dependency tree with `npm ci` and commit changes to `package-lock.json` whenever dependencies change.

## Repository and code conventions

- Put SPA modules under `src/client/` and Worker code under `src/server/`. Keep Worker bindings and credentials server-side.
- Enable strict TypeScript and use the repository's ESLint configuration. Put public-boundary integration tests in `tests/`.
- Copy `.dev.vars.example` to `.dev.vars` when local secrets are needed. Keep local secrets and Wrangler state untracked.
- For HTTP session testing, set `APP_ORIGIN` to the exact loopback URL printed by Vite and opt in with `ALLOW_INSECURE_LOCAL_SESSION_COOKIE=true` in `.dev.vars`. Deployed sessions require HTTPS.
- Define SQLite tables with Drizzle in `src/server/db/schema.ts`. Commit reviewed, ordered SQL in `migrations/` and store currency as nullable integer satang and timestamps as UTC epoch milliseconds.

## Local development and verification

Run `npm run dev` for the SPA and Worker on the origin printed by Vite. `GET /api/health` confirms the Worker started. Run `npm run check` before review to run lint, typecheck, the Node test suite, and build. See the [testing guide](TESTING_STANDARD.md) for targeted checks.

## Local D1

Run `npm run d1:migrate` followed by `npm run d1:seed` to set up the local `DB` binding. Both commands target Wrangler's local state and can be rerun. The configured database ID is a local placeholder. To prepare a schema change, update the Drizzle schema, run `npm run d1:generate -- --name <change>`, review the generated SQL, and verify with `npm run test:d1`.
