import { expect, type Page, type TestInfo } from '@playwright/test';
import { test } from '../support/browser-auth';
import { browserEvents } from '../support/browser-events';

const destination = '/e/' + browserEvents.signIn.token;
const canonical = '/events/' + browserEvents.signIn.id;
const eventHeading = 'กิจกรรม';
const signInTitle = 'เข้าสู่ระบบด้วย LINE';
const recoveryTitle = 'เข้าสู่ระบบไม่สำเร็จ';
const retryLabel = 'ลองเข้าสู่ระบบอีกครั้ง';
const reopenLine = 'หากยังเข้าสู่ระบบไม่ได้ ให้ปิดหน้านี้แล้วเปิดใหม่จาก LINE';
const token = 'synthetic-line-id-token';
const returnKey = 'gathering.line.returnTo';

async function capture(page: Page, info: TestInfo, label: string) {
  await info.attach(label, { body: await page.screenshot(), contentType: 'image/png' });
}

async function reference(page: Page, info: TestInfo, state: 'signin' | 'denied') {
  const design = await page.context().newPage();
  try {
    await design.setViewportSize(page.viewportSize()!);
    await design.goto(new URL('../../design/page/access.html', import.meta.url).href);
    await info.attach('Reviewed access mockup', {
      body: await design.locator('#' + state).screenshot(),
      contentType: 'image/png',
    });
  } finally {
    await design.close();
  }
}

test('A01 AC-001 LIFF primary entry initializes before resuming the intended event', async ({ page, line }, info) => {
  await line.mode('in-client');
  await page.goto('/?liff.state=%2Fe%2Fsynthetic-invite');
  await expect(page.getByRole('heading', { name: signInTitle })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(destination + '$'));
  expect(line.bootstraps).toHaveLength(0);
  await page.getByRole('button', { name: signInTitle }).click();
  await expect(page.getByRole('heading', { name: eventHeading, exact: true })).toBeVisible();
  expect(line.bootstraps).toEqual([{ idToken: token, returnTo: destination }]);
  await capture(page, info, 'LIFF event destination');
});

for (const intended of [destination, '/']) {
  test(`A01 AC-001 external browser signs in and resumes ${intended === '/' ? 'home' : 'the event'}`, async ({ page, line }, info) => {
    await line.mode('external');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(intended);
    await expect(page.getByRole('heading', { name: signInTitle })).toBeVisible();
    const button = page.getByRole('button', { name: signInTitle });
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    await expect(button).toHaveCSS('outline-style', 'solid');
    await capture(page, info, 'LINE sign-in');
    await reference(page, info, 'signin');
    const [bootstrap] = await Promise.all([
      page.waitForRequest((request) => request.url().endsWith('/api/auth/line')),
      button.click(),
    ]);
    expect((await bootstrap.allHeaders()).referer ?? '').not.toContain(destination);
    await expect(page.getByRole('heading', { name: intended === '/' ? 'นัดหมายของฉัน' : eventHeading, exact: true })).toBeVisible();
    await expect(page).toHaveURL((url) => url.pathname === (intended === '/' ? '/' : canonical) && !url.search && !url.hash);
    expect(line.bootstraps).toEqual([{ idToken: token, returnTo: intended }]);
    expect(await page.evaluate((key) => sessionStorage.getItem(key), returnKey)).toBeNull();
    await capture(page, info, 'External login destination');
  });
}

