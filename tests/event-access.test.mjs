import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../src/server/worker.ts';
import { openDisposableD1 } from './support/disposable-d1.ts';
import { updatePayment } from './support/d1-poc/worker.mjs';

const origin = 'https://gathering.example';
const users = {
  owner: '00000000-0000-4000-8000-000000000001',
  guest: '00000000-0000-4000-8000-000000000002',
  outsider: '00000000-0000-4000-8000-000000000003',
};
const events = {
  public: { id: '00000000-0000-4000-8000-000000000101', title: 'Published fixture', token: 'a03-fixture-published-6F4Qb9' },
  other: { id: '00000000-0000-4000-8000-000000000102', title: 'Unrelated fixture', token: 'a03-fixture-other-JQ9fYw' },
  draft: { id: '00000000-0000-4000-8000-000000000103', title: 'Private draft fixture', token: 'a03-fixture-draft-Y0bLS4' },
  missing: { id: '00000000-0000-4000-8000-000000000104', token: 'a03-fixture-unknown-dHN9zc' },
};

async function accessFixture(t) {
  const { db, dispose } = await openDisposableD1();
  t.after(dispose);
  const now = Date.now();
  for (const [name, id] of Object.entries(users)) {
    await db.prepare('INSERT INTO users (id, line_user_id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, name, name, now, now).run();
  }
  for (const [event, status] of [[events.public, 'PUBLISHED'], [events.other, 'PUBLISHED'], [events.draft, 'DRAFT']]) {
    await db.prepare(`INSERT INTO events (id, organizer_id, share_token, title, status, published_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(event.id, users.owner, event.token, event.title, status, status === 'DRAFT' ? null : now, now, now).run();
  }
  const app = createApp(() => ({
    async verifyIdToken(token) {
      return Object.hasOwn(users, token) ? { subject: token, displayName: token } : null;
    },
  }));
  const env = { DB: db, APP_ORIGIN: origin, LINE_CHANNEL_ID: '1234567890' };
  const request = (path, init, database = db) => app.request(origin + path, init, { ...env, DB: database });

  async function login(name) {
    const response = await request('/api/auth/line', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: name }),
    });
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie').split(';', 1)[0];
    const { data: { csrfToken } } = await response.json();
    return { Cookie: cookie, Origin: origin, 'X-CSRF-Token': csrfToken };
  }

  const read = (event, headers, suffix = '') => request('/api/events/' + event.id + suffix, { headers });
  return { db, request, login, read };
}

async function assertPrivateNotFound(response) {
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const requestId = response.headers.get('x-request-id');
  assert.ok(requestId);
  assert.deepEqual(await response.json(), {
    error: { code: 'NOT_FOUND', message: 'ไม่พบรายการที่ขอ', requestId, fields: {} },
  });
}

test('A03 AC-042 canonical reads enforce stored ownership and keep unrelated event and dashboard responses private', async (t) => {
  const { login, read } = await accessFixture(t);
  const owner = await login('owner');
  const outsider = await login('outsider');
  const unauthenticated = await read(events.public);
  assert.equal(unauthenticated.status, 401);

  for (const [event, status] of [[events.public, 'PUBLISHED'], [events.draft, 'DRAFT']]) {
    const response = await read(event, owner);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const raw = await response.text();
    assert.ok(!raw.includes(event.token));
    const { data } = JSON.parse(raw);
    assert.equal(data.id, event.id);
    assert.equal(data.title, event.title);
    assert.equal(data.status, status);
    assert.equal(data.viewerRole, 'organizer');
  }

  const impersonating = { ...outsider, 'X-User-Id': users.owner, 'X-Role': 'organizer' };
  for (const event of [events.public, events.draft, events.missing]) {
    await assertPrivateNotFound(await read(event, impersonating));
    await assertPrivateNotFound(await read(event, impersonating, '/dashboard'));
  }
});


test('A03 authenticated invitation POST records one event-specific grant without an RSVP', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const guest = await login('guest');
  const outsider = await login('outsider');
  const invite = '/api/events/share/' + events.public.token + '/access';
  const post = (headers, body) => request(invite, { method: 'POST', headers, body });
  const grants = async () => (await db.prepare('SELECT * FROM event_access').all()).results;
  const logs = ['log', 'info', 'warn', 'error'].map((method) => t.mock.method(console, method, () => {}));

  const resolve = (event, headers) => request('/api/events/share/' + event.token, { headers });
  assert.equal((await resolve(events.public)).status, 401);
  const preview = await resolve(events.public, guest);
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await preview.json(), {
    data: { eventId: events.public.id, canonicalPath: '/events/' + events.public.id },
  });
  await assertPrivateNotFound(await resolve(events.draft, guest));
  await assertPrivateNotFound(await resolve(events.missing, guest));
  assert.deepEqual(await grants(), []);

  await assertPrivateNotFound(await read(events.public, guest));
  for (const [headers, body, status, code] of [
    [{ Origin: origin }, undefined, 401, 'UNAUTHENTICATED'],
    [{ ...guest, Origin: 'https://other.example' }, undefined, 403, 'INVALID_ORIGIN'],
    [{ ...guest, 'X-CSRF-Token': outsider['X-CSRF-Token'] }, undefined, 403, 'INVALID_CSRF'],
    [{ ...guest, 'Content-Type': 'application/json' }, JSON.stringify({
      userId: users.outsider, eventId: events.other.id, organizerId: users.guest,
    }), 400, 'INVALID_REQUEST'],
  ]) {
    const rejected = await post(headers, body);
    assert.equal(rejected.status, status);
    assert.equal((await rejected.json()).error.code, code);
    assert.deepEqual(await grants(), []);
  }

  const emptyBody = post({ ...guest, 'Content-Length': '0' }, '');
  for (const reply of await Promise.all([post(guest), emptyBody])) {
    assert.equal(reply.status, 200);
    assert.equal(reply.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(await reply.json(), { data: { eventId: events.public.id, canonicalPath: '/events/' + events.public.id } });
  }
  const [grant, ...duplicates] = await grants();
  assert.ok(grant.granted_at > 0);
  assert.deepEqual({ ...grant, granted_at: 0 }, { event_id: events.public.id, user_id: users.guest, granted_at: 0 });
  assert.deepEqual(duplicates, []);
  assert.equal((await post(guest)).status, 200);
  assert.deepEqual(await grants(), [grant]);
  assert.deepEqual((await db.prepare('SELECT * FROM event_responses').all()).results, []);

  const authorized = await read(events.public, guest);
  assert.equal(authorized.status, 200);
  const body = await authorized.text();
  assert.equal(JSON.parse(body).data.viewerRole, 'participant');
  assert.ok(!body.includes(events.public.token));
  assert.ok(!body.includes(users.owner));
  await assertPrivateNotFound(await read(events.other, guest));
  await assertPrivateNotFound(await read(events.public, outsider));
  assert.equal((await read(events.public, await login('guest'))).status, 200);

  await db.prepare(`CREATE TRIGGER fixture_reject_grant BEFORE INSERT ON event_access
    BEGIN SELECT RAISE(ABORT, 'private-fixture-grant-error'); END`).run();
  const failure = await request('/api/events/share/' + events.other.token + '/access', { method: 'POST', headers: guest });
  assert.equal(failure.status, 500);
  const failureBody = await failure.text();
  assert.equal(JSON.parse(failureBody).error.code, 'INTERNAL_ERROR');
  const output = failureBody + JSON.stringify(logs.flatMap((log) => log.mock.calls.map((call) => call.arguments)));
  for (const secret of [events.public.token, events.other.token, 'private-fixture-grant-error']) {
    assert.ok(!output.includes(secret));
  }
  assert.deepEqual(await grants(), [grant]);
});


test('A03 published cancellation keeps old grants and accepts forwarded links while private states stay unavailable', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const owner = await login('owner');
  const guest = await login('guest');
  const outsider = await login('outsider');
  const post = (event, headers) => request('/api/events/share/' + event.token + '/access', { method: 'POST', headers });
  const grants = async () => (await db.prepare('SELECT event_id, user_id FROM event_access ORDER BY user_id').all()).results;

  for (const event of [events.draft, events.missing]) {
    await assertPrivateNotFound(await post(event, outsider));
  }
  assert.deepEqual(await grants(), []);
  assert.equal((await post(events.public, guest)).status, 200);

  await db.prepare("UPDATE events SET status = 'CANCELLED', cancelled_at = ? WHERE id IN (?, ?)")
    .bind(Date.now(), events.public.id, events.draft.id).run();
  await assertPrivateNotFound(await read(events.public, outsider));
  await assertPrivateNotFound(await read(events.draft, outsider));
  await assertPrivateNotFound(await post(events.draft, outsider));
  await assertPrivateNotFound(await request('/api/events/share/' + events.draft.token, { headers: outsider }));
  assert.equal((await read(events.draft, owner)).status, 200);
  assert.deepEqual(await grants(), [{ event_id: events.public.id, user_id: users.guest }]);

  const preview = await request('/api/events/share/' + events.public.token, { headers: outsider });
  assert.equal(preview.status, 200);
  await assertPrivateNotFound(await read(events.public, outsider));

  const forwarded = await post(events.public, outsider);
  assert.equal(forwarded.status, 200);
  assert.deepEqual(await forwarded.json(), {
    data: { eventId: events.public.id, canonicalPath: '/events/' + events.public.id },
  });

  const snapshot = async () => (await db.prepare('SELECT id, status, organizer_id, title, revision FROM events ORDER BY id').all()).results;
  const before = await snapshot();
  for (const actor of [owner, guest, outsider]) {
    const reply = await read(events.public, actor);
    assert.equal(reply.status, 200);
    const { data } = await reply.json();
    assert.equal(data.effectiveStatus, 'CANCELLED');
    assert.deepEqual(data.allowedActions, actor === owner ? ['duplicate'] : []);
    const path = '/api/events/' + events.public.id;
    const edit = await request(path, {
      method: 'PATCH',
      headers: { ...actor, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Attempted edit', expectedRevision: data.revision }),
    });
    assert.equal(edit.status, actor === owner ? 409 : 403);
    assert.equal((await edit.json()).error.code, actor === owner ? 'INVALID_TRANSITION' : 'FORBIDDEN');
    const reopen = await organizerWrite(request, events.public, '/reopen', actor,
      { expectedRevision: data.revision, deadline: null }, 'POST');
    assert.equal(reopen.status, actor === owner ? 409 : 403);
    assert.equal((await reopen.json()).error.code, actor === owner ? 'INVALID_TRANSITION' : 'FORBIDDEN');
  }
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(await grants(), [
    { event_id: events.public.id, user_id: users.guest },
    { event_id: events.public.id, user_id: users.outsider },
  ]);
  assert.deepEqual((await db.prepare('SELECT * FROM event_responses').all()).results, []);
});


test('A03 completed invitations preserve existing access without granting access to an outsider', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const [owner, guest, outsider] = await Promise.all(['owner', 'guest', 'outsider'].map(login));
  const post = (headers) => request('/api/events/share/' + events.public.token + '/access', { method: 'POST', headers });
  assert.equal((await post(guest)).status, 200);

  await db.prepare("UPDATE events SET status = 'COMPLETED', completed_at = ? WHERE id = ?")
    .bind(Date.now(), events.public.id).run();
  const grants = async () => (await db.prepare('SELECT * FROM event_access').all()).results;
  const before = await grants();
  for (const actor of [owner, guest]) {
    const preview = await request('/api/events/share/' + events.public.token, { headers: actor });
    assert.equal(preview.status, 200);
    const response = await post(actor);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      data: { eventId: events.public.id, canonicalPath: '/events/' + events.public.id },
    });
    const { data } = await (await read(events.public, actor)).json();
    assert.equal(data.effectiveStatus, 'COMPLETED');
    assert.deepEqual(data.allowedActions, actor === owner ? ['duplicate'] : []);
  }
  await assertPrivateNotFound(await request('/api/events/share/' + events.public.token, { headers: outsider }));
  await assertPrivateNotFound(await post(outsider));
  await assertPrivateNotFound(await read(events.public, outsider));
  assert.deepEqual(await grants(), before);
});

test('A04 My Events filters each view and limits card fields', async (t) => {
  const { db, login, request } = await accessFixture(t);
  const [owner, guest, outsider] = await Promise.all(['owner', 'guest', 'outsider'].map(login));
  const date = Date.parse('2026-12-11T05:15:00Z');
  const fixture = {
    joined: '00000000-0000-4000-8000-000000000201',
    completed: '00000000-0000-4000-8000-000000000202',
    cancelled: '00000000-0000-4000-8000-000000000203',
    privatePast: '00000000-0000-4000-8000-000000000204',
    privateDraft: '00000000-0000-4000-8000-000000000205',
    paymentDisabled: '00000000-0000-4000-8000-000000000206',
    neverPublished: '00000000-0000-4000-8000-000000000207',
  };
  const insertEvent = db.prepare(`INSERT INTO events (id, organizer_id, share_token, title, description,
    event_datetime, location_name, restaurant_name, response_deadline, enable_payment_tracking, status,
    published_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertGrant = db.prepare('INSERT INTO event_access (event_id, user_id, granted_at) VALUES (?, ?, ?)');
  const insertRsvp = db.prepare(`INSERT INTO event_responses (id, event_id, user_id, rsvp_status, guest_count,
    is_paid, payment_revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 17, ?, ?)`);
  await db.batch([
    ...[
      [fixture.joined, 'PUBLISHED', date, 1, date],
      [fixture.completed, 'COMPLETED', date - 1, 1, date],
      [fixture.cancelled, 'CANCELLED', date - 2, 1, date],
      [fixture.privatePast, 'COMPLETED', date - 3, 1, date],
      [fixture.privateDraft, 'DRAFT', null, 1, null],
      [fixture.paymentDisabled, 'PUBLISHED', date, 0, date],
      [fixture.neverPublished, 'CANCELLED', null, 1, null],
    ].map(([id, status, scheduledAt, tracking, publishedAt]) => insertEvent.bind(id, users.owner,
      'private-token-' + id, 'Synthetic ' + id.slice(-3), 'Full event details', scheduledAt, 'Meeting room',
      'Fixture restaurant', id === fixture.joined ? 1 : null, tracking, status, publishedAt, date, date)),
    ...[events.public.id, fixture.joined, fixture.completed, fixture.cancelled, fixture.privateDraft,
      fixture.paymentDisabled, fixture.neverPublished].map((id) => insertGrant.bind(id, users.guest, date)),
    ...[
      [fixture.joined, users.guest, 'GOING', 2, 0],
      [fixture.joined, users.owner, 'GOING', 3, 1],
      [fixture.joined, users.outsider, 'MAYBE', 0, 1],
      [fixture.completed, users.guest, 'MAYBE', 0, 1],
      [fixture.privatePast, users.guest, 'GOING', 1, 1],
      [fixture.privateDraft, users.guest, 'GOING', 1, 1],
      [fixture.paymentDisabled, users.guest, 'GOING', 1, 1],
      [fixture.neverPublished, users.guest, 'GOING', 1, 1],
      [events.public.id, users.owner, 'GOING', 4, 1],
    ].map(([event, user, status, count, paid], index) =>
      insertRsvp.bind(crypto.randomUUID(), event, user, status, count, paid, date + index, date + index)),
  ]);

  const list = (query, headers) => request('/api/events' + query, { headers });
  const anonymous = await list('?view=created');
  assert.equal(anonymous.status, 401);
  assert.equal((await anonymous.json()).error.code, 'UNAUTHENTICATED');
  const readList = async (query, headers) => {
    const response = await list(query, headers);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    return (await response.json()).data;
  };
  const ids = ({ items }) => items.map(({ id }) => id);

  assert.deepEqual(await readList('?view=created', { ...guest, 'X-User-Id': users.owner }), { items: [], nextCursor: null });
  const created = await readList('?view=created', owner);
  assert.deepEqual(ids(created), [fixture.joined, fixture.paymentDisabled, fixture.completed, fixture.cancelled,
    fixture.privatePast, events.public.id, events.other.id, events.draft.id, fixture.privateDraft, fixture.neverPublished]);
  assert.equal(created.items.find(({ id }) => id === events.draft.id).eventDateTime, null);
  assert.deepEqual(ids(await readList('?view=joined', owner)), [fixture.joined, events.public.id]);
  assert.deepEqual(await readList('?view=joined', outsider), { items: [], nextCursor: null });

  const first = await readList('?view=joined&limit=1', guest);
  assert.equal(typeof first.nextCursor, 'string');
  assert.deepEqual(first.items, [{
    id: fixture.joined,
    canonicalPath: '/events/' + fixture.joined,
    title: 'Synthetic 201',
    eventDateTime: '2026-12-11T05:15:00.000Z',
    locationName: 'Meeting room',
    restaurantName: 'Fixture restaurant',
    effectiveStatus: 'CLOSED',
    goingCount: 5,
    rsvpStatus: 'GOING',
    isPaid: false,
  }]);
  assert.equal((await readList('?view=joined', owner)).items[0].isPaid, true);
  const next = await readList('?view=joined&limit=1&cursor=' + encodeURIComponent(first.nextCursor), guest);
  assert.deepEqual(ids(next), [fixture.paymentDisabled]);
  assert.equal(next.items[0].isPaid, null);
  assert.equal(typeof next.nextCursor, 'string');
  const last = await readList('?view=joined&limit=1&cursor=' + encodeURIComponent(next.nextCursor), guest);
  assert.deepEqual(ids(last), [fixture.completed]);
  assert.equal(last.items[0].rsvpStatus, 'MAYBE');
  assert.equal(last.items[0].isPaid, null);
  assert.equal(last.nextCursor, null);

  const numberedCreated = await readList('?view=created&limit=7', owner);
  const nullDates = await readList('?view=created&limit=2&cursor=' + encodeURIComponent(numberedCreated.nextCursor), owner);
  assert.deepEqual(ids(nullDates), [events.draft.id, fixture.privateDraft]);
  assert.deepEqual(ids(await readList('?view=created&cursor=' + encodeURIComponent(nullDates.nextCursor), owner)),
    [fixture.neverPublished]);

  const past = await readList('?view=past', guest);
  assert.deepEqual(ids(past), [fixture.completed, fixture.cancelled]);
  assert.equal(past.items[1].rsvpStatus, null);
  assert.equal(past.items[1].isPaid, null);
  assert.deepEqual(ids(await readList('?view=past', owner)), [fixture.completed, fixture.cancelled, fixture.privatePast, fixture.neverPublished]);
  assert.deepEqual(await readList('?view=past', outsider), { items: [], nextCursor: null });

  for (const query of ['?view=all', '?view=joined&view=created', '?limit=0', '?limit=51', '?limit=1.5', '?limit=',
    '?cursor=invalid', '?view=past&cursor=' + encodeURIComponent(first.nextCursor)]) {
    const response = await list(query, guest);
    assert.equal(response.status, 400, query);
    assert.equal((await response.json()).error.code, 'INVALID_REQUEST');
  }

  for (const [view, headers] of [['created', owner], ['joined', guest], ['past', guest]]) {
    const prepared = [];
    const tracedDb = {
      prepare(query) {
        const statement = db.prepare(query);
        return {
          bind(...params) {
            prepared.push({ query, params });
            return statement.bind(...params);
          },
        };
      },
    };

    const response = await request('/api/events?view=' + view, { headers }, tracedDb);
    assert.equal(response.status, 200);
    const collection = prepared.find(({ query }) => /from "events"/i.test(query));
    assert.ok(collection, 'Expected the real collection SQL to pass through D1');
    const { results } = await db.prepare('EXPLAIN QUERY PLAN ' + collection.query).bind(...collection.params).all();
    assert.ok(results.length > 0, 'Expected D1 to explain the collection query');
    t.diagnostic(view + ' plan: ' + results.map(({ detail }) => detail).join(' | '));
  }
});

test('O01 AC-003 a participant creates an owned draft with defaults and protected input', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const [owner, guest] = await Promise.all(['owner', 'guest'].map(login));
  const invite = '/api/events/share/' + events.public.token + '/access';
  assert.equal((await request(invite, { method: 'POST', headers: guest })).status, 200);
  await db.prepare(`INSERT INTO event_responses
    (id, event_id, user_id, rsvp_status, created_at, updated_at) VALUES (?, ?, ?, 'MAYBE', 1, 1)`)
    .bind(crypto.randomUUID(), events.public.id, users.guest).run();

  const body = { title: 'นัดกินข้าว', eventDateTime: '2027-01-12T11:30:00Z' };
  const create = (headers, payload = body) => request('/api/events', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(payload),
  });
  const reply = await create(guest);
  assert.equal(reply.status, 201);
  assert.equal(reply.headers.get('cache-control'), 'private, no-store');
  const { data } = await reply.json();
  assert.deepEqual(data, {
    id: data.id,
    canonicalPath: '/events/' + data.id,
    title: body.title,
    description: null,
    eventDateTime: '2027-01-12T11:30:00.000Z',
    locationName: null,
    locationUrl: null,
    responseDeadline: null,
    maxParticipants: null,
    allowAdditionalGuests: true,
    maxGuestsPerResponse: null,
    enableFoodOrdering: true,
    enablePaymentTracking: true,
    paymentInstructions: null,
    status: 'DRAFT',
    effectiveStatus: 'DRAFT',
    viewerRole: 'organizer',
    revision: 0,
    restaurantName: null,
    restaurantAddress: null,
    restaurantMapUrl: null,
    restaurantContact: null,
    allowedActions: ['edit', 'manageRestaurantMenu', 'duplicate'],
  });
  assert.equal((await db.prepare('SELECT organizer_id FROM events WHERE id = ?').bind(data.id).first()).organizer_id,
    users.guest);
  await assertPrivateNotFound(await read(data, owner));

  const rows = async () => (await db.prepare('SELECT * FROM events ORDER BY id').all()).results;
  const before = await rows();
  for (const [headers, payload, status, code] of [
    [{ Origin: origin }, body, 401, 'UNAUTHENTICATED'],
    [{ ...guest, Origin: 'https://other.example' }, body, 403, 'INVALID_ORIGIN'],
    [{ ...guest, 'X-CSRF-Token': owner['X-CSRF-Token'] }, body, 403, 'INVALID_CSRF'],
    ...['organizerId', 'ownerId', 'id', 'status', 'shareToken', 'revision', 'restaurantName'].map((field) =>
      [guest, { ...body, [field]: users.owner }, 400, 'INVALID_REQUEST']),
  ]) {
    const rejected = await create(headers, payload);
    assert.equal(rejected.status, status);
    assert.equal((await rejected.json()).error.code, code);
  }
  for (const [payload, fields] of [
    [{}, ['eventDateTime', 'title']],
    [{ ...body, title: '  ' }, ['title']],
    [{ ...body, eventDateTime: null }, ['eventDateTime']],
    [{ ...body, eventDateTime: '2027-02-29T11:30:00Z' }, ['eventDateTime']],
    [{ ...body, eventDateTime: '2027-01-12T11:30:00' }, ['eventDateTime']],
    [{ ...body, eventDateTime: '2027-01-12T24:00:00Z' }, ['eventDateTime']],
    [{ ...body, eventDateTime: '9999-12-31T17:00:00Z' }, ['eventDateTime']],
    [{ ...body, responseDeadline: '9999-12-31T17:00:00Z' }, ['responseDeadline']],
    [{ ...body, locationUrl: 'file:///example' }, ['locationUrl']],
    [{ ...body, responseDeadline: '2027-01-12' }, ['responseDeadline']],
    [{ ...body, maxParticipants: 0, maxGuestsPerResponse: 2.5 }, ['maxGuestsPerResponse', 'maxParticipants']],
    [{ ...body, maxParticipants: Number.MAX_SAFE_INTEGER + 1 }, ['maxParticipants']],
    [{ ...body, allowAdditionalGuests: 'false' }, ['allowAdditionalGuests']],
  ]) {
    const rejected = await create(guest, payload);
    assert.equal(rejected.status, 422);
    assert.deepEqual(Object.keys((await rejected.json()).error.fields).sort(), fields);
  }
  assert.deepEqual(await rows(), before);
});

test('O01 owner reopens and edits a draft with an atomic revision and owner check', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const [owner, guest] = await Promise.all(['owner', 'guest'].map(login));
  const event = events.draft;
  const date = '2028-02-29T17:15:00.123Z';
  const post = (path, headers, body) => request(path, {
    method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const patch = (headers, body) => post('/api/events/' + event.id, headers, body);
  const getRow = () => db.prepare('SELECT * FROM events WHERE id = ?').bind(event.id).first();
  const before = await getRow();
  const initial = await read(event, owner);
  assert.equal(initial.status, 200);
  const { data: original } = await initial.json();
  assert.deepEqual(original.allowedActions, ['edit', 'manageRestaurantMenu', 'duplicate']);
  assert.equal(original.eventDateTime, null);
  assert.equal(original.revision, 0);

  await db.prepare('INSERT INTO event_access (event_id, user_id, granted_at) VALUES (?, ?, 1)')
    .bind(event.id, users.guest).run();
  await assertPrivateNotFound(await read(event, guest));
  await assertPrivateNotFound(await patch(guest, { title: 'Unauthorized', eventDateTime: date, expectedRevision: 0 }));

  for (const [body, status, code, fields] of [
    [{ title: 'New title', expectedRevision: 0 }, 422, 'VALIDATION_FAILED', ['eventDateTime']],
    [{ title: '', eventDateTime: '2028-04-31T10:00:00Z', expectedRevision: 0 }, 422, 'VALIDATION_FAILED', ['eventDateTime', 'title']],
    [{ eventDateTime: date, organizerId: users.guest, expectedRevision: 0 }, 400, 'INVALID_REQUEST', []],
    [{ eventDateTime: date, expectedRevision: -1 }, 400, 'INVALID_REQUEST', []],
    [{ eventDateTime: date }, 400, 'INVALID_REQUEST', []],
    [{ eventDateTime: date, expectedRevision: 1 }, 409, 'STALE_REVISION', []],
  ]) {
    const rejected = await patch(owner, body);
    assert.equal(rejected.status, status);
    const { error } = await rejected.json();
    assert.equal(error.code, code);
    assert.deepEqual(Object.keys(error.fields).sort(), fields);
    assert.deepEqual(await getRow(), before);
  }

  const changes = {
    title: 'นัดใหม่',
    description: 'รายละเอียด',
    eventDateTime: date,
    locationName: 'สถานที่',
    locationUrl: 'https://example.invalid/map',
    responseDeadline: '2028-02-28T12:00:00.000Z',
    maxParticipants: 12,
    allowAdditionalGuests: false,
    maxGuestsPerResponse: 3,
    enableFoodOrdering: false,
    enablePaymentTracking: false,
    paymentInstructions: 'คำแนะนำการชำระเงิน',
  };
  const edit = await patch(owner, { ...changes, expectedRevision: 0 });
  assert.equal(edit.status, 200);
  assert.equal(edit.headers.get('cache-control'), 'private, no-store');
  const { data: saved } = await edit.json();
  assert.deepEqual(saved, { ...original, ...changes, revision: 1 });
  assert.deepEqual((await (await read(event, owner)).json()).data, saved);
  const updated = await getRow();
  assert.equal(updated.event_datetime, 1835457300123);
  assert.equal(updated.organizer_id, users.owner);
  assert.equal(updated.share_token, before.share_token);

  const competing = await Promise.all(['First edit', 'Second edit'].map((title) =>
    patch(owner, { title, responseDeadline: null, maxParticipants: null, expectedRevision: 1 })));
  assert.deepEqual(competing.map(({ status }) => status).sort(), [200, 409]);
  const winner = (await competing.find(({ status }) => status === 200).json()).data;
  assert.deepEqual(winner, { ...saved, title: winner.title, responseDeadline: null, maxParticipants: null, revision: 2 });
  const loser = (await competing.find(({ status }) => status === 409).json()).error;
  assert.equal(loser.code, 'STALE_REVISION');
  assert.deepEqual((await (await read(event, owner)).json()).data, winner);

  await db.prepare("UPDATE events SET status = 'PUBLISHED', published_at = 1 WHERE id = ?").bind(event.id).run();
  const published = await getRow();
  const closedEdit = await patch(owner, { title: 'Late edit', expectedRevision: 2 });
  assert.equal(closedEdit.status, 409);
  assert.equal((await closedEdit.json()).error.code, 'INVALID_TRANSITION');
  const participantEdit = await patch(guest, { title: 'Unauthorized edit', expectedRevision: 2 });
  assert.equal(participantEdit.status, 403);
  assert.equal((await participantEdit.json()).error.code, 'FORBIDDEN');
  assert.deepEqual(await getRow(), published);
  for (const headers of [owner, guest]) {
    const { data } = await (await read(event, headers)).json();
    assert.deepEqual(data.allowedActions, headers === owner ? ['manageRestaurantMenu', 'duplicate'] : []);
    assert.equal(Object.hasOwn(data, 'paymentInstructions'), false);
  }
});


test('O01 draft creation deduplicates concurrent and lost-response retries per authenticated actor', async (t) => {
  const { db, login, request } = await accessFixture(t);
  const [owner, guest] = await Promise.all(['owner', 'guest'].map(login));
  const key = crypto.randomUUID();
  const body = { title: 'Retry fixture', eventDateTime: '9999-12-31T16:59:59.999Z' };
  const create = (headers, payload = body, retryKey = key) => request('/api/events', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', 'Idempotency-Key': retryKey },
    body: JSON.stringify(payload),
  });
  const before = await db.prepare('SELECT count(*) AS count FROM events').first();
  const replies = await Promise.all([create(owner), create(owner)]);
  assert.deepEqual(replies.map(({ status }) => status).sort(), [200, 201]);
  const drafts = await Promise.all(replies.map((reply) => reply.json()));
  assert.deepEqual(drafts[0], drafts[1]);
  const { data: original } = drafts[0];
  assert.equal(original.eventDateTime, body.eventDateTime);
  assert.equal(Object.hasOwn(original, 'createRequestHash'), false);

  const updated = await request('/api' + original.canonicalPath, {
    method: 'PATCH',
    headers: { ...owner, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Edited fixture', expectedRevision: 0 }),
  });
  assert.equal(updated.status, 200);
  const retry = await create(owner);
  assert.equal(retry.status, 200);
  assert.deepEqual(await retry.json(), await updated.json());

  const mismatch = await create(owner, { ...body, title: 'Edited fixture' });
  assert.equal(mismatch.status, 409);
  assert.equal((await mismatch.json()).error.code, 'IDEMPOTENCY_CONFLICT');
  const invalid = await create(owner, body, 'invalid key');
  assert.equal(invalid.status, 400);

  const otherAccount = await create(guest);
  assert.equal(otherAccount.status, 201);
  const { data: other } = await otherAccount.json();
  assert.notEqual(other.id, original.id);
  assert.equal((await db.prepare('SELECT organizer_id FROM events WHERE id = ?').bind(other.id).first()).organizer_id,
    users.guest);
  assert.equal((await db.prepare('SELECT count(*) AS count FROM events').first()).count, before.count + 2);
});

function organizerWrite(request, event, suffix, headers, body, method = 'PATCH', database) {
  return request('/api/events/' + event.id + suffix, {
    method, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }, database);
}

test('O02 restaurant persists the four event fields and the new revision for the owner', async (t) => {
  const { login, read, request } = await accessFixture(t);
  const owner = await login('owner');
  const restaurant = {
    restaurantName: 'ร้านบ้านสวน',
    restaurantAddress: 'ซอยต้นไม้ กรุงเทพฯ',
    restaurantMapUrl: 'https://example.invalid/restaurant',
    restaurantContact: 'ติดต่อร้านทาง LINE',
  };
  const saved = await organizerWrite(request, events.draft, '/restaurant', owner, { ...restaurant, expectedRevision: 0 });
  assert.equal(saved.status, 200);
  assert.equal(saved.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual((await saved.json()).data, { ...restaurant, revision: 1 });
  const reopened = await read(events.draft, owner);
  assert.equal(reopened.status, 200);
  const { data } = await reopened.json();
  for (const field of Object.keys(restaurant)) assert.equal(data[field], restaurant[field]);
  assert.equal(data.revision, 1);
});

test('O02 menu AC-007 and AC-008 round-trip unknown, free and exact prices in display order', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const owner = await login('owner');
  const draft = events.draft;
  const post = (body) => organizerWrite(request, draft, '/menu', owner, body, 'POST');
  const values = [
    { name: 'ของหวาน', price: '', displayOrder: 2 },
    { name: 'น้ำดื่ม', price: '0', displayOrder: 0 },
    { name: 'ข้าวผัด', price: '80.09', displayOrder: 1 },
    { name: 'ราคาสูงสุด', price: '9999999999.99', displayOrder: 3 },
  ];
  for (const [expectedRevision, input] of values.entries()) {
    const response = await post({ ...input, expectedRevision });
    assert.equal(response.status, 201);
    const { data } = await response.json();
    assert.equal(data.revision, expectedRevision + 1);
    assert.ok(data.item.id);
  }

  const response = await read(draft, owner, '/menu');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const { data } = await response.json();
  assert.equal(data.revision, 4);
  assert.deepEqual(data.items.map(({ name, price }) => [name, price]), [
    ['น้ำดื่ม', '0.00'], ['ข้าวผัด', '80.09'], ['ของหวาน', null], ['ราคาสูงสุด', '9999999999.99'],
  ]);
  const stored = await db.prepare('SELECT price_satang FROM menu_items WHERE event_id = ? ORDER BY display_order')
    .bind(draft.id).all();
  assert.deepEqual(stored.results.map((item) => item.price_satang), [0, 8009, null, 999999999999]);

  for (const price of ['-0', '+1', '.50', '1.', '0.001', '1e2', '10000000000', '9999999999.999', '1\n', 0]) {
    const invalid = await post({ name: 'Invalid price', price, expectedRevision: 4 });
    assert.equal(invalid.status, 422, JSON.stringify(price));
    assert.ok((await invalid.json()).error.fields.price);
  }
  for (const [body, field] of [
    [{}, 'name'],
    [{ name: ' ', price: null }, 'name'],
    [{ name: 'ชื่อเมนู', description: 5 }, 'description'],
    [{ name: 'ชื่อเมนู', displayOrder: -1 }, 'displayOrder'],
    [{ name: 'ชื่อเมนู', isActive: 1 }, 'isActive'],
  ]) {
    const invalid = await post({ ...body, expectedRevision: 4 });
    assert.equal(invalid.status, 422);
    assert.ok((await invalid.json()).error.fields[field]);
  }
  assert.equal((await post({ name: 'Foreign fields', eventId: events.other.id, expectedRevision: 4 })).status, 400);
  assert.deepEqual((await (await read(draft, owner, '/menu')).json()).data, data);
});

test('O02 restaurant restricts writes to the four fields, authorized owners and editable revisions', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const [owner, guest, outsider] = await Promise.all(['owner', 'guest', 'outsider'].map(login));
  const event = events.public;
  const patch = (actor, body) => organizerWrite(request, event, '/restaurant', actor, body);
  assert.equal((await request('/api/events/share/' + event.token + '/access', { method: 'POST', headers: guest })).status, 200);
  const snapshot = () => db.prepare('SELECT * FROM events WHERE id = ?').bind(event.id).first();
  const original = await snapshot();
  const input = { restaurantName: 'ร้านตัวอย่าง', expectedRevision: 0 };
  await assertPrivateNotFound(await patch(outsider, input));
  for (const [actor, status, code] of [
    [guest, 403, 'FORBIDDEN'],
    [{ Origin: origin }, 401, 'UNAUTHENTICATED'],
    [{ ...owner, Origin: 'https://example.invalid' }, 403, 'INVALID_ORIGIN'],
    [{ ...owner, 'X-CSRF-Token': 'wrong' }, 403, 'INVALID_CSRF'],
  ]) {
    const result = await patch(actor, input);
    assert.equal(result.status, status);
    assert.equal((await result.json()).error.code, code);
  }

  const invalid = await patch(owner, { ...input, restaurantMapUrl: 'javascript:alert(1)' });
  assert.equal(invalid.status, 422);
  assert.ok((await invalid.json()).error.fields.restaurantMapUrl);
  for (const changes of [{ title: 'Protected' }, { organizerId: users.guest }, { status: 'DRAFT' }, { responseDeadline: null }]) {
    assert.equal((await patch(owner, { ...input, ...changes })).status, 400);
  }
  assert.deepEqual(await snapshot(), original);

  await db.prepare('UPDATE events SET response_deadline = ? WHERE id = ?').bind(Date.now() + 60_000, event.id).run();
  assert.equal((await patch(owner, input)).status, 200);
  const saved = await snapshot();
  assert.equal(saved.restaurant_name, input.restaurantName);
  assert.equal(saved.revision, 1);
  const ownerView = (await (await read(event, owner)).json()).data;
  assert.equal(ownerView.restaurantName, input.restaurantName);
  assert.deepEqual(ownerView.allowedActions, ['manageRestaurantMenu', 'duplicate']);
  const participant = (await (await read(event, guest)).json()).data;
  assert.deepEqual(participant.allowedActions, []);
  assert.ok(!Object.hasOwn(participant, 'restaurantName'));

  const stale = await patch(owner, { ...input, restaurantName: 'ข้อมูลเก่า' });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).error.code, 'STALE_REVISION');
  assert.deepEqual(await snapshot(), saved);

  for (const [status, deadline] of [['PUBLISHED', Date.now()], ['CLOSED', null], ['COMPLETED', null], ['CANCELLED', null]]) {
    await db.prepare('UPDATE events SET status = ?, response_deadline = ? WHERE id = ?').bind(status, deadline, event.id).run();
    const before = await snapshot();
    const rejected = await patch(owner, { restaurantContact: null, expectedRevision: 1 });
    assert.equal(rejected.status, 409);
    assert.equal((await rejected.json()).error.code, 'INVALID_TRANSITION');
    assert.deepEqual(await snapshot(), before);
  }
});

