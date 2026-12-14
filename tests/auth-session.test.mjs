import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { test } from 'node:test';
import { createApp } from '../src/server/worker.ts';
import { openDisposableD1 } from './support/disposable-d1.ts';
import { createMockLineIdentityVerifier } from './support/mock-line-identity.ts';

const origin = 'https://gathering.example';
const providerToken = 'synthetic-line-id-token';
const sessionSeconds = 7 * 24 * 60 * 60;
const digest = (secret) => createHash('sha256').update(secret).digest('hex');

test('A02 verified sign-in and reload use a durable opaque session against disposable D1', async (t) => {
  const { db, dispose } = await openDisposableD1();
  t.after(dispose);
  const logs = ['log', 'info', 'warn', 'error'].map((method) => t.mock.method(console, method, () => {}));
  const verifier = createMockLineIdentityVerifier('test');
  const verification = t.mock.method(verifier, 'verifyIdToken');
  const app = createApp(() => verifier);
  const env = { DB: db, APP_ORIGIN: origin, LINE_CHANNEL_ID: '1234567890' };
  const now = Date.now();
  const clock = t.mock.method(Date, 'now', () => now);
  const login = (cookie = '') => app.request(origin + '/api/auth/line', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ idToken: providerToken }),
  }, env);
  const me = (cookie) => app.request(origin + '/api/me', { headers: { Cookie: cookie } }, env);

  const response = await login();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const cookieHeader = response.headers.get('set-cookie');
  assert.ok(cookieHeader, 'verified sign-in returns a session cookie');
  const [cookie, ...attributes] = cookieHeader.split('; ');
  assert.match(cookie, /^__Host-gathering_session=[0-9a-f]{64}$/);
  assert.deepEqual(new Set(attributes), new Set([
    'HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', `Max-Age=${sessionSeconds}`,
    `Expires=${new Date(now + sessionSeconds * 1000).toUTCString()}`,
  ]));
  const token = cookie.split('=')[1];
  const csrfToken = createHmac('sha256', token).update('gathering:session-csrf:v1').digest('hex');
  const json = await response.text();
  assert.doesNotMatch(json, new RegExp([token, providerToken, 'synthetic-line-user'].join('|')));
  const { data } = JSON.parse(json);
  const user = { id: data.user.id, displayName: 'Synthetic LINE User', pictureUrl: null };
  assert.deepEqual(data, { user, csrfToken, returnTo: '/' });
  const { confirmation_key: confirmationKey, ...sessionRow } = await db.prepare('SELECT * FROM sessions').first();
  assert.match(confirmationKey, /^[0-9a-f]{64}$/);
  assert.notEqual(confirmationKey, token);
  assert.notEqual(confirmationKey, csrfToken);
  assert.ok(!json.includes(confirmationKey));
  assert.deepEqual(sessionRow, {
    token_hash: digest(token), user_id: user.id, csrf_token_hash: digest(csrfToken),
    created_at: now, expires_at: now + sessionSeconds * 1000, revoked_at: null,
  });

  const loaded = await me(cookie);
  assert.equal(loaded.status, 200);
  assert.equal(loaded.headers.get('cache-control'), 'private, no-store');
  assert.equal(loaded.headers.get('set-cookie'), null);
  assert.deepEqual(await loaded.json(), { data: { user, csrfToken } });
  assert.equal(verification.mock.callCount(), 1);

  const rows = async () => (await db.prepare('SELECT * FROM sessions ORDER BY token_hash').all()).results;
  const before = await rows();
  await db.prepare(`CREATE TRIGGER fixture_reject_rotation BEFORE INSERT ON sessions
    BEGIN SELECT RAISE(ABORT, 'private-fixture-storage-error'); END`).run();
  for (const presented of ['', cookie]) {
    const failed = await login(presented);
    assert.equal(failed.status, 500);
    assert.equal(failed.headers.get('set-cookie'), null);
    const failure = await failed.text();
    assert.doesNotMatch(failure, new RegExp([token, csrfToken, providerToken, 'private-fixture-storage-error'].join('|')));
    assert.equal(JSON.parse(failure).error.code, 'INTERNAL_ERROR');
  }
  assert.deepEqual(await rows(), before);
  assert.equal((await me(cookie)).status, 200);
  await db.prepare('DROP TRIGGER fixture_reject_rotation').run();

  const rotation = await login(cookie);
  assert.equal(rotation.status, 200);
  const replacement = rotation.headers.get('set-cookie').split(';', 1)[0];
  assert.notEqual(replacement, cookie);
  const rotated = (await rotation.json()).data;
  assert.deepEqual(rotated.user, user);
  assert.notEqual(rotated.csrfToken, csrfToken);
  assert.equal((await rows()).find((session) => session.token_hash === digest(token)).revoked_at, now);
  assert.equal((await me(cookie)).status, 401);
  assert.doesNotMatch(JSON.stringify(logs.flatMap((log) => log.mock.calls.map((call) => call.arguments))),
    new RegExp([token, replacement.split('=')[1], csrfToken, providerToken, 'private-fixture-storage-error'].join('|')));

  clock.mock.mockImplementation(() => now + sessionSeconds * 1000 - 1);
  assert.equal((await me(replacement)).status, 200);
  clock.mock.mockImplementation(() => now + sessionSeconds * 1000);
  const expired = await me(replacement);
  assert.equal(expired.status, 401);
  assert.equal((await expired.json()).error.code, 'SESSION_EXPIRED');
});