test('A01 AC-001 consent denial shows private Thai recovery at 320 px and can retry', async ({ page, line }, info) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await line.mode('deny-once');
  await page.goto(destination);
  await expect(page.getByRole('heading', { name: signInTitle })).toBeVisible();
  await capture(page, info, 'Narrow LINE sign-in');
  await reference(page, info, 'signin');
  const [callback] = await Promise.all([
    page.waitForRequest((request) => request.isNavigationRequest() && new URL(request.url()).searchParams.has('liffOAuth2Error')),
    page.getByRole('button', { name: signInTitle }).click(),
  ]);
  expect(new URL(callback.url()).searchParams.get('error')).toBe('access_denied');
  await expect(page.getByRole('heading', { name: recoveryTitle })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('หากคุณยกเลิกการอนุญาต');
  await expect(page).toHaveURL((url) => url.pathname === '/' && !url.search && !url.hash);
  await expect(page.locator('body')).not.toContainText(/access_denied|private-provider-detail|synthetic-line-id-token/);
  expect(line.bootstraps).toHaveLength(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const retry = page.getByRole('button', { name: retryLabel });
  expect((await retry.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await capture(page, info, 'Narrow consent recovery');
  await reference(page, info, 'denied');
  await retry.click();
  await expect(page.getByRole('button', { name: signInTitle })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(destination + '$'));
  await page.getByRole('button', { name: signInTitle }).click();
  await expect(page.getByRole('heading', { name: eventHeading, exact: true })).toBeVisible();
  expect(line.bootstraps).toEqual([{ idToken: token, returnTo: destination }]);
  await capture(page, info, 'Recovered event destination');
});

test('A01 AC-001 LIFF initialization failure offers a Thai retry before any bootstrap', async ({ page, line }, info) => {
  await line.mode('init-failure');
  await page.goto(destination + '#access_token=synthetic-fragment-token');
  await expect(page.getByRole('heading', { name: recoveryTitle })).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === destination && !url.hash);
  expect(line.bootstraps).toHaveLength(0);
  await capture(page, info, 'LINE initialization recovery');
  await reference(page, info, 'denied');
  await page.getByRole('button', { name: retryLabel }).click();
  await expect(page.getByRole('button', { name: signInTitle })).toBeVisible();
  await page.getByRole('button', { name: signInTitle }).click();
  await expect(page.getByRole('heading', { name: eventHeading, exact: true })).toBeVisible();
});

test('A01 AC-001 transient primary LIFF initialization failure preserves the intended event', async ({ page, line }, info) => {
  await line.mode('init-failure');
  await page.goto('/?liff.state=%2Fe%2Fsynthetic-invite');
  await expect(page.getByRole('heading', { name: recoveryTitle })).toBeVisible();
  expect(line.bootstraps).toHaveLength(0);
  await capture(page, info, 'Primary LIFF initialization recovery');
  await page.getByRole('button', { name: retryLabel }).click();
  await expect(page).toHaveURL(new RegExp(destination + '$'));
  await page.getByRole('button', { name: signInTitle }).click();
  await expect(page.getByRole('heading', { name: eventHeading, exact: true })).toBeVisible();
  expect(line.bootstraps).toEqual([{ idToken: token, returnTo: destination }]);
  await capture(page, info, 'Original invitation after retry');
});

test('A01 AC-001 provider failure stays generic and retry resumes the intended event', async ({ page, line }, info) => {
  await line.mode('in-client');
  line.failVerificationOnce = true;
  const logs: string[] = [];
  page.on('console', (message) => logs.push(message.text()));
  page.on('pageerror', (error) => logs.push(error.message));
  await page.goto(destination);
  await page.getByRole('button', { name: signInTitle }).click();
  await expect(page.getByRole('heading', { name: recoveryTitle })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/private-provider-detail|synthetic-line-id-token/);
  expect(logs.join('\n')).not.toMatch(/private-provider-detail|synthetic-line-id-token/);
  await capture(page, info, 'LINE verification recovery');
  await page.getByRole('button', { name: retryLabel }).click();
  await expect(page.getByRole('heading', { name: eventHeading, exact: true })).toBeVisible();
  expect(line.bootstraps).toEqual([{ idToken: token, returnTo: destination }, { idToken: token, returnTo: destination }]);
});

test('A01 AC-001 retry after an invalid external credential restarts LINE login', async ({ page, line }, info) => {
  await line.mode('external');
  line.invalidCredentialOnce = true;
  await page.goto(destination);
  await page.getByRole('button', { name: signInTitle }).click();
  await expect(page.getByRole('heading', { name: recoveryTitle })).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === '/' && !url.search && !url.hash);
  await capture(page, info, 'Invalid credential recovery');
  await page.getByRole('button', { name: retryLabel }).click();
  await expect(page.getByRole('heading', { name: eventHeading, exact: true })).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === canonical && !url.search && !url.hash);
  expect(line.bootstraps).toHaveLength(2);
});

test('A01 AC-001 retry inside LINE reloads an invalid credential and offers explicit sign-in', async ({ page, line }, info) => {
  await line.mode('in-client');
  line.invalidCredentialOnce = true;
  await page.goto(destination);
  await page.getByRole('button', { name: signInTitle }).click();
  await expect(page.getByRole('heading', { name: recoveryTitle })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText(reopenLine);
  await page.getByRole('button', { name: retryLabel }).click();
  await expect(page.getByRole('button', { name: signInTitle })).toBeVisible();
  expect(line.bootstraps).toHaveLength(1);
  await capture(page, info, 'Explicit sign-in after LINE reload');
  line.invalidCredentialOnce = true;
  await page.getByRole('button', { name: signInTitle }).click();
  await expect(page.getByRole('alert')).toHaveText(reopenLine);
  await capture(page, info, 'Close and reopen guidance after a second invalid LINE credential');
  await page.getByRole('button', { name: retryLabel }).click();
  await page.getByRole('button', { name: signInTitle }).click();
  await expect(page.getByRole('heading', { name: eventHeading, exact: true })).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === canonical && !url.search && !url.hash);
  expect(line.bootstraps).toHaveLength(3);
});

test('A01 AC-001 unrequested callbacks and unsafe return destinations lead to the home sign-in', async ({ page, line }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: signInTitle })).toBeVisible();
  for (const returnTo of ['https://other.example', '//other.example', '/e/%2f%2fother.example']) {
    await page.context().clearCookies();
    const previousBootstraps = line.bootstraps.length;
    line.unsafeReturnFromApi = returnTo;
    await page.evaluate(({ key, value }) => sessionStorage.setItem(key, value), { key: returnKey, value: returnTo });
    await page.goto('/?code=synthetic-oauth-code&returnTo=' + encodeURIComponent(returnTo));
    await expect(page.getByRole('heading', { name: signInTitle })).toBeVisible();
    await expect(page).toHaveURL((url) => url.pathname === '/' && !url.search && !url.hash);
    expect(line.bootstraps).toHaveLength(previousBootstraps);
    await page.getByRole('button', { name: signInTitle }).click();
    await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน', exact: true })).toBeVisible();
    await expect(page).toHaveURL((url) => url.pathname === '/' && !url.search && !url.hash);
    expect(line.bootstraps.at(-1)).toEqual({ idToken: token, returnTo: '/' });
  }
  await capture(page, info, 'Safe home fallback');
});

test('A01 AC-001 a browser that blocks return-path storage can still sign in to home', async ({ page, line }, info) => {
  await line.mode('external');
  await page.addInitScript((returnKey) => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === returnKey) throw new DOMException('Storage unavailable', 'SecurityError');
      setItem.call(this, key, value);
    };
  }, returnKey);
  await page.goto(destination);
  await page.getByRole('button', { name: signInTitle }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน', exact: true })).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === '/' && !url.search && !url.hash);
  expect(line.bootstraps).toEqual([{ idToken: token, returnTo: '/' }]);
  await capture(page, info, 'Home after blocked return-path storage');
});
