# D1 database design

Source PRD §14, §17.6. Proposed physical schema and guard design; migrations and runtime tests not created yet. Drizzle SQLite schema + reviewed SQL migrations. D1 binding `DB`. All timestamps UTC epoch ms; UUID TEXT generated server-side; booleans INTEGER CHECK IN (0,1); nullable price integer satang CHECK >=0. Set safe integer and request limits before release; no JS floating-point currency math.

## Schema inventory
All `id` are UUID TEXT PK NOT NULL. Timestamps `created_at`, `updated_at` INTEGER NOT NULL unless otherwise noted. Use FK integrity, conservative RESTRICT/NO ACTION for business records, no hard delete of ordered menu. Explicit CHECKs in SQL migrations, not only TypeScript.

| Table | Columns / constraints beyond id + timestamps |
|---|---|
| users | line_user_id TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL, picture_url TEXT NULL |
| events | organizer_id FK users NOT NULL; source_event_id FK events NULL; share_token TEXT UNIQUE NULL; title TEXT NOT NULL; description TEXT NULL; event_datetime INTEGER NULL in draft; location_name/location_url/restaurant_name/restaurant_address/restaurant_map_url/restaurant_contact TEXT NULL; response_deadline INTEGER NULL; max_participants INTEGER NULL >0; allow_additional_guests INTEGER DEFAULT 1; max_guests_per_response INTEGER NULL >0 (includes self); enable_food_ordering/enable_payment_tracking INTEGER DEFAULT 1; payment_instructions TEXT NULL; status TEXT DEFAULT DRAFT CHECK enum; published_at/completed_at/cancelled_at INTEGER NULL; revision INTEGER NOT NULL DEFAULT 0 >=0 |
| menu_items | event_id FK events NOT NULL; name TEXT NOT NULL; description TEXT NULL; price_satang INTEGER NULL >=0; is_active INTEGER DEFAULT 1; display_order INTEGER NOT NULL >=0 |
| event_responses | event_id FK events NOT NULL; user_id FK users NOT NULL; rsvp_status TEXT NOT NULL CHECK GOING/MAYBE/NOT_GOING; guest_count INTEGER NOT NULL DEFAULT 0; is_paid INTEGER DEFAULT 0; payment_updated_at/payment_reset_at INTEGER NULL; payment_revision INTEGER NOT NULL DEFAULT 0 >=0; UNIQUE(event_id,user_id); CHECK GOING implies guest_count >=1, other statuses =0 |
| food_orders | response_id FK event_responses NOT NULL; menu_item_id FK menu_items NOT NULL; quantity INTEGER NOT NULL >0; notes TEXT NULL; UNIQUE(response_id,menu_item_id) |

Check exact title/required fields at publish; DRAFT may be incomplete per proposed default. Event status values DRAFT/PUBLISHED/CLOSED/COMPLETED/CANCELLED. Ensure food order menu belongs to response event by trigger or guarded SQL, not two independent FKs alone. Technical rows below are proposed, not extra product features.

| Technical table | Fields / purpose |
|---|---|
| sessions | token_hash TEXT PK; user_id FK users NOT NULL; csrf_token_hash TEXT NOT NULL; created_at/expires_at INTEGER NOT NULL; revoked_at INTEGER NULL; expiry index; never persist raw session token or LINE ID token |
| event_access | event_id FK events, user_id FK users, granted_at INTEGER; composite PK; records valid link resolution for canonical access and repeat login, independent of RSVP; draft never granted |
| mutation_guards | operation_id TEXT PK, ok INTEGER NOT NULL CHECK(ok = 1); transient row inserted and deleted inside batch, never committed on failure; POC required |

Indexes: events(organizer_id,event_datetime), menu_items(event_id,display_order), event_responses(event_id,rsvp_status), event_responses(user_id,event_id), food_orders(menu_item_id), event_access(user_id,event_id), sessions(user_id), sessions(expires_at); unique keys already index token/response/order pairs. Evaluate actual query plans, avoid redundant indexes.

## Atomic D1 mutation protocol (proposed POC)
D1 batch executes ordered statements as a single transaction. Do not issue BEGIN/COMMIT or depend on process locks. Reading separately is permitted only with a guarded snapshot; all relevant event mutations including access-affecting status/config, RSVP/order/payment/menu changes increment event revision. Read a consistent snapshot with event revision (single query/read batch). Compute proposed changes and validate. In write batch first insert a guard that must violate CHECK if any predicate is false, then actual writes and revision increment, then delete guard. Example concept, NOT production SQL:
```sql
-- params: opId, observedRevision, backendNow, eventId
INSERT INTO mutation_guards(operation_id, ok)
VALUES (?, COALESCE((SELECT CASE WHEN revision = ? AND status = 'PUBLISHED'
  AND (response_deadline IS NULL OR response_deadline > ?)
  THEN 1 ELSE 0 END FROM events WHERE id = ?), 0));
-- Add access/ownership/capacity/menu/payment-revision predicates for the operation.
-- Perform all prepared writes, increment events.revision, delete operation guard.
```
Example placeholder order follows SQL: opId, observedRevision, backendNow, eventId (other params only in expanded guard). Use explicit predicate for capacity: `SUM(GOING guests excluding own response) + proposedGuests <= max_participants` when not null. Check access inside mutation; ownership derived from session. Validate against current menu set and enabled flags; deadline uses server clock immediately before write, evaluate DB-time at execution if supported and proven. A zero-row UPDATE alone is not rollback. Use additional guard/constraints where an expected write might affect zero rows. Fail whole batch on mismatched revision or invalid guard; map known conflicts to 409 or domain errors, unexpected DB errors to generic 500. Never leak SQL. Re-read to classify on failure, not to retry stale mutation silently. POC tests must prove no guard row survives, rollback of all writes, concurrent cap and stale payment across Worker requests.

## Payment and price mutations
- Before changing any order or price, calculate payment signature as in TDD. Affected paid responses reset and record payment_reset_at/payment_updated_at. Affected unpaid responses still increment payment_revision. Changing status away from GOING resets; note-only/guest-only/equal complete amount changes do not reset. Never treat null as zero.
- Price change must atomically update menu row, affected response rows and event revision. Prefer set-based UPDATE for fan-out; precompute impact with revision guard; test max event size against D1 limits. If over limits, block safely and revisit design rather than commit multiple batches.
- Own payment update checks exact observed payment_revision and current eligibility, within atomic write; event revision bump protects concurrent preview. No direct organizer override. Preview is non-mutating and must be revalidated on confirm.
- For food disabled or inactive menu, preserve historical data; rules for changing flags and reducing existing inactive quantities require decision in DECISIONS.md. No silent deletion on config toggle.

## Migrations and fixtures
Use Drizzle Kit generate, review SQL including CHECK/FK/index/trigger, commit ordered migrations, apply only via Wrangler. Local disposable D1 for tests; `wrangler d1 migrations apply <binding-or-db> --local` (verify actual config). Test fresh database and upgrade from previous version. Remote migrations require approval, correct env and compatible schema. Never use production snapshots as fixtures. Keep synthetic test users A/B/C, event with known/null/zero prices, max capacity and varied statuses.

Official docs: https://developers.cloudflare.com/d1/sql-api/sql-statements/ ; https://developers.cloudflare.com/d1/worker-api/d1-database/ ; https://orm.drizzle.team/docs/sqlite/connect-cloudflare-d1
