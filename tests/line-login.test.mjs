import assert from 'node:assert/strict';
import { test } from 'node:test';
import app from '../src/server/worker.ts';
import { openDisposableD1 } from './support/disposable-d1.ts';

const origin = 'https://gathering.example';
const channel = '1234567890';
const idToken = 'synthetic-line-id-token';
const endpoint = 'https://api.line.me/oauth2/v2.1/verify';
const privateProviderValue = 'private-provider-payload@example.test';
const claims = {
  iss: 'https://access.line.me',
  aud: channel,
  exp: Math.floor(Date.now() / 1000) + 3600,
  sub: 'U0123456789abcdef0123456789abcdef',
  name: 'Synthetic LINE User',
  picture: 'https://profile.example/avatar',
  email: privateProviderValue,
};

test('A01 LINE bootstrap against disposable D1 and controlled LINE verification', async (t) => {
  const { db, dispose } = await openDisposableD1();
  t.after(dispose);
  const env = { DB: db, APP_ORIGIN: origin, LINE_CHANNEL_ID: channel };
  const requests = [];
  const output = ['log', 'info', 'warn', 'error'].map((method) => t.mock.method(console, method, () => {}));
  const originalFetch = globalThis.fetch;
  let respond = () => Response.json(claims);
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    if (input !== endpoint) return originalFetch(input, init);
    requests.push(init);
    return respond();
  });

  const login = (body = JSON.stringify({ idToken }), {
    appOrigin = origin, headers = { Origin: origin, 'Content-Type': 'application/json' },
  } = {}) => app.request(appOrigin + '/api/auth/line', { method: 'POST', headers, body }, env);
  const rows = async () => (await db.prepare('SELECT * FROM users ORDER BY id').all()).results;

  async function readSuccess(response) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.ok(response.headers.get('x-request-id'));
    assert.match(response.headers.get('set-cookie'), /^__Host-gathering_session=/);
    const json = await response.text();
    assert.ok(!json.includes(idToken) && !json.includes(claims.sub) && !json.includes(privateProviderValue));
    const { data } = JSON.parse(json);
    assert.match(data.csrfToken, /^[a-f0-9]{64}$/);
    return data;
  }

  async function checkError(response, status, code) {
    assert.equal(response.status, status);
    assert.equal(response.headers.get('set-cookie'), null);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const json = await response.text();
    assert.ok(!json.includes(idToken) && !json.includes(claims.sub) && !json.includes(privateProviderValue));
    const { error } = JSON.parse(json);
    assert.equal(error.code, code);
    assert.match(error.message, /[\u0E00-\u0E7F]/);
    assert.equal(error.requestId, response.headers.get('x-request-id'));
    assert.deepEqual(error.fields, {});
  }

  await t.test('AC-002 two simultaneous first logins and a repeat maintain one user with refreshed profile', { timeout: 15_000 }, async () => {
    let arrivals = 0;
    const firstPair = Promise.withResolvers();
    respond = async () => {
      arrivals += 1;
      if (arrivals === 2) firstPair.resolve();
      await firstPair.promise;
      return Response.json(claims);
    };
    const first = await Promise.all([
      login(JSON.stringify({ idToken, returnTo: '/e/synthetic-invite' })),
      login(),
    ]).then((responses) => Promise.all(responses.map(readSuccess)));
    const user = { id: first[0].user.id, displayName: claims.name, pictureUrl: claims.picture };
    assert.match(user.id, /^[\da-f-]{36}$/);
    assert.deepEqual(first.map(({ user, returnTo }) => ({ user, returnTo })), [
      { user, returnTo: '/e/synthetic-invite' }, { user, returnTo: '/' },
    ]);
    assert.equal(requests.length, 2);
    for (const request of requests) {
      assert.equal(request.method, 'POST');
      assert.equal(request.redirect, 'error');
      assert.deepEqual([...request.body], [['id_token', idToken], ['client_id', channel]]);
    }

    const [stored] = await rows();
    assert.deepEqual(await rows(), [{
      id: user.id, line_user_id: claims.sub, display_name: claims.name, picture_url: claims.picture,
      created_at: stored.created_at, updated_at: stored.updated_at,
    }]);

    assert.ok(stored.updated_at >= stored.created_at);

    respond = () => Response.json({ ...claims, name: 'Updated Synthetic User', picture: undefined });
    const repeated = await readSuccess(await login());
    assert.deepEqual(repeated.user, { id: user.id, displayName: 'Updated Synthetic User', pictureUrl: null });
    const [updated, ...others] = await rows();
    assert.equal(others.length, 0);
    assert.deepEqual(updated, {
      ...stored, display_name: repeated.user.displayName, picture_url: null, updated_at: updated.updated_at,
    });
    assert.ok(updated.updated_at >= stored.updated_at);
  });

  await t.test('AC-002 invalid origin and invalid body are rejected before LINE or D1', async () => {
    const before = await rows();
    const requestCount = requests.length;
    for (const headers of [{}, { Origin: 'null' }, { Origin: 'https://other.example' }, { Origin: origin + '/' }]) {
      await checkError(await login(undefined, { headers }), 403, 'INVALID_ORIGIN');
    }
    await checkError(await login(undefined, {
      appOrigin: 'https://different-host.example',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
    }), 403, 'INVALID_ORIGIN');
    await checkError(await login(undefined, { headers: { Origin: origin, 'Content-Type': 'text/plain' } }), 400, 'INVALID_REQUEST');
    for (const body of ['{', 'null', '[]', '{}', '{"idToken":2}', '{"idToken":" "}', '{"idToken":"a b"}', '{"idToken":"bad\u00a5token"}',
      JSON.stringify({ idToken, accessToken: 'untrusted-credential' }),
      JSON.stringify({ idToken, displayName: 'untrusted-profile' })]) {
      await checkError(await login(body), 400, 'INVALID_REQUEST');
    }
    await checkError(await login(JSON.stringify({ idToken: 'x'.repeat(9_000) })), 413, 'INVALID_REQUEST');
    assert.equal(requests.length, requestCount);
    assert.deepEqual(await rows(), before);
  });

  await t.test('AC-002 invalid, wrong-channel, expired and unavailable LINE responses leave users unchanged', async () => {
    const before = await rows();
    const failures = [
      [() => Response.json({ error_description: privateProviderValue }, { status: 400 }), 401, 'UNAUTHENTICATED'],
      [() => Response.json({ ...claims, aud: 'different-channel' }), 401, 'UNAUTHENTICATED'],
      [() => Response.json({ ...claims, exp: Math.floor(Date.now() / 1000) }), 401, 'UNAUTHENTICATED'],
      [() => Response.json({ ...claims, iss: 'https://wrong-issuer.example' }), 401, 'UNAUTHENTICATED'],
      [() => Response.json({ ...claims, sub: '' }), 401, 'UNAUTHENTICATED'],
      [() => Response.json({ ...claims, sub: 'non-line-subject' }), 401, 'UNAUTHENTICATED'],
      [() => Response.json({ ...claims, name: null }), 401, 'UNAUTHENTICATED'],
      [() => new Response(privateProviderValue), 500, 'INTERNAL_ERROR'],
      [() => Response.json({ error_description: privateProviderValue }, { status: 503 }), 500, 'INTERNAL_ERROR'],
      [() => { throw new Error(privateProviderValue); }, 500, 'INTERNAL_ERROR'],
    ];
    for (const [failure, status, code] of failures) {
      respond = failure;
      await checkError(await login(), status, code);
    }
    assert.deepEqual(await rows(), before);
  });

  await t.test('AC-001 unsafe Worker return destinations fall back to home', async () => {
    respond = () => Response.json(claims);
    for (const returnTo of ['https://other.example', '//other.example', '/\\other.example', '/e/%2f%2fother.example',
      '/e/../other', '/e/link?next=https://other.example', '/e/link#fragment', '/e/two/segments', 42, null]) {
      const data = await readSuccess(await login(JSON.stringify({ idToken, returnTo })));
      assert.equal(data.returnTo, '/');
    }
  });

  assert.ok(!(JSON.stringify(output.flatMap((method) => method.mock.calls.map((call) => call.arguments))))
    .match(/private-provider-payload|synthetic-line-id-token|U0123456789abcdef0123456789abcdef/));
});