test('O02 menu AC-040 preserving orders, payment obligations and active participant choices', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const [owner, guest, outsider] = await Promise.all(['owner', 'guest', 'outsider'].map(login));
  const event = events.public;
  const post = (target, actor, body) => organizerWrite(request, target, '/menu', actor, body, 'POST');
  const patch = (target, item, actor, body) => organizerWrite(request, target, '/menu/' + item.id, actor, body);
  const orderedCreate = await post(event, owner, { name: 'ข้าวผัด', price: '80', expectedRevision: 0 });
  assert.equal(orderedCreate.status, 201);
  const ordered = (await orderedCreate.json()).data.item;
  const availableCreate = await post(event, owner, { name: 'แกงจืด', expectedRevision: 1 });
  assert.equal(availableCreate.status, 201);
  const available = (await availableCreate.json()).data.item;
  assert.deepEqual([ordered.displayOrder, available.displayOrder], [0, 1]);
  const foreignCreate = await post(events.other, owner, { name: 'Foreign item', expectedRevision: 0 });
  assert.equal(foreignCreate.status, 201);
  const foreign = (await foreignCreate.json()).data.item;

  const now = Date.now();
  const paidResponse = 'o02-paid-response';
  const unpaidResponse = 'o02-unpaid-response';
  const historicalResponse = 'o02-historical-response';
  const insertResponse = db.prepare(`INSERT INTO event_responses (id, event_id, user_id, rsvp_status, guest_count,
    is_paid, payment_revision, payment_updated_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertOrder = db.prepare(`INSERT INTO food_orders (id, response_id, menu_item_id, quantity, notes, created_at, updated_at)
    VALUES (?, ?, ?, 2, ?, ?, ?)`);
  await db.batch([
    insertResponse.bind(paidResponse, event.id, users.guest, 'GOING', 1, 1, 4, now, now, now),
    insertResponse.bind(unpaidResponse, event.id, users.owner, 'GOING', 1, 0, 2, null, now, now),
    insertResponse.bind(historicalResponse, event.id, users.outsider, 'MAYBE', 0, 0, 1, null, now, now),
    insertOrder.bind('paid-order', paidResponse, ordered.id, 'สั่งไว้แล้ว', now, now),
    insertOrder.bind('unpaid-order', unpaidResponse, ordered.id, null, now, now),
    insertOrder.bind('historical-order', historicalResponse, available.id, null, now, now),
  ]);
  assert.equal((await request('/api/events/share/' + event.token + '/access', { method: 'POST', headers: guest })).status, 200);
  const viewerMenu = async (actor) => {
    const reply = await read(event, actor, '/menu');
    assert.equal(reply.status, 200);
    return (await reply.json()).data;
  };
  const persistedOrders = () => db.batch([
    db.prepare('SELECT * FROM event_responses ORDER BY id'),
    db.prepare('SELECT * FROM food_orders ORDER BY id'),
  ]);
  const snapshot = await persistedOrders();
  const before = await viewerMenu(owner);
  assert.deepEqual(before.items, [ordered, available]);
  await assertPrivateNotFound(await read(event, outsider, '/menu'));
  assert.equal((await read(event, undefined, '/menu')).status, 401);
  assert.equal((await post(event, guest, { name: 'Unauthorised', expectedRevision: 2 })).status, 403);
  assert.equal((await patch(event, ordered, guest, { isActive: false, expectedRevision: 2 })).status, 403);
  await assertPrivateNotFound(await patch(event, foreign, owner, { isActive: false, expectedRevision: 2 }));
  const guardRows = async () => (await db.prepare('SELECT * FROM mutation_guards').all()).results;
  assert.deepEqual(await guardRows(), []);

  for (const price of ['81.00', null, '0']) {
    const blocked = await patch(event, ordered, owner, { price, name: 'Attempted partial write', expectedRevision: 2 });
    assert.equal(blocked.status, 409);
    assert.equal((await blocked.json()).error.code, 'PRICE_AFFECTS_PAYMENT');
    assert.deepEqual(await viewerMenu(owner), before);
  }

  const reorder = await patch(event, ordered, owner, { price: '80.00', displayOrder: 2, expectedRevision: 2 });
  assert.equal(reorder.status, 200);
  assert.equal((await reorder.json()).data.revision, 3);
  const changeUnoffending = await patch(event, available, owner, { price: '9.5', expectedRevision: 3 });
  assert.equal(changeUnoffending.status, 200);
  assert.equal((await changeUnoffending.json()).data.item.price, '9.50');

  const disabled = await patch(event, ordered, owner, { isActive: false, expectedRevision: 4 });
  assert.equal(disabled.status, 200);
  assert.deepEqual((await disabled.json()).data, { revision: 5, item: { ...ordered, displayOrder: 2, isActive: false } });
  const manager = await viewerMenu(owner);
  assert.deepEqual(manager.items.map(({ id, isActive }) => [id, isActive]), [[available.id, true], [ordered.id, false]]);
  assert.deepEqual(await viewerMenu(guest), { items: [manager.items[0]] });
  assert.deepEqual((await persistedOrders()).map((row) => row.results), snapshot.map((row) => row.results));
  assert.deepEqual(await guardRows(), []);
});

test('O02 menu rejects closed and stale writes and rolls back failed and competing D1 batches', { timeout: 8000 }, async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const owner = await login('owner');
  const event = events.public;
  const post = (body, database) => organizerWrite(request, event, '/menu', owner, body, 'POST', database);
  const view = async () => {
    const response = await read(event, owner, '/menu');
    assert.equal(response.status, 200);
    return (await response.json()).data;
  };
  const input = { name: 'หนึ่งรายการ', expectedRevision: 0 };
  for (const [status, deadline] of [['PUBLISHED', Date.now()], ['CLOSED', null], ['CANCELLED', null], ['COMPLETED', null]]) {
    await db.prepare('UPDATE events SET status = ?, response_deadline = ? WHERE id = ?').bind(status, deadline, event.id).run();
    const before = await view();
    assert.equal(before.canEdit, false);
    const rejected = await post(input);
    assert.equal(rejected.status, 409);
    assert.equal((await rejected.json()).error.code, 'INVALID_TRANSITION');
    assert.deepEqual(await view(), before);
  }
  await db.prepare("UPDATE events SET status = 'PUBLISHED' WHERE id = ?").bind(event.id).run();
  const before = await view();
  await db.prepare(`CREATE TRIGGER o02_fixture_abort_revision BEFORE UPDATE OF revision ON events
    BEGIN SELECT RAISE(ABORT, 'private-menu-fixture-error'); END`).run();
  const failed = await post(input);
  assert.equal(failed.status, 500);
  const failureBody = await failed.text();
  assert.equal(JSON.parse(failureBody).error.code, 'INTERNAL_ERROR');
  assert.ok(!failureBody.includes('private-menu-fixture-error'));
  assert.deepEqual(await view(), before);
  await db.prepare('DROP TRIGGER o02_fixture_abort_revision').run();

  await db.prepare('CREATE TRIGGER o02_fixture_ignore_menu BEFORE INSERT ON menu_items BEGIN SELECT RAISE(IGNORE); END').run();
  assert.equal((await post(input)).status, 500);
  assert.deepEqual(await view(), before);
  await db.prepare('DROP TRIGGER o02_fixture_ignore_menu').run();
  assert.deepEqual((await db.prepare('SELECT * FROM mutation_guards').all()).results, []);

  const gate = Promise.withResolvers();
  let arrivals = 0;
  const racingDb = {
    prepare: db.prepare.bind(db),
    async batch(statements) {
      if (++arrivals === 2) gate.resolve();
      await gate.promise;
      return db.batch(statements);
    },
  };
  const replies = await Promise.all([post(input, racingDb), post({ ...input, name: 'สองรายการ' }, racingDb)]);
  assert.equal(arrivals, 2);
  assert.deepEqual(replies.map(({ status }) => status).sort(), [201, 409]);
  const winner = (await replies.find(({ status }) => status === 201).json()).data;
  assert.equal((await replies.find(({ status }) => status === 409).json()).error.code, 'STALE_REVISION');
  assert.deepEqual(await view(), { ...before, items: [winner.item], revision: 1 });
  assert.deepEqual((await db.prepare('SELECT * FROM mutation_guards').all()).results, []);
});

test('O02 menu keeps the valid menu invitation token under the share route', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  await db.prepare("UPDATE events SET share_token = 'menu' WHERE id = ?").bind(events.public.id).run();
  const guest = await login('guest');
  const preview = await request('/api/events/share/menu', { headers: guest });
  assert.equal(preview.status, 200);
  assert.deepEqual((await preview.json()).data, {
    eventId: events.public.id, canonicalPath: '/events/' + events.public.id,
  });
  await assertPrivateNotFound(await read(events.public, guest, '/menu'));
});

test('O02 menu replays a normalized keyed create with the current item and revision', async (t) => {
  const { login, read, request } = await accessFixture(t);
  const owner = await login('owner');
  const event = events.draft;
  const key = 'o02-retry-key';
  const post = (target, body, retryKey = key) =>
    organizerWrite(request, target, '/menu', { ...owner, 'Idempotency-Key': retryKey }, body, 'POST');
  const create = { name: ' น้ำดื่ม ', price: '0', expectedRevision: 0 };
  assert.equal((await post(event, create, 'bad key')).status, 400);
  const saved = await post(event, create);
  assert.equal(saved.status, 201);
  const { item } = (await saved.json()).data;
  assert.match(item.id, /^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  const second = await post(events.other, create);
  assert.equal(second.status, 201);
  assert.notEqual((await second.json()).data.item.id, item.id);

  const edited = await organizerWrite(request, event, '/menu/' + item.id, owner,
    { name: 'น้ำดื่มเย็น', price: '1.25', expectedRevision: 1 });
  assert.equal(edited.status, 200);
  const latest = (await edited.json()).data;
  const sameInput = await post(event, { name: 'น้ำดื่ม', price: '0.00', isActive: true, description: null, expectedRevision: 0 });
  assert.equal(sameInput.status, 200);
  assert.deepEqual((await sameInput.json()).data, latest);
  for (const mismatch of [{ name: 'ชื่ออื่น' }, { price: null }, { displayOrder: 0 }]) {
    const conflict = await post(event, { ...create, ...mismatch, expectedRevision: 2 });
    assert.equal(conflict.status, 409);
    assert.equal((await conflict.json()).error.code, 'IDEMPOTENCY_CONFLICT');
  }
  const { data } = await (await read(event, owner, '/menu')).json();
  assert.deepEqual(data.items, [latest.item]);
  assert.equal(data.revision, 2);
});

test('O02 menu requires explicit order when the append position exceeds the safe integer range', async (t) => {
  const { login, read, request } = await accessFixture(t);
  const owner = await login('owner');
  const event = events.draft;
  const post = (body) => organizerWrite(request, event, '/menu', owner, body, 'POST');
  const first = await post({ name: 'ลำดับสุดท้าย', displayOrder: Number.MAX_SAFE_INTEGER - 1, expectedRevision: 0 });
  assert.equal(first.status, 201);
  const last = await post({ name: 'ก่อนเต็ม', expectedRevision: 1 });
  assert.equal(last.status, 201);
  assert.equal((await last.json()).data.item.displayOrder, Number.MAX_SAFE_INTEGER);
  const rejected = await post({ name: 'เพิ่มไม่ได้', expectedRevision: 2 });
  assert.equal(rejected.status, 422);
  assert.ok((await rejected.json()).error.fields.displayOrder);
  const { data } = await (await read(event, owner, '/menu')).json();
  assert.equal(data.revision, 2);
  assert.equal(data.items.length, 2);
  const explicit = await post({ name: 'แสดงก่อน', displayOrder: 0, expectedRevision: 2 });
  assert.equal(explicit.status, 201);
  assert.equal((await explicit.json()).data.item.displayOrder, 0);
});

test('O02 menu write gate rejects a deadline reached after the read', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const owner = await login('owner');
  const event = events.public;
  await db.prepare('UPDATE events SET response_deadline = ? WHERE id = ?').bind(Date.now() + 60_000, event.id).run();
  let reachedBatch = false;
  const deadlineDb = {
    prepare: db.prepare.bind(db),
    async batch(statements) {
      reachedBatch = true;
      await db.prepare('UPDATE events SET response_deadline = ? WHERE id = ?').bind(Date.now(), event.id).run();
      return db.batch(statements);
    },
  };
  const response = await organizerWrite(request, event, '/menu', owner,
    { name: 'รายการหลังปิดรับ', expectedRevision: 0 }, 'POST', deadlineDb);
  assert.equal(reachedBatch, true);
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error.code, 'INVALID_TRANSITION');
  const { data } = await (await read(event, owner, '/menu')).json();
  assert.deepEqual(data.items, []);
  assert.equal(data.revision, 0);
  assert.equal(data.canEdit, false);
  assert.deepEqual((await db.prepare('SELECT * FROM mutation_guards').all()).results, []);
});

test('O02 restaurant write gate rejects a deadline reached after the read', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const owner = await login('owner');
  const event = events.public;
  await db.prepare('UPDATE events SET response_deadline = ? WHERE id = ?').bind(Date.now() + 60_000, event.id).run();
  let reachedWrite = false;
  const deadlineDb = {
    prepare(query) {
      const statement = db.prepare(query);
      if (!query.startsWith('update "events" set "restaurant_name"')) return statement;
      return {
        bind(...values) {
          return {
            async raw() {
              reachedWrite = true;
              await db.prepare('UPDATE events SET response_deadline = ? WHERE id = ?').bind(Date.now(), event.id).run();
              return statement.bind(...values).raw();
            },
          };
        },
      };
    },
  };
  const response = await organizerWrite(request, event, '/restaurant', owner,
    { restaurantName: 'ชื่อร้านหลังปิดรับ', expectedRevision: 0 }, 'PATCH', deadlineDb);
  assert.equal(reachedWrite, true);
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error.code, 'INVALID_TRANSITION');
  const { data } = await (await read(event, owner)).json();
  assert.equal(data.restaurantName, null);
  assert.equal(data.revision, 0);
  assert.equal(data.effectiveStatus, 'CLOSED');
});

test('O02 menu key guard handles competing same-key creates', { timeout: 8000 }, async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const owner = await login('owner');
  const event = events.draft;
  const gate = Promise.withResolvers();
  let arrivals = 0;
  const racingDb = {
    prepare: db.prepare.bind(db),
    async batch(statements) {
      if (++arrivals === 2) gate.resolve();
      await gate.promise;
      return db.batch(statements);
    },
  };
  const post = (name, price) => organizerWrite(request, event, '/menu', { ...owner, 'Idempotency-Key': 'same-key' },
    { name, price, expectedRevision: 0 }, 'POST', racingDb);
  const replies = await Promise.all([post(' น้ำดื่ม ', '0'), post('น้ำดื่ม', '0.00')]);
  assert.equal(arrivals, 2);
  assert.deepEqual(replies.map(({ status }) => status).sort(), [200, 201]);
  const [first, second] = await Promise.all(replies.map((reply) => reply.json()));
  assert.deepEqual(first, second);
  const { data } = await (await read(event, owner, '/menu')).json();
  assert.deepEqual(data.items, [first.data.item]);
  assert.equal(data.revision, 1);
});

test('O03 preview AC-004 guards draft ownership and reports missing fields from a read-only snapshot', async (t) => {
  const { db, login, read } = await accessFixture(t);
  const event = events.draft;
  const owner = await login('owner');
  const guest = await login('guest');
  await db.prepare("UPDATE events SET title = ?, event_datetime = ?, restaurant_name = ? WHERE id = ?")
    .bind(' \t\u00a0 ', 8_640_000_000_000_001, ' \n ', event.id).run();
  await db.prepare('INSERT INTO event_access (event_id, user_id, granted_at) VALUES (?, ?, ?)').bind(event.id, users.guest, 1).run();
  const snapshot = () => db.prepare('SELECT * FROM events WHERE id = ?').bind(event.id).first();
  const before = await snapshot();

  const preview = await read(event, owner, '/preview');
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get('cache-control'), 'private, no-store');
  const raw = await preview.text();
  assert.ok(!raw.includes(event.token));
  const { data } = JSON.parse(raw);
  assert.equal(data.revision, before.revision);
  assert.equal(data.eventDateTime, null);
  assert.deepEqual(data.activeMenu, []);
  assert.deepEqual(Object.keys(data.fields).sort(), ['activeMenu', 'eventDateTime', 'restaurantName', 'title']);
  assert.equal((await read(event, undefined, '/preview')).status, 401);
  for (const [target, headers] of [[event, guest], [events.public, owner], [events.missing, owner]]) {
    await assertPrivateNotFound(await read(target, headers, '/preview'));
  }
  assert.deepEqual(await snapshot(), before);
});

const publicationDate = '2027-01-09T11:30:00.000Z';

function readEventRow(db, event) {
  return db.prepare('SELECT * FROM events WHERE id = ?').bind(event.id).first();
}

function interceptPublication(db, beforeWrite) {
  return {
    prepare(query) {
      const statement = db.prepare(query);
      if (!query.startsWith('update "events" set ') || !query.includes('"published_at" =')) return statement;
      return {
        bind(...values) {
          return {
            async raw(...options) {
              await beforeWrite();
              return statement.bind(...values).raw(...options);
            },
          };
        },
      };
    },
  };
}

test('O03 publish AC-004 checks mutation authorization and leaves invalid or stale drafts unchanged', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const event = events.draft;
  const owner = await login('owner');
  const guest = await login('guest');
  const publish = (headers, body, database) => organizerWrite(request, event, '/publish', headers, body, 'POST', database);
  await db.prepare('UPDATE events SET title = ? WHERE id = ?').bind(' \t\u00a0 ', event.id).run();
  await db.prepare('INSERT INTO menu_items (id, event_id, name, display_order, created_at, updated_at) VALUES (?, ?, ?, 0, 1, 1)')
    .bind(crypto.randomUUID(), events.other.id, 'รายการของนัดอื่น').run();
  const before = await readEventRow(db, event);
  const input = { expectedRevision: before.revision };

  for (const [headers, body, status] of [
    [{ Origin: origin }, input, 401], [guest, input, 404], [{ ...owner, Origin: origin + '.invalid' }, input, 403],
    [{ ...owner, 'X-CSRF-Token': '0'.repeat(64) }, input, 403],
    [owner, { ...input, status: 'PUBLISHED' }, 400], [owner, { expectedRevision: '0' }, 400],
  ]) {
    const denied = await publish(headers, body);
    assert.equal(denied.status, status);
    assert.ok(!(await denied.text()).includes(event.token));
    assert.deepEqual(await readEventRow(db, event), before);
  }
  const rejected = await publish(owner, input);
  assert.equal(rejected.status, 422);
  const raw = await rejected.text();
  assert.ok(!raw.includes(event.token));
  assert.equal(JSON.parse(raw).error.code, 'PUBLISH_VALIDATION_FAILED');
  assert.deepEqual(Object.keys(JSON.parse(raw).error.fields).sort(), ['activeMenu', 'eventDateTime', 'restaurantName', 'title']);
  assert.deepEqual(await readEventRow(db, event), before);

  const changes = { title: 'นัดทบทวน', eventDateTime: publicationDate, expectedRevision: 0 };
  assert.equal((await organizerWrite(request, event, '', owner, changes)).status, 200);
  assert.equal((await organizerWrite(request, event, '/restaurant', owner,
    { restaurantName: 'ร้านนัดทบทวน', expectedRevision: 1 })).status, 200);
  const added = await organizerWrite(request, event, '/menu', owner, { name: 'ข้าวผัด', expectedRevision: 2 }, 'POST');
  assert.equal(added.status, 201);
  const { data: { item } } = await added.json();
  const preview = (await (await read(event, owner, '/preview')).json()).data;
  assert.deepEqual(preview.fields, {});
  assert.deepEqual(preview.activeMenu.map(({ name }) => name), ['ข้าวผัด']);

  let afterMenuEdit;
  const beforeMenuWrite = interceptPublication(db, async () => {
    assert.equal((await organizerWrite(request, event, '/menu/' + item.id, owner,
      { isActive: false, expectedRevision: preview.revision })).status, 200);
    afterMenuEdit = await readEventRow(db, event);
  });
  const stale = await publish(owner, { expectedRevision: preview.revision }, beforeMenuWrite);
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).error.code, 'STALE_REVISION');
  const current = await readEventRow(db, event);
  assert.deepEqual(current, afterMenuEdit);
  assert.equal(current.status, 'DRAFT');
  assert.equal(current.share_token, event.token);
  assert.equal(current.published_at, null);
  assert.equal(current.revision, preview.revision + 1);

  // Assert field and ownership predicates against changes at the actual write boundary.
  await db.prepare('UPDATE menu_items SET is_active = 1 WHERE id = ?').bind(item.id).run();
  const inactiveAtWrite = interceptPublication(db,
    () => db.prepare('UPDATE menu_items SET is_active = 0 WHERE id = ?').bind(item.id).run());
  const invalid = await publish(owner, { expectedRevision: current.revision }, inactiveAtWrite);
  assert.equal(invalid.status, 422);
  assert.deepEqual(Object.keys((await invalid.json()).error.fields), ['activeMenu']);
  assert.deepEqual(await readEventRow(db, event), current);

  await db.prepare('UPDATE menu_items SET is_active = 1 WHERE id = ?').bind(item.id).run();
  const configAtWrite = interceptPublication(db, async () => {
    assert.equal((await organizerWrite(request, event, '', owner,
      { enableFoodOrdering: false, expectedRevision: current.revision })).status, 200);
  });
  const configConflict = await publish(owner, { expectedRevision: current.revision }, configAtWrite);
  assert.equal(configConflict.status, 409);
  assert.equal((await configConflict.json()).error.code, 'STALE_REVISION');
  const currentConfig = await readEventRow(db, event);
  const newOwnerAtWrite = interceptPublication(db,
    () => db.prepare('UPDATE events SET organizer_id = ? WHERE id = ?').bind(users.guest, event.id).run());
  await assertPrivateNotFound(await publish(owner, { expectedRevision: currentConfig.revision }, newOwnerAtWrite));
  assert.deepEqual(await readEventRow(db, event), { ...currentConfig, organizer_id: users.guest });
});

test('O03 publish AC-005 issues a fresh unique invitation and serializes concurrent presses', { timeout: 8000 }, async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const owner = await login('owner');
  const event = events.draft;
  const publish = (revision, database) =>
    organizerWrite(request, event, '/publish', owner, { expectedRevision: revision }, 'POST', database);
  const saved = await organizerWrite(request, event, '', owner, {
    locationName: 'โต๊ะริมหน้าต่าง', eventDateTime: publicationDate, enableFoodOrdering: false, expectedRevision: 0,
  });
  assert.equal(saved.status, 200);
  const gate = Promise.withResolvers();
  let arrivals = 0;
  const racingDb = interceptPublication(db, async () => {
    if (++arrivals === 2) gate.resolve();
    await gate.promise;
  });
  const replies = await Promise.all([publish(1, racingDb), publish(1, racingDb)]);
  assert.equal(arrivals, 2);
  assert.deepEqual(replies.map(({ status }) => status).sort(), [200, 409]);
  const winner = replies.find(({ status }) => status === 200);
  const { data } = await winner.json();
  assert.equal(winner.headers.get('cache-control'), 'private, no-store');
  assert.equal(data.event.status, 'PUBLISHED');
  assert.equal(data.event.revision, 2);
  assert.match(data.invitationPath, /^\/e\/[A-Za-z0-9_-]{22,256}$/);
  assert.ok(!data.invitationPath.includes(event.token));
  const token = data.invitationPath.slice(3);
  assert.ok(!JSON.stringify(data.event).includes(token));
  const row = await readEventRow(db, event);
  assert.equal(row.share_token, token);
  assert.equal(row.revision, 2);
  assert.ok(row.published_at >= row.created_at);
  assert.equal(row.updated_at, row.published_at);
  const loser = await replies.find(({ status }) => status === 409).text();
  assert.ok(!loser.includes(token));
  assert.deepEqual(await readEventRow(db, event), row);
  const recovered = await read(event, owner, '/share');
  assert.equal(recovered.status, 200);
  assert.equal((await recovered.json()).data.invitationPath, data.invitationPath);
  for (const response of [await read(event, owner), await request('/api/events', { headers: owner })]) {
    assert.equal(response.status, 200);
    assert.ok(!(await response.text()).includes(token));
  }
  await assertPrivateNotFound(await request('/api/events/share/' + event.token, { headers: owner }));
});

test('O03 publish AC-005 retries a uniqueness collision without changing another event', async (t) => {
  const { db, login, request } = await accessFixture(t);
  const event = events.draft;
  const owner = await login('owner');
  await db.prepare('UPDATE events SET event_datetime = ?, enable_food_ordering = 0 WHERE id = ?')
    .bind(Date.parse(publicationDate), event.id).run();
  const collision = Buffer.alloc(24, 17).toString('base64url');
  await db.prepare('UPDATE events SET share_token = ? WHERE id = ?').bind(collision, events.public.id).run();
  const legacyToken = Buffer.alloc(24, 18).toString('base64url');
  await db.prepare('UPDATE events SET share_token = ? WHERE id = ?').bind(legacyToken, event.id).run();
  const occupied = await readEventRow(db, events.public);
  const before = await readEventRow(db, event);
  const publish = () => organizerWrite(request, event, '/publish', owner, { expectedRevision: 0 }, 'POST');
  const random = t.mock.method(crypto, 'getRandomValues', (bytes) => bytes.fill(17));
  const exhausted = await publish();
  assert.equal(exhausted.status, 500);
  assert.ok(!((await exhausted.text()).includes(collision)));
  assert.deepEqual(await readEventRow(db, event), before);
  assert.deepEqual(await readEventRow(db, events.public), occupied);
  random.mock.restore();
  let attempts = 0;
  t.mock.method(crypto, 'getRandomValues', (bytes) => bytes.fill(16 + ++attempts));
  const published = await publish();
  assert.equal(published.status, 200);
  assert.equal(attempts, 3);
  assert.equal((await published.json()).data.invitationPath, '/e/' + Buffer.alloc(24, 19).toString('base64url'));
  assert.deepEqual(await readEventRow(db, events.public), occupied);
});

test('O03 share AC-006 requires established access and preserves A03 terminal invitation rules', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const owner = await login('owner');
  const guest = await login('guest');
  const outsider = await login('outsider');
  const event = events.public;
  const invite = '/api/events/share/' + event.token;
  await db.prepare('UPDATE events SET event_datetime = ?, location_name = ?, payment_instructions = ? WHERE id = ?')
    .bind(Date.parse(publicationDate), 'จุดนัดพบ', 'private-payment-fixture', event.id).run();
  const share = (headers, target = event) => read(target, headers, '/share');
  const before = await readEventRow(db, event);
  const expected = { invitationPath: '/e/' + event.token, title: event.title, eventDateTime: publicationDate, locationName: 'จุดนัดพบ' };

  assert.equal((await share()).status, 401);
  await assertPrivateNotFound(await share(owner, events.draft));
  await assertPrivateNotFound(await share(owner, events.missing));
  await assertPrivateNotFound(await share(guest));
  const ownerShare = await share(owner);
  assert.equal(ownerShare.status, 200);
  assert.equal(ownerShare.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual((await ownerShare.json()).data, expected);
  assert.equal((await request(invite, { headers: guest })).status, 200);
  await assertPrivateNotFound(await share(guest));
  const grant = await request(invite + '/access', { headers: guest, method: 'POST' });
  assert.equal(grant.status, 200);
  assert.deepEqual((await grant.json()).data, { eventId: event.id, canonicalPath: '/events/' + event.id });
  assert.deepEqual((await (await share(guest)).json()).data, expected);
  const canonical = await read(event, guest);
  assert.equal(canonical.status, 200);
  assert.ok(!(await canonical.text()).includes(event.token));
  await assertPrivateNotFound(await share(outsider));
  assert.deepEqual(await readEventRow(db, event), before);

  for (const status of ['CANCELLED', 'COMPLETED']) {
    await db.prepare('UPDATE events SET status = ? WHERE id = ?').bind(status, event.id).run();
    assert.deepEqual((await (await share(guest)).json()).data, expected);
    await assertPrivateNotFound(await share(outsider));
    assert.equal((await request(invite, { headers: outsider })).status, status === 'CANCELLED' ? 200 : 404);
  }
  await db.prepare("UPDATE events SET status = 'CANCELLED', published_at = NULL WHERE id = ?").bind(event.id).run();
  await assertPrivateNotFound(await share(owner));
  await assertPrivateNotFound(await share(guest));
});

test('O03 publish AC-005 requires a session still current when the publication write runs', async (t) => {
  const { db, login, request } = await accessFixture(t);
  const event = events.draft;
  const owner = await login('owner');
  await db.prepare('UPDATE events SET event_datetime = ?, enable_food_ordering = 0 WHERE id = ?')
    .bind(Date.parse(publicationDate), event.id).run();
  const before = await readEventRow(db, event);
  const revokedAtWrite = interceptPublication(db, async () => {
    const logout = await request('/api/auth/logout', { method: 'POST', headers: owner });
    assert.equal(logout.status, 204);
  });
  const result = await organizerWrite(request, event, '/publish', owner, { expectedRevision: 0 }, 'POST', revokedAtWrite);
  assert.equal(result.status, 401);
  assert.equal((await result.json()).error.code, 'UNAUTHENTICATED');
  assert.deepEqual(await readEventRow(db, event), before);
});


test('O03 preview and share expose the saved venue only, with restaurant fallback limited to food ordering', async (t) => {
  const { db, login, read } = await accessFixture(t);
  const owner = await login('owner');
  const location = 'https://example.invalid/event-map';
  const restaurant = 'https://example.invalid/restaurant-map';
  for (const [event, route] of [[events.draft, '/preview'], [events.public, '/share']]) {
    const readVenue = async () => {
      const response = await read(event, owner, route);
      assert.equal(response.status, 200);
      const { data } = await response.json();
      assert.ok(!Object.hasOwn(data, 'locationUrl'));
      assert.ok(!Object.hasOwn(data, 'restaurantMapUrl'));
      return data.locationName;
    };
    await db.prepare('UPDATE events SET location_url = ?, restaurant_map_url = ?, enable_food_ordering = 0 WHERE id = ?')
      .bind(location, restaurant, event.id).run();
    assert.equal(await readVenue(), location);
    await db.prepare('UPDATE events SET location_url = NULL WHERE id = ?').bind(event.id).run();
    assert.equal(await readVenue(), null);
    await db.prepare('UPDATE events SET enable_food_ordering = 1 WHERE id = ?').bind(event.id).run();
    assert.equal(await readVenue(), restaurant);
  }
});

function duplicateRequest(request, event, headers, body, key, database) {
  return organizerWrite(request, event, '/duplicate',
    key === undefined ? headers : { ...headers, 'Idempotency-Key': key }, body, 'POST', database);
}

async function duplicateRows(db, source) {
  return (await db.prepare('SELECT * FROM events WHERE source_event_id = ? ORDER BY id').bind(source.id).all()).results;
}

async function seedDuplicateSource(db) {
  const source = events.public;
  await db.prepare("UPDATE events SET description = 'รายละเอียดเดิม', location_name = 'จุดนัดพบ', location_url = 'https://example.invalid/venue', restaurant_name = 'ร้านบ้านสวน', restaurant_address = 'กรุงเทพฯ', restaurant_map_url = 'https://example.invalid/restaurant', restaurant_contact = 'ติดต่อร้าน', event_datetime = 1924999200000, response_deadline = 1924912800000, max_participants = 14, allow_additional_guests = 0, max_guests_per_response = 3, enable_food_ordering = 1, enable_payment_tracking = 0, payment_instructions = 'วิธีชำระเงินเดิม', revision = 4, create_request_hash = 'source-creation-hash' WHERE id = ?")
    .bind(source.id).run();
  for (const item of [
    ['o04-paid-menu', 'รายการหลัก', 'เมนูตามฤดูกาล', 8025, 1, 25],
    ['o04-free-menu', 'น้ำดื่ม', null, 0, 0, 5],
    ['o04-unknown-menu', 'ของหวาน', null, null, 1, 13],
  ]) {
    await db.prepare('INSERT INTO menu_items (event_id, id, name, description, price_satang, is_active, display_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)')
      .bind(source.id, ...item).run();
  }
  return source;
}

test('O04 AC-034 copies every owned lifecycle state with exact menu values, fresh IDs and clean history', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const [owner, guest] = await Promise.all(['owner', 'guest'].map(login));
  const source = await seedDuplicateSource(db);
  await db.batch([
    db.prepare("INSERT INTO menu_items (id, event_id, name, price_satang, display_order, created_at, updated_at) VALUES ('o04-a-tied-menu', ?, 'ผลไม้', 2300, 13, 1, 1), ('o04-z-tied-menu', ?, 'เค้ก', 1800, 13, 1, 1)")
      .bind(source.id, source.id),
    db.prepare('INSERT INTO event_access (event_id, user_id, granted_at) VALUES (?, ?, 1)').bind(source.id, users.guest),
    db.prepare("INSERT INTO event_responses (id, event_id, user_id, rsvp_status, guest_count, is_paid, payment_updated_at, payment_reset_at, payment_revision, created_at, updated_at) VALUES ('o04-response', ?, ?, 'GOING', 2, 1, 3, 2, 4, 1, 3)")
      .bind(source.id, users.guest),
    db.prepare("INSERT INTO food_orders (id, response_id, menu_item_id, quantity, notes, created_at, updated_at) VALUES ('o04-order', 'o04-response', 'o04-paid-menu', 2, 'ประวัติการสั่งเดิม', 1, 1)"),
  ]);
  const history = async () => (await db.batch(['event_access', 'event_responses', 'food_orders']
    .map((table) => db.prepare('SELECT * FROM ' + table)))).map(({ results }) => results);
  const beforeHistory = await history();
  const expectedMenu = [
    { name: 'น้ำดื่ม', description: null, price: '0.00', isActive: false, displayOrder: 5 },
    { name: 'ผลไม้', description: null, price: '23.00', isActive: true, displayOrder: 13 },
    { name: 'ของหวาน', description: null, price: null, isActive: true, displayOrder: 13 },
    { name: 'เค้ก', description: null, price: '18.00', isActive: true, displayOrder: 13 },
    { name: 'รายการหลัก', description: 'เมนูตามฤดูกาล', price: '80.25', isActive: true, displayOrder: 25 },
  ];
  const menu = async (event) => {
    const response = await read(event, owner, '/menu');
    assert.equal(response.status, 200);
    return (await response.json()).data;
  };
  const beforeMenu = await menu(source);
  const itemIds = new Set(beforeMenu.items.map(({ id }) => id));
  const destinationIds = new Set();
  for (const [status, deadline] of [
    ['DRAFT', 1924912800000], ['PUBLISHED', 1924912800000], ['PUBLISHED', 1], ['CLOSED', null], ['COMPLETED', null], ['CANCELLED', null],
  ]) {
    await db.prepare('UPDATE events SET status = ?, response_deadline = ?, completed_at = ?, cancelled_at = ? WHERE id = ?')
      .bind(status, deadline, status === 'COMPLETED' ? 4 : null, status === 'CANCELLED' ? 5 : null, source.id).run();
    const before = await readEventRow(db, source);
    const response = await duplicateRequest(request, source, owner, { expectedRevision: 4 });
    assert.equal(response.status, 201);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const payload = await response.text();
    for (const secret of [source.id, source.token, 'source-creation-hash', users.guest]) assert.ok(!payload.includes(secret));
    const { data: copy } = JSON.parse(payload);
    assert.match(copy.id, /^[a-f0-9-]{36}$/);
    assert.ok(!destinationIds.has(copy.id));
    destinationIds.add(copy.id);
    assert.deepEqual(copy, {
      id: copy.id, canonicalPath: '/events/' + copy.id, status: 'DRAFT', effectiveStatus: 'DRAFT',
      revision: 0, viewerRole: 'organizer', allowedActions: ['edit', 'manageRestaurantMenu', 'duplicate'],
      title: source.title, description: 'รายละเอียดเดิม', locationName: 'จุดนัดพบ', locationUrl: 'https://example.invalid/venue',
      restaurantName: 'ร้านบ้านสวน', restaurantAddress: 'กรุงเทพฯ', restaurantMapUrl: 'https://example.invalid/restaurant',
      restaurantContact: 'ติดต่อร้าน', eventDateTime: null, responseDeadline: null, maxParticipants: 14,
      allowAdditionalGuests: false, maxGuestsPerResponse: 3, enableFoodOrdering: true, enablePaymentTracking: false,
      paymentInstructions: 'วิธีชำระเงินเดิม',
    });
    assert.deepEqual((await (await read(copy, owner)).json()).data, copy);
    await assertPrivateNotFound(await read(copy, owner, '/share'));
    await assertPrivateNotFound(await read(copy, guest));
    const stored = await readEventRow(db, copy);
    assert.equal(stored.source_event_id, source.id);
    assert.equal(stored.organizer_id, users.owner);
    for (const column of ['event_datetime', 'response_deadline', 'share_token', 'published_at', 'completed_at', 'cancelled_at', 'create_request_hash']) {
      assert.equal(stored[column], null, column);
    }
    assert.equal(stored.created_at, stored.updated_at);
    assert.equal((await menu(copy)).canEdit, true);
    const items = (await menu(copy)).items.map(({ id, ...item }) => {
      assert.match(id, /^[a-f0-9-]{36}$/);
      assert.ok(!itemIds.has(id));
      itemIds.add(id);
      return item;
    });
    assert.deepEqual(items, expectedMenu);
    assert.deepEqual(await readEventRow(db, source), before);
    assert.deepEqual((await menu(source)).items, beforeMenu.items);
  }
  const emptyReply = await duplicateRequest(request, events.draft, owner, { expectedRevision: 0 });
  assert.equal(emptyReply.status, 201);
  const { data: empty } = await emptyReply.json();
  assert.deepEqual((await menu(empty)).items, []);
  assert.deepEqual(await history(), beforeHistory);
  assert.deepEqual((await db.prepare('SELECT * FROM mutation_guards').all()).results, []);
});

test('O04 permission denies missing sessions, invalid origin and CSRF, and participants with share grants', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const [owner, guest, outsider] = await Promise.all(['owner', 'guest', 'outsider'].map(login));
  const source = events.public;
  const post = (headers, body = { expectedRevision: 0 }, key, event = source) =>
    duplicateRequest(request, event, headers, body, key);
  const before = await readEventRow(db, source);
  const grant = await request('/api/events/share/' + source.token + '/access', { method: 'POST', headers: guest });
  assert.equal(grant.status, 200);
  const participant = (await (await read(source, guest)).json()).data;
  assert.deepEqual(participant.allowedActions, []);
  for (const [headers, body, key, status, code] of [
    [{ Origin: origin }, undefined, undefined, 401, 'UNAUTHENTICATED'],
    [{ ...owner, Origin: 'https://other.example' }, undefined, undefined, 403, 'INVALID_ORIGIN'],
    [{ ...owner, Origin: '' }, undefined, undefined, 403, 'INVALID_ORIGIN'],
    [{ ...owner, 'X-CSRF-Token': '' }, undefined, undefined, 403, 'INVALID_CSRF'],
    [{ ...owner, 'X-CSRF-Token': guest['X-CSRF-Token'] }, undefined, undefined, 403, 'INVALID_CSRF'],
    [{ ...guest, 'X-User-Id': users.owner, 'X-Role': 'organizer' }, undefined, undefined, 403, 'FORBIDDEN'],
    [owner, {}, undefined, 400, 'INVALID_REQUEST'],
    [owner, { expectedRevision: '0' }, undefined, 400, 'INVALID_REQUEST'],
    [owner, { expectedRevision: -1 }, undefined, 400, 'INVALID_REQUEST'],
    [owner, { expectedRevision: 0, organizerId: users.owner }, undefined, 400, 'INVALID_REQUEST'],
    [owner, undefined, 'a b', 400, 'INVALID_REQUEST'],
  ]) {
    const response = await post(headers, body, key);
    assert.equal(response.status, status);
    assert.equal((await response.json()).error.code, code);
  }
  await assertPrivateNotFound(await post(outsider));
  await assertPrivateNotFound(await post(owner, undefined, undefined, events.missing));
  assert.equal((await request('/api/auth/logout', { method: 'POST', headers: owner })).status, 204);
  assert.equal((await post(owner)).status, 401);
  assert.deepEqual(await duplicateRows(db, source), []);
  assert.deepEqual(await readEventRow(db, source), before);
  assert.deepEqual((await db.prepare('SELECT * FROM mutation_guards').all()).results, []);
});

function interceptDuplicateBatch(db, beforeBatch) {
  return {
    prepare: db.prepare.bind(db),
    async batch(statements) {
      await beforeBatch();
      return db.batch(statements);
    },
  };
}

test('O04 atomic guards the source snapshot and rolls back failed, ignored, oversized and revoked writes', async (t) => {
  const { db, login, request } = await accessFixture(t);
  const owner = await login('owner');
  const source = await seedDuplicateSource(db);
  const post = (revision = 4, database) => duplicateRequest(request, source, owner, { expectedRevision: revision }, undefined, database);
  const assertNoCopy = async () => {
    assert.deepEqual(await duplicateRows(db, source), []);
    assert.deepEqual((await db.prepare('SELECT * FROM mutation_guards').all()).results, []);
    assert.equal((await db.prepare('SELECT count(*) AS count FROM menu_items').first()).count, 3);
  };
  const stale = await post(3);
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).error.code, 'STALE_REVISION');
  const racingDb = interceptDuplicateBatch(db, async () => {
    assert.equal((await organizerWrite(request, source, '/menu/o04-paid-menu', owner, { displayOrder: 29, expectedRevision: 4 })).status, 200);
  });
  const changed = await post(4, racingDb);
  assert.equal(changed.status, 409);
  assert.equal((await changed.json()).error.code, 'STALE_REVISION');
  await assertNoCopy();
  const before = await readEventRow(db, source);

  for (const [name, action] of [
    ['o04_abort_menu', "RAISE(ABORT, 'private-copy-error')"],
    ['o04_ignore_menu', 'RAISE(IGNORE)'],
  ]) {
    await db.prepare('CREATE TRIGGER ' + name + " BEFORE INSERT ON menu_items WHEN NEW.name = 'ของหวาน' BEGIN SELECT " + action + '; END').run();
    const failure = await post(5);
    assert.equal(failure.status, 500);
    const payload = await failure.text();
    assert.equal(JSON.parse(payload).error.code, 'INTERNAL_ERROR');
    assert.ok(!payload.includes('private-copy-error'));
    await assertNoCopy();
    assert.deepEqual(await readEventRow(db, source), before);
    await db.prepare('DROP TRIGGER ' + name).run();
  }

  await db.prepare('CREATE TRIGGER o04_ignore_event BEFORE INSERT ON events WHEN NEW.source_event_id IS NOT NULL BEGIN SELECT RAISE(IGNORE); END').run();
  assert.equal((await post(5)).status, 500);
  await assertNoCopy();
  await db.prepare('DROP TRIGGER o04_ignore_event').run();

  await db.prepare('CREATE TABLE o04_resource_probe (payload BLOB)').run();
  await db.prepare("CREATE TRIGGER o04_exhaust_menu_budget BEFORE INSERT ON menu_items WHEN NEW.name = 'ของหวาน' BEGIN INSERT INTO o04_resource_probe VALUES (zeroblob(2147483647)); END").run();
  let resourceFailure;
  const resourceDb = {
    prepare: db.prepare.bind(db),
    async batch(statements) {
      try {
        return await db.batch(statements);
      } catch (error) {
        resourceFailure = error;
        throw error;
      }
    },
  };
  const exhausted = await post(5, resourceDb);
  assert.match(String(resourceFailure), /SQLITE_TOOBIG|string or blob too big/i);
  assert.equal(exhausted.status, 500);
  assert.equal((await exhausted.json()).error.code, 'INTERNAL_ERROR');
  await assertNoCopy();
  await db.prepare('DROP TRIGGER o04_exhaust_menu_budget').run();

  await assertPrivateNotFound(await post(5, interceptDuplicateBatch(db,
    () => db.prepare('UPDATE events SET organizer_id = ? WHERE id = ?').bind(users.guest, source.id).run())));
  await assertNoCopy();
  await db.prepare('UPDATE events SET organizer_id = ? WHERE id = ?').bind(users.owner, source.id).run();

  const revoked = await post(5, interceptDuplicateBatch(db, async () => {
    assert.equal((await request('/api/auth/logout', { method: 'POST', headers: owner })).status, 204);
  }));
  assert.equal(revoked.status, 401);
  assert.equal((await revoked.json()).error.code, 'UNAUTHENTICATED');
  await assertNoCopy();
  assert.deepEqual(await readEventRow(db, source), before);
});

test('O04 atomic serializes one keyed copy and scopes retry to the original actor, source and revision', { timeout: 8000 }, async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const [owner, guest] = await Promise.all(['owner', 'guest'].map(login));
  const source = await seedDuplicateSource(db);
  const key = crypto.randomUUID();
  const post = (revision, database) => duplicateRequest(request, source, owner, { expectedRevision: revision }, key, database);
  const gate = Promise.withResolvers();
  let arrivals = 0;
  const racingDb = interceptDuplicateBatch(db, async () => {
    if (++arrivals === 2) gate.resolve();
    await gate.promise;
  });
  const replies = await Promise.all([post(4, racingDb), post(4, racingDb)]);
  assert.deepEqual(replies.map(({ status }) => status).sort(), [200, 201]);
  assert.equal(arrivals, 2);
  const [first, second] = await Promise.all(replies.map((reply) => reply.json()));
  assert.deepEqual(first, second);
  assert.equal((await duplicateRows(db, source)).length, 1);
  assert.equal((await (await read(first.data, owner, '/menu')).json()).data.items.length, 3);
  assert.equal((await organizerWrite(request, source, '/restaurant', owner,
    { restaurantName: 'Updated source', expectedRevision: 4 })).status, 200);
  const recovered = await post(4);
  assert.equal(recovered.status, 200);
  assert.deepEqual(await recovered.json(), first);
  const conflict = await post(5);
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).error.code, 'IDEMPOTENCY_CONFLICT');
  const separate = await duplicateRequest(request, source, owner, { expectedRevision: 5 }, crypto.randomUUID());
  assert.equal(separate.status, 201);
  assert.notEqual((await separate.json()).data.id, first.data.id);
  const otherSource = await duplicateRequest(request, events.other, owner, { expectedRevision: 0 }, key);
  assert.equal(otherSource.status, 201);
  assert.notEqual((await otherSource.json()).data.id, first.data.id);
  await db.prepare('UPDATE events SET organizer_id = ? WHERE id = ?').bind(users.guest, source.id).run();
  await assertPrivateNotFound(await post(4));
  const otherActor = await duplicateRequest(request, source, guest, { expectedRevision: 5 }, key);
  assert.equal(otherActor.status, 201);
  assert.notEqual((await otherActor.json()).data.id, first.data.id);
  assert.deepEqual((await db.prepare('SELECT * FROM mutation_guards').all()).results, []);
});

test('O04 atomic keeps a pending key when revocation interrupts replay against a changed source', async (t) => {
  const { db, login, request } = await accessFixture(t);
  const owner = await login('owner');
  const source = events.public;
  const key = crypto.randomUUID();
  const post = (headers, database) => duplicateRequest(request, source, headers, { expectedRevision: 0 }, key, database);
  const first = await post(owner);
  assert.equal(first.status, 201);
  const original = await first.json();
  assert.equal((await organizerWrite(request, source, '/restaurant', owner,
    { restaurantName: 'Updated source', expectedRevision: 0 })).status, 200);

  const revokedBeforeReplay = {
    prepare(query) {
      const statement = db.prepare(query);
      if (!query.includes('"events"."source_event_id"')) return statement;
      return {
        bind(...values) {
          return {
            async raw() {
              assert.equal((await request('/api/auth/logout', { method: 'POST', headers: owner })).status, 204);
              return statement.bind(...values).raw();
            },
          };
        },
      };
    },
  };
  const rejected = await post(owner, revokedBeforeReplay);
  assert.equal(rejected.status, 401);
  assert.equal((await rejected.json()).error.code, 'UNAUTHENTICATED');

  const recovered = await post(await login('owner'));
  assert.equal(recovered.status, 200);
  assert.deepEqual(await recovered.json(), original);
  assert.equal((await duplicateRows(db, source)).length, 1);
});

test('O04 AC-035 and O04 AC-043 edits are independent and only a newly dated draft gets a distinct invite', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const owner = await login('owner');
  const source = await seedDuplicateSource(db);
  const before = await readEventRow(db, source);
  const readMenu = async (event) => (await (await read(event, owner, '/menu')).json()).data;
  const sourceMenu = await readMenu(source);
  const key = crypto.randomUUID();
  const copyRequest = () => duplicateRequest(request, source, owner, { expectedRevision: 4 }, key);
  const response = await copyRequest();
  assert.equal(response.status, 201);
  const { data: draft } = await response.json();
  assert.notEqual(draft.id, source.id);
  const write = (path, payload, method) => organizerWrite(request, draft, path, owner, payload, method);
  const rejected = await write('/publish', { expectedRevision: 0 }, 'POST');
  assert.equal(rejected.status, 422);
  assert.deepEqual(Object.keys((await rejected.json()).error.fields), ['eventDateTime']);
  await assertPrivateNotFound(await read(draft, owner, '/share'));

  const { items } = await readMenu(draft);
  assert.equal((await write('/menu/' + items[0].id, { name: 'Edited menu', price: '0.01', expectedRevision: 0 })).status, 200);
  assert.equal((await write('/restaurant', { restaurantContact: 'Updated contact', expectedRevision: 1 })).status, 200);
  const undated = await write('', { title: 'Edited copy', expectedRevision: 2 });
  assert.equal(undated.status, 422);
  assert.deepEqual(Object.keys((await undated.json()).error.fields), ['eventDateTime']);
  const saved = await write('', { title: 'Edited copy', eventDateTime: publicationDate, expectedRevision: 2 });
  assert.equal(saved.status, 200);
  const published = await write('/publish', { expectedRevision: 3 }, 'POST');
  assert.equal(published.status, 200);
  const { data } = await published.json();
  assert.equal(data.event.id, draft.id);
  assert.equal(data.event.title, 'Edited copy');
  assert.equal(data.event.eventDateTime, publicationDate);
  assert.match(data.invitationPath, /^\/e\/[A-Za-z0-9_-]{22,256}$/);
  assert.notEqual(data.invitationPath, '/e/' + source.token);
  const replay = await copyRequest();
  assert.equal(replay.status, 200);
  assert.deepEqual((await replay.json()).data, { ...data.event, canonicalPath: draft.canonicalPath });
  const currentMenu = await readMenu(draft);
  assert.deepEqual(currentMenu.items[0], { ...items[0], name: 'Edited menu', price: '0.01' });
  assert.equal(currentMenu.restaurant.restaurantContact, 'Updated contact');
  assert.deepEqual(await readMenu(source), sourceMenu);
  assert.deepEqual(await readEventRow(db, source), before);
});

test('O05 lifecycle AC-033 AC-037 AC-038 enforces owner transitions and preserves authorized history', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const [owner, guest, outsider] = await Promise.all(['owner', 'guest', 'outsider'].map(login));
  const event = events.public;
  const transition = (action, headers, body, target = event, database = db) =>
    organizerWrite(request, target, '/' + action, headers, body, 'POST', database);
  async function seedHistory(target) {
    const invite = await request('/api/events/share/' + target.token + '/access', { method: 'POST', headers: guest });
    assert.equal(invite.status, 200);
    const menuId = target.id + '-menu';
    const responseId = target.id + '-response';
    await db.batch([
      db.prepare("INSERT INTO menu_items (id, event_id, name, price_satang, display_order, created_at, updated_at) VALUES (?, ?, 'ข้าว', 8000, 0, 1, 1)")
        .bind(menuId, target.id),
      db.prepare("INSERT INTO event_responses (id, event_id, user_id, rsvp_status, guest_count, is_paid, payment_updated_at, payment_revision, created_at, updated_at) VALUES (?, ?, ?, 'GOING', 2, 1, 10, 3, 1, 10)")
        .bind(responseId, target.id, users.guest),
      db.prepare("INSERT INTO food_orders (id, response_id, menu_item_id, quantity, notes, created_at, updated_at) VALUES (?, ?, ?, 2, 'ประวัติอาหาร', 1, 1)")
        .bind(target.id + '-order', responseId, menuId),
    ]);
    return () => db.batch([
      db.prepare('SELECT * FROM event_responses WHERE event_id = ?').bind(target.id),
      db.prepare('SELECT * FROM food_orders WHERE response_id = ?').bind(responseId),
      db.prepare('SELECT * FROM event_access WHERE event_id = ?').bind(target.id),
    ]).then((results) => results.map(({ results: rows }) => rows));
  }
  const history = await seedHistory(event);
  const cancellationHistory = await seedHistory(events.other);
  const existingCancellationHistory = await cancellationHistory();
  const before = await readEventRow(db, event);
  const existingHistory = await history();
  const input = { expectedRevision: 0 };
  for (const [headers, status] of [[{ Origin: origin }, 401], [guest, 403], [outsider, 404],
    [{ ...owner, Origin: origin + '.invalid' }, 403], [{ ...owner, 'X-CSRF-Token': 'invalid' }, 403]]) {
    assert.equal((await transition('close', headers, input)).status, status);
  }
  for (const [action, payload, status, code] of [
    ['close', { ...input, status: 'CLOSED' }, 400, 'INVALID_REQUEST'],
    ['close', { expectedRevision: 1 }, 409, 'STALE_REVISION'],
    ['reopen', input, 400, 'INVALID_REQUEST'],
    ['reopen', { ...input, deadline: null }, 409, 'INVALID_TRANSITION'],
    ['complete', input, 409, 'INVALID_TRANSITION'],
  ]) {
    const result = await transition(action, owner, payload);
    assert.equal(result.status, status);
    assert.equal((await result.json()).error.code, code);
  }
  assert.deepEqual(await readEventRow(db, event), before);
  assert.deepEqual(await history(), existingHistory);

  for (const [action, payload, effectiveStatus, revision] of [
    ['close', input, 'CLOSED', 1],
    ['reopen', { expectedRevision: 1, deadline: new Date(Date.now() + 60_000).toISOString() }, 'PUBLISHED', 2],
    ['close', { expectedRevision: 2 }, 'CLOSED', 3],
    ['complete', { expectedRevision: 3 }, 'COMPLETED', 4],
  ]) {
    const result = await transition(action, owner, payload);
    assert.equal(result.status, 200);
    assert.deepEqual(pickLifecycle((await result.json()).data), { effectiveStatus, revision });
    const reader = await read(event, guest);
    if (action === 'reopen') {
      const reopenedAt = result.headers.get('X-Event-Snapshot-Time');
      const readAt = reader.headers.get('X-Event-Snapshot-Time');
      assert.match(reopenedAt, /^\d{13}$/);
      assert.match(readAt, /^\d{13}$/);
      assert.ok(Number(reopenedAt) <= Number(readAt));
      assert.ok(Number(readAt) < Date.parse(payload.deadline));
    }
    const participant = (await reader.json()).data;
    assert.equal(participant.effectiveStatus, effectiveStatus);
    assert.deepEqual(participant.allowedActions, []);
  }
  const completed = await readEventRow(db, event);
  assert.ok(completed.completed_at >= before.created_at);
  assert.equal(completed.completed_at, completed.updated_at);
  assert.equal(completed.cancelled_at, null);
  const duplicate = await duplicateRequest(request, event, owner, { expectedRevision: 4 });
  assert.equal(duplicate.status, 201);
  assert.equal((await duplicate.json()).data.status, 'DRAFT');
  for (const action of ['close', 'reopen', 'complete', 'cancel']) {
    const payload = { expectedRevision: 4, ...(action === 'reopen' ? { deadline: null } : {}) };
    assert.equal((await transition(action, owner, payload)).status, 409);
  }
  const terminalEdits = [
    ['', { title: 'เขียนไม่ได้' }, 'PATCH'], ['/restaurant', { restaurantContact: 'เขียนไม่ได้' }, 'PATCH'],
    ['/menu', { name: 'เพิ่มไม่ได้' }, 'POST'], ['/menu/' + event.id + '-menu', { price: '90.00' }, 'PATCH'],
  ];
  for (const [suffix, body, method] of terminalEdits) {
    assert.equal((await organizerWrite(request, event, suffix, owner, { ...body, expectedRevision: 4 }, method)).status, 409);
  }
  assert.deepEqual(await readEventRow(db, event), completed);
  assert.deepEqual(await history(), existingHistory);
  assert.equal((await read(event, guest, '/menu')).status, 200);

  for (const starting of ['DRAFT', 'PUBLISHED', 'CLOSED']) {
    const target = starting === 'DRAFT' ? events.draft : events.other;
    await db.prepare('UPDATE events SET status = ?, revision = 0, cancelled_at = NULL WHERE id = ?')
      .bind(starting, target.id).run();
    const result = await transition('cancel', owner, input, target);
    assert.equal(result.status, 200);
    assert.deepEqual(pickLifecycle((await result.json()).data), { effectiveStatus: 'CANCELLED', revision: 1 });
    const cancelled = await readEventRow(db, target);
    assert.ok(cancelled.cancelled_at >= before.created_at);
    assert.equal(cancelled.cancelled_at, cancelled.updated_at);
    assert.equal(cancelled.completed_at, null);
    assert.equal((await transition('cancel', owner, { expectedRevision: 1 }, target)).status, 409);
    for (const [suffix, body, method] of terminalEdits) {
      assert.equal((await organizerWrite(request, target, suffix, owner, { ...body, expectedRevision: 1 }, method)).status, 409);
    }
    assert.deepEqual(await readEventRow(db, target), cancelled);
    if (target === events.other) {
      assert.deepEqual(await cancellationHistory(), existingCancellationHistory);
      const view = await read(target, guest);
      assert.equal(view.status, 200);
      assert.equal((await view.json()).data.effectiveStatus, 'CANCELLED');
      assert.equal((await read(target, guest, '/menu')).status, 200);
    }
  }
});

function pickLifecycle({ effectiveStatus, revision }) {
  return { effectiveStatus, revision };
}

test('O05 CLOSED AC-030 AC-033 persists limited edits without reopening and requires a current session', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const owner = await login('owner');
  const event = events.public;
  await db.prepare('UPDATE events SET response_deadline = ?, event_datetime = ? WHERE id = ?')
    .bind(Date.now() - 1000, Date.parse(publicationDate), event.id).run();
  assert.equal((await (await read(event, owner)).json()).data.effectiveStatus, 'CLOSED');
  const patch = (body, database) => organizerWrite(request, event, '', owner, body, 'PATCH', database);
  const before = await readEventRow(db, event);
  for (const [changes, status, code] of [
    [{ enableFoodOrdering: false }, 400, 'INVALID_REQUEST'],
    [{ maxParticipants: 2 }, 400, 'INVALID_REQUEST'],
    [{ restaurantName: 'ร้านใหม่' }, 400, 'INVALID_REQUEST'],
    [{ paymentInstructions: 'วิธีใหม่' }, 400, 'INVALID_REQUEST'],
    [{ locationUrl: 'javascript:void(0)' }, 422, 'VALIDATION_FAILED'],
  ]) {
    const result = await patch({ ...changes, expectedRevision: 0 });
    assert.equal(result.status, status);
    assert.equal((await result.json()).error.code, code);
  }
  assert.deepEqual(await readEventRow(db, event), before);
  const responseDeadline = new Date(Date.now() + 600_000).toISOString();
  const details = { title: 'ชื่อใหม่', description: 'รายละเอียดใหม่', eventDateTime: publicationDate,
    locationName: 'สถานที่ใหม่', locationUrl: 'https://example.invalid/location', restaurantContact: 'ข้อมูลติดต่อใหม่', responseDeadline };
  const saved = await patch({ expectedRevision: 0, ...details });
  assert.equal(saved.status, 200);
  const { data } = await saved.json();
  assert.deepEqual(pickLifecycle(data), { effectiveStatus: 'CLOSED', revision: 1 });
  for (const [field, value] of Object.entries(details)) assert.equal(data[field], value);
  const persisted = await readEventRow(db, event);
  assert.equal(persisted.status, 'CLOSED');
  assert.equal(persisted.response_deadline, Date.parse(responseDeadline));
  assert.equal(persisted.published_at, before.published_at);
  assert.equal(persisted.share_token, before.share_token);
  assert.equal((await patch({ expectedRevision: 0, title: 'เก่าแล้ว' })).status, 409);
  assert.equal((await patch({ expectedRevision: 1, responseDeadline: null })).status, 200);
  assert.equal((await readEventRow(db, event)).status, 'CLOSED');

  await db.prepare('UPDATE events SET response_deadline = ? WHERE id = ?').bind(Date.now() - 1000, events.other.id).run();
  const clearExpired = await organizerWrite(request, events.other, '', owner, { expectedRevision: 0, responseDeadline: null });
  assert.equal(clearExpired.status, 200);
  const cleared = await readEventRow(db, events.other);
  assert.equal(cleared.status, 'CLOSED');
  assert.equal(cleared.response_deadline, null);

  const after = await readEventRow(db, event);
  const revokeAtWrite = interceptEventUpdate(db, async () => {
    const logout = await request('/api/auth/logout', { method: 'POST', headers: owner });
    assert.equal(logout.status, 204);
  });
  const rejected = await patch({ expectedRevision: 2, title: 'ไม่ได้บันทึก' }, revokeAtWrite);
  assert.equal(rejected.status, 401);
  assert.deepEqual(await readEventRow(db, event), after);
});

function interceptEventUpdate(db, beforeWrite) {
  return {
    prepare(query) {
      const statement = db.prepare(query);
      if (!query.startsWith('update "events" set ')) return statement;
      return {
        bind(...values) {
          return {
            async raw(...options) {
              await beforeWrite();
              return statement.bind(...values).raw(...options);
            },
          };
        },
      };
    },
  };
}

test('O05 deadline AC-030 AC-032 AC-033 shares the D1 deadline boundary and checks reopen at the write clock', async (t) => {
  const { db, login, read, request } = await accessFixture(t);
  const { openResponsePredicate } = await import('../src/server/event-lifecycle.ts');
  const { sql, and, eq } = await import('drizzle-orm');
  const { drizzle } = await import('drizzle-orm/d1');
  const { events: eventTable } = await import('../src/server/db/schema.ts');
  const clock = Date.now();
  const event = events.public;
  const [owner, guest] = await Promise.all(['owner', 'guest'].map(login));
  assert.equal((await request('/api/events/share/' + event.token + '/access', { method: 'POST', headers: guest })).status, 200);
  for (const [offset, open] of [[1, true], [0, false], [-1, false]]) {
    await db.prepare('UPDATE events SET response_deadline = ? WHERE id = ?').bind(clock + offset, event.id).run();
    const eligible = await drizzle(db).select({ id: eventTable.id }).from(eventTable)
      .where(and(eq(eventTable.id, event.id), openResponsePredicate(sql`${clock}`))).get();
    assert.equal(Boolean(eligible), open, 'deadline offset ' + offset);
  }
  for (const headers of [owner, guest]) {
    const result = await read(event, headers);
    assert.equal((await result.json()).data.effectiveStatus, 'CLOSED');
  }
  const before = await readEventRow(db, event);
  const close = await organizerWrite(request, event, '/close', owner, { expectedRevision: 0 }, 'POST');
  assert.equal(close.status, 409);
  assert.equal((await close.json()).error.code, 'INVALID_TRANSITION');
  const reopen = (deadline, database) => organizerWrite(request, event, '/reopen', owner, { expectedRevision: 0, deadline }, 'POST', database);
  for (const deadline of ['tomorrow', new Date(clock - 1).toISOString(), new Date(clock).toISOString()]) {
    const rejected = await reopen(deadline);
    assert.equal(rejected.status, 422);
    assert.ok((await rejected.json()).error.fields.deadline);
  }
  assert.deepEqual(await readEventRow(db, event), before);
  const outgoing = new Date(Date.now() + 500).toISOString();
  const atWriteDeadline = interceptEventUpdate(db, async () => {
    const remaining = Date.parse(outgoing) - Date.now();
    if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
  });
  assert.equal((await reopen(outgoing, atWriteDeadline)).status, 422);
  assert.deepEqual(await readEventRow(db, event), before);
  const reopened = await reopen(null);
  assert.equal(reopened.status, 200);
  assert.deepEqual(pickLifecycle((await reopened.json()).data), { effectiveStatus: 'PUBLISHED', revision: 1 });
  assert.equal((await readEventRow(db, event)).response_deadline, null);
  for (const headers of [owner, guest]) {
    assert.equal((await (await read(event, headers)).json()).data.effectiveStatus, 'PUBLISHED');
  }
  const revoked = interceptEventUpdate(db, async () => {
    assert.equal((await request('/api/auth/logout', { method: 'POST', headers: owner })).status, 204);
  });
  const validBeforeRevoke = await readEventRow(db, event);
  const rejected = await organizerWrite(request, event, '/cancel', owner, { expectedRevision: 1 }, 'POST', revoked);
  assert.equal(rejected.status, 401);
  assert.deepEqual(await readEventRow(db, event), validBeforeRevoke);
});

test('O05 race AC-030 serializes the production close route and a guarded response with its food order', { timeout: 8000 }, async (t) => {
  const { db, login, request } = await accessFixture(t);
  const { openResponsePredicate } = await import('../src/server/event-lifecycle.ts');
  const { and, eq, exists } = await import('drizzle-orm');
  const { drizzle } = await import('drizzle-orm/d1');
  const { eventAccess, eventResponses, events: eventTable, foodOrders, mutationGuards } = await import('../src/server/db/schema.ts');
  const [owner, guest] = await Promise.all(['owner', 'guest'].map(login));
  const database = drizzle(db);
  for (const [event, closeWins] of [[events.public, true], [events.other, false]]) {
    assert.equal((await request('/api/events/share/' + event.token + '/access', { method: 'POST', headers: guest })).status, 200);
    const menuId = event.id + '-menu';
    const responseId = event.id + '-response';
    await db.prepare('INSERT INTO menu_items (id, event_id, name, display_order, created_at, updated_at) VALUES (?, ?, ?, 0, 1, 1)')
      .bind(menuId, event.id, 'ข้าว').run();
    const access = database.select({ id: eventAccess.eventId }).from(eventAccess).where(and(
      eq(eventAccess.eventId, event.id), eq(eventAccess.userId, users.guest),
    ));
    const eligibility = database.select({ id: eventTable.id }).from(eventTable)
      .where(and(eq(eventTable.id, event.id), openResponsePredicate(), exists(access)));
    const operationId = event.id + '-response-guard';
    // R01/R02 will supply the participant HTTP actions. This is a disposable D1 response transaction.
    const respond = () => database.batch([
      database.insert(mutationGuards).values({ operationId, ok: exists(eligibility) }),
      database.insert(eventResponses).values({ id: responseId, eventId: event.id, userId: users.guest,
        rsvpStatus: 'GOING', guestCount: 2, createdAt: 1, updatedAt: 1 }),
      database.insert(foodOrders).values({ id: event.id + '-order', responseId, menuItemId: menuId,
        quantity: 2, createdAt: 1, updatedAt: 1 }),
      database.delete(mutationGuards).where(eq(mutationGuards.operationId, operationId)),
    ]);
    let signalCloseReady;
    let allowClose;
    const closeReady = new Promise((resolve) => { signalCloseReady = resolve; });
    const closeGate = new Promise((resolve) => { allowClose = resolve; });
    const closeDb = interceptEventUpdate(db, () => {
      signalCloseReady();
      return closeGate;
    });
    const closing = organizerWrite(request, event, '/close', owner, { expectedRevision: 0 }, 'POST', closeDb);
    try {
      await Promise.race([closeReady, closing.then(() => assert.fail('Close never reached its conditional write'))]);
      if (closeWins) {
        let allowResponse;
        const responseGate = new Promise((resolve) => { allowResponse = resolve; });
        const responding = responseGate.then(respond);
        allowClose();
        await closing;
        allowResponse();
        await assert.rejects(responding, /CHECK constraint failed: mutation_guards_ok/);
      } else {
        await respond();
      }
    } finally {
      allowClose();
      assert.equal((await closing).status, 200);
    }
    const saved = await readEventRow(db, event);
    assert.equal(saved.status, 'CLOSED');
    assert.equal(saved.revision, 1);
    assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM event_responses WHERE id = ?').bind(responseId).first()).count, Number(!closeWins));
    assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM food_orders WHERE response_id = ?').bind(responseId).first()).count, Number(!closeWins));
    assert.deepEqual(await database.select({ operationId: mutationGuards.operationId }).from(mutationGuards), []);
  }
});

const rsvpPath = '/my-response';

test('P01 review RSVP body limit reserves room for a confirmation token only on apply', async (t) => {
  const { db, request, guest, grant, save } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  await seedR02Menu(db, event, [['p01-large-order', 123]]);
  const initial = await rsvpData(await save(event, guest, { rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null }));
  const proposal = { rsvpStatus: 'GOING', guestCount: 1, expectedRevision: initial.expectedRevision,
    foodOrders: [{ menuItemId: 'p01-large-order', quantity: 1, notes: 'ไทย' }] };
  const order = proposal.foodOrders[0];
  order.notes += 'x'.repeat(64 * 1024 - Buffer.byteLength(JSON.stringify(proposal)));
  const preview = (input) => organizerWrite(request, event, rsvpPath + '/preview', guest, input, 'POST');
  const review = await rsvpData(await preview(proposal));
  order.notes += 'x';
  assert.equal((await preview(proposal)).status, 413);
  assert.equal((await save(event, guest, proposal)).status, 413);
  assert.equal((await save(event, guest, { ...proposal, confirmationToken: review.confirmationToken, confirmOrderRemoval: false })).status, 413);
  order.notes = order.notes.slice(0, -1);
  const saved = await rsvpData(await save(event, guest, { ...proposal, confirmationToken: review.confirmationToken, confirmOrderRemoval: false }));
  assert.equal(saved.food.foodOrders[0].notes, order.notes);
});

test('P01 review menu body limit reserves room for a confirmation token only on apply', async (t) => {
  const { db, owner, guest, grant, save, request } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  await seedR02Menu(db, event, [['p01-large-menu', 123]]);
  const initial = await rsvpData(await save(event, guest, { rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null,
    foodOrders: [{ menuItemId: 'p01-large-menu', quantity: 1 }] }));
  const suffix = '/menu/p01-large-menu';
  const proposal = { price: '1.24', description: 'ไทย', expectedRevision: initial.revision };
  proposal.description += 'x'.repeat(64 * 1024 - Buffer.byteLength(JSON.stringify(proposal)));
  const preview = (input) => organizerWrite(request, event, suffix + '/preview', owner, input, 'POST');
  const apply = (input) => organizerWrite(request, event, suffix, owner, input);
  const review = await rsvpData(await preview(proposal));
  proposal.description += 'x';
  assert.equal((await preview(proposal)).status, 413);
  assert.equal((await apply(proposal)).status, 413);
  assert.equal((await apply({ ...proposal, confirmationToken: review.confirmationToken })).status, 413);
  proposal.description = proposal.description.slice(0, -1);
  const saved = await rsvpData(await apply({ ...proposal, confirmationToken: review.confirmationToken }));
  assert.equal(saved.item.description, proposal.description);
});

test('P01 review tracking-disabled RSVP departure tolerates unrelated revisions and classifies payment state races', async (t) => {
  const { db, owner, guest, grant, save, state } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  await db.prepare('UPDATE events SET enable_payment_tracking = 0 WHERE id = ?').bind(event.id).run();
  const going = { rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null };
  const first = await rsvpData(await save(event, guest, going));
  const leave = { rsvpStatus: 'MAYBE', expectedRevision: first.expectedRevision };
  const unrelated = interceptRsvpBatch(db, () => save(event, owner, going).then(rsvpData));
  const departed = await rsvpData(await save(event, guest, leave, unrelated));
  assert.equal(departed.response.rsvpStatus, 'MAYBE');
  assert.equal(departed.summary.goingCount, 1);
  const rejoin = { ...going, expectedRevision: departed.expectedRevision };
  const paymentRace = interceptRsvpBatch(db, () => db.prepare(
    'UPDATE event_responses SET payment_revision = payment_revision + 1 WHERE event_id = ? AND user_id = ?',
  ).bind(event.id, users.guest).run());
  assert.equal((await rsvpData(await save(event, guest, rejoin, paymentRace), 409)).code, 'STALE_REVISION');
  assert.equal((await state(event)).responses.find(({ user_id }) => user_id === users.guest).rsvp_status, 'MAYBE');
  assert.equal((await rsvpData(await save(event, guest, rejoin))).response.rsvpStatus, 'GOING');
});

test('P01 review requires a valid confirmation even when the proposal matches the saved state', async (t) => {
  const { db, owner, guest, grant, save, state, request } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  await seedR02Menu(db, event, [['p01-token-noop', 123]]);
  const going = { rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null };
  const initial = await rsvpData(await save(event, guest, going));
  const proposal = { ...going, expectedRevision: initial.expectedRevision, foodOrders: [{ menuItemId: 'p01-token-noop', quantity: 1 }] };
  const { confirmationToken } = await rsvpData(await organizerWrite(request, event, rsvpPath + '/preview', guest, proposal, 'POST'));
  const before = await state(event);
  assert.equal((await rsvpData(await save(event, guest, { ...going, confirmationToken }), 409)).code, 'STALE_CONFIRMATION');
  assert.deepEqual(await state(event), before);
  assert.deepEqual(await rsvpData(await save(event, guest, going)), initial);
  const unrelated = interceptRsvpBatch(db, () => save(event, owner, going).then(rsvpData));
  assert.equal((await rsvpData(await save(event, guest, { ...proposal, confirmationToken }, unrelated), 409)).code, 'STALE_CONFIRMATION');
  assert.deepEqual((await state(event)).orders, []);
});

test('P01 own AC-022 previews an exact change without writing and applies the reviewed reset', async (t) => {
  const { db, guest, grant, save, state, request } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  await seedR02Menu(db, event, [['p01-rice', 8051]]);
  const foodOrders = [{ menuItemId: 'p01-rice', quantity: 1 }];
  const input = { rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null, foodOrders };
  const initial = await rsvpData(await save(event, guest, input));
  await db.prepare('UPDATE event_responses SET is_paid = 1, payment_revision = 7 WHERE event_id = ?').bind(event.id).run();
  const proposal = { ...input, expectedRevision: initial.expectedRevision, expectedEventRevision: initial.revision,
    foodOrders: [{ ...foodOrders[0], quantity: 2 }] };
  const before = await state(event);
  const preview = await rsvpData(await organizerWrite(request, event, rsvpPath + '/preview', guest, proposal, 'POST'));
  assert.equal(preview.amount.totalAmount, '161.02');
  assert.equal(preview.resetsPaid, true);
  assert.deepEqual(await state(event), before);
  const saved = await rsvpData(await save(event, guest, { ...proposal, confirmationToken: preview.confirmationToken }));
  assert.equal(saved.food.amount.totalAmount, '161.02');
  const [response] = (await state(event)).responses;
  assert.deepEqual([response.is_paid, response.payment_revision], [0, 8]);
  assert.ok(response.payment_reset_at);
});

test('P01 own AC-023–026 AC-046 AC-050 compares exact obligations and requires the same reviewed proposal', async (t) => {
  const { db, owner, guest, grant, save, state, request, view } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  await seedR02Menu(db, event, [['p01-known-a', 8051], ['p01-known-b', 8051], ['p01-unknown', null], ['p01-free', 0]]);
  const line = (menuItemId, quantity = 1, notes) => ({ menuItemId, quantity, notes });
  const read = async () => rsvpData(await view(event));
  const preview = (proposal) => organizerWrite(request, event, rsvpPath + '/preview', guest, proposal, 'POST').then(rsvpData);
  const markFixturePaid = () => db.prepare(`UPDATE event_responses SET is_paid = 1,
    payment_revision = payment_revision + 1 WHERE event_id = ?`).bind(event.id).run();
  const stored = async () => (await state(event)).responses[0];
  await rsvpData(await save(event, guest, {
    rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null, foodOrders: [line('p01-known-a', 2)],
  }));
  await markFixturePaid();
  const proposal = async (foodOrders, overrides = {}) => {
    const { expectedRevision, revision } = await read();
    return { rsvpStatus: 'GOING', guestCount: 1, expectedRevision,
      ...(foodOrders ? { foodOrders, expectedEventRevision: revision } : {}), ...overrides };
  };
  for (const [orders, overrides] of [
    [[line('p01-known-a', 2, 'private synthetic note')], {}],
    [[line('p01-known-b', 2)], {}],
    [undefined, { guestCount: 2 }],
  ]) {
    const edit = await proposal(orders, overrides);
    const before = await stored();
    assert.equal((await preview(edit)).confirmationToken, null);
    await rsvpData(await save(event, guest, edit));
    const after = await stored();
    assert.deepEqual([after.is_paid, after.payment_revision, after.payment_reset_at],
      [1, before.payment_revision, null]);
  }

  for (const [orders, total, subtotal, paid] of [
    [[line('p01-known-b')], '80.51', '80.51', true],
    [[line('p01-unknown')], null, null, true],
    [[line('p01-unknown'), line('p01-free')], null, '0.00', false],
    [[line('p01-unknown', 2), line('p01-free')], null, '0.00', false],
    [[line('p01-free')], '0.00', '0.00', false],
  ]) {
    if (paid && !(await stored()).is_paid) await markFixturePaid();
    const edit = await proposal(orders);
    const before = await stored();
    const impact = await preview(edit);
    assert.deepEqual([impact.amount.totalAmount, impact.amount.knownSubtotal, impact.resetsPaid], [total, subtotal, paid]);
    assert.equal((await rsvpData(await save(event, guest, edit), 409)).code, 'PAYMENT_RESET_REQUIRED');
    assert.equal((await rsvpData(await save(event, guest, { ...edit, guestCount: 3, confirmationToken: impact.confirmationToken }), 409)).code,
      'STALE_CONFIRMATION');
    assert.deepEqual(await stored(), before);
    const confirmed = { ...edit, foodOrders: [...orders].reverse(), confirmationToken: impact.confirmationToken };
    const result = await rsvpData(await save(event, guest, confirmed));
    const after = await stored();
    assert.deepEqual([after.is_paid, after.payment_revision], [0, before.payment_revision + 1]);
    if (!paid) assert.equal(after.payment_reset_at, before.payment_reset_at);
    assert.equal((await rsvpData(await save(event, guest, confirmed), 409)).code, 'STALE_CONFIRMATION');
    assert.deepEqual(await rsvpData(await save(event, guest, { ...confirmed, confirmationToken: undefined })), result);
  }

  await markFixturePaid();
  const leaving = await proposal(undefined, { rsvpStatus: 'NOT_GOING', guestCount: 0 });
  const impact = await preview(leaving);
  assert.deepEqual([impact.amount, impact.resetsPaid, impact.removesOrders], [null, true, true]);
  const confirmed = { ...leaving, confirmationToken: impact.confirmationToken };
  assert.equal((await rsvpData(await save(event, guest, confirmed), 409)).code, 'CONFIRMATION_REQUIRED');
  const before = await state(event);
  await db.prepare("CREATE TRIGGER p01_decline_fault BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, 'synthetic fault'); END").run();
  assert.equal((await rsvpData(await save(event, guest, { ...confirmed, confirmOrderRemoval: true }), 500)).code, 'INTERNAL_ERROR');
  assert.deepEqual(await state(event), before);
  await db.prepare('DROP TRIGGER p01_decline_fault').run();
  const declined = await rsvpData(await save(event, guest, { ...confirmed, confirmOrderRemoval: true }));
  assert.ok(declined.paymentResetAt);
  assert.equal((await rsvpData(await view(event, owner))).paymentResetAt, null);
  assert.equal((await stored()).payment_revision, before.responses[0].payment_revision + 1);
  assert.deepEqual((await state(event)).orders, []);
});

test('P01 price AC-027 previews aggregate impact and resets only affected paid responses', async (t) => {
  const { db, owner, guest, grant, save, state, request } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  await seedR02Menu(db, event, [['p01-dessert', null]]);
  const foodOrders = [{ menuItemId: 'p01-dessert', quantity: 1, notes: 'private synthetic note' }];
  const reply = await rsvpData(await save(event, guest, { rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null, foodOrders }));
  await db.prepare('UPDATE event_responses SET is_paid = 1, payment_revision = 4 WHERE event_id = ?').bind(event.id).run();
  const suffix = '/menu/p01-dessert';
  const proposal = { price: '0.00', expectedRevision: reply.revision };
  const before = await state(event);
  const preview = await rsvpData(await organizerWrite(request, event, suffix + '/preview', owner, proposal, 'POST'));
  assert.equal(preview.affectedPaidCount, 1);
  assert.ok(!JSON.stringify(preview).includes(foodOrders[0].notes));
  assert.deepEqual(await state(event), before);
  const saved = await rsvpData(await organizerWrite(request, event, suffix, owner,
    { ...proposal, confirmationToken: preview.confirmationToken }));
  assert.equal(saved.item.price, '0.00');
  const [response] = (await state(event)).responses;
  assert.deepEqual([response.is_paid, response.payment_revision], [0, 5]);
});

test('P01 price AC-027 AC-041 AC-046 AC-047 rejects stale same-count reviews and rolls back partial fan-out', async (t) => {
  const { db, owner, guest, outsider, grant, save, state, request, view } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  assert.equal((await grant(event, outsider)).status, 200);
  await seedR02Menu(db, event, [['p01-target', 8051], ['p01-unaffected', 0]]);
  for (const [actor, menuItemId] of [[guest, 'p01-target'], [owner, 'p01-target'], [outsider, 'p01-unaffected']]) {
    await rsvpData(await save(event, actor, { rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null,
      foodOrders: [{ menuItemId, quantity: 1, notes: 'synthetic confidential order note' }] }));
  }
  await db.prepare('UPDATE event_responses SET is_paid = 1, payment_revision = 4 WHERE event_id = ? AND user_id <> ?')
    .bind(event.id, users.owner).run();
  const suffix = '/menu/p01-target';
  const preview = (actor, proposal) => organizerWrite(request, event, suffix + '/preview', actor, proposal, 'POST');
  const apply = (proposal, database) => organizerWrite(request, event, suffix, owner, proposal, 'PATCH', database);
  const before = await state(event);
  const proposal = { expectedRevision: before.event.revision, price: '90.02' };
  assert.equal((await rsvpData(await preview(guest, proposal), 403)).code, 'FORBIDDEN');
  assert.equal((await rsvpData(await apply(proposal), 409)).code, 'PRICE_AFFECTS_PAYMENT');
  const first = await rsvpData(await preview(owner, proposal));
  assert.deepEqual(Object.keys(first).sort(), ['affectedCount', 'affectedPaidCount', 'confirmationToken', 'previousPrice', 'price']);
  assert.deepEqual([first.affectedCount, first.affectedPaidCount], [2, 1]);
  assert.deepEqual(await state(event), before);
  assert.equal((await rsvpData(await apply({ ...proposal, price: '91.02', confirmationToken: first.confirmationToken }), 409)).code,
    'STALE_CONFIRMATION');
  const guardedPayment = (userId, paymentRevision) => updatePayment(db, Date.now(), { eventId: event.id, userId, paymentRevision, isPaid: true });
  const paidAfterPreview = interceptRsvpBatch(db, () => guardedPayment(users.guest, 4));
  assert.equal((await rsvpData(await apply({ ...proposal, confirmationToken: first.confirmationToken }, paidAfterPreview), 409)).code,
    'STALE_REVISION');

  const latest = await state(event);
  const nextProposal = { ...proposal, expectedRevision: latest.event.revision };
  const sameCount = await rsvpData(await preview(owner, nextProposal));
  assert.equal(sameCount.affectedPaidCount, first.affectedPaidCount);
  await db.prepare('UPDATE event_responses SET payment_revision = 6 WHERE event_id = ? AND user_id = ?').bind(event.id, users.guest).run();
  assert.equal((await rsvpData(await apply({ ...nextProposal, confirmationToken: sameCount.confirmationToken }), 409)).code,
    'STALE_CONFIRMATION');
  const fresh = await rsvpData(await preview(owner, nextProposal));
  const confirmed = { ...nextProposal, confirmationToken: fresh.confirmationToken };
  const beforeFault = await state(event);
  const price = () => db.prepare('SELECT price_satang FROM menu_items WHERE id = ?').bind('p01-target').first('price_satang');
  await db.prepare(`CREATE TRIGGER p01_partial_reset BEFORE UPDATE ON event_responses
    WHEN NEW.user_id = '${users.guest}' BEGIN SELECT RAISE(IGNORE); END`).run();
  assert.equal((await rsvpData(await apply(confirmed), 500)).code, 'INTERNAL_ERROR');
  assert.deepEqual(await state(event), beforeFault);
  assert.equal(await price(), 8051);
  await db.prepare('DROP TRIGGER p01_partial_reset').run();
  await rsvpData(await apply(confirmed));
  assert.equal(await price(), 9002);
  const afterPrice = await state(event);
  assert.deepEqual(afterPrice.responses.map(({ is_paid, payment_revision, payment_reset_at }) =>
    [is_paid, payment_revision, payment_reset_at !== null]), [[0, 1, false], [0, 7, true], [1, 4, false]]);
  assert.deepEqual(afterPrice.orders, beforeFault.orders);
  assert.equal((await rsvpData(await view(event, owner))).paymentResetAt, null);
  assert.ok((await rsvpData(await view(event, guest))).paymentResetAt);
  assert.equal((await rsvpData(await view(event, outsider))).paymentResetAt, null);
  await assert.rejects(guardedPayment(users.guest, 6), /mutation_guards_ok/);
  assert.deepEqual(await state(event), afterPrice);
});

function seedR02Menu(db, event, items) {
  return db.batch(items.map(([id, price, active = 1], index) => db.prepare(
    'INSERT INTO menu_items (id,event_id,name,price_satang,is_active,display_order,created_at,updated_at) VALUES (?,?,?,?,?,?,1,1)',
  ).bind(id, event.id, id, price, active, index)));
}

test('R02 saves and prices an own food order AC-009 AC-016 AC-017 AC-050', async (t) => {
  const { db, owner, guest, grant, view, save, state } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  await db.prepare('UPDATE events SET enable_payment_tracking = 0 WHERE id = ?').bind(event.id).run();
  await seedR02Menu(db, event, [['r02-rice', 8051], ['r02-free', 0], ['r02-unknown', null], ['r02-one', 1], ['r02-two', 2]]);

  const input = { rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null, foodOrders: [
    { menuItemId: 'r02-rice', quantity: 3, notes: 'synthetic private note' },
    { menuItemId: 'r02-free', quantity: 1 },
    { menuItemId: 'r02-unknown', quantity: 0 },
  ] };
  const first = await rsvpData(await save(event, guest, input));
  assert.deepEqual(first.food.amount, {
    knownSubtotal: '241.53', hasUnknownPrice: false, unknownItemCount: 0, totalAmount: '241.53',
  });
  assert.deepEqual(first.food.foodOrders, [
    { menuItemId: 'r02-rice', quantity: 3, notes: 'synthetic private note' },
    { menuItemId: 'r02-free', quantity: 1, notes: null },
  ]);
  assert.deepEqual(first.food.menu.map(({ price }) => price), ['80.51', '0.00', null, '0.01', '0.02']);
  assert.deepEqual(await rsvpData(await view(event)), first);
  assert.ok(!(await (await view(event, owner)).text()).includes('synthetic private note'));
  const stored = await state(event);
  assert.equal(stored.orders.length, 2);
  assert.deepEqual(await rsvpData(await save(event, guest, input)), first);
  assert.deepEqual(await state(event), stored);

  const change = (previous, foodOrders) => save(event, guest, { ...input, expectedRevision: previous.expectedRevision, foodOrders }).then(rsvpData);
  const fractional = await change(first, [{ menuItemId: 'r02-one', quantity: 1 }, { menuItemId: 'r02-two', quantity: 1 }]);
  assert.equal(fractional.food.amount.totalAmount, '0.03');
  const mixed = await change(fractional, [{ menuItemId: 'r02-free', quantity: 1 }, { menuItemId: 'r02-unknown', quantity: 2 }]);
  assert.deepEqual(mixed.food.amount, { knownSubtotal: '0.00', hasUnknownPrice: true, unknownItemCount: 1, totalAmount: null });
  const unknown = await change(mixed, [{ menuItemId: 'r02-unknown', quantity: 2 }]);
  assert.deepEqual(unknown.food.amount, { knownSubtotal: null, hasUnknownPrice: true, unknownItemCount: 1, totalAmount: null });
  const huge = await change(unknown, [{ menuItemId: 'r02-rice', quantity: Number.MAX_SAFE_INTEGER }]);
  assert.equal(huge.food.amount.totalAmount, '725169611999197185.41');
  const empty = await change(huge, []);
  assert.deepEqual(empty.food.amount, { knownSubtotal: '0.00', hasUnknownPrice: false, unknownItemCount: 0, totalAmount: '0.00' });
  assert.deepEqual((await state(event)).orders, []);
});

test('R02 guards a reviewed menu revision before and during a save', async (t) => {
  const { db, owner, guest, grant, view, save, state, request } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  await seedR02Menu(db, event, [['r02-reviewed-price', 1050]]);
  const foodOrders = [{ menuItemId: 'r02-reviewed-price', quantity: 1 }];
  async function priceChange(price, expectedRevision) {
    return rsvpData(await organizerWrite(request, event, '/menu/r02-reviewed-price', owner, { price, expectedRevision }));
  }
  const order = (reviewed, database) => save(event, guest, {
    rsvpStatus: 'GOING', guestCount: 1, expectedRevision: reviewed.expectedRevision, expectedEventRevision: reviewed.revision, foodOrders,
  }, database);

  const first = await rsvpData(await view(event));
  await priceChange('11.00', first.revision);
  const beforeStale = await state(event);
  assert.equal((await rsvpData(await order(first), 409)).code, 'STALE_REVISION');
  assert.deepEqual(await state(event), beforeStale);

  const second = await rsvpData(await view(event));
  const race = interceptRsvpBatch(db, () => priceChange('12.00', second.revision));
  assert.equal((await rsvpData(await order(second, race), 409)).code, 'STALE_REVISION');
  const afterRace = await state(event);
  assert.deepEqual(afterRace.responses, []);
  assert.deepEqual(afterRace.orders, []);
  assert.deepEqual(afterRace.guards, []);

  const latest = await rsvpData(await view(event));
  const saved = await rsvpData(await order(latest));
  assert.equal(saved.food.amount.totalAmount, '12.00');
  const headcount = await rsvpData(await save(event, guest, {
    rsvpStatus: 'GOING', guestCount: 2, expectedRevision: saved.expectedRevision,
  }));
  assert.deepEqual(headcount.food.foodOrders, saved.food.foodOrders);
});

test('R02 guards changes between unknown and partly priced paid orders', async (t) => {
  const { db, guest, grant, save, state, request } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  await seedR02Menu(db, event, [['r02-unknown', null], ['r02-free', 0]]);
  const unknown = { menuItemId: 'r02-unknown', quantity: 1 };
  const free = { menuItemId: 'r02-free', quantity: 1 };
  const order = (foodOrders, expectedRevision, confirmationToken) =>
    save(event, guest, { rsvpStatus: 'GOING', guestCount: 1, expectedRevision, foodOrders, confirmationToken });
  const paid = (value) => db.prepare('UPDATE event_responses SET is_paid = ? WHERE event_id = ?').bind(value, event.id).run();
  const first = await rsvpData(await order([unknown], null));
  await paid(1);
  const allUnknown = await state(event);
  assert.equal((await rsvpData(await order([unknown, free], first.expectedRevision), 409)).code, 'PAYMENT_RESET_REQUIRED');
  assert.deepEqual(await state(event), allUnknown);
  await paid(0);
  const review = await rsvpData(await organizerWrite(request, event, rsvpPath + '/preview', guest, {
    rsvpStatus: 'GOING', guestCount: 1, expectedRevision: first.expectedRevision, foodOrders: [unknown, free],
  }, 'POST'));
  const mixed = await rsvpData(await order([unknown, free], first.expectedRevision, review.confirmationToken));
  await paid(1);
  const partlyKnown = await state(event);
  assert.equal((await rsvpData(await order([unknown], mixed.expectedRevision), 409)).code, 'PAYMENT_RESET_REQUIRED');
  assert.deepEqual(await state(event), partlyKnown);
});

test('R02 guards unavailable and invalid food orders AC-010 AC-040', async (t) => {
  const { db, guest, grant, view, save, state } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  await db.prepare('UPDATE events SET enable_payment_tracking = 0 WHERE id = ?').bind(event.id).run();
  await seedR02Menu(db, event, [
    ['r02-available', 1050], ['r02-equal-price', 1050], ['r02-inactive', 1050, 0], ['r02-no-price', null],
  ]);
  await seedR02Menu(db, events.other, [['r02-foreign', 1050]]);
  const line = (menuItemId, quantity, notes) => ({ menuItemId, quantity, notes });
  const available = 'r02-available';
  const existing = line(available, 2, 'previous note');
  const going = { rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null };
  const first = await rsvpData(await save(event, guest, { ...going, foodOrders: [existing] }));
  const change = (foodOrders, overrides, database) =>
    save(event, guest, { ...going, expectedRevision: first.expectedRevision, guestCount: 2, foodOrders, ...overrides }, database);
  const before = await state(event);
  for (const orders of [[line('r02-foreign', 1)], [line('missing', 0)], [existing, line(available, 0)],
    [line(available, -1)], [line(available, 1.5)], [line(available, 1, {})], [line('r02-inactive', 1)]]) {
    assert.equal((await rsvpData(await change(orders), 422)).code, 'INVALID_MENU');
    assert.deepEqual(await state(event), before);
  }
  assert.equal((await rsvpData(await change([], { rsvpStatus: 'MAYBE', guestCount: 0 }), 422)).code, 'INVALID_MENU');
  assert.deepEqual(await state(event), before);

  const disableItem = () => db.prepare('UPDATE menu_items SET is_active = 0 WHERE id = ?').bind(available).run();
  const race = interceptRsvpBatch(db, disableItem);
  assert.equal((await rsvpData(await change([line(available, 3)], {}, race), 422)).code, 'INVALID_MENU');
  assert.deepEqual(await state(event), before);
  const inactive = await rsvpData(await view(event));
  assert.equal(inactive.food.menu.find(({ id }) => id === available).isActive, false);
  assert.deepEqual(inactive.food.foodOrders, [existing]);
  assert.equal((await rsvpData(await change([line(available, 3)]), 422)).code, 'INVALID_MENU');

  const setFood = (enabled) => db.prepare('UPDATE events SET enable_food_ordering = ? WHERE id = ?').bind(enabled, event.id).run();
  await setFood(0);
  assert.equal((await rsvpData(await view(event))).food, null);
  const disabled = await state(event);
  assert.equal((await rsvpData(await change([]), 422)).code, 'INVALID_MENU');
  assert.deepEqual(await state(event), disabled);
  const preserved = await rsvpData(await change(undefined));
  assert.equal(preserved.food, null);
  assert.deepEqual((await state(event)).orders, before.orders);
  await setFood(1);
  assert.deepEqual((await rsvpData(await view(event))).food.foodOrders, [existing]);

  const partial = [line(available, 1, 'reduced note')];
  const version = { expectedRevision: preserved.expectedRevision };
  const beforeFailure = await state(event);
  await db.prepare(`CREATE TRIGGER r02_ignore_order_update BEFORE UPDATE ON food_orders
    BEGIN SELECT RAISE(IGNORE); END`).run();
  assert.equal((await rsvpData(await change(partial, version), 500)).code, 'INTERNAL_ERROR');
  assert.deepEqual(await state(event), beforeFailure);
  await db.prepare('DROP TRIGGER r02_ignore_order_update').run();
  const reduced = await rsvpData(await change(partial, version));
  assert.deepEqual(reduced.food.foodOrders, partial);
  assert.equal(reduced.food.amount.totalAmount, '10.50');

  await db.prepare('UPDATE events SET enable_payment_tracking = 1 WHERE id = ?').bind(event.id).run();
  await db.prepare('UPDATE event_responses SET is_paid = 1 WHERE event_id = ?').bind(event.id).run();
  const paid = { expectedRevision: reduced.expectedRevision };
  const beforePayment = await state(event);
  for (const orders of [[], [line(available, 1, 'reduced note'), line('r02-no-price', 1)]]) {
    assert.equal((await rsvpData(await change(orders, paid), 409)).code, 'PAYMENT_RESET_REQUIRED');
    assert.deepEqual(await state(event), beforePayment);
  }
  const equalPrice = await rsvpData(await change([line('r02-equal-price', 1, 'same total')], paid));
  assert.equal(equalPrice.food.amount.totalAmount, '10.50');
  assert.equal((await state(event)).responses[0].is_paid, 1);
  assert.ok(equalPrice.food.menu.every(({ id }) => id !== available));
});

async function rsvpFixture(t) {
  const fixture = await accessFixture(t);
  const { db, login, request, read } = fixture;
  const [owner, guest, outsider] = await Promise.all(['owner', 'guest', 'outsider'].map(login));
  const grant = (event, actor = guest) => request('/api/events/share/' + event.token + '/access', { method: 'POST', headers: actor });
  const view = (event, actor = guest) => read(event, actor, rsvpPath);
  const save = (event, actor, body, database) => organizerWrite(request, event, rsvpPath, actor, body, 'PUT', database);
  const state = async (event) => ({
    event: await readEventRow(db, event),
    responses: (await db.prepare('SELECT * FROM event_responses WHERE event_id = ? ORDER BY user_id').bind(event.id).all()).results,
    orders: (await db.prepare(`SELECT food_orders.* FROM food_orders JOIN event_responses
      ON response_id = event_responses.id WHERE event_id = ? ORDER BY food_orders.id`).bind(event.id).all()).results,
    guards: (await db.prepare('SELECT * FROM mutation_guards').all()).results,
  });
  return { ...fixture, owner, guest, outsider, grant, view, save, state };
}

async function rsvpData(reply, status = 200) {
  const body = await reply.json();
  assert.equal(reply.status, status, JSON.stringify(body));
  assert.equal(reply.headers.get('cache-control'), 'private, no-store');
  return status === 200 ? body.data : body.error;
}

const paymentPath = '/my-payment';

test('P04 completion AC-037 warns with the current unpaid account count inside the write', async (t) => {
  const { db, owner, guest, outsider, grant, request, save, state, view } = await rsvpFixture(t);
  const event = events.public;
  const complete = (actor, body, database) => organizerWrite(request, event, '/complete', actor, body, 'POST', database);
  assert.equal((await grant(event)).status, 200);
  await seedR02Menu(db, event, [['p04-meal', 7000]]);
  const savedGuest = await rsvpData(await save(event, guest, { rsvpStatus: 'GOING', guestCount: 6, expectedRevision: null,
    foodOrders: [{ menuItemId: 'p04-meal', quantity: 1, notes: 'เก็บประวัติอาหาร' }] }));
  const savedOwner = await rsvpData(await save(event, owner, { rsvpStatus: 'GOING', guestCount: 4, expectedRevision: null }));
  await grant(event, outsider);
  const savedMaybe = await rsvpData(await save(event, outsider, { rsvpStatus: 'MAYBE', guestCount: 0, expectedRevision: null }));
  const close = await rsvpData(await organizerWrite(request, event, '/close', owner,
    { expectedRevision: savedMaybe.revision }, 'POST'));
  const input = { expectedRevision: close.revision };
  const before = await state(event);

  const warning = await rsvpData(await complete(owner, input), 409);
  assert.equal(warning.code, 'COMPLETION_CONFIRMATION_REQUIRED');
  assert.equal(warning.unpaidAccountCount, 2);
  assert.deepEqual(await state(event), before);
  assert.equal((await complete({ Origin: origin }, input)).status, 401);
  assert.equal((await complete(guest, { ...input, confirmUnpaid: 2 })).status, 403);
  assert.equal((await complete(owner, { ...input, confirmUnpaid: '2' })).status, 400);
  assert.equal((await rsvpData(await complete(owner, { expectedRevision: savedOwner.revision, confirmUnpaid: 2 }), 409)).code, 'STALE_REVISION');

  let paid;
  const race = interceptRsvpBatch(db, async () => {
    paid = await rsvpData(await organizerWrite(request, event, paymentPath, guest, {
      isPaid: true, paymentRevision: savedGuest.payment.paymentRevision,
    }));
  });
  const revised = await rsvpData(await complete(owner, { ...input, confirmUnpaid: 2 }, race), 409);
  assert.equal(revised.code, 'COMPLETION_CONFIRMATION_REQUIRED');
  assert.equal(revised.unpaidAccountCount, 1);
  const afterReview = await state(event);
  assert.deepEqual(afterReview.event, before.event);
  assert.deepEqual(afterReview.orders, before.orders);
  assert.equal(paid.payment.isPaid, true);

  const finished = await rsvpData(await complete(owner, { ...input, confirmUnpaid: 1 }));
  assert.deepEqual(pickLifecycle(finished), { effectiveStatus: 'COMPLETED', revision: close.revision + 1 });
  const terminal = await state(event);
  assert.deepEqual(terminal.responses, afterReview.responses);
  assert.deepEqual(terminal.orders, afterReview.orders);
  assert.equal((await complete(owner, { expectedRevision: finished.revision, confirmUnpaid: 1 })).status, 409);
  assert.equal((await save(event, guest, { rsvpStatus: 'MAYBE', expectedRevision: savedGuest.expectedRevision })).status, 409);
  assert.equal((await organizerWrite(request, event, paymentPath, guest, {
    isPaid: false, paymentRevision: paid.payment.paymentRevision,
  })).status, 409);
  const history = await rsvpData(await view(event));
  assert.equal(history.payment.isPaid, true);
  assert.equal(history.food.foodOrders[0].notes, 'เก็บประวัติอาหาร');
  assert.deepEqual(await state(event), terminal);
});

test('P04 completion AC-037 proceeds directly with disabled tracking, no GOING accounts, or no unpaid accounts', async (t) => {
  const { db, owner, request, save, state } = await rsvpFixture(t);
  const [event, other, empty] = [events.public, events.other, events.draft];
  await rsvpData(await save(event, owner, { rsvpStatus: 'GOING', guestCount: 3, expectedRevision: null }));
  await rsvpData(await save(other, owner, { rsvpStatus: 'GOING', guestCount: 2, expectedRevision: null }));
  await db.batch([
    db.prepare('UPDATE events SET status = ? WHERE id IN (?, ?, ?)').bind('CLOSED', event.id, other.id, empty.id),
    db.prepare('UPDATE events SET enable_payment_tracking = 0 WHERE id = ?').bind(event.id),
    db.prepare('UPDATE event_responses SET is_paid = 1 WHERE event_id = ?').bind(other.id),
  ]);
  for (const target of [event, other, empty]) {
    const before = await state(target);
    const complete = await organizerWrite(request, target, '/complete', owner, { expectedRevision: before.event.revision }, 'POST');
    assert.deepEqual(pickLifecycle(await rsvpData(complete)), { effectiveStatus: 'COMPLETED', revision: before.event.revision + 1 });
    assert.deepEqual((await state(target)).responses, before.responses);
  }
});

test('P04 summary AC-036 reads fresh whole-event text and filters private data for every role', async (t) => {
  const { db, owner, guest, outsider, grant, read, save, request } = await rsvpFixture(t);
  const event = events.public;
  const summary = (actor, section) => read(event, actor, '/summary?section=' + section);
  const text = (actor, section) => summary(actor, section).then(rsvpData).then((data) => data.text);

  assert.match(await text(owner, 'event'), /Published fixture/);
  assert.equal((await summary(undefined, 'event')).status, 401);
  await assertPrivateNotFound(await summary(guest, 'event'));
  await assertPrivateNotFound(await summary(outsider, 'bad'));
  for (const suffix of ['', '?section=bad', '?section=event&section=food']) {
    const result = await read(event, owner, '/summary' + suffix);
    assert.equal((await rsvpData(result, 400)).code, 'INVALID_REQUEST');
  }
  const emptyPayments = await text(owner, 'payments');
  assert.match(emptyPayments, /ยังไม่มีบัญชีที่ยืนยันเข้าร่วม/);
  assert.equal(emptyPayments.includes(event.title), false);
  assert.equal((await grant(event, guest)).status, 200);
  assert.equal((await grant(event, outsider)).status, 200);

  await seedR02Menu(db, event, [['p04-rice', 8051], ['p04-free', 0], ['p04-unknown', null]]);
  await db.batch([
    db.prepare(`UPDATE events SET restaurant_name = 'ร้านตัวอย่าง', restaurant_contact = 'private contact',
      payment_instructions = 'private payment instructions', location_name = 'สถานที่ตัวอย่าง',
      event_datetime = 1799513400000 WHERE id = ?`).bind(event.id),
    ...[['p04-rice', 'ข้าวผัด'], ['p04-free', 'น้ำเปล่า'], ['p04-unknown', 'ของหวาน']]
      .map(([id, name]) => db.prepare('UPDATE menu_items SET name = ? WHERE id = ?').bind(name, id)),
  ]);
  const guestSaved = await rsvpData(await save(event, guest, {
    rsvpStatus: 'GOING', guestCount: 3, expectedRevision: null, foodOrders: [
      { menuItemId: 'p04-rice', quantity: Number.MAX_SAFE_INTEGER, notes: 'private food note' },
      { menuItemId: 'p04-free', quantity: 1 }, { menuItemId: 'p04-unknown', quantity: 2 },
    ],
  }));
  await rsvpData(await save(event, owner, { rsvpStatus: 'GOING', guestCount: 2, expectedRevision: null }));
  await db.batch([
    db.prepare(`WITH RECURSIVE numbers(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM numbers WHERE n < 21)
      INSERT INTO users (id, line_user_id, display_name, created_at, updated_at)
      SELECT 'p04-extra-' || n, 'p04-extra-line-' || n, 'Private responder name', 1, 1 FROM numbers`),
    db.prepare(`INSERT INTO event_responses (id, event_id, user_id, rsvp_status, created_at, updated_at)
      SELECT id, ?, id, 'MAYBE', 1, 1 FROM users WHERE id LIKE 'p04-extra-%'`).bind(event.id),
  ]);

  const names = ['event', 'participants', 'food', 'payments'];
  const exported = await Promise.all(names.map((section) => text(owner, section)));
  assert.ok(exported[0].includes(event.title));
  assert.equal(exported[1].includes(event.title), false);
  assert.equal(exported[3].includes(event.title), false);
  assert.match(exported[0], /ร้านตัวอย่าง/);
  assert.match(exported[0], /สถานที่ตัวอย่าง/);
  assert.match(exported[0], /5 คน จาก 2 บัญชี/);
  assert.match(exported[1], /5 คน จาก 2 บัญชี/);
  assert.match(exported[1], /ยังไม่แน่ใจ 21 บัญชี/);
  assert.match(exported[2], /ข้าวผัด.*฿725169611999197185\.41/);
  assert.match(exported[2], /น้ำเปล่า.*฿0\.00/);
  assert.match(exported[2], /ของหวาน.*ยังไม่ระบุราคา/);
  assert.match(exported[2], /ยอดเฉพาะรายการที่ทราบราคา ฿725169611999197185\.41/);
  assert.match(exported[3], /แจ้งว่าจ่ายแล้ว 0 จาก 2 บัญชี/);
  for (const actor of [guest, outsider]) {
    assert.deepEqual(await Promise.all(names.map((section) => text(actor, section))), exported);
  }
  for (const value of ['owner', 'guest', 'Private responder name', 'private food note', 'private contact',
    'private payment instructions', 'p04-rice', 'p04-extra-', event.id, event.token, users.guest]) {
    assert.equal(exported.join('\n').includes(value), false, value);
  }

  await rsvpData(await organizerWrite(request, event, paymentPath, guest, {
    isPaid: true, paymentRevision: guestSaved.payment.paymentRevision,
  }));
  assert.match(await text(guest, 'payments'), /แจ้งว่าจ่ายแล้ว 1 จาก 2 บัญชี/);
  await db.prepare('UPDATE events SET title = ?, enable_food_ordering = 0, enable_payment_tracking = 0 WHERE id = ?')
    .bind('สรุปนัดหมายล่าสุด', event.id).run();
  assert.match(await text(owner, 'event'), /สรุปนัดหมายล่าสุด/);
  assert.equal(await text(guest, 'food'), null);
  assert.equal(await text(guest, 'payments'), null);
  await db.prepare('DELETE FROM event_access WHERE event_id = ? AND user_id = ?').bind(event.id, users.guest).run();
  await assertPrivateNotFound(await summary(guest, 'participants'));
});

test('P03 dashboard access AC-018 AC-039 scopes private notes and makes disabled data unavailable', async (t) => {
  const { db, owner, guest, outsider, grant, read, save, request } = await rsvpFixture(t);
  const event = events.public;
  const dashboard = (actor, target = event, query = '') => read(target, actor, '/dashboard' + query);
  assert.equal((await dashboard()).status, 401);
  await assertPrivateNotFound(await dashboard(guest));
  await assertPrivateNotFound(await dashboard(outsider, events.missing));
  await assertPrivateNotFound(await dashboard(outsider, event, '?cursor=bad'));
  assert.equal((await grant(event, guest)).status, 200);
  assert.equal((await grant(event, outsider)).status, 200);
  assert.equal((await rsvpData(await dashboard(outsider))).viewerRole, 'participant');
  assert.equal((await rsvpData(await dashboard(owner, events.draft))).viewerRole, 'organizer');

  await seedR02Menu(db, event, [['p03-private', 8250]]);
  for (const [actor, notes] of [[guest, 'guest note'], [owner, 'owner note']]) {
    await rsvpData(await save(event, actor, {
      rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null,
      foodOrders: [{ menuItemId: 'p03-private', quantity: 1, notes }],
    }));
  }
  await seedR02Menu(db, events.other, [['p03-foreign', 99]]);
  assert.equal((await grant(events.other, guest)).status, 200);
  await rsvpData(await save(events.other, guest, {
    rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null,
    foodOrders: [{ menuItemId: 'p03-foreign', quantity: 1, notes: 'foreign note' }],
  }));

  for (const [actor, guestNote, ownerNote] of [[owner, true, true], [guest, true, false], [outsider, false, false]]) {
    const data = await rsvpData(await dashboard(actor));
    const byName = Object.fromEntries(data.participants.items.map((row) => [row.displayName, row]));
    assert.equal(Object.hasOwn(byName.guest.foodOrders[0], 'notes'), guestNote);
    assert.equal(Object.hasOwn(byName.owner.foodOrders[0], 'notes'), ownerNote);
    if (guestNote) assert.equal(byName.guest.foodOrders[0].notes, 'guest note');
    if (ownerNote) assert.equal(byName.owner.foodOrders[0].notes, 'owner note');
    const raw = JSON.stringify(data);
    for (const value of [event.token, 'foreign note', 'p03-foreign', 'lineUserId', 'csrfToken', 'paymentRevision']) {
      assert.equal(raw.includes(value), false, value);
    }
  }

  await db.prepare('UPDATE events SET enable_food_ordering = 0, enable_payment_tracking = 0 WHERE id = ?').bind(event.id).run();
  const disabled = await rsvpData(await dashboard(owner));
  assert.equal(Object.hasOwn(disabled, 'food'), false);
  assert.equal(Object.hasOwn(disabled, 'payments'), false);
  assert.ok(disabled.participants.items.every((row) =>
    ['foodOrders', 'foodAmount', 'isPaid'].every((key) => !Object.hasOwn(row, key))));
  await db.prepare('UPDATE events SET enable_payment_tracking = 1 WHERE id = ?').bind(event.id).run();
  const paymentOnly = await rsvpData(await dashboard(owner));
  assert.ok(paymentOnly.participants.items.every((row) => Object.hasOwn(row, 'isPaid') && !Object.hasOwn(row, 'foodAmount')));
  await db.prepare('UPDATE events SET enable_food_ordering = 1, enable_payment_tracking = 1 WHERE id = ?').bind(event.id).run();
  assert.ok(JSON.stringify(await rsvpData(await dashboard(owner))).includes('guest note'));
  await db.prepare('DELETE FROM event_access WHERE event_id = ? AND user_id = ?').bind(event.id, users.guest).run();
  await assertPrivateNotFound(await dashboard(guest));
  assert.equal((await request('/api/auth/logout', { method: 'POST', headers: outsider })).status, 204);
  assert.equal((await dashboard(outsider)).status, 401);
});

test('P03 dashboard totals AC-014 AC-017 AC-029 AC-039 stay exact, whole-event and current across pages', async (t) => {
  const { db, owner, guest, grant, read, save, view, request } = await rsvpFixture(t);
  const event = events.public;
  const dashboard = (query = '', target = event) => read(target, owner, '/dashboard' + query).then(rsvpData);
  assert.deepEqual((await dashboard()).summary, {
    goingCount: '0', goingAccountCount: 0, maybeAccountCount: 0, notGoingAccountCount: 0, responseAccountCount: 0,
  });
  assert.deepEqual((await dashboard()).payments, {
    paidAccountCount: 0, unpaidAccountCount: 0, completionPercent: null,
  });
  assert.equal((await dashboard()).food.totalQuantity, '0');
  assert.deepEqual((await dashboard()).participants, { items: [], nextCursor: null });

  await seedR02Menu(db, event, [['p03-rice', 8051], ['p03-free', 0], ['p03-unknown', null], ['p03-legacy', 275]]);
  await grant(event);
  const guestSaved = await rsvpData(await save(event, guest, {
    rsvpStatus: 'GOING', guestCount: 2, expectedRevision: null, foodOrders: [
      { menuItemId: 'p03-rice', quantity: Number.MAX_SAFE_INTEGER },
      { menuItemId: 'p03-free', quantity: 1 },
      { menuItemId: 'p03-unknown', quantity: 3 },
    ],
  }));
  const ownerSaved = await rsvpData(await save(event, owner, { rsvpStatus: 'GOING', guestCount: 3, expectedRevision: null }));
  await db.batch([
    db.prepare(`INSERT INTO users (id, line_user_id, display_name, created_at, updated_at)
      VALUES ('p03-extra', 'p03-extra-line', 'Another responder', 1, 1)`),
    db.prepare(`INSERT INTO event_responses (id, event_id, user_id, rsvp_status, is_paid, created_at, updated_at)
      VALUES ('p03-maybe', ?, ?, 'MAYBE', 1, 1, 1), ('p03-no', ?, 'p03-extra', 'NOT_GOING', 1, 1, 1)`)
      .bind(event.id, users.outsider, event.id),
    db.prepare(`INSERT INTO food_orders (id, response_id, menu_item_id, quantity, notes, created_at, updated_at)
      VALUES ('p03-retained', 'p03-no', 'p03-legacy', 7, 'retained note', 1, 1)`),
  ]);

  const report = (input) => organizerWrite(request, event, paymentPath, guest, input);
  const beforePayment = await dashboard();
  assert.equal(beforePayment.payments.paidAccountCount, 0);
  const paid = await rsvpData(await report({ isPaid: true, paymentRevision: guestSaved.payment.paymentRevision }));
  assert.equal(paid.revision, ownerSaved.revision);
  const first = await dashboard('?limit=2');
  assert.deepEqual(first.summary, {
    goingCount: '5', goingAccountCount: 2, maybeAccountCount: 1, notGoingAccountCount: 1, responseAccountCount: 4,
  });
  assert.deepEqual(first.payments, { paidAccountCount: 1, unpaidAccountCount: 1, completionPercent: 50 });
  assert.deepEqual(first.food, {
    items: [
      { menuItemId: 'p03-rice', name: 'p03-rice', quantity: '9007199254740991', knownAmount: '725169611999197185.41' },
      { menuItemId: 'p03-free', name: 'p03-free', quantity: '1', knownAmount: '0.00' },
      { menuItemId: 'p03-unknown', name: 'p03-unknown', quantity: '3', knownAmount: null },
    ],
    totalQuantity: '9007199254740995', knownSubtotal: '725169611999197185.41', unknownItemCount: 1,
  });
  assert.ok(first.participants.nextCursor);
  const second = await dashboard('?limit=2&cursor=' + first.participants.nextCursor);
  assert.equal(second.participants.nextCursor, null);
  const rows = [...first.participants.items, ...second.participants.items];
  assert.equal(new Set(rows.map(({ id }) => id)).size, 4);
  assert.equal(rows.find(({ displayName }) => displayName === 'guest').isPaid, true);
  assert.equal(rows.find(({ displayName }) => displayName === 'guest').foodAmount.totalAmount, null);
  assert.equal(rows.find(({ displayName }) => displayName === 'owner').isPaid, false);
  assert.ok(rows.filter(({ rsvpStatus }) => rsvpStatus !== 'GOING').every((row) => !Object.hasOwn(row, 'isPaid')));
  for (const key of ['summary', 'food', 'payments']) assert.deepEqual(second[key], first[key]);
  for (const query of ['?limit=0', '?limit=51', '?limit=1&limit=2', '?cursor=bad', '?cursor=']) {
    assert.equal((await rsvpData(await read(event, owner, '/dashboard' + query), 400)).code, 'INVALID_REQUEST');
  }
  assert.equal((await rsvpData(await read(events.other, owner, '/dashboard?cursor=' + first.participants.nextCursor), 400)).code, 'INVALID_REQUEST');

  const updatedRsvp = await rsvpData(await save(event, owner, {
    rsvpStatus: 'GOING', guestCount: 4, expectedRevision: ownerSaved.expectedRevision,
  }));
  assert.equal((await dashboard()).summary.goingCount, '6');
  const priceProposal = { price: '80.52', expectedRevision: updatedRsvp.revision };
  const pricePath = '/menu/p03-rice';
  const priceReview = await rsvpData(await organizerWrite(request, event, pricePath + '/preview', owner, priceProposal, 'POST'));
  await rsvpData(await organizerWrite(request, event, pricePath, owner, { ...priceProposal, confirmationToken: priceReview.confirmationToken }));
  const current = await dashboard();
  assert.equal(current.food.knownSubtotal, '725259683991744595.32');
  assert.equal(current.payments.paidAccountCount, 0);

  const reset = await rsvpData(await view(event, guest));
  const repaid = await rsvpData(await report({ isPaid: true, paymentRevision: reset.payment.paymentRevision }));
  assert.deepEqual((await dashboard()).payments, { paidAccountCount: 1, unpaidAccountCount: 1, completionPercent: 50 });
  const leaving = { rsvpStatus: 'NOT_GOING', guestCount: 0, expectedRevision: repaid.expectedRevision };
  const impact = await rsvpData(await organizerWrite(request, event, rsvpPath + '/preview', guest, leaving, 'POST'));
  assert.deepEqual([impact.resetsPaid, impact.removesOrders], [true, true]);
  const departed = await rsvpData(await save(event, guest, {
    ...leaving, confirmOrderRemoval: true, confirmationToken: impact.confirmationToken,
  }));
  assert.equal(departed.response.rsvpStatus, 'NOT_GOING');
  const afterDeparture = await dashboard();
  assert.deepEqual(afterDeparture.summary, {
    goingCount: '4', goingAccountCount: 1, maybeAccountCount: 1, notGoingAccountCount: 2, responseAccountCount: 4,
  });
  assert.deepEqual(afterDeparture.food, { items: [], totalQuantity: '0', knownSubtotal: '0.00', unknownItemCount: 0 });
  assert.deepEqual(afterDeparture.payments, { paidAccountCount: 0, unpaidAccountCount: 1, completionPercent: 0 });

  await seedR02Menu(db, events.other, [['p03-only-unknown', null]]);
  await rsvpData(await save(events.other, owner, {
    rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null,
    foodOrders: [{ menuItemId: 'p03-only-unknown', quantity: 4 }],
  }));
  assert.deepEqual((await dashboard('', events.other)).food, {
    items: [{ menuItemId: 'p03-only-unknown', name: 'p03-only-unknown', quantity: '4', knownAmount: null }],
    totalQuantity: '4', knownSubtotal: null, unknownItemCount: 1,
  });
});

test('P03 dashboard payment percentages preserve partial completion near either endpoint', async (t) => {
  const { db, owner, read } = await rsvpFixture(t);
  const event = events.public;
  await db.batch([
    db.prepare(`WITH RECURSIVE numbers(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM numbers WHERE n < 200)
      INSERT INTO users (id, line_user_id, display_name, created_at, updated_at)
      SELECT 'p03-percent-' || n, 'p03-line-' || n, 'Synthetic responder', 1, 1 FROM numbers`),
    db.prepare(`INSERT INTO event_responses (id, event_id, user_id, rsvp_status, guest_count, is_paid, created_at, updated_at)
      SELECT id, ?, id, 'GOING', 1, id <> 'p03-percent-200', 1, 1 FROM users WHERE id LIKE 'p03-percent-%'`).bind(event.id),
  ]);
  const readDashboard = () => read(event, owner, '/dashboard').then(rsvpData);
  assert.deepEqual((await readDashboard()).payments, { paidAccountCount: 199, unpaidAccountCount: 1, completionPercent: 99.5 });
  await db.prepare('UPDATE event_responses SET is_paid = 1 - is_paid WHERE event_id = ?').bind(event.id).run();
  assert.deepEqual((await readDashboard()).payments, { paidAccountCount: 1, unpaidAccountCount: 199, completionPercent: 0.5 });
});

test('P02 own AC-019 AC-020 AC-021 AC-028 AC-031 AC-039 reports only the eligible owner’s saved payment', async (t) => {
  const { db, owner, guest, outsider, grant, save, view, state, request } = await rsvpFixture(t);
  const event = events.public;
  const report = (actor, input) => organizerWrite(request, event, paymentPath, actor, input);
  const pay = { isPaid: true, paymentRevision: 0 };
  const payment = (isPaid, paymentRevision, paymentUpdatedAt) => ({ isPaid, paymentRevision, paymentUpdatedAt });
  assert.equal((await grant(event)).status, 200);

  const empty = await state(event);
  await assertPrivateNotFound(await report(outsider, pay));
  assert.equal((await rsvpData(await report(guest, pay), 403)).code, 'PAYMENT_INELIGIBLE');
  assert.equal((await rsvpData(await view(event))).payment, null);
  assert.deepEqual(await state(event), empty);

  await seedR02Menu(db, event, [['p02-unknown', null], ['p02-free', 0]]);
  await rsvpData(await save(event, guest, { rsvpStatus: 'MAYBE', guestCount: 0, expectedRevision: null }));
  assert.equal((await rsvpData(await report(guest, pay), 403)).code, 'PAYMENT_INELIGIBLE');
  let current = await rsvpData(await view(event));
  assert.equal(current.payment, null);
  await db.prepare("UPDATE event_responses SET rsvp_status = 'GOING', guest_count = 1 WHERE event_id = ?").bind(event.id).run();
  assert.equal((await rsvpData(await report(guest, pay), 403)).code, 'PAYMENT_INELIGIBLE');
  assert.equal((await rsvpData(await view(event))).payment, null);
  await rsvpData(await save(event, guest, { rsvpStatus: 'GOING', guestCount: 1, expectedRevision: current.expectedRevision,
    foodOrders: [{ menuItemId: 'p02-free', quantity: 1 }] }));
  await rsvpData(await save(event, owner, { rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null,
    foodOrders: [{ menuItemId: 'p02-unknown', quantity: 1 }] }));
  const initial = await state(event);
  for (const actor of [owner, guest]) {
    const before = await rsvpData(await view(event, actor));
    assert.equal(before.food.amount.totalAmount, actor === owner ? null : '0.00');
    assert.deepEqual(before.payment, payment(false, 0, null));
    assert.equal((await rsvpData(await report(actor, { ...pay, userId: actor === owner ? users.guest : users.owner }), 400)).code, 'INVALID_REQUEST');
  }
  assert.equal((await rsvpData(await report({ ...guest, Origin: origin + '.example' }, pay), 403)).code, 'INVALID_ORIGIN');
  assert.equal((await rsvpData(await report({ ...guest, 'X-CSRF-Token': owner['X-CSRF-Token'] }, pay), 403)).code, 'INVALID_CSRF');
  for (const input of [{ isPaid: true }, { ...pay, isPaid: 1 }, { ...pay, paymentRevision: -1 }, { ...pay, paymentRevision: 0.5 }]) {
    assert.equal((await rsvpData(await report(guest, input), 400)).code, 'INVALID_REQUEST');
  }
  assert.deepEqual(await state(event), initial);

  const paid = await rsvpData(await report(guest, pay));
  assert.deepEqual(paid.payment, payment(true, 1, paid.payment.paymentUpdatedAt));
  assert.ok(Number.isFinite(Date.parse(paid.payment.paymentUpdatedAt)));
  assert.equal(paid.expectedRevision, initial.responses[1].updated_at);
  assert.equal(paid.revision, initial.event.revision);
  const paidState = await state(event);
  assert.deepEqual(paidState.responses[0], initial.responses[0]);
  assert.equal(paidState.responses[1].payment_updated_at, Date.parse(paid.payment.paymentUpdatedAt));
  assert.deepEqual((await rsvpData(await report(guest, { ...pay, paymentRevision: 1 }))).payment, paid.payment);
  assert.equal((await rsvpData(await report(guest, pay), 409)).code, 'STALE_PAYMENT_REVISION');
  assert.deepEqual(await state(event), paidState);

  await db.prepare("UPDATE events SET response_deadline = 1 WHERE id = ?").bind(event.id).run();
  const unpaid = await rsvpData(await report(guest, { isPaid: false, paymentRevision: 1 }));
  assert.equal(unpaid.effectiveStatus, 'CLOSED');
  assert.deepEqual(unpaid.payment, payment(false, 2, unpaid.payment.paymentUpdatedAt));
  assert.ok(Date.parse(unpaid.payment.paymentUpdatedAt) > Date.parse(paid.payment.paymentUpdatedAt));

  await db.prepare("UPDATE events SET status = 'CLOSED', response_deadline = NULL WHERE id = ?").bind(event.id).run();
  const unknown = await rsvpData(await report(owner, pay));
  assert.equal(unknown.effectiveStatus, 'CLOSED');
  assert.deepEqual(unknown.payment, payment(true, 1, unknown.payment.paymentUpdatedAt));
  const closed = await state(event);
  await db.prepare('UPDATE events SET enable_payment_tracking = 0 WHERE id = ?').bind(event.id).run();
  assert.equal((await rsvpData(await view(event, owner))).payment, null);
  assert.equal((await rsvpData(await report(owner, { isPaid: false, paymentRevision: 1 }), 403)).code, 'PAYMENT_DISABLED');
  assert.deepEqual((await state(event)).responses, closed.responses);
  await db.prepare('UPDATE events SET enable_payment_tracking = 1 WHERE id = ?').bind(event.id).run();
  for (const status of ['COMPLETED', 'CANCELLED']) {
    await db.prepare('UPDATE events SET status = ? WHERE id = ?').bind(status, event.id).run();
    current = await rsvpData(await view(event, owner));
    assert.equal(current.effectiveStatus, status);
    assert.deepEqual(current.payment, unknown.payment);
    assert.equal((await rsvpData(await report(owner, { isPaid: false, paymentRevision: 1 }), 409)).code, 'PAYMENT_CLOSED');
    assert.deepEqual((await state(event)).responses, closed.responses);
  }
});

test('P02 concurrent AC-041 AC-047 rechecks eligibility and serializes payment and price changes', { timeout: 15_000 }, async (t) => {
  const { db, owner, guest, grant, save, request, state, view } = await rsvpFixture(t);
  const event = events.public;
  const item = 'p02-price-race';
  const pay = (revision, database, isPaid = true) =>
    organizerWrite(request, event, paymentPath, guest, { isPaid, paymentRevision: revision }, 'PATCH', database);
  const setTracking = (tracking) => db.prepare('UPDATE events SET enable_payment_tracking = ? WHERE id = ?')
    .bind(tracking, event.id).run();
  const expectedError = async (response, status, code) => assert.equal((await rsvpData(response, status)).code, code);
  assert.equal((await grant(event)).status, 200);
  await seedR02Menu(db, event, [[item, null]]);
  await rsvpData(await save(event, guest, { rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null,
    foodOrders: [{ menuItemId: item, quantity: 1 }] }));
  const baseline = await state(event);
  const suffix = '/menu/' + item;
  const freePrice = { expectedRevision: baseline.event.revision, price: '0.00' };
  const preview = (proposal) => organizerWrite(request, event, suffix + '/preview', owner, proposal, 'POST');
  const apply = (proposal, confirmationToken, database) =>
    organizerWrite(request, event, suffix, owner, { ...proposal, confirmationToken }, 'PATCH', database);

  await assertPrivateNotFound(await pay(0, interceptRsvpBatch(db, () =>
    db.prepare('DELETE FROM event_access WHERE event_id = ? AND user_id = ?').bind(event.id, users.guest).run())));
  assert.deepEqual((await state(event)).responses, baseline.responses);
  assert.equal((await grant(event)).status, 200);
  const revokeGuest = db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ?');
  await expectedError(await pay(0, interceptRsvpBatch(db, () => revokeGuest.bind(Date.now(), users.guest).run())),
    401, 'UNAUTHENTICATED');
  assert.deepEqual((await state(event)).responses, baseline.responses);
  await revokeGuest.bind(null, users.guest).run();
  await expectedError(await pay(0, interceptRsvpBatch(db, () => setTracking(0))), 403, 'PAYMENT_DISABLED');
  assert.deepEqual((await state(event)).responses, baseline.responses);
  await setTracking(1);
  await expectedError(await pay(0, interceptRsvpBatch(db, () =>
    db.prepare('DELETE FROM food_orders WHERE id = ?').bind(baseline.orders[0].id).run())), 403, 'PAYMENT_INELIGIBLE');
  assert.deepEqual((await state(event)).responses, baseline.responses);
  const order = baseline.orders[0];
  await db.prepare(`INSERT INTO food_orders (id,response_id,menu_item_id,quantity,notes,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?)`).bind(order.id, order.response_id, order.menu_item_id, order.quantity, order.notes,
    order.created_at, order.updated_at).run();

  const holdWrite = Promise.withResolvers();
  const continueWrite = Promise.withResolvers();
  const paused = pay(0, interceptRsvpBatch(db, async () => {
    holdWrite.resolve();
    await continueWrite.promise;
  }));
  const reachedWrite = await Promise.race([holdWrite.promise.then(() => true), paused.then(() => false)]);
  assert.equal(reachedWrite, true, 'payment request must reach the guarded write');
  try {
    assert.equal((await rsvpData(await pay(0))).payment.isPaid, true);
  } finally {
    continueWrite.resolve();
  }
  await expectedError(await paused, 409, 'STALE_PAYMENT_REVISION');
  assert.deepEqual((await state(event)).responses.map((row) => [row.is_paid, row.payment_revision]), [[1, 1]]);

  await rsvpData(await pay(1, db, false));
  const firstReview = await rsvpData(await preview(freePrice));
  assert.deepEqual([firstReview.previousPrice, firstReview.price, firstReview.affectedPaidCount], [null, '0.00', 0]);
  const paymentWins = interceptRsvpBatch(db, async () => {
    const saved = await rsvpData(await pay(2));
    assert.equal(saved.payment.isPaid, true);
  });
  await expectedError(await apply(freePrice, firstReview.confirmationToken, paymentWins), 409, 'STALE_CONFIRMATION');
  const afterPayment = await state(event);
  assert.equal((await rsvpData(await view(event))).food.amount.totalAmount, null);
  assert.deepEqual(afterPayment.responses.map((row) => [row.is_paid, row.payment_revision]), [[1, 3]]);
  assert.deepEqual(afterPayment.guards, []);

  const freshReview = await rsvpData(await preview(freePrice));
  assert.equal(freshReview.affectedPaidCount, 1);
  const free = await rsvpData(await apply(freePrice, freshReview.confirmationToken));
  const reset = await rsvpData(await view(event));
  assert.equal(reset.food.amount.totalAmount, '0.00');
  assert.deepEqual([reset.payment.isPaid, reset.payment.paymentRevision], [false, 4]);
  assert.ok(Date.parse(reset.paymentResetAt) > afterPayment.responses[0].payment_updated_at);
  assert.equal(reset.paymentResetAt, reset.payment.paymentUpdatedAt);

  await rsvpData(await pay(4));
  const newPrice = { expectedRevision: free.revision, price: '90.00' };
  const secondReview = await rsvpData(await preview(newPrice));
  const priceWins = interceptRsvpBatch(db, async () => {
    await rsvpData(await apply(newPrice, secondReview.confirmationToken));
  });
  await expectedError(await pay(5, priceWins), 409, 'STALE_PAYMENT_REVISION');
  const afterPrice = await state(event);
  const refreshed = await rsvpData(await view(event));
  assert.equal(refreshed.food.amount.totalAmount, '90.00');
  assert.deepEqual(afterPrice.responses.map((row) => [row.is_paid, row.payment_revision]), [[0, 6]]);
  assert.equal(refreshed.paymentResetAt, refreshed.payment.paymentUpdatedAt);
  assert.deepEqual(afterPrice.guards, []);

  const failedBatch = {
    prepare: db.prepare.bind(db),
    batch: (statements) => db.batch([...statements,
      db.prepare("INSERT INTO mutation_guards (operation_id, ok) VALUES ('p02-rollback', 0)")]),
  };
  assert.equal((await pay(6, failedBatch)).status, 500);
  assert.deepEqual(await state(event), afterPrice);
});

test('R01 access AC-013 requires an authorized session and protects foreign response fields', async (t) => {
  const { db, owner, guest, outsider, grant, read, view, save, state } = await rsvpFixture(t);
  const event = events.public;
  const input = { rsvpStatus: 'GOING', guestCount: 2, expectedRevision: null };
  const before = await state(event);
  assert.equal((await read(event, undefined, rsvpPath)).status, 401);
  assert.equal((await save(event, { Origin: origin }, input)).status, 401);
  await assertPrivateNotFound(await view(event, guest));
  await assertPrivateNotFound(await save(event, outsider, input));
  await assertPrivateNotFound(await save(event, outsider, { userId: users.owner }));
  assert.equal((await grant(event)).status, 200);
  const locationUrl = 'https://example.invalid/venue';
  await db.prepare("UPDATE events SET location_url = ?, restaurant_name = 'ร้านอาหาร' WHERE id = ?")
    .bind(locationUrl, event.id).run();
  assert.equal((await rsvpData(await view(event))).locationName, locationUrl);
  await db.prepare('UPDATE events SET location_url = NULL, restaurant_name = NULL WHERE id = ?').bind(event.id).run();
  assert.equal((await rsvpData(await view(event))).response, null);
  assert.equal((await rsvpData(await view(event, owner))).response, null);
  for (const field of ['id', 'userId', 'organizerId', 'eventId', 'responseId', 'paymentRevision', 'isPaid', 'foodOrders', 'confirmReset']) {
    assert.equal((await rsvpData(await save(event, guest, { ...input, [field]: users.owner }), 400)).code, 'INVALID_REQUEST');
  }
  for (const [headers, code] of [
    [{ ...guest, Origin: origin + '.example' }, 'INVALID_ORIGIN'],
    [{ ...guest, 'X-CSRF-Token': owner['X-CSRF-Token'] }, 'INVALID_CSRF'],
  ]) assert.equal((await rsvpData(await save(event, headers, input), 403)).code, code);
  assert.deepEqual(await state(event), before);

  assert.equal((await save(event, guest, input)).status, 200);
  const reply = await view(event, owner);
  const raw = await reply.text();
  assert.equal(JSON.parse(raw).data.response, null);
  assert.equal(JSON.parse(raw).data.summary.goingCount, 2);
  for (const value of [users.guest, users.owner, event.token, 'line_user_id', 'paymentRevision']) {
    assert.ok(!raw.includes(value));
  }
  assert.equal((await db.prepare('SELECT user_id FROM event_responses WHERE event_id = ?').bind(event.id).first()).user_id, users.guest);
});

test('R01 RSVP AC-012 AC-014 AC-029 saves all statuses with exact own counts and monotonic versions', async (t) => {
  const { db, owner, guest, grant, view, save, state, request } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  await db.prepare('UPDATE events SET max_guests_per_response = 3, enable_payment_tracking = 0 WHERE id = ?').bind(event.id).run();
  const before = await state(event);
  const input = { rsvpStatus: 'GOING', guestCount: 2, expectedRevision: null };
  for (const guestCount of [undefined, 0, -1, 1.5, '2', 4, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal((await rsvpData(await save(event, guest, { ...input, guestCount }), 422)).code, 'VALIDATION_FAILED');
  }
  assert.equal((await rsvpData(await save(event, guest, { ...input, rsvpStatus: 'UNKNOWN' }), 422)).code, 'VALIDATION_FAILED');
  assert.equal((await rsvpData(await save(event, guest, { rsvpStatus: 'MAYBE', guestCount: 2, expectedRevision: null }), 422)).code, 'VALIDATION_FAILED');
  await db.prepare('UPDATE events SET allow_additional_guests = 0 WHERE id = ?').bind(event.id).run();
  assert.equal((await rsvpData(await save(event, guest, input), 422)).code, 'VALIDATION_FAILED');
  await db.prepare('UPDATE events SET allow_additional_guests = 1 WHERE id = ?').bind(event.id).run();
  assert.deepEqual(await state(event), before);

  const saved = await rsvpData(await save(event, guest, input));
  assert.equal(saved.response.rsvpStatus, 'GOING');
  assert.equal(saved.response.guestCount, 2);
  assert.equal(saved.response.createdAt, saved.response.updatedAt);
  assert.equal(saved.revision, 1);
  assert.deepEqual(await rsvpData(await save(event, guest, input)), saved);
  const combined = await rsvpData(await save(event, owner, { ...input, guestCount: 3 }));
  assert.deepEqual(combined.summary, { goingCount: 5, goingAccountCount: 2, maxParticipants: null });
  const guestRow = (await state(event)).responses.find((row) => row.user_id === users.guest);
  const future = Date.now() + 60_000;
  await db.prepare('UPDATE event_responses SET updated_at = ? WHERE id = ?').bind(future, guestRow.id).run();
  const reviewed = await rsvpData(await view(event));
  assert.equal(reviewed.expectedRevision, future);
  const maybe = await rsvpData(await save(event, guest, { rsvpStatus: 'MAYBE', guestCount: 0, expectedRevision: future }));
  assert.equal(maybe.expectedRevision, future + 1);
  assert.equal(maybe.response.createdAt, saved.response.createdAt);
  assert.equal(maybe.response.rsvpStatus, 'MAYBE');
  assert.equal(maybe.response.guestCount, 0);
  const declined = await rsvpData(await save(event, guest, { rsvpStatus: 'NOT_GOING', guestCount: 0, expectedRevision: maybe.expectedRevision }));
  assert.equal(declined.response.rsvpStatus, 'NOT_GOING');
  assert.deepEqual(declined.summary, { goingCount: 3, goingAccountCount: 1, maxParticipants: null });
  assert.equal((await state(event)).responses.length, 2);
  const joined = await rsvpData(await request('/api/events?view=joined', { headers: guest }));
  assert.deepEqual(joined.items.map(({ goingCount, rsvpStatus, isPaid }) => ({ goingCount, rsvpStatus, isPaid })),
    [{ goingCount: 3, rsvpStatus: 'NOT_GOING', isPaid: null }]);
});

test('R01 RSVP AC-012 rechecks an identical retry after the request body arrives', { timeout: 10_000 }, async (t) => {
  const { guest, grant, save, view, request, state } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  const input = { rsvpStatus: 'GOING', guestCount: 2, expectedRevision: null };
  const saved = await rsvpData(await save(event, guest, input));
  const payload = new TextEncoder().encode(JSON.stringify(input));
  const reading = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const body = new ReadableStream({
    async pull(controller) {
      reading.resolve();
      await resume.promise;
      controller.enqueue(payload);
      controller.close();
    },
  }, { highWaterMark: 0 });
  const retry = request('/api/events/' + event.id + rsvpPath, {
    method: 'PUT', duplex: 'half', body,
    headers: { ...guest, 'Content-Type': 'application/json', 'Content-Length': String(payload.byteLength) },
  });
  let after;
  try {
    await Promise.race([reading.promise, retry.then(() => assert.fail('Expected the retry to read its body'))]);
    await rsvpData(await save(event, guest, { ...input, guestCount: 1, expectedRevision: saved.expectedRevision }));
    after = await state(event);
  } finally {
    resume.resolve();
  }
  assert.equal((await rsvpData(await retry, 409)).code, 'STALE_REVISION');
  assert.equal((await rsvpData(await view(event))).response.guestCount, 1);
  assert.deepEqual(await state(event), after);
});

function interceptRsvpBatch(db, beforeBatch) {
  return {
    prepare: db.prepare.bind(db),
    async batch(statements) {
      await beforeBatch();
      return db.batch(statements);
    },
  };
}

test('R03 concurrent duplicate and conflicting own edits AC-012 AC-013', { timeout: 10_000 }, async (t) => {
  const { db, owner, guest, outsider, grant, view, save, state, request } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  await seedR02Menu(db, event, [['r03-rice', 1000]]);
  const initial = await rsvpData(await save(event, guest, {
    rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null,
  }));
  await db.prepare('UPDATE event_responses SET updated_at = ? WHERE event_id = ?')
    .bind(Date.now() + 60_000, event.id).run();
  const first = await rsvpData(await view(event));
  const order = (quantity, notes = null) => [{ menuItemId: 'r03-rice', quantity, notes }];
  const edit = (previous, guestCount, foodOrders) => ({
    rsvpStatus: 'GOING', guestCount, foodOrders,
    expectedRevision: previous.expectedRevision, expectedEventRevision: previous.revision,
  });
  async function reviewed(input) {
    const { confirmationToken } = await rsvpData(await organizerWrite(request, event, rsvpPath + '/preview', guest, input, 'POST'));
    return { ...input, confirmationToken };
  }

  async function race(firstEdit, secondEdit) {
    const ready = Promise.withResolvers();
    const resume = Promise.withResolvers();
    const pausedDb = interceptRsvpBatch(db, () => {
      ready.resolve();
      return resume.promise;
    });
    const delayed = save(event, guest, secondEdit, pausedDb);
    let winner;
    try {
      await Promise.race([ready.promise, delayed.then(() => assert.fail('Edit never reached the guarded batch'))]);
      winner = await rsvpData(await save(event, guest, firstEdit));
    } finally {
      resume.resolve();
    }
    return { winner, delayed: await delayed };
  }

  const input = await reviewed(edit(first, 2, order(2)));
  const duplicate = await race(input, input);
  assert.equal((await rsvpData(duplicate.delayed, 409)).code, 'STALE_CONFIRMATION');
  assert.deepEqual(await rsvpData(await save(event, guest, { ...input, confirmationToken: undefined })), duplicate.winner);
  assert.deepEqual(await rsvpData(await view(event)), duplicate.winner);
  const afterDuplicate = await state(event);
  assert.equal(duplicate.winner.response.createdAt, initial.response.createdAt);
  assert.equal(duplicate.winner.expectedRevision, first.expectedRevision + 1);
  assert.equal(afterDuplicate.responses.length, 1);
  assert.equal(afterDuplicate.responses[0].updated_at, duplicate.winner.expectedRevision);
  assert.equal(afterDuplicate.event.revision, first.revision + 1);
  assert.equal(afterDuplicate.orders.length, 1);
  assert.equal(afterDuplicate.orders[0].response_id, afterDuplicate.responses[0].id);
  assert.equal(afterDuplicate.orders[0].quantity, 2);

  const conflict = await race(await reviewed(edit(duplicate.winner, 3, order(3, 'winner'))),
    await reviewed(edit(duplicate.winner, 3, order(3, 'contender'))));
  assert.equal((await rsvpData(conflict.delayed, 409)).code, 'STALE_REVISION');
  assert.deepEqual(await rsvpData(await view(event)), conflict.winner);
  const final = await state(event);
  assert.equal(final.event.revision, first.revision + 2);
  assert.equal(final.responses.length, 1);
  assert.equal(final.responses[0].guest_count, 3);
  assert.equal(final.orders.length, 1);
  assert.equal(final.orders[0].quantity, 3);
  assert.equal(final.orders[0].notes, 'winner');
  assert.deepEqual(final.guards, []);

  const ownerSaved = await rsvpData(await save(event, owner, edit({
    expectedRevision: null, revision: conflict.winner.revision,
  }, 1, order(1, 'organizer order'))));
  const beforeForgery = await state(event);
  const ownerResponse = beforeForgery.responses.find(({ user_id }) => user_id === users.owner);
  assert.ok(ownerResponse);
  assert.ok(beforeForgery.orders.some(({ response_id, notes }) => response_id === ownerResponse.id && notes === 'organizer order'));
  const forged = {
    ...edit({ ...conflict.winner, revision: ownerSaved.revision }, 4, order(4)),
    responseId: ownerResponse.id,
  };
  assert.equal((await rsvpData(await save(event, guest, forged), 400)).code, 'INVALID_REQUEST');
  await assertPrivateNotFound(await save(event, outsider, edit(conflict.winner, 3, order(3, 'winner'))));
  assert.deepEqual(await state(event), beforeForgery);
});

test('R01 capacity AC-011 AC-012 AC-014 AC-015 AC-045 serializes independent saves and same-account edits', { timeout: 10_000 }, async (t) => {
  const { db, owner, guest, outsider, grant, view, save, state } = await rsvpFixture(t);
  const event = events.public;
  for (const actor of [guest, outsider]) assert.equal((await grant(event, actor)).status, 200);
  await db.prepare('UPDATE events SET max_participants = 5, enable_payment_tracking = 0 WHERE id = ?').bind(event.id).run();

  async function race(first, second) {
    const gate = Promise.withResolvers();
    let arrivals = 0;
    const racingDb = interceptRsvpBatch(db, async () => {
      if (++arrivals === 2) gate.resolve();
      await gate.promise;
    });
    const replies = await Promise.all([first(racingDb), second(racingDb)]);
    assert.equal(arrivals, 2);
    return replies;
  }

  const going = (guestCount, expectedRevision = null) => ({ rsvpStatus: 'GOING', guestCount, expectedRevision });
  const fit = await race((database) => save(event, owner, going(2), database), (database) => save(event, guest, going(3), database));
  assert.deepEqual(fit.map(({ status }) => status), [200, 200]);
  const full = await rsvpData(await view(event));
  assert.deepEqual(full.summary, { goingCount: 5, goingAccountCount: 2, maxParticipants: 5 });
  assert.equal(full.revision, 2);
  assert.equal((await rsvpData(await save(event, guest, going(3, full.expectedRevision)))).revision, 2);
  assert.equal((await rsvpData(await save(event, guest, going(4, full.expectedRevision)), 409)).code, 'CAPACITY_EXCEEDED');

  const two = await rsvpData(await save(event, guest, going(2, full.expectedRevision)));
  assert.equal(two.summary.goingCount, 4);
  const last = await race(
    (database) => save(event, guest, going(3, two.expectedRevision), database),
    (database) => save(event, outsider, going(1), database),
  );
  assert.deepEqual(last.map(({ status }) => status).sort(), [200, 409]);
  assert.equal((await rsvpData(last.find(({ status }) => status === 409), 409)).code, 'CAPACITY_EXCEEDED');
  const latest = await rsvpData(await view(event));
  assert.equal(latest.summary.goingCount, 5);
  assert.equal(latest.revision, 4);
  const conflict = await race(
    (database) => save(event, guest, going(1, latest.expectedRevision), database),
    (database) => save(event, guest, { rsvpStatus: 'MAYBE', guestCount: 0, expectedRevision: latest.expectedRevision }, database),
  );
  assert.deepEqual(conflict.map(({ status }) => status).sort(), [200, 409]);
  assert.equal((await rsvpData(conflict.find(({ status }) => status === 409), 409)).code, 'STALE_REVISION');
  const after = await state(event);
  assert.equal(after.event.revision, 5);
  assert.deepEqual(after.guards, []);
  assert.deepEqual(after.orders, []);
});

test('R01 capacity AC-045 keeps the maximum exact integer total and rereads settings in the write', async (t) => {
  const { db, owner, guest, grant, view, save, state } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  const going = (guestCount, expectedRevision = null) => ({ rsvpStatus: 'GOING', guestCount, expectedRevision });
  assert.equal((await rsvpData(await save(event, owner, going(Number.MAX_SAFE_INTEGER - 1)))).summary.goingCount, Number.MAX_SAFE_INTEGER - 1);
  const finalSeat = await rsvpData(await save(event, guest, going(1)));
  assert.equal(finalSeat.summary.goingCount, Number.MAX_SAFE_INTEGER);
  const before = await state(event);
  assert.equal((await rsvpData(await save(event, guest, going(2, finalSeat.expectedRevision)), 409)).code, 'CAPACITY_EXCEEDED');
  assert.deepEqual(await state(event), before);
  await db.prepare('UPDATE events SET max_participants = 1, enable_payment_tracking = 0 WHERE id = ?').bind(event.id).run();
  const declined = await rsvpData(await save(event, guest, { rsvpStatus: 'NOT_GOING', expectedRevision: finalSeat.expectedRevision }));
  assert.equal(declined.summary.goingCount, Number.MAX_SAFE_INTEGER - 1);

  const second = events.other;
  assert.equal((await grant(second)).status, 200);
  const changed = interceptRsvpBatch(db, () => db.prepare('UPDATE events SET allow_additional_guests = 0 WHERE id = ?')
    .bind(second.id).run());
  assert.equal((await rsvpData(await save(second, guest, going(2), changed), 422)).code, 'VALIDATION_FAILED');
  assert.equal((await rsvpData(await view(second))).response, null);
  assert.deepEqual((await state(second)).guards, []);
});

test('R01 deadline AC-030 AC-032 AC-033 protects the D1 write clock, current session and both close commit orders', { timeout: 10_000 }, async (t) => {
  const { db, owner, guest, grant, save, state, request } = await rsvpFixture(t);
  const input = { rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null };
  const close = (event, expectedRevision, database) => organizerWrite(request, event, '/close', owner,
    { expectedRevision }, 'POST', database);
  const reopen = (event, expectedRevision) => organizerWrite(request, event, '/reopen', owner,
    { expectedRevision, deadline: null }, 'POST');

  for (const [event, closeWins] of [[events.public, true], [events.other, false]]) {
    assert.equal((await grant(event)).status, 200);
    if (closeWins) {
      const closing = interceptRsvpBatch(db, async () => assert.equal((await close(event, 0)).status, 200));
      assert.equal((await rsvpData(await save(event, guest, input, closing), 409)).code, 'RESPONSES_CLOSED');
      const closed = await state(event);
      assert.deepEqual(closed.responses, []);
      assert.deepEqual(closed.orders, []);
      assert.equal(closed.event.revision, 1);
      assert.equal((await reopen(event, 1)).status, 200);
      assert.equal((await save(event, guest, input)).status, 200);
    } else {
      const responding = interceptEventUpdate(db, async () => assert.equal((await save(event, guest, input)).status, 200));
      const rejected = await close(event, 0, responding);
      assert.equal(rejected.status, 409);
      assert.equal((await rejected.json()).error.code, 'STALE_REVISION');
      assert.equal((await close(event, 1)).status, 200);
      assert.equal((await state(event)).responses.length, 1);
    }
  }

  const event = events.public;
  const setDeadline = (value) => db.prepare('UPDATE events SET response_deadline = ? WHERE id = ?').bind(value, event.id).run();
  const latest = (await state(event)).responses[0];
  const edit = { rsvpStatus: 'GOING', guestCount: 2, expectedRevision: latest.updated_at };
  const boundary = Date.now() + 250;
  await setDeadline(boundary);
  const deadlineDb = interceptRsvpBatch(db, async () => {
    const remaining = boundary - Date.now();
    if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
  });
  const atDeadline = await state(event);
  assert.equal((await rsvpData(await save(event, guest, edit, deadlineDb), 409)).code, 'RESPONSES_CLOSED');
  assert.deepEqual(await state(event), atDeadline);

  assert.equal((await reopen(event, 3)).status, 200);
  const open = await state(event);
  const revoked = interceptRsvpBatch(db, async () => {
    assert.equal((await request('/api/auth/logout', { method: 'POST', headers: guest })).status, 204);
  });
  assert.equal((await save(event, guest, edit, revoked)).status, 401);
  assert.deepEqual(await state(event), open);
});

test('R01 payment Q-02 AC-029 confirms only the reviewed own orders, gates P01 and rolls back together', async (t) => {
  const { db, owner, guest, grant, view, save, state, request } = await rsvpFixture(t);
  const event = events.public;
  assert.equal((await grant(event)).status, 200);
  const going = { rsvpStatus: 'GOING', guestCount: 1, expectedRevision: null };
  await rsvpData(await save(event, owner, going));
  const first = await rsvpData(await save(event, guest, going));
  await db.prepare('INSERT INTO menu_items (id, event_id, name, display_order, created_at, updated_at) VALUES (?, ?, ?, 0, 1, 1)')
    .bind('q02-menu', event.id, 'อาหารทดสอบ').run();
  const rows = (await state(event)).responses;
  for (const response of rows) {
    await db.prepare('INSERT INTO food_orders (id, response_id, menu_item_id, quantity, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, 1)')
      .bind(response.user_id, response.id, 'q02-menu', 2, 'private order text').run();
    await db.prepare('UPDATE event_responses SET is_paid = 1 WHERE id = ?').bind(response.id).run();
  }
  const payment = await state(event);
  const decline = { rsvpStatus: 'NOT_GOING', guestCount: 0, expectedRevision: first.expectedRevision };
  for (const confirmOrderRemoval of [false, true]) {
    assert.equal((await rsvpData(await save(event, guest, { ...decline, confirmOrderRemoval }), 409)).code, 'PAYMENT_RESET_REQUIRED');
  }
  assert.deepEqual(await state(event), payment);
  await db.prepare('UPDATE events SET enable_payment_tracking = 0 WHERE id = ?').bind(event.id).run();
  const reviewedReply = await view(event);
  const reviewed = await reviewedReply.text();
  assert.equal(JSON.parse(reviewed).data.response.hasFoodOrders, true);
  assert.ok(reviewed.includes('private order text'));
  const before = await state(event);
  assert.equal((await rsvpData(await save(event, guest, decline), 409)).code, 'CONFIRMATION_REQUIRED');
  assert.deepEqual(await state(event), before);
  const edit = await rsvpData(await save(event, guest, { ...going, guestCount: 2, expectedRevision: decline.expectedRevision }));
  assert.equal((await rsvpData(await save(event, guest, { ...decline, confirmOrderRemoval: true }), 409)).code, 'STALE_REVISION');

  const confirmed = { ...decline, expectedRevision: edit.expectedRevision, confirmOrderRemoval: true };
  const beforeFailure = await state(event);
  await db.prepare('CREATE TRIGGER r01_ignore_order_delete BEFORE DELETE ON food_orders BEGIN SELECT RAISE(IGNORE); END').run();
  assert.equal((await rsvpData(await save(event, guest, confirmed), 500)).code, 'INTERNAL_ERROR');
  assert.deepEqual(await state(event), beforeFailure);
  await db.prepare('DROP TRIGGER r01_ignore_order_delete').run();
  await db.prepare(`CREATE TRIGGER r01_abort_revision BEFORE UPDATE OF revision ON events
    BEGIN SELECT RAISE(ABORT, 'private RSVP fixture error'); END`).run();
  const failed = await save(event, guest, confirmed);
  assert.equal(failed.status, 500);
  assert.ok(!(await failed.text()).includes('private RSVP fixture error'));
  assert.deepEqual(await state(event), beforeFailure);
  await db.prepare('DROP TRIGGER r01_abort_revision').run();

  const declined = await rsvpData(await save(event, guest, confirmed));
  assert.equal(declined.response.hasFoodOrders, false);
  assert.equal(declined.response.rsvpStatus, 'NOT_GOING');
  assert.deepEqual(declined.summary, { goingCount: 1, goingAccountCount: 1, maxParticipants: null });
  assert.deepEqual(await rsvpData(await save(event, guest, confirmed)), declined);
  const final = await state(event);
  assert.deepEqual(final.orders, beforeFailure.orders.filter((order) => order.id === users.owner));
  assert.deepEqual(final.responses.filter((row) => row.user_id === users.owner), beforeFailure.responses.filter((row) => row.user_id === users.owner));
  assert.deepEqual(final.guards, []);
  assert.deepEqual((await rsvpData(await request('/api/events?view=joined', { headers: guest }))).items.map(({ isPaid }) => isPaid), [null]);
});
