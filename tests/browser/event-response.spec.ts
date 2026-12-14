import { expect, type Page, type TestInfo } from '@playwright/test';
import { browserAuthDatabase, test } from '../support/browser-auth';
import { browserEvents } from '../support/browser-events';

test.use({ authDb: browserAuthDatabase });

const formName = 'ตอบรับนัดหมาย';
const savedName = 'คำตอบล่าสุดของคุณ';
const saveName = 'บันทึกคำตอบ';
const countName = 'จำนวนคนรวมตัวคุณ';
const refreshName = 'ดูข้อมูลล่าสุด';

async function openInvitation(page: Page, event: { id: string; token: string }) {
  await page.goto('/e/' + event.token);
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
  await expect(page).toHaveURL('/events/' + event.id);
}

async function screenshot(page: Page, info: TestInfo, name: string) {
  await info.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
}

async function captureResponse(page: Page, info: TestInfo) {
  const reference = await page.context().newPage();
  const original = page.viewportSize()!;
  try {
    await reference.goto(new URL('../../design/page/response.html', import.meta.url).href);
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await reference.setViewportSize({ width, height: 900 });
      for (const target of [page, reference]) {
        expect(await target.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
      const form = page.getByRole('form', { name: formName });
      for (const control of [form.getByRole('button', { name: saveName }), form.getByRole('spinbutton', { name: countName })]) {
        expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      }
      await info.attach('R01 application at ' + width + ' px', {
        body: await page.locator('main').screenshot(), contentType: 'image/png',
      });
      await info.attach('R01 Response reference at ' + width + ' px', {
        body: await reference.locator('main').screenshot(), contentType: 'image/png',
      });
    }
  } finally {
    await page.setViewportSize(original);
    await reference.close();
  }
}

test('R01 AC-012 AC-014 AC-015 participant uses the keyboard, recovers capacity and saves their own RSVP', async ({ page, line, authDb }, info) => {
  const event = browserEvents.active;
  await line.mode('in-client');
  await authDb.db.prepare(`UPDATE events SET max_participants = 3, max_guests_per_response = 2,
    enable_payment_tracking = 0, event_datetime = ?, location_name = 'ร้านบ้านใบชา' WHERE id = ?`)
    .bind(Date.parse('2027-02-05T05:00:00Z'), event.id).run();
  await openInvitation(page, event);

  const form = page.getByRole('form', { name: formName });
  const saved = page.getByRole('region', { name: savedName });
  const save = form.getByRole('button', { name: saveName, exact: true });
  const going = form.getByRole('radio', { name: 'เข้าร่วม', exact: true });
  const headcount = form.getByRole('spinbutton', { name: countName });
  await expect(page.getByText(/ร้านบ้านใบชา/)).toBeVisible();
  await expect(saved).toContainText('ยังไม่ได้ตอบรับ');
  await going.focus();
  await page.keyboard.press('Space');
  await expect(going).toBeChecked();
  await captureResponse(page, info);

  await headcount.fill('3');
  await save.click();
  await expect(headcount).toBeFocused();
  await expect(headcount).toHaveAttribute('aria-invalid', 'true');
  await expect(form.getByText('เลือกได้สูงสุด 2 คนต่อคำตอบ', { exact: true })).toBeVisible();
  await screenshot(page, info, 'R01 inline headcount validation');

  await headcount.fill('2');
  await authDb.db.prepare(`INSERT INTO event_responses (id,event_id,user_id,rsvp_status,guest_count,created_at,updated_at)
    SELECT 'r01-other', id, organizer_id, 'GOING', 2, 1, 1 FROM events WHERE id = ?`).bind(event.id).run();
  await save.click();
  await expect(form.getByRole('alert')).toBeFocused();
  await expect(form.getByRole('alert')).toContainText('จำนวนคนเกินที่นั่งที่เหลือ');
  await form.getByRole('button', { name: refreshName }).click();
  await expect(headcount).toHaveValue('2');
  await expect(form.getByRole('status')).toBeFocused();
  await expect(saved).toContainText('ยังไม่ได้ตอบรับ');
  await expect(page.getByText('2 คน จาก 1 บัญชี')).toBeVisible();
  await screenshot(page, info, 'R01 current capacity and preserved draft');

  await headcount.fill('1');
  await save.focus();
  await page.keyboard.press('Enter');
  await expect(form.getByRole('status')).toHaveText('บันทึกคำตอบแล้ว');
  await expect(form.getByRole('status')).toBeFocused();
  await expect(saved).toContainText('เข้าร่วม · 1 คน');
  await expect(page.getByText('3 คน จาก 2 บัญชี')).toBeVisible();
  await authDb.db.prepare('UPDATE events SET max_participants = 4 WHERE id = ?').bind(event.id).run();
  await page.reload();
  await expect(saved).toContainText('เข้าร่วม · 1 คน');
  await headcount.fill('2');
  const changed = await page.evaluate(async (id) => {
    const { data: { csrfToken } } = await (await fetch('/api/me')).json();
    const endpoint = '/api/events/' + id + '/my-response';
    const { data: { expectedRevision } } = await (await fetch(endpoint)).json();
    return (await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ rsvpStatus: 'MAYBE', guestCount: 0, expectedRevision }),
    })).status;
  }, event.id);
  expect(changed).toBe(200);
  await save.click();
  await expect(form.getByRole('alert')).toContainText('คำตอบของคุณเปลี่ยนแล้ว');
  await form.getByRole('button', { name: refreshName }).click();
  await expect(saved).toContainText('ยังไม่แน่ใจ');
  await expect(going).toBeChecked();
  await expect(headcount).toHaveValue('2');
  await save.click();
  await expect(saved).toContainText('เข้าร่วม · 2 คน');

  await form.getByRole('radio', { name: 'ยังไม่แน่ใจ' }).check();
  await expect(headcount).toHaveCount(0);
  await save.click();
  await expect(saved).toContainText('ยังไม่แน่ใจ');
  await expect(page.getByText('2 คน จาก 1 บัญชี')).toBeVisible();
  await form.getByRole('radio', { name: 'ไม่เข้าร่วม', exact: true }).check();
  await save.click();
  await expect(saved).toContainText('ไม่เข้าร่วม');
  await screenshot(page, info, 'R01 persisted non-GOING answer and aggregate');
});