test('P01 migration lets an existing session confirm a response without signing in again', async (t) => {
  const token = 'f'.repeat(64);
  const csrfToken = createHmac('sha256', token).update('gathering:session-csrf:v1').digest('hex');
  const now = Date.now();
  const { db, dispose } = await openDisposableD1(async (database, filename) => {
    if (filename !== '0006_p01_session_confirmation.sql') return;
    await database.batch([
      database.prepare("INSERT INTO users (id,line_user_id,display_name,created_at,updated_at) VALUES ('legacy','legacy','Legacy',1,1)"),
      database.prepare("INSERT INTO sessions (token_hash,user_id,csrf_token_hash,created_at,expires_at) VALUES (?,'legacy',?,?,?)")
        .bind(digest(token), digest(csrfToken), now, now + sessionSeconds * 1000),
      database.prepare(`INSERT INTO events (id,organizer_id,title,status,published_at,created_at,updated_at)
        VALUES ('legacy-event','legacy','Legacy event','PUBLISHED',1,1,1)`),
      database.prepare(`INSERT INTO event_responses (id,event_id,user_id,rsvp_status,guest_count,is_paid,created_at,updated_at)
        VALUES ('legacy-response','legacy-event','legacy','GOING',1,1,1,1)`),
    ]);
  });
  t.after(dispose);
  const { confirmation_key: key } = await db.prepare('SELECT confirmation_key FROM sessions').first();
  assert.match(key, /^[0-9a-f]{64}$/);
  const app = createApp(() => createMockLineIdentityVerifier('test'));
  const headers = { Origin: origin, Cookie: '__Host-gathering_session=' + token, 'X-CSRF-Token': csrfToken, 'Content-Type': 'application/json' };
  const endpoint = origin + '/api/events/legacy-event/my-response';
  const env = { DB: db, APP_ORIGIN: origin, LINE_CHANNEL_ID: '1234567890' };
  const proposal = { rsvpStatus: 'MAYBE', guestCount: 0, expectedRevision: 1 };
  const review = await app.request(endpoint + '/preview', { method: 'POST', headers, body: JSON.stringify(proposal) }, env);
  assert.equal(review.status, 200);
  const raw = await review.text();
  assert.ok(!raw.includes(key));
  const { data: { confirmationToken } } = JSON.parse(raw);
  const applied = await app.request(endpoint, { method: 'PUT', headers, body: JSON.stringify({ ...proposal, confirmationToken }) }, env);
  assert.equal(applied.status, 200);
  assert.equal(applied.headers.get('set-cookie'), null);
  assert.deepEqual(await db.prepare("SELECT is_paid, payment_revision FROM event_responses WHERE id = 'legacy-response'").first(),
    { is_paid: 0, payment_revision: 1 });
});

