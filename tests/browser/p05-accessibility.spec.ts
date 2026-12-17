import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { browserAuthDatabase, test } from '../support/browser-auth';
import { browserEvents } from '../support/browser-events';

// The Home empty-state checks need a worker distinct from suites that save events.
test.use({
  // eslint-disable-next-line no-empty-pattern -- Playwright requires a fixture dependency object.
  authDb: async ({}, use) => browserAuthDatabase({}, use),
});

const signIn = (page: Page) => page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE' }).click();
const retry = (page: Page) => page.getByRole('button', { name: 'ลองอีกครั้ง', exact: true });

async function capture(page: Page, info: TestInfo, name: string) {
  await info.attach(name, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
}

async function tabTo(page: Page, control: Locator, limit: number) {
  await page.bringToFront();
  for (let step = 0; step < limit; step++) {
    await page.keyboard.press('Tab');
    if (await control.evaluate((element) => element.ownerDocument.activeElement === element)) break;
  }
  await expect(control).toBeFocused();
}

test('P05 Thai recovery restores keyboard focus after an interactive LINE sign-in fails', async ({ page, line }, info) => {
  await line.mode('in-client');
  line.failVerificationOnce = true;
  await page.goto('/');
  const signInButton = page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true });
  await tabTo(page, signInButton, 2);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('โปรดลองเข้าสู่ระบบอีกครั้ง');
  await expect(page.getByRole('button', { name: 'ลองเข้าสู่ระบบอีกครั้ง' })).toBeFocused();
  await capture(page, info, 'LINE sign-in failure and focused retry');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน', exact: true })).toBeVisible();
});

test('P05 Thai recovery retries event and history reads in place', async ({ page, line }, info) => {
  await line.mode('in-client');
  const event = browserEvents.cancelled;
  const eventPath = '/events/' + event.id;
  let eventFailures = 2;
  let responseFailures = 2;
  let releaseEventRetry!: () => void;
  let releaseResponseRetry!: () => void;
  const eventRetry = new Promise<void>((resolve) => { releaseEventRetry = resolve; });
  const responseRetry = new Promise<void>((resolve) => { releaseResponseRetry = resolve; });
  let documentLoads = 0;
  page.on('request', (request) => { if (request.resourceType() === 'document') documentLoads++; });
  line.afterEventResponse = async (request, response) => {
    const path = new URL(request.url()).pathname;
    if (path === '/api' + eventPath && eventFailures-- > 0) {
      if (eventFailures === 0) await eventRetry;
      return new Response(null, { status: 503 });
    }
    if (path === '/api' + eventPath + '/my-response' && responseFailures-- > 0) {
      if (responseFailures === 0) await responseRetry;
      return new Response(null, { status: 503 });
    }
    return response;
  };

  await page.goto('/e/' + event.token);
  await expect(page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE' })).toBeVisible();
  await expect(page.getByText(event.title, { exact: true })).toHaveCount(0);
  await page.goto('/');
  await signIn(page);
  await page.goto('/path-that-does-not-exist');
  await expect(page.getByRole('heading', { name: 'ไม่พบหน้านี้' })).toBeVisible();
  await page.getByRole('link', { name: 'กลับไปหน้านัดหมายของฉัน' }).click();
  await expect(page.getByRole('heading', { name: 'ยังไม่มีนัดหมาย', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'ที่ฉันตอบรับ' }).click();
  await expect(page.getByRole('heading', { name: 'ยังไม่มีนัดหมายที่ตอบรับ' })).toBeVisible();
  await page.getByRole('link', { name: 'ที่ผ่านมา' }).click();
  await expect(page.getByRole('heading', { name: 'ยังไม่มีนัดหมายที่ผ่านมา' })).toBeVisible();
  await page.goto('/e/' + event.token);
  await expect(page.getByRole('heading', { name: 'เปิดนัดหมายไม่สำเร็จ' })).toBeVisible();
  const initialDocumentLoads = documentLoads;
  await retry(page).click();
  try {
    await expect(page.getByRole('status')).toContainText('กำลังเปิดนัดหมาย');
    await expect(retry(page)).toBeFocused();
    expect(documentLoads).toBe(initialDocumentLoads);
  } finally {
    releaseEventRetry();
  }
  await expect(page.getByRole('alert')).toContainText('ตรวจสอบการเชื่อมต่อ');
  await retry(page).press('Enter');
  await expect(page.getByRole('heading', { name: event.title })).toBeFocused();

  await expect(page.getByRole('alert')).toContainText('โหลดคำตอบไม่สำเร็จ');
  await retry(page).click();
  try {
    await expect(page.getByRole('status').filter({ hasText: 'กำลังโหลดคำตอบของคุณ' })).toBeVisible();
    await expect(retry(page)).toBeFocused();
  } finally {
    releaseResponseRetry();
  }
  await expect(page.getByRole('alert')).toContainText('โหลดข้อมูลล่าสุดไม่สำเร็จ');
  await retry(page).press('Enter');
  await expect(page.getByRole('heading', { name: 'คำตอบล่าสุดของคุณ' })).toBeFocused();
  await expect(page.getByText('ยังไม่ได้ตอบรับ')).toBeVisible();
  await expect(page.getByRole('button', { name: 'บันทึกคำตอบ', exact: true })).toHaveCount(0);
  expect(documentLoads).toBe(initialDocumentLoads);
  await capture(page, info, 'Recovered read-only history');

  await page.goto('/events/' + browserEvents.unrelated.id);
  await expect(page.getByRole('heading', { name: 'เปิดนัดหมายไม่ได้' })).toBeVisible();
  await expect(page.getByText(browserEvents.unrelated.title)).toHaveCount(0);
});

test('P05 mobile and focus restores focus when a summary section becomes unavailable', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  const event = browserEvents.active;
  await authDb.db.prepare('UPDATE events SET enable_food_ordering = 1, enable_payment_tracking = 1 WHERE id = ?').bind(event.id).run();
  await page.goto('/e/' + event.token);
  await signIn(page);
  const eventPath = '/events/' + event.id;
  await expect(page.getByRole('heading', { name: event.title })).toBeVisible();
  await page.getByRole('link', { name: 'ใครไปบ้าง' }).click();
  const payments = page.getByRole('button', { name: 'การชำระเงิน', exact: true });
  await payments.click();
  line.afterEventResponse = async (request, response) => new URL(request.url()).pathname === '/api' + eventPath + '/summary'
    ? Response.json({ data: { text: null } }) : response;
  const copy = page.getByRole('button', { name: 'คัดลอกสรุปการชำระเงิน' });
  await copy.focus();
  await copy.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'ไม่มีข้อความสรุปสำหรับส่วนนี้' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'ผู้เข้าร่วม', exact: true })).toBeFocused();
  await expect(payments).toHaveCount(0);
  await capture(page, info, 'Focus returns to the available dashboard section');
});

