import { expect, type Page, type TestInfo } from '@playwright/test';
import { browserAuthDatabase, test } from '../support/browser-auth';
import { browserEvents, homeEvents } from '../support/browser-events';

// Use a separate database because these scenarios persist drafts for the synthetic LINE account.
test.use({ authDb: browserAuthDatabase, timezoneId: 'America/Los_Angeles' });

const signIn = 'เข้าสู่ระบบด้วย LINE';
const save = 'บันทึกแบบร่าง';
const backHome = 'กลับไปหน้านัดหมายของฉัน';
const edit = 'แก้ไขแบบร่าง';

async function captureDraft(page: Page, info: TestInfo) {
  const mockup = await page.context().newPage();
  try {
    for (const width of [1280, 320]) {
      const viewport = { width, height: 800 };
      await page.setViewportSize(viewport);
      await mockup.setViewportSize(viewport);
      await mockup.goto(new URL('../../design/page/organizer.html#draft', import.meta.url).href);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const panel = page.getByRole('region', { name: 'สร้างนัดหมาย' });
      for (const control of await panel.locator('input:not([type=checkbox]), textarea, label:has(input[type=checkbox]), button, a').all()) {
        expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      }
      await info.attach(`Draft form at ${width} px`, {
        body: await panel.screenshot(), contentType: 'image/png',
      });
      await info.attach(`Approved Organizer draft mockup at ${width} px`, {
        body: await mockup.locator('#draft').screenshot(), contentType: 'image/png',
      });
    }
  } finally {
    await mockup.close();
  }
}

test('O01 AC-003 participant creates a Bangkok draft after keyboard and field error recovery', async ({ page, line }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  await line.seedMyEvents();
  await page.getByRole('link', { name: 'ที่ฉันตอบรับ' }).click();
  await expect(page.getByRole('heading', { name: homeEvents.joined.title })).toBeVisible();
  const create = page.getByRole('link', { name: 'สร้างนัดหมาย' });
  await create.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/events/new');

  const form = page.getByRole('region', { name: 'สร้างนัดหมาย' });
  const title = form.getByLabel('ชื่อนัด', { exact: true });
  const date = form.getByLabel('วันที่นัด');
  const time = form.getByLabel('เวลาในกรุงเทพฯ', { exact: true });
  const deadline = form.getByLabel('ปิดรับคำตอบ (ถ้ามี)');
  const capacity = form.getByLabel('จำนวนคนสูงสุด (ถ้ามี)');
  const details = form.getByLabel('รายละเอียด', { exact: true });
  const locationUrl = form.getByLabel('ลิงก์สถานที่');
  const submit = form.getByRole('button', { name: save, exact: true });
  await expect(title).toBeVisible();
  await captureDraft(page, info);
  for (const label of ['อนุญาตผู้ติดตาม', 'เปิดรายการสั่งอาหาร', 'เปิดการแจ้งสถานะชำระเงิน']) {
    await expect(form.getByLabel(label)).toBeChecked();
  }
  await expect(deadline).toHaveValue('');
  await expect(capacity).toHaveValue('');

  await details.fill('พบกันหลังเลิกงาน');
  await submit.focus();
  await page.keyboard.press('Enter');
  await expect(title).toBeFocused();
  await expect(title).toHaveCSS('outline-style', 'solid');
  for (const field of [title, date, time]) {
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveAccessibleDescription(/กรุณา/);
  }
  await expect(details).toHaveValue('พบกันหลังเลิกงาน');

  await title.fill('นัดกินข้าว O01');
  await date.fill('2027-01-12');
  await time.fill('00:15');
  await locationUrl.fill('ftp://example.invalid/map');
  const invalid = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/events'
    && response.request().method() === 'POST');
  await submit.click();
  expect((await invalid).status()).toBe(422);
  await expect(locationUrl).toBeFocused();
  await expect(locationUrl).toHaveAccessibleDescription(/https:/);
  await expect(locationUrl).toHaveValue('ftp://example.invalid/map');
  await expect(title).toHaveValue('นัดกินข้าว O01');
  await expect(time).toHaveValue('00:15');
  await info.attach('Server field error at 320 px with the submitted values', {
    body: await page.screenshot({ fullPage: true }), contentType: 'image/png',
  });

  await locationUrl.fill('https://example.invalid/map');
  const created = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/events'
    && response.request().method() === 'POST');
  await submit.click();
  const reply = await created;
  expect(reply.status()).toBe(201);
  const { data } = await reply.json();
  expect(data.eventDateTime).toBe('2027-01-11T17:15:00.000Z');
  expect(data.viewerRole).toBe('organizer');
  await expect(page).toHaveURL(data.canonicalPath);
  await expect(page.getByRole('status')).toHaveText('บันทึกแบบร่างแล้ว');

  await page.getByRole('link', { name: backHome }).click();
  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'นัดกินข้าว O01' }) });
  await expect(card.getByText('ฉบับร่าง')).toBeVisible();
  await card.getByRole('link', { name: 'เปิดนัดหมาย' }).click();
  await expect(page).toHaveURL(data.canonicalPath);
  await page.getByRole('link', { name: edit }).click();
  await expect(page).toHaveURL(data.canonicalPath + '/edit');
  await expect(page.getByLabel('ชื่อนัด', { exact: true })).toHaveValue('นัดกินข้าว O01');
  await expect(page.getByLabel('วันที่นัด')).toHaveValue('2027-01-12');
  await expect(page.getByLabel('เวลาในกรุงเทพฯ', { exact: true })).toHaveValue('00:15');
  await expect(page.getByLabel('ลิงก์สถานที่')).toHaveValue('https://example.invalid/map');
  await info.attach('Draft reopened from My Events', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
});