test('R01 AC-013 AC-030 AC-032 AC-033 protects access and returns to an editable RSVP after reopening', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const id = await line.seedUndatedDraft('นัดทดสอบกำหนดปิดรับ');
  const path = '/events/' + id;
  const form = page.getByRole('form', { name: formName });
  const save = form.getByRole('button', { name: saveName, exact: true });
  const deadline = Date.now() + 3500;
  await authDb.db.batch([
    authDb.db.prepare(`UPDATE events SET status = 'PUBLISHED', published_at = 1,
      response_deadline = ?, allow_additional_guests = 0, enable_payment_tracking = 0 WHERE id = ?`).bind(deadline, id),
    authDb.db.prepare(`INSERT INTO event_responses (id,event_id,user_id,rsvp_status,guest_count,created_at,updated_at)
      SELECT 'r01-deadline', id, organizer_id, 'GOING', 1, 1, 1 FROM events WHERE id = ?`).bind(id),
  ]);
  await page.goto(path);
  const going = form.getByRole('radio', { name: 'เข้าร่วม', exact: true });
  await expect(going).toBeChecked();
  await expect(form.getByRole('spinbutton', { name: countName })).toHaveValue('1');
  await expect(form.getByText('นัดหมายนี้รับเฉพาะตัวคุณ', { exact: true })).toBeVisible();
  await going.focus();
  await expect(save).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByText('ปิดรับคำตอบแล้ว', { exact: true })).toBeVisible();
  await expect(form.getByText('ดูคำตอบที่บันทึกไว้ได้')).toBeFocused();
  const announcement = page.getByRole('status', { name: 'สถานะการตอบรับ' });
  await expect(announcement).toContainText('ปิดรับคำตอบแล้ว');
  await screenshot(page, info, 'R01 effective deadline closes the response form and moves focus');

  const statuses = await page.evaluate(async (endpoint) => {
    const { data: { csrfToken } } = await (await fetch('/api/me')).json();
    const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken };
    const edited = await fetch(endpoint, {
      method: 'PATCH', headers,
      body: JSON.stringify({ expectedRevision: 0, title: 'นัดหมายชื่อใหม่', description: 'รายละเอียดล่าสุด', locationUrl: 'https://example.invalid/updated-location' }),
    });
    const reopened = await fetch(endpoint + '/reopen', {
      method: 'POST', headers,
      body: JSON.stringify({ expectedRevision: 1, deadline: null }),
    });
    const changed = await fetch(endpoint + '/my-response', {
      method: 'PUT', headers,
      body: JSON.stringify({ rsvpStatus: 'MAYBE', guestCount: 0, expectedRevision: 1 }),
    });
    return [edited.status, reopened.status, changed.status];
  }, '/api' + path);
  expect(statuses).toEqual([200, 200, 200]);
  await form.getByRole('button', { name: refreshName }).click();
  await expect(save).toBeVisible();
  await expect(page.getByRole('heading', { name: 'นัดหมายชื่อใหม่' })).toBeVisible();
  await expect(page.getByText('รายละเอียดล่าสุด')).toBeVisible();
  await expect(page.getByText('https://example.invalid/updated-location', { exact: true })).toBeVisible();
  await expect(form.getByRole('radio', { name: 'ยังไม่แน่ใจ' })).toBeChecked();
  const saved = page.getByRole('region', { name: savedName });
  await expect(saved).toContainText('ยังไม่แน่ใจ');
  await save.click();
  await expect(form.getByRole('status')).toHaveText('บันทึกคำตอบแล้ว');
  await expect(saved).toContainText('ยังไม่แน่ใจ');
  await going.check();
  await save.click();
  await expect(saved).toContainText('เข้าร่วม · 1 คน');
  await screenshot(page, info, 'R01 uses the updated event and saved answer after reopening');

  await authDb.db.prepare('UPDATE events SET response_deadline = ? WHERE id = ?').bind(Date.now() + 3000, id).run();
  await page.reload();
  await expect(save).toBeVisible();
  const home = page.getByRole('link', { name: 'กลับไปหน้านัดหมายของฉัน' });
  await home.focus();
  await expect(announcement).toContainText('ปิดรับคำตอบแล้ว', { timeout: 10_000 });
  await expect(home).toBeFocused();

  await page.goto('/events/' + browserEvents.unrelated.id);
  await expect(page.getByRole('heading', { name: 'เปิดนัดหมายไม่ได้' })).toBeVisible();
  await expect(page.getByRole('form', { name: formName })).toHaveCount(0);
  await screenshot(page, info, 'R01 unrelated event reveals no RSVP form');
});

