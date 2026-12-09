import { expect, type Page, type Response, type TestInfo } from '@playwright/test';
import { test } from '../support/browser-auth';
import { browserEvents } from '../support/browser-events';

const destination = '/e/' + browserEvents.signIn.token;
const canonical = '/events/' + browserEvents.signIn.id;
const signInLabel = 'เข้าสู่ระบบด้วย LINE';
const logoutLabel = 'ออกจากระบบ';
const expiredTitle = 'กรุณาเข้าสู่ระบบอีกครั้ง';
const retryLabel = 'เข้าสู่ระบบอีกครั้ง';
const pendingKey = 'gathering.line.signInPending';
const signIn = (page: Page) => page.getByRole('button', { name: signInLabel, exact: true });
const event = (page: Page) => page.getByRole('heading', { name: 'กิจกรรม', exact: true });

async function screenshot(page: Page, info: TestInfo, label: string) {
  await info.attach(label, { body: await page.screenshot(), contentType: 'image/png' });
}

async function captureAccessState(page: Page, info: TestInfo, state: 'signed-out' | 'expired') {
  const mockup = await page.context().newPage();
  try {
    await mockup.goto(new URL('../../design/page/access.html#' + state, import.meta.url).href);
    for (const width of [1280, 320]) {
      const viewport = { width, height: 700 };
      await page.setViewportSize(viewport);
      await mockup.setViewportSize(viewport);
      await screenshot(page, info, `${state} at ${width} px`);
      await info.attach(`Reviewed ${state} at ${width} px`, {
        body: await mockup.locator('#' + state).screenshot(),
        contentType: 'image/png',
      });
    }
  } finally {
    await mockup.close();
  }
}

async function openEvent(page: Page) {
  await page.goto(destination);
  await signIn(page).click();
  await expect(event(page)).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === canonical && !url.search && !url.hash);
}

test('A02 verified sessions restore an invitation after reload without another LINE bootstrap', async ({ page, line }, info) => {
  await line.mode('external');
  await openEvent(page);
  const rehydrations: Response[] = [];
  page.on('response', (response) => {
    if (response.url().endsWith('/api/me')) rehydrations.push(response);
  });
  await page.reload();
  await expect(event(page)).toBeVisible();
  expect(line.bootstraps).toHaveLength(1);
  expect(rehydrations).toHaveLength(1);
  const [rehydrated] = rehydrations;
  if (!rehydrated) throw new Error('Expected a session restore response');
  expect(rehydrated.status()).toBe(200);
  expect(rehydrated.headers()['cache-control']).toBe('private, no-store');
  const { data: { csrfToken } } = await rehydrated.json();
  const cookie = (await page.context().cookies()).find(({ name }) => name === 'gathering_session');
  if (!cookie) throw new Error('Expected the restored session cookie');
  expect(cookie.httpOnly).toBe(true);
  const leaksCredential = await page.evaluate((credentials) => {
    const visible = [document.cookie, ...Object.values(sessionStorage), ...Object.values(localStorage)];
    return credentials.some((secret) => visible.some((value) => value.includes(secret)));
  }, [cookie.value, csrfToken, 'synthetic-line-id-token']);
  expect(leaksCredential).toBe(false);
  await screenshot(page, info, 'Event after session restore');
});

