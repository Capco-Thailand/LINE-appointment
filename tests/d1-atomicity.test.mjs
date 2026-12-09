import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { unstable_dev } from 'wrangler';

const cli = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const support = (path) => fileURLToPath(new URL(`./support/d1-poc/${path}`, import.meta.url));
const config = support('wrangler.jsonc');
const writeTime = 1796778000000;
let state;
let worker;

before(async () => {
  process.env.CLOUDFLARE_CF_FETCH_ENABLED = 'false';
  process.env.WRANGLER_SEND_METRICS = 'false';
  state = mkdtempSync(join(tmpdir(), 'gathering-d1-atomicity-'));

  function wrangler(...args) {
    const result = spawnSync(process.execPath, [cli, 'd1', ...args, '--local', '--config', config, '--persist-to', state], {
      encoding: 'utf8',
      env: { ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false' },
      timeout: 30_000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr || result.stdout);
  }

  wrangler('migrations', 'apply', 'DB');
  wrangler('execute', 'DB', '--file', support('fixture.sql'));
  worker = await unstable_dev(support('worker.mjs'), {
    config,
    local: true,
    persistTo: state,
    logLevel: 'warn',
    experimental: { disableDevRegistry: true, disableExperimentalWarning: true, watch: false },
  });
}, { timeout: 60_000 });

after(async () => {
  try {
    await worker?.stop();
  } finally {
    if (state) rmSync(state, { recursive: true, force: true });
  }
});

async function readSnapshot(eventId) {
  const response = await worker.fetch(`/snapshot?event=${eventId}`);
  assert.equal(response.status, 200);
  const snapshot = await response.json();
  assert.equal(snapshot.events.length, 1);
  assert.deepEqual(snapshot.guards, []);
  assert.equal(snapshot.guardCount, 0);
  return snapshot;
}

async function readDatabaseSnapshot() {
  const response = await worker.fetch('/database-snapshot');
  assert.equal(response.status, 200);
  const snapshot = await response.json();
  assert.deepEqual(snapshot.guards, []);
  assert.equal(snapshot.guardCount, 0);
  return snapshot;
}

async function mutate(path, body) {
  const response = await worker.fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5_000),
  });
  const result = { status: response.status, body: await response.json() };
  if (body.race) result.submittedBeforeFirstSettlement = response.headers.get('x-d1-submissions-before-first-settlement');
  return result;
}

const responders = ['responder-a', 'responder-b'];

async function submitConcurrently(eventId) {
  const results = await Promise.all(responders.map((userId) => mutate('/rsvp', { eventId, userId, guests: 1, race: true })));
  assert.deepEqual(results.map(({ submittedBeforeFirstSettlement }) => submittedBeforeFirstSettlement), ['2', '2'],
    'Both RSVP batches must be submitted before either batch settles');
  return results;
}

function assertCapacityOutcome(before, after, owners) {
  assert.deepEqual(after.events, [{
    ...before.events[0], revision: before.events[0].revision + owners.length, updated_at: writeTime,
  }]);
  assert.deepEqual(after.responses.filter(({ user_id }) => user_id === 'host'), before.responses);
  const submitted = after.responses.filter(({ user_id }) => user_id !== 'host');
  assert.deepEqual(submitted.map(({ user_id }) => user_id).sort(), [...owners].sort());
  assert.equal(new Set(submitted.map(({ id }) => id)).size, owners.length);
  assert.ok(submitted.every(({ guest_count, rsvp_status }) => guest_count === 1 && rsvp_status === 'GOING'));
  assert.equal(after.responses.reduce((sum, row) => sum + row.guest_count, 0), after.events[0].max_participants);
  assert.deepEqual(after.menu, before.menu);
  assert.deepEqual(after.orders, before.orders);
}

test('AC-011 concurrent first replies both persist when both fit', async () => {
  const before = await readSnapshot('roomy');
  const results = await submitConcurrently('roomy');

  assert.deepEqual(results.map(({ status }) => status), [201, 201]);
  assertCapacityOutcome(before, await readSnapshot('roomy'), responders);
});

for (const iteration of [1, 2, 3, 4, 5]) {
  test(`AC-045 exactly one concurrent reply takes the last seat (fresh fixture ${iteration})`, async () => {
    const eventId = `last-seat-${iteration}`;
    const before = await readSnapshot(eventId);
    const results = await submitConcurrently(eventId);

    assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409]);
    assert.deepEqual(results.find(({ status }) => status === 409).body, { error: 'conflict' });
    const winner = responders[results.findIndex(({ status }) => status === 201)];
    assertCapacityOutcome(before, await readSnapshot(eventId), [winner]);
  });
}

test('RSVP at the exact deadline is closed and leaves the snapshot unchanged', async () => {
  const before = await readSnapshot('deadline');
  assert.equal(before.events[0].response_deadline, writeTime);

  const result = await mutate('/rsvp', { eventId: 'deadline', userId: responders[0], guests: 1 });

  assert.deepEqual(result, { status: 409, body: { error: 'conflict' } });
  assert.deepEqual(await readSnapshot('deadline'), before);
});

