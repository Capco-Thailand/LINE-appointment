import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceConfig = 'wrangler.jsonc';
const deployConfig = 'dist/gathering/wrangler.json';
const envFile = ['--env-file', 'scripts/staging.env'];
const staging = {
  accountId: 'c286c13e09a5b1f7388c9936e11dd0e8',
  worker: 'gathering-staging',
  database: 'gathering-db-staging',
  databaseId: '0053ba50-ac35-4a1f-83dc-58168707c60c',
  channelId: '2013080807',
  liffId: '2013080807-9wHLOL4P',
  origin: 'https://gathering-staging.gathering-line-c286c13e.workers.dev',
};

export function stagingCommand(operation, config, target, configPath) {
  const [db] = config.d1_databases ?? [];
  if (config.account_id !== target.accountId || config.name !== target.worker
    || config.workers_dev !== true || config.preview_urls !== false || config.route || config.routes?.length
    || config.vars?.LINE_CHANNEL_ID !== target.channelId
    || config.d1_databases?.length !== 1 || db.binding !== 'DB'
    || db.database_name !== target.database || db.database_id !== target.databaseId || db.preview_database_id) {
    throw new Error('Staging account, Worker, routing, LINE channel, or D1 binding does not match the approved target.');
  }

  if (config.vars.APP_ORIGIN !== target.origin) {
    throw new Error('Staging config does not match the approved application origin.');
  }

  if (operation === 'migrate' || operation === 'migrations') {
    const action = operation === 'migrate' ? 'apply' : 'list';
    return ['d1', 'migrations', action, target.database, '--remote', '--config', sourceConfig, '--env', 'staging', ...envFile];
  }

  if (configPath !== deployConfig) {
    throw new Error('Staging deployment requires the checked Vite config.');
  }
  if (operation === 'dry-run') return ['deploy', '--config', configPath, '--dry-run', ...envFile];
  if (operation === 'deploy') return ['deploy', '--config', configPath, ...envFile];
  throw new Error('Staging operation is unsupported.');
}

export function stagingEnvironment(env, accountId) {
  if (env.WRANGLER_CI_OVERRIDE_NAME || env.CLOUDFLARE_API_BASE_URL || env.CF_API_BASE_URL
    || (env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_ACCOUNT_ID !== accountId)
    || (env.CF_ACCOUNT_ID && env.CF_ACCOUNT_ID !== accountId)) {
    throw new Error('Staging refuses environment variables that could redirect Cloudflare commands.');
  }
  return { ...env, CLOUDFLARE_ACCOUNT_ID: accountId, WRANGLER_SEND_METRICS: 'false' };
}

function verifyStagingClient(config) {
  const clientDirectory = resolve('dist/client');
  if (resolve(dirname(deployConfig), config.assets?.directory ?? '') !== clientDirectory
    || config.assets.not_found_handling !== 'single-page-application'
    || !config.assets.run_worker_first?.includes('/api/*')) {
    throw new Error('Staging deployment requires the built SPA and Worker-first API routes.');
  }
  const html = readFileSync(resolve(clientDirectory, 'index.html'), 'utf8');
  const entry = html.match(/<script\b[^>]*\bsrc="\/(assets\/[\w-]+\.js)"/)?.[1];
  if (!entry || !readFileSync(resolve(clientDirectory, entry), 'utf8').includes(staging.liffId)) {
    throw new Error('Staging build does not contain the approved LIFF ID.');
  }
}

async function main(operation) {
  const target = staging;
  const env = stagingEnvironment(process.env, target.accountId);
  let args;

  if (operation === 'build') {
    env.CLOUDFLARE_ENV = 'staging';
    env.VITE_LIFF_ID = target.liffId;
    args = ['node_modules/vite/bin/vite.js', 'build'];
  } else {
    delete env.CLOUDFLARE_ENV;
    const { unstable_readConfig } = await import('wrangler');
    const migrate = operation === 'migrate' || operation === 'migrations';
    const config = migrate
      ? unstable_readConfig({ config: sourceConfig, env: 'staging' }, { useRedirectIfAvailable: false })
      : JSON.parse(readFileSync(deployConfig, 'utf8'));
    const command = stagingCommand(operation, config, target, deployConfig);
    if (!migrate) verifyStagingClient(config);
    args = ['node_modules/wrangler/bin/wrangler.js', ...command];
  }

  const result = spawnSync(process.execPath, ['--use-system-ca', ...args], { env, stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv[2]);
}
