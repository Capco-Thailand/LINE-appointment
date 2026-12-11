import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../src/server/worker.ts';
import { openDisposableD1 } from './support/disposable-d1.ts';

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
    assert.deepEqual(data.allowedActions, []);
    const path = '/api/events/' + events.public.id;
    const edit = await request(path, {
      method: 'PATCH',
      headers: { ...actor, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Attempted edit', expectedRevision: data.revision }),
    });
    assert.equal(edit.status, actor === owner ? 409 : 403);
    assert.equal((await edit.json()).error.code, actor === owner ? 'INVALID_TRANSITION' : 'FORBIDDEN');
    await assertPrivateNotFound(await request(path + '/reopen', { method: 'POST', headers: actor }));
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
    assert.deepEqual(data.allowedActions, []);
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
    allowedActions: ['edit'],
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
  assert.deepEqual(original.allowedActions, ['edit']);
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
    assert.deepEqual(data.allowedActions, []);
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
