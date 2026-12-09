import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stagingCommand, stagingEnvironment } from '../scripts/staging.mjs';

const target = {
  accountId: '11111111111111111111111111111111',
  worker: 'gathering-staging',
  database: 'gathering-db-staging',
  databaseId: '11111111-1111-4111-8111-111111111111',
  channelId: '2012345678',
  origin: 'https://gathering-staging.example.workers.dev',
};

const config = {
  account_id: target.accountId,
  name: target.worker,
  workers_dev: true,
  preview_urls: false,
  vars: { APP_ORIGIN: target.origin, LINE_CHANNEL_ID: target.channelId },
  d1_databases: [{ binding: 'DB', database_name: target.database, database_id: target.databaseId }],
};

test('selects the named source environment for migrations and the flattened config for deploy', () => {
  assert.deepEqual(stagingCommand('migrate', config, target), [
    'd1', 'migrations', 'apply', target.database, '--remote', '--config', 'wrangler.jsonc', '--env', 'staging',
    '--env-file', 'scripts/staging.env',
  ]);
  assert.deepEqual(stagingCommand('deploy', config, target, 'dist/gathering/wrangler.json'), [
    'deploy', '--config', 'dist/gathering/wrangler.json', '--env-file', 'scripts/staging.env',
  ]);
});

test('rejects unsafe targets before returning any remote command', () => {
  const mismatches = [
    { account_id: undefined },
    { account_id: '22222222222222222222222222222222' },
    { name: 'gathering-prod' },
    { preview_urls: true },
    { d1_databases: [] },
    { d1_databases: [{ ...config.d1_databases[0], database_name: 'gathering-local' }] },
    { d1_databases: [{ ...config.d1_databases[0], database_id: '00000000-0000-4000-8000-000000000000' }] },
    { d1_databases: [{ ...config.d1_databases[0], preview_database_id: 'production-id' }] },
    { vars: { ...config.vars, APP_ORIGIN: 'https://gathering-prod.example.workers.dev' } },
  ];

  for (const mismatch of mismatches) {
    assert.throws(() => stagingCommand('migrate', { ...config, ...mismatch }, target), /Staging/);
    assert.throws(() => stagingCommand('deploy', { ...config, ...mismatch }, target, 'dist/gathering/wrangler.json'), /Staging/);
  }
  assert.throws(() => stagingCommand('deploy', config, target), /Staging/);
});

test('rejects environment overrides before Wrangler can retarget a command', () => {
  assert.equal(stagingEnvironment({}, target.accountId).CLOUDFLARE_ACCOUNT_ID, target.accountId);
  const overrides = {
    WRANGLER_CI_OVERRIDE_NAME: 'gathering-prod',
    CLOUDFLARE_API_BASE_URL: 'https://example.com',
    CF_API_BASE_URL: 'https://example.com',
    CLOUDFLARE_ACCOUNT_ID: '22222222222222222222222222222222',
    CF_ACCOUNT_ID: '22222222222222222222222222222222',
  };
  for (const [key, value] of Object.entries(overrides)) {
    assert.throws(() => stagingEnvironment({ [key]: value }, target.accountId), /Staging/);
  }
});