test('A02 logout requires the current session, exact Origin and session CSRF before revocation', async (t) => {
  const { db, dispose } = await openDisposableD1();
  t.after(dispose);
  const app = createApp(() => createMockLineIdentityVerifier('test'));
  const env = { DB: db, APP_ORIGIN: origin, LINE_CHANNEL_ID: '1234567890' };
  const login = await app.request(origin + '/api/auth/line', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: providerToken }),
  }, env);
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';', 1)[0];
  const { data: { csrfToken } } = await login.json();
  const me = (headers = {}) => app.request(origin + '/api/me', { headers: { Cookie: cookie, ...headers } }, env);
  const logout = (headers, url = origin) => app.request(url + '/api/auth/logout', { method: 'POST', headers }, env);
  const rows = async () => (await db.prepare('SELECT * FROM sessions').all()).results;
  const before = await rows();
  const valid = { Cookie: cookie, Origin: origin, 'X-CSRF-Token': csrfToken };

  assert.equal((await app.request(origin + '/api/me', {}, env)).status, 401);
  for (const headers of [{ Origin: 'https://other.example' }, { 'Sec-Fetch-Site': 'same-site' }]) {
    assert.equal((await me(headers)).status, 403);
  }
  for (const [headers, status, code, url] of [
    [valid, 403, 'INVALID_ORIGIN', 'https://other.example'],
    [{ Cookie: cookie, 'X-CSRF-Token': csrfToken }, 403, 'INVALID_ORIGIN'],
    [{ ...valid, Origin: 'https://other.example' }, 403, 'INVALID_ORIGIN'],
    [{ ...valid, Origin: 'null' }, 403, 'INVALID_ORIGIN'],
    [{ ...valid, Origin: origin + '/' }, 403, 'INVALID_ORIGIN'],
    [{ Cookie: cookie, Origin: origin }, 403, 'INVALID_CSRF'],
    [{ ...valid, 'X-CSRF-Token': '0'.repeat(64) }, 403, 'INVALID_CSRF'],
    [{ ...valid, Cookie: '' }, 401, 'UNAUTHENTICATED'],
  ]) {
    const result = await logout(headers, url);
    assert.equal(result.status, status);
    assert.equal(result.headers.get('set-cookie'), null);
    assert.equal((await result.json()).error.code, code);
    assert.deepEqual(await rows(), before);
  }
  assert.equal((await me()).status, 200);

  const result = await logout(valid);
  assert.equal(result.status, 204);
  assert.equal(result.headers.get('cache-control'), 'private, no-store');
  assert.equal(await result.text(), '');
  assert.deepEqual(new Set(result.headers.get('set-cookie').split('; ')), new Set([
    '__Host-gathering_session=', 'Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ]));
  const [revoked] = await rows();
  assert.ok(revoked.revoked_at >= before[0].created_at);
  assert.deepEqual([revoked], [{ ...before[0], revoked_at: revoked.revoked_at }]);
  assert.equal((await me()).status, 401);
  assert.equal((await logout(valid)).status, 401);
  assert.deepEqual(await rows(), [revoked]);
});

test('A02 insecure cookies are opt-in on a configured loopback origin', async (t) => {
  const { db, dispose } = await openDisposableD1();
  t.after(dispose);
  const verifier = createMockLineIdentityVerifier('test');
  const verification = t.mock.method(verifier, 'verifyIdToken');
  const app = createApp(() => verifier);
  const login = (appOrigin, localOptIn) => app.request(appOrigin + '/api/auth/line', {
    method: 'POST',
    headers: { Origin: appOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: providerToken }),
  }, { DB: db, APP_ORIGIN: appOrigin, LINE_CHANNEL_ID: '1234567890', ALLOW_INSECURE_LOCAL_SESSION_COOKIE: localOptIn });
  const loopback = 'http://127.0.0.1:5173';

  for (const [appOrigin, localOptIn] of [[loopback, undefined], [loopback, 'false'], ['http://gathering.example', 'true']]) {
    const denied = await login(appOrigin, localOptIn);
    assert.equal(denied.status, 403);
    assert.equal(denied.headers.get('set-cookie'), null);
  }
  assert.equal(verification.mock.callCount(), 0);
  assert.deepEqual((await db.prepare('SELECT * FROM sessions').all()).results, []);

  const local = await login(loopback, 'true');
  assert.equal(local.status, 200);
  const cookie = local.headers.get('set-cookie');
  assert.match(cookie, /^gathering_session=[0-9a-f]{64};/);
  assert.doesNotMatch(cookie, /; (Secure|Domain=)/i);
  const https = await login(origin, 'true');
  assert.equal(https.status, 200);
  assert.match(https.headers.get('set-cookie'), /^__Host-gathering_session=.*; Secure(?:;|$)/);

  const wrongVariant = await app.request(origin + '/api/me', { headers: { Cookie: cookie.split(';', 1)[0] } }, {
    DB: db, APP_ORIGIN: origin, ALLOW_INSECURE_LOCAL_SESSION_COOKIE: 'true',
  });
  assert.equal(wrongVariant.status, 401);
});
