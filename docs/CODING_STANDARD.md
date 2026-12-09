# Project coding standard

## Stack and tooling

Gathering uses React, Vite, TypeScript, Tailwind CSS and shadcn/ui for the SPA. Hono runs the API in a Cloudflare Worker on the same origin using Workers Static Assets. D1 and Drizzle are the selected storage and migration tools. Wrangler and the Cloudflare Vite plugin provide the local Worker runtime. [Approved stack](../customer-requirement/docs/DECISIONS.md) · [Technical design](../customer-requirement/docs/TDD.md)

Use Node.js 24 or 26 and npm 11. Install the pinned dependency tree with `npm ci` and commit changes to `package-lock.json` whenever dependencies change.

## Repository and code conventions

- Put SPA modules under `src/client/` and Worker code under `src/server/`. Keep Worker bindings and credentials server-side.
- Enable strict TypeScript and use the repository's ESLint configuration. Put public-boundary integration tests in `tests/`.
- Copy `.dev.vars.example` to `.dev.vars` when local secrets are needed. Keep local secrets and Wrangler state untracked.

## Local development and verification

Run `npm run dev` for the SPA and Worker on the origin printed by Vite. `GET /api/health` confirms the Worker started. Use `npm run build`, `npm run lint`, and `npm run typecheck` before review. See the [testing guide](TESTING_STANDARD.md) for targeted checks.
