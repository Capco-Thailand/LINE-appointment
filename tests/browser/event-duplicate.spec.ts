import { expect, type Page, type TestInfo } from '@playwright/test';
import { browserAuthDatabase, test } from '../support/browser-auth';
import { browserEvents } from '../support/browser-events';

test.use({ authDb: browserAuthDatabase });

const copyLabel = 'ทำสำเนานัดหมาย';
const copyHeading = 'ทำสำเนาเป็นแบบร่างใหม่';
const sourceTitle = 'นัดกินข้าววันศุกร์';
const copyHint = 'กรอกวันและเวลาใหม่ก่อนเผยแพร่สำเนา';

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
}

async function captureCopy(page: Page, info: TestInfo, screen: 'duplicate' | 'draft') {
  const mockup = await page.context().newPage();
  const viewport = page.viewportSize()!;
  try {
    await mockup.goto(new URL('../../design/page/organizer.html#duplicate', import.meta.url).href);
    if (screen === 'draft') await mockup.getByRole('button', { name: 'จำลองสร้างสำเนา' }).click();
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await mockup.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const panel = page.getByRole('region', { name: screen === 'duplicate' ? copyHeading : 'แก้ไขแบบร่าง' });
      const target = screen === 'duplicate' ? panel.getByRole('button', { name: copyLabel }) : panel.getByLabel('วันที่นัด');
      expect((await target.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await info.attach('O04 application ' + screen + ' at ' + width + ' px', { body: await panel.screenshot(), contentType: 'image/png' });
      await info.attach('O04 Organizer reference ' + screen + ' at ' + width + ' px', {
        body: await mockup.locator('#' + screen).screenshot(), contentType: 'image/png',
      });
    }
  } finally {
    await page.setViewportSize(viewport);
    await mockup.close();
  }
}

test('O04 AC-034, AC-035 and AC-043 owner copies, edits and publishes a fresh draft in the browser', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await signIn(page);
  const sourceId = await line.seedUndatedDraft(sourceTitle);
  const sourcePath = '/events/' + sourceId;
  const sourceToken = 'o04-browser-original-invitation';
  await authDb.db.batch([
    authDb.db.prepare("UPDATE events SET status = 'PUBLISHED', share_token = ?, published_at = 1, event_datetime = ?, response_deadline = ?, description = ?, restaurant_name = ?, location_name = ?, max_participants = 18, enable_payment_tracking = 0 WHERE id = ?")
      .bind(sourceToken, Date.parse('2027-02-04T11:00:00Z'), Date.parse('2099-01-31T11:00:00Z'), 'พบกันหลังเลิกงาน', 'ร้านบ้านสวน', 'ร้านเดิม', sourceId),
    authDb.db.prepare("INSERT INTO menu_items (id, event_id, name, price_satang, is_active, display_order, created_at, updated_at) VALUES ('o04-browser-menu', ?, 'ข้าวผัดเห็ด', 8025, 1, 15, 1, 1), ('o04-browser-inactive', ?, 'น้ำดื่ม', 0, 0, 5, 1, 1), ('o04-browser-unknown', ?, 'ของหวานประจำวัน', null, 1, 7, 1, 1)")
      .bind(sourceId, sourceId, sourceId),
  ]);
  const snapshot = () => authDb.db.batch([
    authDb.db.prepare('SELECT * FROM events WHERE id = ?').bind(sourceId),
    authDb.db.prepare('SELECT * FROM menu_items WHERE event_id = ? ORDER BY id').bind(sourceId),
  ]).then((results) => results.map((result) => result.results));
  const original = await snapshot();
  await page.goto(sourcePath);
  const action = page.getByRole('button', { name: copyLabel, exact: true });
  await expect(action).toBeVisible();
  await expect(page.getByRole('region', { name: copyHeading })).toContainText('วันนัด กำหนดตอบรับ ลิงก์เชิญ');
  await captureCopy(page, info, 'duplicate');
  await action.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/events\/[a-f0-9-]{36}\/edit$/);
  const copyPath = new URL(page.url()).pathname.replace(/\/edit$/, '');
  expect(copyPath).not.toBe(sourcePath);
  const date = page.getByLabel('วันที่นัด');
  await expect(date).toBeFocused();
  await expect(page.getByText(copyHint, { exact: true })).toBeVisible();
  await expect(page.getByLabel('ชื่อนัด', { exact: true })).toHaveValue(sourceTitle);
  await expect(page.getByLabel('รายละเอียด', { exact: true })).toHaveValue('พบกันหลังเลิกงาน');
  await expect(page.getByLabel('สถานที่', { exact: true })).toHaveValue('ร้านเดิม');
  await expect(page.getByLabel('จำนวนคนสูงสุด (ถ้ามี)', { exact: true })).toHaveValue('18');
  await expect(page.getByLabel('เปิดการแจ้งสถานะชำระเงิน')).not.toBeChecked();
  await expect(date).toHaveValue('');
  await expect(page.getByLabel('เวลาในกรุงเทพฯ', { exact: true })).toHaveValue('');
  await expect(page.getByLabel(/ปิดรับคำตอบ/)).toHaveValue('');
  await captureCopy(page, info, 'draft');

  await page.goto(copyPath);
  await expect(page.getByRole('link', { name: 'แชร์ลิงก์เชิญ' })).toHaveCount(0);
  await page.getByRole('link', { name: 'ตรวจสอบก่อนเผยแพร่' }).click();
  await expect(page.getByRole('button', { name: 'เผยแพร่', exact: true })).toBeDisabled();
  await expect(page.getByText('กรุณาระบุวันที่และเวลานัดให้ถูกต้อง')).toBeVisible();
  await page.getByRole('link', { name: 'แก้ไขแบบร่าง' }).click();
  await page.getByLabel('ชื่อนัด', { exact: true }).fill('มื้อใหม่ของทีม');
  await date.fill('2027-02-13');
  await page.getByLabel('เวลาในกรุงเทพฯ', { exact: true }).fill('19:30');
  await page.getByRole('button', { name: 'บันทึกแบบร่าง', exact: true }).click();
  await expect(page).toHaveURL(copyPath);
  await page.getByRole('link', { name: 'จัดการร้านอาหารและเมนู' }).click();
  const restaurant = page.getByRole('region', { name: 'ข้อมูลร้านอาหาร' });
  await expect(restaurant.getByLabel('ชื่อร้าน')).toHaveValue('ร้านบ้านสวน');
  await restaurant.getByLabel('ชื่อร้าน').fill('ร้านใหม่');
  await restaurant.getByRole('button', { name: 'บันทึกข้อมูลร้าน' }).click();
  await expect(restaurant.getByRole('status')).toHaveText('บันทึกข้อมูลร้านแล้ว');

  const menu = page.getByRole('list', { name: 'รายการเมนู' });
  const groups = menu.getByRole('group');
  for (const [index, name] of ['น้ำดื่ม', 'ของหวานประจำวัน', 'ข้าวผัดเห็ด'].entries()) {
    await expect(groups.nth(index)).toHaveAccessibleName(name);
  }
  await expect(menu.getByText('฿0.00', { exact: true })).toBeVisible();
  await expect(menu.getByText('ปิดใช้งานแล้ว', { exact: true })).toBeVisible();
  await expect(menu.getByText('ยังไม่ทราบราคา', { exact: true })).toBeVisible();
  const dish = menu.getByRole('group', { name: 'ข้าวผัดเห็ด' });
  await dish.getByLabel('ชื่อเมนู').fill('ข้าวผัดเห็ดเพิ่มไข่');
  await dish.getByLabel('ราคา (บาท)', { exact: true }).fill('92.50');
  await dish.getByRole('button', { name: 'บันทึกเมนู' }).click();
  await expect(menu.getByRole('group', { name: 'ข้าวผัดเห็ดเพิ่มไข่' })).toBeVisible();

  await page.getByRole('link', { name: 'กลับไปหน้านัดหมาย', exact: true }).click();
  await page.getByRole('link', { name: 'ตรวจสอบก่อนเผยแพร่' }).click();
  await expect(page.getByText(/ข้าวผัดเห็ดเพิ่มไข่/)).toBeVisible();
  await page.getByRole('button', { name: 'เผยแพร่', exact: true }).click();
  await expect(page).toHaveURL(copyPath + '/share');
  const invitation = page.getByRole('textbox', { name: 'ลิงก์เชิญ', exact: true });
  await expect(invitation).toHaveValue(/https:\/\/liff\.line\.me\/synthetic-liff-id\/e\/[A-Za-z0-9_-]{22,}/);
  expect(await invitation.inputValue()).not.toContain(sourceToken);
  expect(await snapshot()).toEqual(original);
  await info.attach('O04 new invitation after explicit publication', { body: await page.screenshot(), contentType: 'image/png' });
});

