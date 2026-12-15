import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../src/server/worker.ts';
import { openDisposableD1 } from './support/disposable-d1.ts';

const origin = 'https://gathering.example';

async function fixture(t, sink) {
  const { db, dispose } = await openDisposableD1();
  t.after(dispose);
  const app = createApp(() => ({
    async verifyIdToken(token) {
      return ['owner', 'guest', 'second-guest'].includes(token) ? { subject: token, displayName: token } : null;
    },
  }), sink);
  const api = async (method, path, body, headers = {}, status = 200, database = db) => {
    const response = await app.request(origin + '/api' + path, {
      method,
      headers: { Origin: origin, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }, { DB: database, APP_ORIGIN: origin, LINE_CHANNEL_ID: '1234567890' });
    const payload = await response.json();
    assert.equal(response.status, status, JSON.stringify(payload.error));
    return { data: payload.data, response };
  };
  const login = async (idToken) => {
    const { data, response } = await api('POST', '/auth/line', { idToken });
    return { Cookie: response.headers.get('Set-Cookie').split(';')[0], 'X-CSRF-Token': data.csrfToken };
  };
  return { api, login, db };
}

const draft = {
  title: 'นัดหมายตัวอย่าง P05', eventDateTime: '2027-08-01T04:00:00Z', locationName: 'สถานที่ตัวอย่าง',
  enableFoodOrdering: false, enablePaymentTracking: false,
};

test('P05 analytics records each committed organizer action and ignores rejected and replayed requests', async (t) => {
  const calls = [];
  const { api, login } = await fixture(t, (event) => calls.push(event));
  await api('POST', '/auth/line', { idToken: 'rejected' }, {}, 401);
  await api('POST', '/events', draft, {}, 401);
  assert.deepEqual(calls, []);

  const owner = await login('owner');
  await api('POST', '/events', {}, owner, 422);
  const headers = { ...owner, 'Idempotency-Key': crypto.randomUUID() };
  const { data: created } = await api('POST', '/events', draft, headers, 201);
  await api('POST', '/events', draft, headers);
  const path = '/events/' + created.id;
  const input = { expectedRevision: created.revision };
  await api('GET', path + '/preview', undefined, owner);
  await api('POST', path + '/duplicate', input, headers, 201);
  await api('POST', path + '/duplicate', input, headers);
  const { data: published } = await api('POST', path + '/publish', input, owner);
  await api('POST', path + '/publish', input, owner, 409);
  const { data: closed } = await api('POST', path + '/close', { expectedRevision: published.event.revision }, owner);
  const { data: reopened } = await api('POST', path + '/reopen', { expectedRevision: closed.revision, deadline: null }, owner);
  await api('POST', path + '/reopen', { expectedRevision: closed.revision, deadline: null }, owner, 409);
  const { data: closedAgain } = await api('POST', path + '/close', { expectedRevision: reopened.revision }, owner);
  await api('POST', path + '/complete', { expectedRevision: closedAgain.revision }, owner);
  await api('POST', path + '/complete', { expectedRevision: closedAgain.revision }, owner, 409);
  assert.deepEqual(calls, [
    { name: 'login_success' }, { name: 'event_created' }, { name: 'event_duplicated' }, { name: 'event_published' },
    { name: 'event_closed' }, { name: 'event_reopened' }, { name: 'event_closed' }, { name: 'event_completed' },
  ]);
});

test('P05 analytics counts RSVP, food and paid changes only once per committed operation', async (t) => {
  const calls = [];
  const { api, login, db } = await fixture(t, (event) => calls.push(event));
  const owner = await login('owner');
  const guest = await login('guest');
  const second = await login('second-guest');
  const { data: event } = await api('POST', '/events', { ...draft, enableFoodOrdering: true, enablePaymentTracking: true }, owner, 201);
  const path = '/events/' + event.id;
  const { data: restaurant } = await api('PATCH', path + '/restaurant', {
    expectedRevision: event.revision, restaurantName: 'ร้านตัวอย่าง',
  }, owner);
  const { data: menu } = await api('POST', path + '/menu', {
    expectedRevision: restaurant.revision, name: 'ข้าวผัด', price: '80.00',
  }, owner, 201);
  const { data: publication } = await api('POST', path + '/publish', { expectedRevision: menu.revision }, owner);
  for (const headers of [guest, second]) {
    await api('POST', '/events/share/' + publication.invitationPath.slice(3) + '/access', undefined, headers);
  }
  calls.length = 0;

  const responsePath = path + '/my-response';
  const paymentPath = path + '/my-payment';
  const menuPath = path + '/menu/' + menu.item.id;
  const initial = {
    rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null,
    foodOrders: [{ menuItemId: menu.item.id, quantity: 1, notes: 'หมายเหตุทดสอบ' }],
  };
  await api('PUT', responsePath, { ...initial, guestCount: 0 }, guest, 422);
  await api('POST', responsePath + '/preview', initial, guest);
  assert.deepEqual(calls, []);
  for (const headers of [guest, second]) {
    const { data: saved } = await api('PUT', responsePath, initial, headers);
    await api('PUT', responsePath, initial, headers);
    const payment = { isPaid: true, paymentRevision: saved.payment.paymentRevision };
    const { data: paid } = await api('PATCH', paymentPath, payment, headers);
    await api('PATCH', paymentPath, payment, headers, 409);
    await api('PATCH', paymentPath, { ...payment, paymentRevision: paid.payment.paymentRevision }, headers);
  }
  assert.deepEqual(calls, [
    { name: 'rsvp_submitted' }, { name: 'food_order_updated' }, { name: 'payment_status_updated' },
    { name: 'rsvp_submitted' }, { name: 'food_order_updated' }, { name: 'payment_status_updated' },
  ]);

  calls.length = 0;
  const { data: canonical } = await api('GET', path, undefined, owner);
  const price = { expectedRevision: canonical.revision, price: '90.00' };
  const { data: review } = await api('POST', menuPath + '/preview', price, owner);
  assert.equal(review.affectedPaidCount, 2);
  await api('PATCH', menuPath, price, owner, 409);
  await db.prepare(`CREATE TRIGGER p05_rollback BEFORE UPDATE OF is_paid ON event_responses
    WHEN old.is_paid = 1 AND new.is_paid = 0 BEGIN SELECT RAISE(ABORT, 'synthetic rollback'); END`).run();
  const changePrice = { ...price, confirmationToken: review.confirmationToken };
  await api('PATCH', menuPath, changePrice, owner, 500);
  assert.equal((await db.prepare('SELECT price_satang FROM menu_items WHERE id = ?')
    .bind(menu.item.id).first()).price_satang, 8000);
  assert.equal((await db.prepare('SELECT count(*) AS paid FROM event_responses WHERE event_id = ? AND is_paid = 1')
    .bind(event.id).first()).paid, 2);
  assert.deepEqual(calls, []);

  await db.prepare('DROP TRIGGER p05_rollback').run();
  const { data: changedPrice } = await api('PATCH', menuPath, changePrice, owner);
  await api('PATCH', menuPath, changePrice, owner, 409);
  await api('PATCH', menuPath, { ...price, expectedRevision: changedPrice.revision }, owner);
  assert.deepEqual(calls, [{ name: 'payment_status_reset' }]);
  assert.equal((await db.prepare('SELECT count(*) AS paid FROM event_responses WHERE event_id = ? AND is_paid = 1')
    .bind(event.id).first()).paid, 0);

  const { data: reset } = await api('GET', responsePath, undefined, guest);
  const { data: paid } = await api('PATCH', paymentPath, { isPaid: true, paymentRevision: reset.payment.paymentRevision }, guest);
  calls.length = 0;
  const interleaved = {
    prepare: db.prepare.bind(db),
    async batch(statements) {
      const { data: manuallyUnpaid } = await api('PATCH', paymentPath, {
        isPaid: false, paymentRevision: paid.payment.paymentRevision,
      }, guest);
      assert.equal(manuallyUnpaid.payment.isPaid, false);
      return db.batch(statements);
    },
  };
  const { data: edited } = await api('PUT', responsePath, {
    rsvpStatus: 'GOING', guestCount: 2, expectedRevision: paid.expectedRevision,
  }, guest, 200, interleaved);
  assert.equal(edited.response.guestCount, 2);
  assert.equal(edited.payment.isPaid, false);
  assert.deepEqual(calls, [{ name: 'payment_status_updated' }, { name: 'response_updated' }]);

  const { data: paidAgain } = await api('PATCH', paymentPath, {
    isPaid: true, paymentRevision: edited.payment.paymentRevision,
  }, guest);
  calls.length = 0;
  const leave = { rsvpStatus: 'NOT_GOING', expectedRevision: paidAgain.expectedRevision, confirmOrderRemoval: true };
  const { data: departure } = await api('POST', responsePath + '/preview', leave, guest);
  assert.equal(departure.resetsPaid, true);
  assert.deepEqual(calls, []);
  await api('PUT', responsePath, { ...leave, confirmationToken: departure.confirmationToken }, guest);
  await api('PUT', responsePath, leave, guest);
  assert.deepEqual(calls, [
    { name: 'response_updated' }, { name: 'food_order_updated' }, { name: 'payment_status_reset' },
  ]);
});

test('P05 analytics isolates synchronous and rejected asynchronous capture failures', async (t) => {
  const calls = [];
  const { api, login } = await fixture(t, (event) => {
    calls.push(event);
    if (event.name === 'login_success') throw new Error('Synthetic synchronous capture failure');
    return Promise.reject(new Error('Synthetic asynchronous capture failure'));
  });
  const owner = await login('owner');
  const { data: created } = await api('POST', '/events', draft, owner, 201);
  const { data: saved } = await api('GET', '/events/' + created.id, undefined, owner);
  assert.equal(saved.title, draft.title);
  assert.deepEqual(calls, [{ name: 'login_success' }, { name: 'event_created' }]);
});