test('P05 mobile and focus compares the Thai core flows at 320 and 1280 px', async ({ page, line }, info) => {
  test.slow();
  await line.mode('in-client');
  const reference = await page.context().newPage();

  async function compare(screen: string, mockup: string, section?: string) {
    await reference.goto(new URL('../../design/page/' + mockup, import.meta.url).href);
    const main = page.getByRole('main');
    const logout = page.getByRole('banner').getByRole('button', { name: 'ออกจากระบบ', exact: true });
    const targets = main.locator('a:visible, button:visible, summary:visible, textarea:visible, select:visible, ' +
      'input:visible:not([type=radio]):not([type=checkbox]), label:visible:has(input[type=radio],input[type=checkbox])').or(logout);
    for (const width of [320, 1280]) {
      const viewport = { width, height: 800 };
      await page.setViewportSize(viewport);
      await reference.setViewportSize(viewport);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await expect.poll(() => reference.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      for (const target of await targets.all()) {
        expect((await target.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      }
      const interactive = main.getByRole('link').or(main.getByRole('button')).or(main.getByRole('radio'))
        .or(main.getByRole('checkbox')).or(main.getByRole('textbox')).or(main.getByRole('spinbutton'));
      for (const control of await interactive.all()) await expect(control).toHaveAccessibleName(/\S/);
      const control = main.getByRole('link').or(main.getByRole('button')).or(main.getByRole('textbox')).first();
      await tabTo(page, control, await targets.count() * 2 + 2);
      await expect(control).toHaveCSS('outline-style', 'solid');
      await capture(page, info, `Application · ${screen} · ${width} px`);
      const referenceArea = section ? reference.locator(section) : reference.getByRole('main');
      await info.attach(`Approved mockup · ${screen} · ${width} px`, {
        body: await referenceArea.screenshot(), contentType: 'image/png',
      });
    }

    await page.setViewportSize({ width: 320, height: 800 });
    const enlarged = await page.addStyleTag({ content: `
      html { font-size: 200% !important; }
      .session-toolbar { letter-spacing: .12em; }
    ` });
    try {
      if (screen === 'My Events empty view') {
        await expect(logout).toBeVisible();
        await capture(page, info, 'My Events · 320 px · 200% text with wider toolbar spacing');
      }
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      for (const target of await targets.all()) {
        const box = await target.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(321);
      }
    } finally {
      await enlarged.evaluate((element) => element.parentNode?.removeChild(element));
    }
  }

  try {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'เข้าสู่ระบบด้วย LINE' })).toBeVisible();
    await compare('LINE sign-in', 'access.html#signin', '#signin');
    await signIn(page);

    await expect(page.getByRole('heading', { name: 'ยังไม่มีนัดหมาย', exact: true })).toBeVisible();
    await compare('My Events empty view', 'home.html#empty');
    await page.getByRole('link', { name: 'สร้างนัดหมาย', exact: true }).first().click();
    await expect(page.getByLabel('ชื่อนัด', { exact: true })).toBeVisible();
    await compare('Organizer draft', 'organizer.html#draft', '#draft');
    await page.getByRole('button', { name: 'บันทึกแบบร่าง' }).press('Enter');
    await expect(page.getByLabel('ชื่อนัด', { exact: true })).toBeFocused();

    await page.goto('/e/' + browserEvents.active.token);
    await expect(page.getByRole('radio', { name: 'เข้าร่วม', exact: true })).toBeVisible();
    await page.getByRole('radio', { name: 'เข้าร่วม', exact: true }).check();
    await compare('RSVP', 'response.html');
    await page.getByRole('link', { name: 'ใครไปบ้าง' }).click();
    await expect(page.getByRole('button', { name: 'คัดลอกสรุปนัดหมาย' })).toBeVisible();
    await compare('Dashboard', 'dashboard.html');

    await page.goto('/e/' + browserEvents.cancelled.token);
    await expect(page.getByRole('heading', { name: 'คำตอบล่าสุดของคุณ' })).toBeVisible();
    await expect(page.getByText('นัดหมายถูกยกเลิก · ดูประวัติเท่านั้น')).toBeVisible();
    await page.goto('/?view=past');
    await expect(page.getByRole('link', { name: 'ดูประวัตินัดที่ยกเลิก' })).toBeVisible();
    await compare('Read-only history entry', 'home.html#past', '#past');
  } finally {
    await reference.close();
  }
});

