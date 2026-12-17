import { expect, type Page, type Route, type TestInfo } from '@playwright/test';
import type { D1Database } from '@cloudflare/workers-types';
import { browserAuthDatabase, test } from '../support/browser-auth';
import { browserEvents } from '../support/browser-events';

test.use({ authDb: browserAuthDatabase });

const event = {
  title: 'มื้อกลางวันกับเพื่อน',
  date: '2026-12-09T07:20:00.000Z',
  deadline: '2099-12-09T05:00:00.000Z',
  location: 'Central World',
  description: 'นัดเจอกันหน้าร้านก่อนเข้ารับประทานอาหาร',
  restaurant: 'ร้านตัวอย่าง',
};
const responseLabel = 'คำตอบของคุณ';
const attendeesLabel = 'ใครไปบ้าง';
const refreshLabel = 'ดูข้อมูลล่าสุด';

const card = (page: Page) => page.getByRole('region', { name: event.title, exact: true });
const navigation = (page: Page) => page.getByRole('navigation', { name: 'เมนูนัดหมาย' });
const viewLink = (page: Page, name: string) => navigation(page).getByRole('link', { name, exact: true });

async function seedEvent(db: D1Database) {
  const id = crypto.randomUUID();
  const token = 'ui01-' + crypto.randomUUID();
  const eventPath = '/events/' + id;
  await db.prepare(`INSERT INTO events (id, organizer_id, share_token, title, status, event_datetime, response_deadline,
    location_name, description, restaurant_name, published_at, created_at, updated_at)
    SELECT ?, organizer_id, ?, ?, 'PUBLISHED', ?, ?, ?, ?, ?, 1, 1, 1 FROM events WHERE id = ?`)
    .bind(id, token, event.title, Date.parse(event.date), Date.parse(event.deadline),
      event.location, event.description, event.restaurant, browserEvents.active.id).run();
  return { id, token, eventPath, attendeesPath: eventPath + '/dashboard' };
}

async function assertLayout(page: Page, width: number) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  for (const target of [viewLink(page, responseLabel), viewLink(page, attendeesLabel),
    card(page).getByRole('button', { name: refreshLabel })]) {
    const box = await target.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
}

async function captureViews(page: Page, info: TestInfo) {
  const reference = await page.context().newPage();
  try {
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await reference.setViewportSize({ width, height: 900 });
      for (const [name, hash] of [[responseLabel, 'response'], [attendeesLabel, 'attendees']] as const) {
        await viewLink(page, name).click();
        await expect(viewLink(page, name)).toHaveAttribute('aria-current', 'page');
        await reference.goto(new URL('../../design/page/rsvp-event.html#' + hash, import.meta.url).href);
        await expect(viewLink(reference, name)).toHaveAttribute('aria-current', 'page');
        for (const [target, label] of [[page, 'Application'], [reference, 'Reviewed reference']] as const) {
          await assertLayout(target, width);
          await info.attach(label + ' · ' + hash + ' · ' + width + ' px', {
            body: await target.screenshot({ fullPage: true }), contentType: 'image/png',
          });
        }
      }
    }
  } finally {
    await reference.close();
  }
}