test('O04 permission shows the action for an owned terminal event and hides it from a link grantee', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await signIn(page);
  const id = await line.seedUndatedDraft('นัดของฉันที่ยกเลิก');
  await authDb.db.prepare("UPDATE events SET status = 'CANCELLED', cancelled_at = 1 WHERE id = ?").bind(id).run();
  await page.goto('/events/' + id);
  await expect(page.getByRole('heading', { name: 'นัดของฉันที่ยกเลิก' })).toBeVisible();
  await expect(page.getByRole('button', { name: copyLabel })).toBeVisible();
  await info.attach('O04 owner action on a cancelled event', { body: await page.screenshot(), contentType: 'image/png' });
  await page.getByRole('button', { name: copyLabel }).click();
  await expect(page.getByLabel('ชื่อนัด')).toHaveValue('นัดของฉันที่ยกเลิก');

  await page.goto('/e/' + browserEvents.active.token);
  await expect(page).toHaveURL('/events/' + browserEvents.active.id);
  await expect(page.getByRole('heading', { name: browserEvents.active.title })).toBeVisible();
  await expect(page.getByRole('button', { name: copyLabel })).toHaveCount(0);
  await expect(page.getByRole('region', { name: copyHeading })).toHaveCount(0);
  await info.attach('O04 no copy action for a participant with a share grant', { body: await page.screenshot(), contentType: 'image/png' });
});