test('P05 Thai recovery keeps preview and share retries reachable after repeated failures', async ({ page, line }, info) => {
  await line.mode('in-client');
  await page.goto('/e/' + browserEvents.active.token);
  await signIn(page);
  await expect(page.getByRole('heading', { name: browserEvents.active.title })).toBeVisible();
  const draftId = await line.seedUndatedDraft('แบบร่างทดสอบ P05');
  const views = [
    { path: '/events/' + draftId + '/preview', title: 'ตรวจสอบก่อนเผยแพร่' },
    { path: '/events/' + browserEvents.active.id + '/share', title: 'ลิงก์เชิญเข้าร่วมนัดหมาย' },
  ];

  for (const view of views) {
    let failures = 2;
    let releaseRetry!: () => void;
    const retryRead = new Promise<void>((resolve) => { releaseRetry = resolve; });
    line.afterEventResponse = async (request, response) => {
      if (new URL(request.url()).pathname !== '/api' + view.path || failures-- <= 0) return response;
      if (failures === 0) await retryRead;
      return new Response(null, { status: 503 });
    };
    await page.goto(view.path);
    try {
      await expect(page.getByRole('alert')).toContainText('โหลดข้อมูลไม่สำเร็จ');
      await tabTo(page, retry(page), 3);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('status')).toContainText('กำลังเปิดนัดหมาย');
      await expect(retry(page)).toBeFocused();
      await expect(retry(page)).toHaveAttribute('aria-disabled', 'true');
    } finally {
      releaseRetry();
    }
    await expect(page.getByRole('alert')).toContainText('โหลดข้อมูลไม่สำเร็จ');
    await expect(retry(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: view.title, exact: true })).toBeFocused();
    await capture(page, info, view.title);
  }
});