test('O01 owner edits an undated draft and recovers from a stale save', async ({ page, line }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const initialTitle = 'ร่างเก่าที่ยังไม่กำหนดเวลา';
  const id = await line.seedUndatedDraft(initialTitle);
  const path = '/events/' + id;
  await page.goto(path + '/edit');
  const date = page.getByLabel('วันที่นัด');
  const time = page.getByLabel('เวลาในกรุงเทพฯ', { exact: true });
  const title = page.getByLabel('ชื่อนัด', { exact: true });
  const details = page.getByLabel('รายละเอียด', { exact: true });
  const submit = page.getByRole('button', { name: save, exact: true });
  await expect(title).toHaveValue(initialTitle);
  await expect(date).toHaveValue('');
  await expect(time).toHaveValue('');
  await submit.click();
  await expect(date).toBeFocused();

  const localTitle = ' ' + initialTitle + ' ';
  const updatedTitle = 'แก้ไขชื่อนัดจากอีกหน้าหนึ่ง';
  await title.fill(localTitle);
  await date.fill('2027-03-15');
  await time.fill('18:45');
  await page.getByLabel('ปิดรับคำตอบ (ถ้ามี)').fill('2027-03-14T19:30');
  await page.getByLabel('จำนวนคนสูงสุด (ถ้ามี)').fill('12');
  await page.getByLabel('เปิดการแจ้งสถานะชำระเงิน').uncheck();

  const otherStatus = await page.evaluate(async ({ endpoint, newTitle }) => {
    const { data } = await (await fetch('/api/me')).json();
    const response = await fetch(endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': data.csrfToken },
      body: JSON.stringify({
        expectedRevision: 0, title: newTitle, description: 'แก้ไขรายละเอียดจากอีกหน้าหนึ่ง',
        eventDateTime: '2027-03-16T12:45:00Z', locationUrl: 'https://example.invalid/latest',
      }),
    });
    return response.status;
  }, { endpoint: '/api' + path, newTitle: updatedTitle });
  expect(otherStatus).toBe(200);
  const stale = page.waitForResponse((response) => new URL(response.url()).pathname === '/api' + path
    && response.request().method() === 'PATCH');
  await submit.click();
  expect((await stale).status()).toBe(409);
  await expect(page.getByRole('alert')).toHaveText(/กรุณาตรวจสอบข้อมูลล่าสุด/);
  await expect(title).toHaveValue(localTitle);
  await expect(time).toHaveValue('18:45');
  await info.attach('Stale save with local inputs preserved', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });

  await page.getByRole('button', { name: 'โหลดข้อมูลล่าสุด' }).click();
  await expect(details).toHaveValue('แก้ไขรายละเอียดจากอีกหน้าหนึ่ง');
  await expect(title).toHaveValue(updatedTitle);
  await expect(date).toHaveValue('2027-03-15');
  const saved = page.waitForResponse((response) => new URL(response.url()).pathname === '/api' + path
    && response.request().method() === 'PATCH');
  await submit.click();
  const reply = await saved;
  expect(reply.status()).toBe(200);
  expect((await reply.json()).data).toMatchObject({
    title: updatedTitle,
    locationUrl: 'https://example.invalid/latest',
    description: 'แก้ไขรายละเอียดจากอีกหน้าหนึ่ง',
    eventDateTime: '2027-03-15T11:45:00.000Z',
    responseDeadline: '2027-03-14T12:30:00.000Z',
    maxParticipants: 12,
    enablePaymentTracking: false,
    revision: 2,
  });
  await expect(page).toHaveURL(path);
  await expect(page.getByRole('heading', { name: updatedTitle })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('บันทึกแบบร่างแล้ว');
  await info.attach('Saved draft after conflict recovery', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
});

