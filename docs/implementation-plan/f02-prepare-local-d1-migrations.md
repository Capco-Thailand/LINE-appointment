---
title: Make local D1 migrations reproducible
type: feature
ticket: f02-prepare-local-d1-migrations
created: '2026-12-09'
status: built
baseline_revision: 709879556e41347d79236fe57ea26878bb9464df
route: full
route_source: auto
risk: medium
review: quick
review_source: auto
lenses_ran: [quick]
context:
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
  - customer-requirement/docs/DATABASE.md
---

**Ticket:** docs/tickets/f02-prepare-local-d1-migrations.md

<frozen-after-approval reason="human-owned intent">

## Intent

Give a clean local checkout reproducible D1 migrations and synthetic data for the proof of concept. Match the proposed storage model for the five business tables, with UTC epoch milliseconds, exact nullable integer satang, unique responses per event and user, and same-event order integrity. Product decisions about draft requirements and retained orders stay with their owning tickets.

</frozen-after-approval>

## Code Map

- `wrangler.jsonc` provides the local Worker D1 binding and migration directory.
- `src/server/db/schema.ts` and `drizzle.config.ts` provide the schema source and generation commands.
- `migrations/` contains reviewed, ordered SQL including the same-event database invariant.
- `tests/fixtures/gathering.sql` contains deterministic, synthetic fixture rows.

## Tasks & Acceptance

- Run `node --test tests/d1.test.mjs` through local Wrangler against an isolated state directory. Red should report the missing migration configuration or files. Add the binding and initial generated migration, then check that migrations apply and reapply after loading the fixture without changing schema or rows.
- During the same integration check, assert the exact stored values null, 0, and 8050. Require a database error for a duplicate response and a fractional satang value.
- With the first migration in place, the cross-event order insert should wrongly succeed. Add the reviewed trigger migration, then require rejection for the cross-event insert and updates and permit a matching in-event order.

## Verification

| Criterion | Verification | Result |
| --- | --- | --- |
| Fresh DB migration | `npm run test:d1` uses Wrangler and disposable persistence. | Red reported missing migrations. Green applied both migrations to a fresh DB. |
| Repeatability | Reapply through Wrangler and compare the migration journal, schema and each seeded table. Rerun the fixture import and compare again. | Green reported no migrations to apply and unchanged snapshots. |
| Duplicate responses | Insert another response for the same event and user. | Green rejected it through the database unique constraint. |
| Exact prices | Query the fixture's ordered price values and attempt a fractional satang write. | Green stored null, 0, and 8050, and rejected the noninteger write. |
| Cross-event orders | Try an invalid insert, update, parent relinks and parent replacements, with a valid in-event control. | Red allowed an invalid insert before the custom migration. Green rejected the mismatches and retained the valid order. |

The build, lint, strict typecheck, and F01 smoke checks also passed with the `DB` binding configured.

## Review Triage Log

- A direct SQLite probe reproduced a parent replacement that moved an ordered row to another event. Parent insert and update guards now check the existing order references. The Wrangler integration check exercises both parent replacement paths.
- The order guards now require a matching pair, including when foreign-key checking is deferred. A direct SQLite probe verified rejection of an order missing that pair.

## Implementation Notes

The first migration is generated from the Drizzle schema. The second is a custom migration in Drizzle's journal. Keep authentication tables and the atomic-write POC with their owning tickets.
