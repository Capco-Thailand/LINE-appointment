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
  const request = (path, init) => app.request(origin + path, init, env);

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
    await assertPrivateNotFound(await request(path, { method: 'PATCH', headers: actor }));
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