test('O04 recovery reloads a stale source and reuses the key after a lost response and page reload', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await signIn(page);
  const sourceId = await line.seedUndatedDraft('นัดหมายก่อนเปลี่ยน');
  const path = '/events/' + sourceId;
  const endpoint = '/api' + path + '/duplicate';
  const attempts: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === endpoint && request.method() === 'POST') {
      attempts.push(request.headers()['idempotency-key'] ?? '');
    }
  });
  const count = () => authDb.db.prepare('SELECT count(*) AS total FROM events WHERE source_event_id = ?')
    .bind(sourceId).first<number>('total');
  await page.goto(path);
  const action = page.getByRole('button', { name: copyLabel });
  await expect(action).toBeVisible();
  await authDb.db.prepare("UPDATE events SET revision = 1, title = 'นัดหมายหลังเปลี่ยน' WHERE id = ?").bind(sourceId).run();
  await action.click();
  await expect(page.getByRole('alert')).toContainText('กรุณาตรวจสอบข้อมูลล่าสุด');
  await expect(page.getByRole('alert')).toBeFocused();
  expect(await count()).toBe(0);
  await info.attach('O04 stale source feedback', { body: await page.screenshot(), contentType: 'image/png' });
  await page.getByRole('button', { name: 'โหลดข้อมูลล่าสุด' }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายหลังเปลี่ยน' })).toBeVisible();

  await page.evaluate((selected) => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      if (input === selected && init?.method === 'POST' && response.ok) throw new TypeError('Synthetic lost copy response');
      return response;
    };
  }, endpoint);
  await action.click();
  await expect(page.getByRole('alert')).toContainText('ทำสำเนานัดหมายไม่สำเร็จ');
  const retry = page.getByRole('button', { name: 'ลองทำสำเนาอีกครั้ง' });
  await expect(retry).toBeEnabled();
  expect(await count()).toBe(1);
  await info.attach('O04 retry after a committed copy loses its response', { body: await page.screenshot(), contentType: 'image/png' });
  await page.reload();
  await retry.click();
  await expect(page.getByLabel('ชื่อนัด')).toHaveValue('นัดหมายหลังเปลี่ยน');
  await expect(page.getByText(copyHint)).toBeVisible();
  expect(attempts).toHaveLength(3);
  expect(attempts[0]).toMatch(/^[a-z0-9-]+$/);
  expect(attempts[1]).toMatch(/^[a-z0-9-]+$/);
  expect(attempts[1]).not.toBe(attempts[0]);
  expect(attempts[2]).toBe(attempts[1]);
  expect(await count()).toBe(1);
  await info.attach('O04 recovered copy on the editor', { body: await page.screenshot(), contentType: 'image/png' });
});