// UI01-AC1, UI01-AC2, UI01-AC4, UI01-AC5
test('UI01 shares event facts and navigation', async ({ page, line, authDb }, info) => {
  const { id, token, eventPath, attendeesPath } = await seedEvent(authDb.db);
  await line.mode('in-client');
  await page.goto('/e/' + token);
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
  await expect(page).toHaveURL(eventPath);
  await expect(card(page)).toBeVisible();
  await expect(page.getByRole('banner').getByText('มาจอย', { exact: true })).toBeVisible();
  await expect(card(page).getByText(event.description, { exact: true })).toBeVisible();
  const facts = async (hasRestaurant = false) => {
    await expect(card(page).getByRole('heading', { name: event.title, level: 1 })).toBeVisible();
    await expect(card(page).getByText('เปิดรับคำตอบ', { exact: true })).toBeVisible();
    await expect(card(page).getByText(event.location, { exact: true })).toBeVisible();
    if (hasRestaurant) await expect(card(page).getByText(event.restaurant, { exact: true })).toBeVisible();
    await expect(card(page).locator('time[datetime="' + event.date + '"]')).toHaveText(/เวลา 14:20 น\./);
    await expect(card(page).locator('time[datetime="' + event.deadline + '"]')).toHaveText(/เวลา 12:00 น\./);
  };
  await facts();
  await expect(viewLink(page, responseLabel)).toHaveAttribute('href', eventPath);
  const responseLink = viewLink(page, responseLabel);
  await expect(responseLink).toHaveAttribute('aria-current', 'page');
  await expect(responseLink).toHaveCSS('border-bottom-color', 'rgb(10, 138, 68)');
  const activeBackground = await responseLink.evaluate((link) => getComputedStyle(link).backgroundColor);
  await responseLink.hover();
  await expect(responseLink).toHaveCSS('background-color', activeBackground);
  await expect(viewLink(page, attendeesLabel)).toHaveAttribute('href', attendeesPath);
  await viewLink(page, responseLabel).focus();
  await page.keyboard.press('Tab');
  await expect(viewLink(page, attendeesLabel)).toBeFocused();
  await expect(viewLink(page, attendeesLabel)).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(attendeesPath);
  await expect(page.getByRole('heading', { name: attendeesLabel, exact: true })).toBeFocused();
  await expect(viewLink(page, attendeesLabel)).toHaveAttribute('aria-current', 'page');
  await expect(viewLink(page, responseLabel)).not.toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('link', { name: 'จัดการสถานะนัดหมาย' })).toHaveCount(0);
  await facts(true);
  await page.goBack();
  await expect(page).toHaveURL(eventPath);
  await expect(page.getByRole('heading', { name: responseLabel, exact: true })).toBeFocused();
  for (const [path, active, inactive] of [
    [eventPath, responseLabel, attendeesLabel],
    [attendeesPath, attendeesLabel, responseLabel],
  ] as const) {
    await page.evaluate((next) => {
      window.history.pushState(window.history.state, '', next);
      window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
    }, path + '/');
    await expect(page).toHaveURL(path + '/');
    await expect(viewLink(page, active)).toHaveAttribute('aria-current', 'page');
    await expect(viewLink(page, inactive)).not.toHaveAttribute('aria-current', 'page');
  }
  await captureViews(page, info);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.addStyleTag({ content: ':root { font-size: 200%; }' });
  await assertLayout(page, 320);
  await viewLink(page, responseLabel).click();
  await expect(viewLink(page, responseLabel)).toHaveAttribute('aria-current', 'page');
  await assertLayout(page, 320);
  const submit = page.getByRole('button', { name: 'บันทึกคำตอบ', exact: true });
  await expect(submit).toBeVisible();
  expect((await submit.boundingBox())?.height).toBeGreaterThanOrEqual(44);

  for (const suffix of ['', '/dashboard']) {
    await page.goto('/events/' + browserEvents.unrelated.id + suffix);
    await expect(page.getByRole('heading', { name: 'เปิดนัดหมายไม่ได้' })).toBeVisible();
    await expect(page.getByText(browserEvents.unrelated.title)).toHaveCount(0);
    await expect(navigation(page)).toHaveCount(0);
  }
  await info.attach('Generic recovery for denied event', { body: await page.screenshot(), contentType: 'image/png' });

  await authDb.db.prepare(`UPDATE events SET organizer_id = (SELECT id FROM users WHERE line_user_id = 'synthetic-line-user')
    WHERE id = ?`).bind(id).run();
  await page.goto(eventPath);
  await facts(true);
  const manage = page.getByRole('link', { name: 'จัดการสถานะนัดหมาย', exact: true });
  await expect(manage).toHaveAttribute('href', eventPath + '/manage');
  await viewLink(page, attendeesLabel).click();
  await expect(viewLink(page, attendeesLabel)).toHaveAttribute('aria-current', 'page');
  await manage.click();
  await expect(page).toHaveURL(eventPath + '/manage');
  await expect(page.getByRole('button', { name: 'ปิดรับคำตอบ', exact: true })).toBeVisible();
});