function priceChange({ id, revision }) {
  return { eventId: id, menuId: `${id}-priced`, priceSatang: 9000, eventRevision: revision };
}

test('AC-046 a constraint after the price, payment and revision writes rolls back before an explicit retry', async () => {
  const eventId = 'price-rollback';
  const before = await readSnapshot(eventId);
  const change = priceChange(before.events[0]);
  const originalPrice = before.menu.find(({ id }) => id === change.menuId);
  const paid = before.responses.find(({ user_id }) => user_id === 'responder-a');
  const unpaid = before.responses.find(({ user_id }) => user_id === 'responder-b');
  assert.equal(originalPrice.price_satang, 8050);
  assert.deepEqual([paid.is_paid, paid.payment_revision, unpaid.is_paid, unpaid.payment_revision], [1, 4, 0, 6]);

  const failure = await mutate('/price', { ...change, fault: 'after-writes' });

  assert.deepEqual(failure, { status: 500, body: { error: 'injected-constraint' } });
  const current = await readSnapshot(eventId);
  assert.deepEqual(current, before);

  const retry = await mutate('/price', priceChange(current.events[0]));

  assert.deepEqual(retry, { status: 200, body: { ok: true } });
  const expected = structuredClone(before);
  Object.assign(expected.events[0], { revision: 21, updated_at: writeTime });
  Object.assign(expected.menu.find(({ id }) => id === change.menuId), { price_satang: 9000, updated_at: writeTime });
  Object.assign(expected.responses.find(({ id }) => id === paid.id), {
    is_paid: 0, payment_updated_at: writeTime, payment_reset_at: writeTime, payment_revision: 5, updated_at: writeTime,
  });
  Object.assign(expected.responses.find(({ id }) => id === unpaid.id), { payment_revision: 7, updated_at: writeTime });
  assert.deepEqual(await readSnapshot(eventId), expected);
});

test('AC-046 a deliberately false price revision guard leaves the complete snapshot unchanged', async () => {
  const before = await readDatabaseSnapshot();
  const change = priceChange(before.events.find(({ id }) => id === 'price-guard'));

  const result = await mutate('/price', { ...change, eventRevision: change.eventRevision + 1 });

  assert.deepEqual(result, { status: 409, body: { error: 'conflict' } });
  assert.deepEqual(await readDatabaseSnapshot(), before);
});

test('AC-047 a stale payment revision after a price change is rejected without changing any rows', async () => {
  const eventId = 'stale-payment';
  const userId = 'responder-a';
  const beforePrice = await readSnapshot(eventId);
  const oldPayment = beforePrice.responses.find(({ user_id }) => user_id === userId);
  assert.deepEqual([oldPayment.is_paid, oldPayment.payment_revision], [1, 4]);
  assert.deepEqual(await mutate('/price', priceChange(beforePrice.events[0])), { status: 200, body: { ok: true } });

  const current = await readSnapshot(eventId);
  const currentPayment = current.responses.find(({ user_id }) => user_id === userId);
  assert.deepEqual([currentPayment.is_paid, currentPayment.payment_revision, current.events[0].revision], [0, 5, 21]);

  const payment = { eventId, userId, isPaid: true, paymentRevision: oldPayment.payment_revision };
  assert.deepEqual(await mutate('/payment', payment), { status: 409, body: { error: 'conflict' } });
  assert.deepEqual(await readSnapshot(eventId), current);

  const retry = await mutate('/payment', { ...payment, paymentRevision: currentPayment.payment_revision });

  assert.deepEqual(retry, { status: 200, body: { ok: true } });
  const expected = structuredClone(current);
  Object.assign(expected.events[0], { revision: 22, updated_at: writeTime });
  Object.assign(expected.responses.find(({ id }) => id === currentPayment.id), {
    is_paid: 1, payment_updated_at: writeTime, payment_revision: 6, updated_at: writeTime,
  });
  assert.deepEqual(await readSnapshot(eventId), expected);
});

async function readTotal(eventId, userId) {
  const response = await worker.fetch(`/total?event=${eventId}&user=${userId}`);
  assert.equal(response.status, 200);
  return response.json();
}

test('AC-050 null, zero and 8050 satang stay distinct and the known subtotal is exact', async () => {
  const before = await readSnapshot('money');
  assert.deepEqual(before.menu.map(({ price_satang }) => price_satang), [null, 0, 8050]);

  assert.deepEqual(await readTotal('money', 'responder-a'), {
    knownSubtotalSatang: 24150, knownSubtotalBaht: '241.50', unknownQuantity: 2,
  });
  assert.deepEqual(await readTotal('money', 'host'), {
    knownSubtotalSatang: 0, knownSubtotalBaht: '0.00', unknownQuantity: 0,
  });
  assert.deepEqual(await readSnapshot('money'), before);
});
