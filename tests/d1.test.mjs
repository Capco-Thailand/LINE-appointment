import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const gathering = '00000000-0000-4000-8000-000000000101';
const otherGathering = '00000000-0000-4000-8000-000000000102';
const user = '00000000-0000-4000-8000-000000000001';
const freeMenu = '00000000-0000-4000-8000-000000000202';
const otherMenu = '00000000-0000-4000-8000-000000000204';
const response = '00000000-0000-4000-8000-000000000301';
const order = '00000000-0000-4000-8000-000000000401';

test('F02 Wrangler migrations are repeatable and enforce local D1 integrity', (t) => {
  const state = mkdtempSync(join(tmpdir(), 'gathering-d1-'));
  t.after(() => rmSync(state, { recursive: true, force: true }));

  function wrangler(args) {
    const [command, ...options] = args;
    return spawnSync(process.execPath, [cli, 'd1', command, ...options, '--local', '--config', 'wrangler.jsonc', '--persist-to', state], {
      encoding: 'utf8',
      env: { ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false' },
      timeout: 30_000,
    });
  }

  function ok(args) {
    const result = wrangler(args);
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return result.stdout;
  }

  function query(sql) {
    return JSON.parse(ok(['execute', 'DB', '--json', '--command', sql])).flatMap((entry) => entry.results);
  }

  function rejects(sql, expected) {
    const result = wrangler(['execute', 'DB', '--command', sql]);
    assert.ifError(result.error);
    assert.notEqual(result.status, 0, result.stdout);
    assert.match(result.stderr + result.stdout, expected);
  }

  const apply = ['migrations', 'apply', 'DB'];
  ok(apply);
  const seed = ['execute', 'DB', '--file', 'tests/fixtures/gathering.sql'];
  ok(seed);

  const snapshot = () => query(
    "SELECT name, sql FROM sqlite_schema ORDER BY name; SELECT name FROM d1_migrations ORDER BY id;"
    + " SELECT * FROM users ORDER BY id; SELECT * FROM events ORDER BY id;"
    + " SELECT * FROM menu_items ORDER BY id; SELECT * FROM event_responses ORDER BY id;",
  );
  const before = snapshot();
  assert.deepEqual(query(`SELECT price_satang FROM menu_items WHERE event_id = '${gathering}' ORDER BY display_order`), [
    { price_satang: null },
    { price_satang: 0 },
    { price_satang: 8050 },
  ]);
  assert.match(ok(apply), /no migrations to apply/i);
  assert.deepEqual(snapshot(), before);
  ok(seed);
  assert.deepEqual(snapshot(), before);

  rejects(`INSERT INTO event_responses (id, event_id, user_id, rsvp_status, guest_count, created_at, updated_at)
    VALUES ('new-response', '${gathering}', '${user}', 'GOING', 1, 0, 0)`, /UNIQUE constraint failed: event_responses.event_id, event_responses.user_id/);
  rejects(`UPDATE menu_items SET price_satang = 12.5 WHERE id = '${freeMenu}'`, /CHECK constraint failed/);
  const insertOrder = (item) => `INSERT INTO food_orders (id, response_id, menu_item_id, quantity, created_at, updated_at)
    VALUES ('${order}', '${response}', '${item}', 1, 0, 0)`;
  rejects(insertOrder(otherMenu), /order menu item must belong to the response event/i);
  query(insertOrder(freeMenu));
  rejects(`UPDATE food_orders SET menu_item_id = '${otherMenu}' WHERE id = '${order}'`, /order menu item must belong to the response event/i);
  rejects(`UPDATE menu_items SET event_id = '${otherGathering}' WHERE id = '${freeMenu}'`, /order menu item must belong to the response event/i);
  rejects(`UPDATE event_responses SET event_id = '${otherGathering}' WHERE id = '${response}'`, /order menu item must belong to the response event/i);
  rejects(`INSERT OR REPLACE INTO menu_items (id, event_id, name, display_order, created_at, updated_at)
    VALUES ('${freeMenu}', '${otherGathering}', 'Replacement menu', 1, 0, 0)`, /order menu item must belong to the response event/i);
  rejects(`INSERT OR REPLACE INTO event_responses (id, event_id, user_id, rsvp_status, guest_count, created_at, updated_at)
    VALUES ('${response}', '${otherGathering}', '${user}', 'GOING', 1, 0, 0)`, /order menu item must belong to the response event/i);
  assert.deepEqual(query('SELECT id, response_id, menu_item_id FROM food_orders'), [
    { id: order, response_id: response, menu_item_id: freeMenu },
  ]);
  assert.deepEqual(snapshot(), before);
});