// UI01-AC3
test('UI01 refresh and route switches retain the response draft', async ({ page, line, authDb }, info) => {
  const { db } = authDb;
  const { id, token, eventPath, attendeesPath } = await seedEvent(db);
  await db.prepare(`INSERT INTO menu_items (id,event_id,name,price_satang,display_order,created_at,updated_at)
    VALUES (?,?,'ข้าวผัด',8000,0,1,1)`).bind(id + '-rice', id).run();
  await line.mode('in-client');
  await page.goto('/e/' + token);
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();

  const form = page.getByRole('form', { name: 'ตอบรับนัดหมาย' });
  const going = form.getByRole('radio', { name: 'ไป', exact: true });
  const count = form.getByRole('spinbutton', { name: 'จำนวนผู้ติดตาม' });
  const quantity = form.getByRole('spinbutton', { name: /ข้าวผัด/ });
  const note = form.getByRole('textbox', { name: /หมายเหตุสำหรับข้าวผัด/ });
  const refresh = card(page).getByRole('button', { name: refreshLabel, exact: true });
  const saved = page.getByRole('region', { name: 'สรุปคำตอบของคุณ' });
  const edit = page.getByRole('button', { name: 'แก้ไขคำตอบ' });
  const activity: string[] = [];
  page.on('request', (request) => {
    const pathname = new URL(request.url()).pathname;
    if (pathname.startsWith('/api' + eventPath)) activity.push(request.method() + ' ' + pathname);
  });

  const assertDraft = async (guests: string, portions: string, notes: string) => {
    await expect(going).toBeChecked();
    await expect(count).toHaveValue(guests);
    await expect(quantity).toHaveValue(portions);
    await expect(note).toHaveValue(notes);
  };

  async function failAndRetry(route: '/my-response' | '/dashboard') {
    const endpoint = '/api' + eventPath + route;
    let releaseFailure!: () => void;
    const pending = new Promise<void>((resolve) => { releaseFailure = resolve; });
    let fail = true;
    line.afterEventResponse = async (request, response) => {
      if (request.method() !== 'GET' || new URL(request.url()).pathname !== endpoint || !fail) return response;
      fail = false;
      await pending;
      return new Response(null, { status: 503 });
    };
    const before = activity.length;
    await refresh.focus();
    try {
      await page.keyboard.press('Enter');
      await expect(card(page).getByRole('status')).toContainText('กำลังอัปเดตข้อมูล');
      await expect(refresh).toBeFocused();
      await expect(card(page).getByText(event.location, { exact: true })).toBeVisible();
    } finally {
      releaseFailure();
    }
    await expect(card(page).getByRole('alert')).toContainText(/อัปเดตข้อมูล.*ไม่สำเร็จ/);
    await expect(card(page).getByText(event.location, { exact: true })).toBeVisible();
    await info.attach('Recoverable read failure ' + route, { body: await page.screenshot(), contentType: 'image/png' });
    await refresh.press('Enter');
    await expect(card(page).getByRole('status')).toHaveText('อัปเดตข้อมูลแล้ว');
    await expect(card(page).getByRole('alert')).toHaveCount(0);
    expect(activity.slice(before)).toEqual(['GET ' + endpoint, 'GET ' + endpoint]);
  }

  await going.check();
  await count.fill('1');
  await quantity.fill('1');
  await note.fill('ไม่ใส่พริก');
  await failAndRetry('/my-response');
  await assertDraft('1', '1', 'ไม่ใส่พริก');
  await viewLink(page, attendeesLabel).click();
  await expect(page).toHaveURL(attendeesPath);
  await expect(viewLink(page, attendeesLabel)).toHaveAttribute('aria-current', 'page');
  await failAndRetry('/dashboard');
  await page.goBack();
  await expect(page).toHaveURL(eventPath);
  await assertDraft('1', '1', 'ไม่ใส่พริก');
  expect(activity.every((entry) => entry.startsWith('GET '))).toBe(true);

  let releaseSave!: () => void;
  let receivedSave!: () => void;
  const pausedSave = new Promise<void>((resolve) => { releaseSave = resolve; });
  const saveStarted = new Promise<void>((resolve) => { receivedSave = resolve; });
  const responseUrl = '**/api' + eventPath + '/my-response';
  const pauseSave = async (route: Route) => {
    if (route.request().method() === 'PUT') {
      receivedSave();
      await pausedSave;
    }
    await route.fallback();
  };
  await page.route(responseUrl, pauseSave);
  const savedResponse = page.waitForResponse((response) => response.request().method() === 'PUT' && response.url().endsWith('/my-response'));
  try {
    await form.getByRole('button', { name: 'บันทึกคำตอบ' }).click();
    await saveStarted;
    await viewLink(page, attendeesLabel).click();
    await expect(viewLink(page, attendeesLabel)).toHaveAttribute('aria-current', 'page');
    await viewLink(page, responseLabel).click();
    await expect(saved).toHaveCount(0);
    await assertDraft('1', '1', 'ไม่ใส่พริก');
    await count.fill('2');
    await quantity.fill('2');
    await note.fill('ไม่ใส่กระเทียม');
  } finally {
    releaseSave();
  }
  expect((await savedResponse).ok()).toBe(true);
  await page.unroute(responseUrl, pauseSave);
  await expect(page.getByText('2 คน จาก 1 บัญชี')).toBeVisible();
  await expect(page.getByRole('status', { name: 'สถานะการบันทึกคำตอบ' })).toHaveText('บันทึกคำตอบแล้ว');
  await assertDraft('2', '2', 'ไม่ใส่กระเทียม');
  await viewLink(page, attendeesLabel).click();
  await expect(viewLink(page, attendeesLabel)).toHaveAttribute('aria-current', 'page');
  await viewLink(page, responseLabel).click();
  await assertDraft('2', '2', 'ไม่ใส่กระเทียม');
  await info.attach('Newer unsaved response fields after delayed save', { body: await page.screenshot(), contentType: 'image/png' });

  await viewLink(page, attendeesLabel).click();
  await expect(viewLink(page, attendeesLabel)).toHaveAttribute('aria-current', 'page');
  await line.expireSession();
  await refresh.click();
  await expect(page.getByRole('heading', { name: 'กรุณาเข้าสู่ระบบอีกครั้ง' })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await info.attach('Expired session after dashboard refresh', { body: await page.screenshot(), contentType: 'image/png' });
  await page.getByRole('button', { name: 'เข้าสู่ระบบอีกครั้ง', exact: true }).click();
  await expect(page).toHaveURL(attendeesPath);
  await viewLink(page, responseLabel).click();
  await expect(saved).toContainText('ไม่ใส่พริก');
  await edit.click();
  await assertDraft('1', '1', 'ไม่ใส่พริก');

  await count.fill('3');
  await page.reload();
  await edit.click();
  await assertDraft('1', '1', 'ไม่ใส่พริก');
  await count.fill('4');
  await page.getByRole('button', { name: 'ออกจากระบบ', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ออกจากระบบแล้ว' })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
  await expect(page).toHaveURL(eventPath);
  await edit.click();
  await assertDraft('1', '1', 'ไม่ใส่พริก');

  await db.prepare(`UPDATE events SET status = 'CLOSED', location_name = ?, revision = revision + 1 WHERE id = ?`)
    .bind('จุดนัดพบใหม่', id).run();
  await refresh.click();
  await expect(card(page).getByText('จุดนัดพบใหม่', { exact: true })).toBeVisible();
  await expect(card(page).getByText('ปิดรับคำตอบแล้ว', { exact: true })).toBeVisible();
  await expect(form.getByRole('button', { name: 'บันทึกคำตอบ' })).toHaveCount(0);

  await viewLink(page, attendeesLabel).click();
  await expect(viewLink(page, attendeesLabel)).toHaveAttribute('aria-current', 'page');
  await db.prepare('DELETE FROM event_access WHERE event_id = ?').bind(id).run();
  await refresh.click();
  await expect(page.getByRole('heading', { name: 'เปิดนัดหมายไม่ได้' })).toBeFocused();
  await expect(card(page)).toHaveCount(0);
  await expect(navigation(page)).toHaveCount(0);
  expect(activity.filter((entry) => !entry.startsWith('GET '))).toEqual(['PUT /api' + eventPath + '/my-response']);
});


// UI01-AC1, UI01-AC3
test('UI01 keeps newer canonical organizer locations when response reconciliation fails', async ({ page, line, authDb }, info) => {
  const { db } = authDb;
  const { id, token, eventPath } = await seedEvent(db);
  await line.mode('in-client');
  await page.goto('/e/' + token);
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
  await expect(page).toHaveURL(eventPath);
  await db.prepare(`UPDATE events SET organizer_id = (SELECT id FROM users WHERE line_user_id = 'synthetic-line-user')
    WHERE id = ?`).bind(id).run();
  await page.goto(eventPath);
  await expect(page.getByRole('form', { name: 'ตอบรับนัดหมาย' })).toBeVisible();
  await expect(card(page).getByText(event.location, { exact: true })).toBeVisible();

  const updateLocation = (name: string | null, url: string | null = null) => db.prepare(
    'UPDATE events SET location_name = ?, location_url = ?, revision = revision + 1 WHERE id = ?',
  ).bind(name, url, id).run();
  const responsePath = '/api' + eventPath + '/my-response';
  const refresh = card(page).getByRole('button', { name: refreshLabel, exact: true });
  for (const [name, url] of [
    ['จุดนัดพบใหม่', null],
    [null, 'https://example.invalid/new-venue'],
    [null, null],
  ] as const) {
    await updateLocation('จุดนัดพบระหว่างอัปเดต');
    let reads = 0;
    line.afterEventResponse = async (request, response) => {
      if (request.method() !== 'GET' || new URL(request.url()).pathname !== responsePath) return response;
      if (++reads !== 1) return new Response(null, { status: 503 });
      await updateLocation(name, url);
      return response;
    };

    await refresh.click();
    await expect.poll(() => reads).toBe(2);
    await expect(card(page).getByRole('alert')).toContainText('อัปเดตข้อมูลไม่สำเร็จ');
    await expect(card(page).getByText(event.location, { exact: true })).toHaveCount(0);
    const expectedLocation = name ?? url;
    if (expectedLocation) await expect(card(page).getByText(expectedLocation, { exact: true })).toBeVisible();
    else await expect(card(page).getByText('สถานที่', { exact: true })).toHaveCount(0);
  }
  await info.attach('Cleared organizer location after response read failure', { body: await page.screenshot(), contentType: 'image/png' });
});

// UI01-AC2, UI01-AC3
test('UI01 can return to the response after the first dashboard read fails', async ({ page, line, authDb }, info) => {
  const { token, eventPath, attendeesPath } = await seedEvent(authDb.db);
  await line.mode('in-client');
  await page.goto('/e/' + token);
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
  const form = page.getByRole('form', { name: 'ตอบรับนัดหมาย' });
  await form.getByRole('radio', { name: 'ยังไม่แน่ใจ', exact: true }).check();
  line.afterEventResponse = async (request, response) => new URL(request.url()).pathname === '/api' + attendeesPath
    ? new Response(null, { status: 503 }) : response;

  await viewLink(page, attendeesLabel).click();
  await expect(page.getByRole('alert')).toContainText('อัปเดตข้อมูลสรุปไม่สำเร็จ');
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: refreshLabel, exact: true })).toBeEnabled();
  const back = page.getByRole('link', { name: responseLabel, exact: true });
  await expect(back).toHaveAttribute('href', eventPath);
  await info.attach('Response link during initial dashboard recovery', { body: await page.screenshot(), contentType: 'image/png' });
  await back.click();
  await expect(form.getByRole('radio', { name: 'ยังไม่แน่ใจ', exact: true })).toBeChecked();
});