test('R01 Q-02 AC-029 confirms clearing only the reviewed orders and protects the current answer on cancellation', async ({ page, line, authDb }, info) => {
  const event = browserEvents.signIn;
  await line.mode('in-client');
  await openInvitation(page, event);
  const form = page.getByRole('form', { name: formName });
  const saved = page.getByRole('region', { name: savedName });
  const save = form.getByRole('button', { name: saveName, exact: true });
  await form.getByRole('radio', { name: 'เข้าร่วม', exact: true }).check();
  await save.click();
  await expect(saved).toContainText('เข้าร่วม · 1 คน');

  await authDb.db.batch([
    authDb.db.prepare('INSERT INTO menu_items (id,event_id,name,display_order,created_at,updated_at) VALUES (?,?,?,0,1,1)')
      .bind('r01-ui-menu', event.id, 'เมนูทดสอบ'),
    authDb.db.prepare(`INSERT INTO food_orders (id,response_id,menu_item_id,quantity,created_at,updated_at)
      SELECT 'r01-ui-order',id,'r01-ui-menu',1,1,1 FROM event_responses WHERE event_id = ?`).bind(event.id),
  ]);
  await form.getByRole('radio', { name: 'ไม่เข้าร่วม', exact: true }).check();
  await save.click();
  await expect(form.getByRole('alert')).toContainText('คำตอบนี้มีผลต่อการชำระเงิน');
  await expect(saved).toContainText('เข้าร่วม · 1 คน');
  await screenshot(page, info, 'R01 payment reset gate preserves the original answer');

  await authDb.db.prepare('UPDATE events SET enable_payment_tracking = 0 WHERE id = ?').bind(event.id).run();
  await save.click();
  const confirm = form.getByRole('group', { name: 'ยืนยันการล้างรายการอาหาร' });
  await expect(confirm.getByRole('heading')).toBeFocused();
  await screenshot(page, info, 'R01 confirmation describes clearing the participant’s own orders');
  await confirm.getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(saved).toContainText('เข้าร่วม · 1 คน');
  expect(await authDb.db.prepare('SELECT count(*) FROM food_orders WHERE id = ?').bind('r01-ui-order').first()).toEqual({ 'count(*)': 1 });

  await save.click();
  await expect(confirm).toBeVisible();
  const changed = await page.evaluate(async (id) => {
    const { data: { csrfToken } } = await (await fetch('/api/me')).json();
    const endpoint = '/api/events/' + id + '/my-response';
    const { data: { expectedRevision } } = await (await fetch(endpoint)).json();
    return (await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ rsvpStatus: 'GOING', guestCount: 2, expectedRevision }),
    })).status;
  }, event.id);
  expect(changed).toBe(200);
  const confirmSave = confirm.getByRole('button', { name: 'ล้างรายการอาหารและบันทึก' });
  await confirmSave.click();
  await expect(form.getByRole('alert')).toBeFocused();
  await expect(form.getByRole('alert')).toContainText('คำตอบของคุณเปลี่ยนแล้ว');
  await form.getByRole('button', { name: refreshName }).click();
  await expect(saved).toContainText('เข้าร่วม · 2 คน');
  await expect(form.getByRole('radio', { name: 'ไม่เข้าร่วม', exact: true })).toBeChecked();
  await screenshot(page, info, 'R01 stale confirmation preserves the latest answer and the pending edit');
  await save.click();
  await confirmSave.click();
  await expect(saved).toContainText('ไม่เข้าร่วม');
  expect(await authDb.db.prepare('SELECT count(*) FROM food_orders WHERE id = ?').bind('r01-ui-order').first()).toEqual({ 'count(*)': 0 });
  await screenshot(page, info, 'R01 confirmed change saves the updated response');
});