test('O01 LINE return to edit preserves canonical access', async ({ page, line }, info) => {
  const path = '/events/' + browserEvents.draft.id + '/edit';
  await line.mode('external');
  await page.goto(path);
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page).toHaveURL(path);
  expect(line.bootstraps).toEqual([expect.objectContaining({ returnTo: path })]);
  await expect(page.getByRole('heading', { name: 'เปิดนัดหมายไม่ได้' })).toBeVisible();
  await expect(page.getByText(browserEvents.draft.title)).toHaveCount(0);
  await expect(page.getByRole('button', { name: save, exact: true })).toHaveCount(0);
  await page.goto('/e/' + browserEvents.active.token);
  await expect(page.getByRole('heading', { name: browserEvents.active.title })).toBeVisible();
  await expect(page.getByRole('link', { name: edit })).toHaveCount(0);
  await page.goto('/events/' + browserEvents.active.id + '/edit');
  await expect(page.getByRole('heading', { name: 'เปิดนัดหมายไม่ได้' })).toBeVisible();
  await info.attach('Participant edit route access denied', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
});


test('O01 create retries reuse the request key and a late save keeps the chosen page', async ({ page, line }, info) => {
  await line.mode('in-client');
  await page.goto('/events/new');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await page.getByLabel('ชื่อนัด', { exact: true }).fill('นัดหมายหลังลองอีกครั้ง');
  await page.getByLabel('วันที่นัด').fill('2027-03-15');
  await page.getByLabel('เวลาในกรุงเทพฯ', { exact: true }).fill('18:45');
  const keys: (string | undefined)[] = [];
  await page.route('**/api/events', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    keys.push(route.request().headers()['idempotency-key']);
    if (keys.length === 1) return route.abort();
    return route.fallback();
  });
  await page.evaluate(() => {
    const fetchOriginal = window.fetch;
    window.fetch = async (input, init) => {
      const response = await fetchOriginal(input, init);
      if (input === '/api/events' && init?.method === 'POST' && response.ok) {
        const readJson = response.json.bind(response);
        response.json = async () => {
          const data = await readJson();
          await new Promise<void>((resolve) => {
            document.documentElement.dataset.o01HoldSave = 'ready';
            window.addEventListener('o01-release-save', () => resolve(), { once: true });
          });
          return data;
        };
      }
      return response;
    };
  });

  const submit = page.getByRole('button', { name: save, exact: true });
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText('บันทึกแบบร่างไม่สำเร็จ กรุณาลองอีกครั้ง');
  await expect(page.getByLabel('ชื่อนัด', { exact: true })).toHaveValue('นัดหมายหลังลองอีกครั้ง');
  await submit.click();
  await expect(page.locator('html')).toHaveAttribute('data-o01-hold-save', 'ready');
  expect(keys[0]).toMatch(/^[a-f0-9-]{36}$/);
  expect(keys).toEqual([keys[0], keys[0]]);

  await page.getByRole('link', { name: backHome }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายหลังลองอีกครั้ง' })).toBeVisible();
  await page.evaluate(async () => {
    window.dispatchEvent(new Event('o01-release-save'));
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('status')).toHaveCount(0);
  await info.attach('My Events stays open after the draft request finishes', {
    body: await page.screenshot(), contentType: 'image/png',
  });
});

test('O01 rotated session preserves the form until an explicit refresh', async ({ page, line }, info) => {
  await line.mode('in-client');
  await page.goto('/events/new');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  const title = page.getByLabel('ชื่อนัด', { exact: true });
  await title.fill('ข้อมูลที่ยังไม่บันทึก');
  await page.getByLabel('วันที่นัด').fill('2027-03-15');
  await page.getByLabel('เวลาในกรุงเทพฯ', { exact: true }).fill('18:45');
  const rotated = await page.evaluate(async () => {
    const response = await fetch('/api/auth/line', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'synthetic-line-id-token', returnTo: '/' }),
    });
    return response.status;
  });
  expect(rotated).toBe(200);

  let saves = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/events' && request.method() === 'POST') saves++;
  });
  const submit = page.getByRole('button', { name: save, exact: true });
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(/เซสชันการเข้าสู่ระบบเปลี่ยนไป/);
  await expect(title).toHaveValue('ข้อมูลที่ยังไม่บันทึก');
  await expect(submit).toBeDisabled();
  expect(saves).toBe(1);
  await info.attach('Session changed with the unsaved draft still visible', {
    body: await page.screenshot(), contentType: 'image/png',
  });

  await page.getByRole('button', { name: 'รีเฟรชการเข้าสู่ระบบ' }).click();
  await expect(title).toHaveValue('');
  await expect(submit).toBeEnabled();
  expect(saves).toBe(1);
});
