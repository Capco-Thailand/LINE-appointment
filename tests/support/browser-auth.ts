import { test as base, type Request as BrowserRequest } from '@playwright/test';
import { createHash } from 'node:crypto';
import { createApp } from '../../src/server/worker.ts';
import { seedBrowserEvents, seedHomeEvents } from './browser-events';
import { openDisposableD1 } from './disposable-d1';
import { createMockLineIdentityVerifier } from './mock-line-identity';

type LineBrowser = {
  mode: (mode: 'external' | 'in-client' | 'deny-once' | 'init-failure') => Promise<void>;
  bootstraps: unknown[];
  expireSession: () => Promise<void>;
  seedMyEvents: () => Promise<void>;
  seedUndatedDraft: (title: string) => Promise<string>;
  failVerificationOnce: boolean;
  invalidCredentialOnce: boolean;
  unsafeReturnFromApi?: string;
  afterEventResponse?: (request: BrowserRequest, response: Response) => Promise<Response>;
};

type BrowserAuthDb = Awaited<ReturnType<typeof openDisposableD1>>;

// eslint-disable-next-line no-empty-pattern -- Playwright requires a fixture dependency object.
export async function browserAuthDatabase({}, use: (connection: BrowserAuthDb) => Promise<void>) {
  const connection = await openDisposableD1();
  try {
    await seedBrowserEvents(connection.db);
    await use(connection);
  } finally {
    await connection.dispose();
  }
}

export const test = base.extend<{ line: LineBrowser }, { authDb: BrowserAuthDb }>({
  authDb: [browserAuthDatabase, { scope: 'worker' }],

  line: async ({ page, authDb }, use) => {
    const line: LineBrowser = {
      mode: async (mode) => {
        await page.addInitScript((value) => sessionStorage.setItem('test-liff-mode', value), mode);
      },
      bootstraps: [],
      seedMyEvents: () => seedHomeEvents(authDb.db),
      async seedUndatedDraft(title) {
        const id = crypto.randomUUID();
        const now = Date.now();
        await authDb.db.prepare(`INSERT INTO events (id, organizer_id, title, created_at, updated_at)
          SELECT ?, id, ?, ?, ? FROM users WHERE line_user_id = 'synthetic-line-user'`)
          .bind(id, title, now, now).run();
        return id;
      },
      expireSession: async () => {
        const cookie = (await page.context().cookies()).find(({ name }) => name === 'gathering_session');
        if (!cookie) throw new Error('Expected a session before expiring it');
        const hash = createHash('sha256').update(cookie.value).digest('hex');
        const now = Date.now();
        const result = await authDb.db.prepare('UPDATE sessions SET created_at = ?, expires_at = ? WHERE token_hash = ?')
          .bind(now - 7 * 24 * 60 * 60 * 1000, now, hash).run();
        if (result.meta.changes !== 1) throw new Error('Expected one session to expire');
      },
      failVerificationOnce: false,
      invalidCredentialOnce: false,
    };
    const verifier = createMockLineIdentityVerifier('test');
    const worker = createApp(() => ({
      async verifyIdToken(idToken) {
        if (line.failVerificationOnce) {
          line.failVerificationOnce = false;
          throw new Error('private-provider-detail');
        }
        if (line.invalidCredentialOnce) {
          line.invalidCredentialOnce = false;
          return null;
        }
        return verifier.verifyIdToken(idToken);
      },
    }));
    await page.context().route(/\/api\/(?:auth\/(?:line|logout)$|me$|events(?:[/?]|$))/, async (route) => {
      const request = route.request();
      const origin = new URL(request.url()).origin;
      const isBootstrap = new URL(request.url()).pathname === '/api/auth/line';
      if (isBootstrap) line.bootstraps.push(request.postDataJSON());
      let response = await worker.request(request.url(), {
        method: request.method(),
        headers: await request.allHeaders(),
        body: request.postData(),
      }, { DB: authDb.db, APP_ORIGIN: origin, LINE_CHANNEL_ID: '1234567890', ALLOW_INSECURE_LOCAL_SESSION_COOKIE: 'true' });
      if (line.afterEventResponse && new URL(request.url()).pathname.startsWith('/api/events/')) {
        response = await line.afterEventResponse(request, response);
      }
      let body = await response.text();
      if (isBootstrap && line.unsafeReturnFromApi && response.ok) {
        const { data } = JSON.parse(body);
        body = JSON.stringify({ data: { ...data, returnTo: line.unsafeReturnFromApi } });
      }
      await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body });
    });
    await use(line);
  },
});
