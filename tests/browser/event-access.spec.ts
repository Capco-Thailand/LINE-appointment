import { expect, type Response } from '@playwright/test';
import { test } from '../support/browser-auth';
import { browserEvents } from '../support/browser-events';

const signIn = 'เข้าสู่ระบบด้วย LINE';
const unavailable = 'เปิดนัดหมายไม่ได้';
const home = 'กลับไปหน้านัดหมายของฉัน';

test('A03 replaces the invite URL with canonical access without an RSVP', async ({ page, line }, info) => {
  const event = browserEvents.active;
  const canonical = '/events/' + event.id;
  const logs: string[] = [];
  page.on('console', (message) => logs.push(message.text()));
  page.on('pageerror', (error) => logs.push(error.message));
  await line.mode('in-client');
  await page.goto('/');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน', exact: true })).toBeVisible();

  const resolutions: Response[] = [];
  page.on('response', (response) => {
    if (response.request().method() === 'POST' && response.url().endsWith('/access')) resolutions.push(response);
  });
  await page.goto('/e/' + event.token);
  await expect(page.getByRole('heading', { name: event.title, exact: true })).toBeVisible();
  expect(resolutions.map((response) => response.status())).toEqual([200]);
  expect((await resolutions[0]?.request().allHeaders())?.referer ?? '').not.toContain(event.token);
  await expect(page).toHaveURL((url) => url.pathname === canonical && !url.search && !url.hash);
  await info.attach('Event after canonical transition', { body: await page.screenshot(), contentType: 'image/png' });

  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === '/');
  await page.goForward();
  await expect(page).toHaveURL((url) => url.pathname === canonical);
  await expect(page.getByRole('heading', { name: event.title, exact: true })).toBeVisible();
  const [reload] = await Promise.all([
    page.waitForResponse((response) => new URL(response.url()).pathname === '/api' + canonical),
    page.reload(),
  ]);
  expect(reload.status()).toBe(200);
  expect(await reload.text()).not.toContain(event.token);
  await expect(page.getByRole('heading', { name: event.title, exact: true })).toBeVisible();
  expect(line.bootstraps).toHaveLength(1);
  expect(logs.join('\n')).not.toContain(event.token);
  await expect(page.getByRole('link', { name: home, exact: true })).toHaveAttribute('href', '/');
  await info.attach('Canonical reload without LINE bootstrap', { body: await page.screenshot(), contentType: 'image/png' });
});

test('A03 opens a newly forwarded published cancellation as read-only at 320 px', async ({ page, line }, info) => {
  const event = browserEvents.cancelled;
  await page.setViewportSize({ width: 320, height: 700 });
  await line.mode('external');
  await page.goto('/e/' + event.token);
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/events/' + event.id && !url.search && !url.hash);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: event.title, exact: true })).toBeVisible();
  await expect(main.getByText('นัดหมายถูกยกเลิก · ดูประวัติเท่านั้น')).toBeVisible();
  await expect(main.getByRole('region', { name: 'คำตอบล่าสุดของคุณ' })).toBeVisible();
  await expect(main.getByRole('button')).toHaveCount(1);
  await expect(main.getByRole('button', { name: 'ดูข้อมูลล่าสุด', exact: true })).toBeEnabled();
  await expect(main.locator('form, input, select, textarea')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await info.attach('Read-only cancellation at 320 px', { body: await page.screenshot(), contentType: 'image/png' });
});

const denied = [
  ['AC-042 guessed event', '/events/' + browserEvents.unrelated.id, browserEvents.unrelated.title],
  ['AC-042 guessed dashboard', '/events/' + browserEvents.unrelated.id + '/dashboard', browserEvents.unrelated.title],
  ['guessed draft', '/events/' + browserEvents.draft.id, browserEvents.draft.title],
  ['draft invitation', '/e/' + browserEvents.draft.token, browserEvents.draft.title],
  ['never-published cancellation link', '/e/' + browserEvents.unpublished.token, browserEvents.unpublished.title],
  ['malformed invitation', '/e/%2f%2fother.example', 'Synthetic Organizer'],
  ['unknown invitation', '/e/a03-fixture-unknown-link', 'Synthetic Organizer'],
] as const;

for (const [scenario, path, privateTitle] of denied) {
  test(`A03 ${scenario} shows the private Thai unavailable view`, async ({ page, line }, info) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await line.mode('in-client');
    await page.goto(path);
    await page.getByRole('button', { name: signIn, exact: true }).click();
    await expect(page.getByRole('heading', { name: unavailable, exact: true })).toBeVisible();
    await expect(page.getByText('ไม่สามารถเปิดนัดหมายนี้ได้ กรุณาขอลิงก์ใหม่จากผู้จัด')).toBeVisible();
    await expect(page.getByText(privateTitle)).toHaveCount(0);
    const recovery = page.getByRole('link', { name: home, exact: true });
    await expect(recovery).toHaveAttribute('href', '/');
    expect((await recovery.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await info.attach('Unavailable view at 320 px', { body: await page.screenshot(), contentType: 'image/png' });

    if (scenario === 'malformed invitation') await expect(page).toHaveURL((url) => url.pathname === '/invitation-unavailable');

    if (scenario === 'unknown invitation') {
      const mockup = await page.context().newPage();
      try {
        await mockup.goto(new URL('../../design/page/access.html#unavailable', import.meta.url).href);
        for (const width of [320, 1280]) {
          const viewport = { width, height: 700 };
          await mockup.setViewportSize(viewport);
          await page.setViewportSize(viewport);
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
          await info.attach(`Reviewed unavailable mockup at ${width} px`, {
            body: await mockup.locator('#unavailable').screenshot(), contentType: 'image/png',
          });
          if (width !== 320) {
            await info.attach(`Unavailable view at ${width} px`, { body: await page.screenshot(), contentType: 'image/png' });
          }
        }
      } finally {
        await mockup.close();
      }
      await recovery.click();
      await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน', exact: true })).toBeVisible();
    }
  });
}
