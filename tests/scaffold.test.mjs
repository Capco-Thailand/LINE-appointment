import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { test } from 'node:test';

test('F01 local origin serves the SPA and Hono health endpoint', async (t) => {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  t.after(() => server.close());
  await server.listen();

  const { port } = server.httpServer.address();
  const origin = `http://127.0.0.1:${port}`;
  const home = await fetch(origin);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /<title>Gathering<\/title>/);

  const entry = await fetch(`${origin}/src/client/main.tsx`);
  assert.equal(entry.status, 200);
  assert.match(await entry.text(), /createRoot/);

  const health = await fetch(`${origin}/api/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { data: { status: 'ok' } });
});

test('F01 Git ignores local credentials and Worker state and permits the example', () => {
  for (const path of ['.dev.vars', '.dev.vars.local', '.env', '.env.local', '.wrangler/state']) {
    assert.equal(spawnSync('git', ['check-ignore', '--quiet', '--no-index', '--', path]).status, 0, path);
  }
  assert.ok(existsSync('.dev.vars.example'));
  assert.equal(spawnSync('git', ['check-ignore', '--quiet', '--no-index', '--', '.dev.vars.example']).status, 1);
});