test('O04 recovery opens the canonical event if the saved copy has already been published', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await signIn(page);
  const sourceId = await line.seedUndatedDraft('นัดที่ทำสำเนาไว้แล้ว');
  const path = '/events/' + sourceId;
  await page.goto(path);
  await expect(page.getByRole('button', { name: copyLabel })).toBeVisible();
  await page.evaluate((endpoint) => {
    const original = window.fetch.bind(window);
    let dropCopy = true;
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      if (input === endpoint && init?.method === 'POST' && response.ok && dropCopy) {
        dropCopy = false;
        throw new TypeError('Synthetic lost copy response');
      }
      return response;
    };
  }, '/api' + path + '/duplicate');
  await page.getByRole('button', { name: copyLabel }).click();
  const retry = page.getByRole('button', { name: 'ลองทำสำเนาอีกครั้ง' });
  await expect(retry).toBeVisible();
  const copy = await authDb.db.prepare('SELECT id FROM events WHERE source_event_id = ?').bind(sourceId).first<string>('id');
  expect(copy).toBeTruthy();

  const writes = await page.evaluate(async (id) => {
    const { data } = await (await fetch('/api/me')).json();
    const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': data.csrfToken };
    const endpoint = '/api/events/' + id;
    const saved = await fetch(endpoint, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        expectedRevision: 0, eventDateTime: '2027-02-14T11:30:00Z', enableFoodOrdering: false,
      }),
    });
    const published = await fetch(endpoint + '/publish', {
      method: 'POST', headers, body: JSON.stringify({ expectedRevision: 1 }),
    });
    return [saved.status, published.status];
  }, copy);
  expect(writes).toEqual([200, 200]);

  await retry.click();
  await expect(page).toHaveURL('/events/' + copy);
  await expect(page.getByRole('heading', { name: 'นัดที่ทำสำเนาไว้แล้ว' })).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: /^เปิดสำเนานัดหมายแล้ว$/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'แชร์ลิงก์เชิญ' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'แก้ไขแบบร่าง' })).toHaveCount(0);
  const copies = await authDb.db.prepare('SELECT id FROM events WHERE source_event_id = ?').bind(sourceId).all();
  expect(copies.results).toEqual([{ id: copy }]);
  await info.attach('O04 retry opens the existing published copy', { body: await page.screenshot(), contentType: 'image/png' });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'นัดที่ทำสำเนาไว้แล้ว' })).toBeVisible();
  await expect(page.getByText('เปิดสำเนานัดหมายแล้ว')).toHaveCount(0);
});