test('A02 logout clears the browser cookie and reload requires explicit sign-in while LINE remains signed in', async ({ page, line }, info) => {
  await line.mode('external');
  await openEvent(page);
  await page.evaluate((key) => sessionStorage.setItem(key, '1'), pendingKey);
  const [logout] = await Promise.all([
    page.waitForResponse((response) => response.url().endsWith('/api/auth/logout')),
    page.getByRole('button', { name: logoutLabel, exact: true }).click(),
  ]);
  expect(logout.status()).toBe(204);
  await expect(page.getByRole('heading', { name: 'ออกจากระบบแล้ว' })).toBeVisible();
  expect((await page.context().cookies()).some(({ name }) => name === 'gathering_session')).toBe(false);
  expect(await page.evaluate(() => sessionStorage.getItem('test-line-logged-in'))).toBe('true');
  expect(await page.evaluate((key) => sessionStorage.getItem(key), pendingKey)).toBeNull();
  await captureAccessState(page, info, 'signed-out');

  const [rehydrated] = await Promise.all([
    page.waitForResponse((response) => response.url().endsWith('/api/me')),
    page.reload(),
  ]);
  expect(rehydrated.status()).toBe(401);
  await expect(signIn(page)).toBeVisible();
  await expect(event(page)).toHaveCount(0);
  expect(line.bootstraps).toHaveLength(1);
  await screenshot(page, info, 'Explicit sign-in after logout and reload');
  await page.goto('/?code=synthetic-oauth-code');
  await expect(signIn(page)).toBeVisible();
  await expect(page).toHaveURL((url) => !url.search && !url.hash);
  expect(line.bootstraps).toHaveLength(1);
});

for (const [session, heading] of [
  ['active', 'ออกจากระบบแล้ว'], ['expired', expiredTitle], ['signed-out', signInLabel],
] as const) {
  test(`A02 logout refreshes stale CSRF once after another tab rotates the session (${session})`, async ({ page, line }, info) => {
    const otherTab = await page.context().newPage();
    try {
      await otherTab.goto(destination);
      await expect(signIn(otherTab)).toBeVisible();
      await openEvent(page);
      await signIn(otherTab).click();
      await expect(event(otherTab)).toBeVisible();
      expect(line.bootstraps).toHaveLength(2);

      if (session !== 'active') {
        await page.route('**/api/me', async (route) => {
          if (session === 'expired') {
            await line.expireSession();
          } else {
            await otherTab.getByRole('button', { name: logoutLabel, exact: true }).click();
            await expect(otherTab.getByRole('heading', { name: 'ออกจากระบบแล้ว' })).toBeVisible();
          }
          await route.fallback();
        });
      }
      const authResponses: Response[] = [];
      page.on('response', (response) => {
        if (/\/api\/(?:auth\/logout|me)$/.test(response.url())) authResponses.push(response);
      });
      await page.getByRole('button', { name: logoutLabel, exact: true }).click();
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
      expect(authResponses.map((response) => [new URL(response.url()).pathname, response.status()])).toEqual(
        session === 'active'
          ? [['/api/auth/logout', 403], ['/api/me', 200], ['/api/auth/logout', 204]]
          : [['/api/auth/logout', 403], ['/api/me', 401]],
      );
      expect((await authResponses[0]?.json())?.error?.code).toBe('INVALID_CSRF');
      const hasCookie = (await page.context().cookies()).some(({ name }) => name === 'gathering_session');
      expect(hasCookie).toBe(session === 'expired');
      expect(line.bootstraps).toHaveLength(2);
      await screenshot(page, info, `Logout after session rotation (${session})`);
    } finally {
      await otherTab.close();
    }
  });
}

test('A02 observable session expiry shows the reviewed Thai recovery at 320 px and preserves the canonical event destination', async ({ page, line }, info) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await line.mode('external');
  await openEvent(page);
  await line.expireSession();
  const [expired] = await Promise.all([
    page.waitForResponse((response) => response.url().endsWith('/api/me')),
    page.reload(),
  ]);
  expect(expired.status()).toBe(401);
  await expect(page.getByRole('heading', { name: expiredTitle })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('เซสชันหมดอายุ เข้าสู่ระบบอีกครั้งเพื่อใช้งานต่อ');
  expect(line.bootstraps).toHaveLength(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const retry = page.getByRole('button', { name: retryLabel, exact: true });
  expect((await retry.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Tab');
  await expect(retry).toBeFocused();
  await expect(retry).toHaveCSS('outline-style', 'solid');
  await captureAccessState(page, info, 'expired');

  await retry.click();
  await expect(event(page)).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === canonical && !url.search && !url.hash);
  expect(line.bootstraps).toHaveLength(2);
  await screenshot(page, info, 'Invitation after signing in again');
});
