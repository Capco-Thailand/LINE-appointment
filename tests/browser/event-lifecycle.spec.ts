import { expect, type Page, type TestInfo } from '@playwright/test';
import { browserAuthDatabase, test } from '../support/browser-auth';
import { browserEvents, homeEvents, seedHomeEvents } from '../support/browser-events';

test.use({ authDb: browserAuthDatabase });

const manage = 'จัดการสถานะนัดหมาย';
const open = 'เปิดรับคำตอบ';
const closed = 'ปิดรับคำตอบแล้ว';
const readOnly = 'ประวัตินัดหมายแบบอ่านอย่างเดียว';
const reopen = 'เปิดรับคำตอบอีกครั้ง';
const cancel = 'ยกเลิกนัดหมาย';
const completed = 'นัดหมายเสร็จสิ้น';

async function signIn(page: Page) {
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
}

async function screenshot(page: Page, info: TestInfo, name: string) {
  await info.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
}

async function captureOrganizer(page: Page, info: TestInfo, target: 'open' | 'closed') {
  const reference = await page.context().newPage();
  const original = page.viewportSize()!;
  try {
    await reference.goto(new URL('../../design/page/organizer.html#manage', import.meta.url).href);
    if (target === 'closed') await reference.getByRole('button', { name: 'ปิดรับคำตอบ', exact: true }).click();
    for (const width of [320, 1280]) {
      const viewport = { width, height: 820 };
      await page.setViewportSize(viewport);
      await reference.setViewportSize(viewport);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(await reference.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const action = page.getByRole('button', { name: target === 'closed' ? reopen : 'ปิดรับคำตอบ', exact: true });
      expect((await action.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await info.attach('O05 current ' + target + ' at ' + width + ' px', {
        body: await page.getByRole('region', { name: 'สถานะของนัดหมาย' }).screenshot(), contentType: 'image/png',
      });
      await info.attach('O05 Organizer reference ' + target + ' at ' + width + ' px', {
        body: await reference.locator('#manage').screenshot(), contentType: 'image/png',
      });
    }
  } finally {
    await page.setViewportSize(original);
    await reference.close();
  }
}

test('O05 AC-030 AC-033 AC-037 owner closes, edits, reviews conflict, reopens, and completes', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const id = await line.seedUndatedDraft('นัดกินข้าววันศุกร์');
  await authDb.db.prepare("UPDATE events SET status = 'PUBLISHED', published_at = 1, share_token = 'o05-owner-workflow', event_datetime = ?, location_name = 'ร้านบ้านสวน' WHERE id = ?")
    .bind(Date.parse('2027-02-04T11:00:00Z'), id).run();
  const path = '/events/' + id;
  const status = page.getByRole('status', { name: 'สถานะปัจจุบัน' });
  const closeAction = page.getByRole('button', { name: 'ปิดรับคำตอบ', exact: true });
  const reopenAction = page.getByRole('button', { name: reopen, exact: true });
  const finishAction = page.getByRole('button', { name: 'ทำเครื่องหมายว่าเสร็จสิ้น', exact: true });
  await page.goto(path);
  const manageLink = page.getByRole('link', { name: manage, exact: true });
  await expect(manageLink).toBeVisible();
  await manageLink.click();
  await expect(page).toHaveURL(path + '/manage');
  await expect(status).toHaveText(open);
  await expect(reopenAction).toHaveCount(0);
  await expect(finishAction).toHaveCount(0);
  await captureOrganizer(page, info, 'open');
  await closeAction.focus();
  await page.keyboard.press('Enter');
  await expect(status).toHaveText(closed);
  await expect(status).toBeFocused();
  await expect(closeAction).toHaveCount(0);
  await expect(page.getByLabel('จำนวนคนสูงสุด', { exact: false })).toHaveCount(0);
  await expect(page.getByLabel('ชื่อเมนู')).toHaveCount(0);
  await captureOrganizer(page, info, 'closed');

  const edit = page.getByRole('group', { name: 'แก้ไขข้อมูลนัดหมาย' });
  const location = edit.getByLabel('สถานที่', { exact: true });
  const title = edit.getByLabel('ชื่อนัด', { exact: true });
  const description = edit.getByLabel('รายละเอียด', { exact: true });
  const save = edit.getByRole('button', { name: 'บันทึกข้อมูลนัดหมาย', exact: true });
  await expect(edit.getByLabel('วันที่นัด')).toHaveValue('2027-02-04');
  await expect(edit.getByLabel('เวลาในกรุงเทพฯ', { exact: true })).toHaveValue('18:00');
  await title.fill('');
  await save.click();
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute('aria-invalid', 'true');
  await screenshot(page, info, 'O05 inline validation for a CLOSED edit');
  await title.fill('  นัดกินข้าววันศุกร์  ');
  await location.fill('ร้านบ้านสวน สาขาใหม่');
  await description.fill('รายละเอียดที่ฉันแก้');
  await authDb.db.prepare("UPDATE events SET revision = revision + 1, title = 'ชื่อนัดล่าสุด', description = 'ปรับรายละเอียดล่าสุด' WHERE id = ?").bind(id).run();
  await save.click();
  await expect(page.getByRole('alert')).toBeFocused();
  await page.getByRole('button', { name: 'โหลดข้อมูลล่าสุด' }).click();
  await expect(status).toBeFocused();
  await expect(title).toHaveValue('ชื่อนัดล่าสุด');
  await expect(location).toHaveValue('ร้านบ้านสวน สาขาใหม่');
  await expect(description).toHaveValue('รายละเอียดที่ฉันแก้');
  const latestDescription = 'ค่าล่าสุดที่บันทึกไว้คือ ปรับรายละเอียดล่าสุด';
  await expect(edit.getByText(latestDescription, { exact: true })).toBeVisible();
  await expect(description).toHaveAccessibleDescription(latestDescription);
  await screenshot(page, info, 'O05 stale recovery shows the current saved value beside the local edit');
  await edit.getByLabel(/ปิดรับคำตอบ \(ถ้ามี\)/).fill('2099-02-01T12:00');
  await save.click();
  await expect(status).toHaveText(closed);
  await expect(page.getByText('บันทึกข้อมูลนัดหมายแล้ว')).toBeVisible();
  await expect(title).toHaveValue('ชื่อนัดล่าสุด');

  const deadline = page.getByLabel('กำหนดใหม่ (เวลาในกรุงเทพฯ)', { exact: true });
  await deadline.fill('2020-01-01T12:00');
  await reopenAction.click();
  await expect(deadline).toBeFocused();
  await expect(deadline).toHaveAttribute('aria-invalid', 'true');
  await screenshot(page, info, 'O05 reopen with past deadline rejected');
  await deadline.fill('2099-02-01T12:00');
  await reopenAction.click();
  await expect(status).toHaveText(open);
  await expect(status).toBeFocused();
  await closeAction.click();
  await expect(status).toHaveText(closed);
  await page.getByLabel('ล้างกำหนดเดิม').check();
  await expect(deadline).toBeDisabled();
  await reopenAction.click();
  await expect(status).toHaveText(open);
  await closeAction.click();
  await finishAction.click();
  await expect(status).toHaveText(completed);
  await expect(page.getByText(readOnly)).toBeVisible();
  await expect(reopenAction).toHaveCount(0);
  await expect(save).toHaveCount(0);
  await expect(page.getByText(cancel, { exact: true })).toHaveCount(0);
  await screenshot(page, info, 'O05 owner sees completed read-only management');
  await page.getByRole('link', { name: 'กลับไปหน้านัดหมาย', exact: true }).click();
  await expect(page.getByRole('button', { name: 'ทำสำเนานัดหมาย', exact: true })).toBeVisible();
});

test('O05 AC-032 AC-038 shows deadline closure, explicit cancel, and participant history', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const id = await line.seedUndatedDraft('นัดที่กำลังถึงกำหนด');
  await authDb.db.prepare("UPDATE events SET status = 'PUBLISHED', published_at = 1, share_token = 'o05-browser-expiry', event_datetime = ?, response_deadline = ? WHERE id = ?")
    .bind(Date.parse('2027-02-04T11:00:00Z'), Date.now() + 2500, id).run();
  const path = '/events/' + id;
  await page.clock.setFixedTime(new Date('2020-01-01T00:00:00Z'));
  await page.goto(path);
  await expect(page.getByText(open, { exact: true })).toBeVisible();
  await expect(page.getByText(closed, { exact: true })).toBeVisible({ timeout: 7000 });
  await page.getByRole('link', { name: manage, exact: true }).click();
  await expect(page.getByRole('status', { name: 'สถานะปัจจุบัน' })).toHaveText(closed);
  await expect(page.getByRole('button', { name: 'ปิดรับคำตอบ', exact: true })).toHaveCount(0);
  const cancelled = page.getByRole('button', { name: 'ยืนยันยกเลิกนัดหมาย', exact: true });
  await expect(cancelled).toBeHidden();
  await page.getByText(cancel, { exact: true }).click();
  await expect(page.getByText('หลังยกเลิก ผู้ที่มีสิทธิ์จะยังเปิดดูประวัติได้ การตอบรับและการแก้ไขจะถูกปิด')).toBeVisible();
  await expect(cancelled).toBeVisible();
  await screenshot(page, info, 'O05 explicit cancellation consequence and confirmation');
  await cancelled.click();
  await expect(page.getByRole('status', { name: 'สถานะปัจจุบัน' })).toHaveText('นัดหมายถูกยกเลิก');
  await expect(page.getByText(readOnly)).toBeVisible();
  await expect(cancelled).toHaveCount(0);

  const existing = browserEvents.cancelled;
  await page.goto('/e/' + existing.token);
  await expect(page).toHaveURL('/events/' + existing.id);
  await expect(page.getByText('นัดหมายถูกยกเลิก · ดูประวัติเท่านั้น')).toBeVisible();
  await expect(page.getByRole('link', { name: manage, exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'ทำสำเนานัดหมาย' })).toHaveCount(0);
  await screenshot(page, info, 'O05 authorized participant read-only cancellation history');
  await page.goto('/events/' + existing.id + '/manage');
  await expect(page.getByRole('heading', { name: 'เปิดนัดหมายไม่ได้' })).toBeVisible();
});

test('O05 authorization returns through LINE to the exact manage path and can cancel a draft', async ({ page, line }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const id = await line.seedUndatedDraft('ฉบับร่างก่อนยกเลิก');
  const path = '/events/' + id + '/manage';
  await page.context().clearCookies();
  await page.goto(path);
  await signIn(page);
  await expect(page).toHaveURL(path);
  await expect(page.getByRole('status', { name: 'สถานะปัจจุบัน' })).toHaveText('ฉบับร่าง');
  expect(line.bootstraps.at(-1)).toMatchObject({ returnTo: path });
  await expect(page.getByRole('button', { name: 'ปิดรับคำตอบ', exact: true })).toHaveCount(0);
  await page.getByText(cancel, { exact: true }).click();
  await page.getByRole('button', { name: 'ยืนยันยกเลิกนัดหมาย', exact: true }).click();
  await expect(page.getByText(readOnly)).toBeVisible();
  await screenshot(page, info, 'O05 owner can cancel a draft after LINE return');
});


test('O05 keeps the newer deadline refresh when a lifecycle response arrives late', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const id = await line.seedUndatedDraft('นัดที่มีการเปลี่ยนสถานะพร้อมกัน');
  await authDb.db.prepare("UPDATE events SET status = 'PUBLISHED', published_at = 1, response_deadline = ? WHERE id = ?")
    .bind(Date.now() + 60_000, id).run();
  const path = '/events/' + id;
  const endpoint = '/api' + path;
  await page.clock.install();
  await page.goto(path + '/manage');
  const status = page.getByRole('status', { name: 'สถานะปัจจุบัน' });
  await expect(status).toHaveText(open);
  await page.evaluate((closePath) => {
    const fetchFromPage = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await fetchFromPage(input, init);
      if (input === closePath && response.ok) {
        await new Promise<void>((resolve) => {
          document.addEventListener('release-o05-close', () => resolve(), { once: true });
          document.documentElement.dataset.o05CloseHeld = 'true';
        });
      }
      return response;
    };
  }, endpoint + '/close');
  await page.getByRole('button', { name: 'ปิดรับคำตอบ', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-o05-close-held', 'true');
  const cancelStatus = await page.evaluate(async (cancelPath) => {
    const { data } = await (await fetch('/api/me')).json();
    return (await fetch(cancelPath, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': data.csrfToken },
      body: JSON.stringify({ expectedRevision: 1 }),
    })).status;
  }, endpoint + '/cancel');
  expect(cancelStatus).toBe(200);
  await page.clock.fastForward(61_000);
  await expect(status).toHaveText('นัดหมายถูกยกเลิก');
  await page.evaluate(() => document.dispatchEvent(new Event('release-o05-close')));
  await expect(page.getByText('กำลังบันทึก', { exact: true })).toHaveCount(0);
  await expect(status).toHaveText('นัดหมายถูกยกเลิก');
  await expect(page.getByText(closed, { exact: true })).toHaveCount(0);
  await screenshot(page, info, 'O05 the newer refresh wins over a late lifecycle response');
});

test('P04 AC-037 reviews unpaid accounts, backs out, and requires a fresh confirmation when payments change', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const id = await line.seedUndatedDraft('นัดที่ยังมีค่าอาหารค้าง');
  const { db } = authDb;
  await db.batch([
    db.prepare("UPDATE events SET status = 'CLOSED', published_at = 1 WHERE id = ?").bind(id),
    db.prepare(`INSERT INTO event_responses (id,event_id,user_id,rsvp_status,guest_count,created_at,updated_at)
      SELECT 'p04-finish-owner',id,organizer_id,'GOING',4,1,1 FROM events WHERE id = ?`).bind(id),
    db.prepare(`INSERT INTO event_responses (id,event_id,user_id,rsvp_status,guest_count,created_at,updated_at)
      SELECT 'p04-finish-guest',?,id,'GOING',3,1,1 FROM users WHERE line_user_id = 'synthetic-organizer'`).bind(id),
  ]);
  await page.goto('/events/' + id + '/manage');
  const status = page.getByRole('status', { name: 'สถานะปัจจุบัน' });
  const finish = page.getByRole('button', { name: 'ทำเครื่องหมายว่าเสร็จสิ้น', exact: true });
  const warning = page.getByRole('group', { name: 'ตรวจสอบก่อนให้นัดหมายเสร็จสิ้น' });
  const warningMessage = warning.getByRole('alert');
  await finish.click();
  await expect(warningMessage).toContainText('2 บัญชี');
  await expect(warningMessage).toBeFocused();
  await expect(status).toHaveText(closed);

  const reference = await page.context().newPage();
  try {
    await reference.goto(new URL('../../design/page/organizer.html#manage', import.meta.url).href);
    await reference.getByRole('button', { name: 'ปิดรับคำตอบ', exact: true }).click();
    await reference.getByText('ทำเครื่องหมายว่าเสร็จสิ้น', { exact: true }).click();
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 820 });
      await reference.setViewportSize({ width, height: 820 });
      for (const target of [page, reference]) {
        expect(await target.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
      await info.attach('Application · completion warning · ' + width + ' px', {
        body: await page.getByRole('region', { name: 'สถานะของนัดหมาย' }).screenshot(), contentType: 'image/png',
      });
      await info.attach('Approved reference · completion warning · ' + width + ' px', {
        body: await reference.locator('#manage').screenshot(), contentType: 'image/png',
      });
    }
  } finally {
    await reference.close();
  }
  await warning.getByRole('button', { name: 'กลับไปตรวจสอบ' }).click();
  await expect(finish).toBeFocused();
  await expect(warning).toHaveCount(0);
  await expect(status).toHaveText(closed);

  await finish.click();
  await expect(warningMessage).toContainText('2 บัญชี');
  await db.prepare("UPDATE event_responses SET is_paid = 1 WHERE id = 'p04-finish-guest'").run();
  const confirm = warning.getByRole('button', { name: 'ยืนยันให้นัดหมายเสร็จสิ้น' });
  await confirm.click();
  await expect(warningMessage).toContainText('1 บัญชี');
  await expect(warningMessage).toBeFocused();
  await expect(status).toHaveText(closed);
  await confirm.click();
  await expect(status).toHaveText(completed);
  await expect(status).toBeFocused();
  await expect(page.getByText(readOnly)).toBeVisible();
  await expect(finish).toHaveCount(0);
  await expect(warning).toHaveCount(0);
});

test('P04 AC-037 AC-038 opens completed and cancelled dashboards from Past with read-only saved responses', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const { db } = authDb;
  await seedHomeEvents(db);
  await db.batch([
    db.prepare(`UPDATE events SET organizer_id = (SELECT id FROM users WHERE line_user_id = 'synthetic-line-user')
      WHERE id = ?`).bind(homeEvents.completed.id),
    db.prepare(`INSERT INTO menu_items (id,event_id,name,price_satang,display_order,created_at,updated_at)
      VALUES ('p04-saved-menu',?,'กาแฟ',8000,0,1,1)`).bind(homeEvents.completed.id),
    db.prepare(`INSERT INTO food_orders (id,response_id,menu_item_id,quantity,notes,created_at,updated_at)
      SELECT 'p04-saved-order',id,'p04-saved-menu',2,'หวานน้อย',1,1 FROM event_responses WHERE event_id = ?`).bind(homeEvents.completed.id),
    db.prepare('UPDATE event_responses SET is_paid = 1 WHERE event_id = ?').bind(homeEvents.completed.id),
  ]);
  await page.getByRole('link', { name: 'ที่ผ่านมา', exact: true }).click();
  const back = page.getByRole('link', { name: 'กลับไปที่นัดหมายที่ผ่านมา', exact: true });
  for (const [target, state, status, label, answer] of [
    [homeEvents.completed, 'completed', completed, 'ดูประวัตินัดหมาย', 'เข้าร่วม · 4 คน'],
    [homeEvents.cancelled, 'cancelled', 'นัดหมายถูกยกเลิก', 'ดูประวัตินัดที่ยกเลิก', 'ยังไม่แน่ใจ'],
  ] as const) {
    const path = '/events/' + target.id;
    const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: target.title, exact: true }) });
    const history = card.getByRole('link', { name: label, exact: true });
    await expect(history).toHaveAttribute('href', path + '/dashboard');
    await history.click();
    await expect(page).toHaveURL(path + '/dashboard');
    await expect(page.getByRole('heading', { name: 'สรุปนัดหมาย', exact: true })).toBeVisible();
    await expect(page.getByText(status + ' · ดูประวัติเท่านั้น', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: manage, exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /จัดการร้านอาหารและเมนู|แก้ไขแบบร่าง/ })).toHaveCount(0);
    await expect(back).toHaveAttribute('href', '/?view=past');

    const reference = await page.context().newPage();
    try {
      await reference.goto(new URL('../../design/page/dashboard.html?state=' + state + '#history-state', import.meta.url).href);
      await expect(reference.getByText(status + ' · ดูประวัติเท่านั้น', { exact: true })).toBeVisible();
      for (const width of [320, 1280]) {
        for (const [name, targetPage] of [['Application', page], ['Approved reference', reference]] as const) {
          await targetPage.setViewportSize({ width, height: 800 });
          expect(await targetPage.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
          await info.attach(name + ' · ' + state + ' dashboard · ' + width + ' px', {
            body: await targetPage.getByRole('main').screenshot(), contentType: 'image/png',
          });
        }
      }
    } finally {
      await reference.close();
    }

    await page.getByRole('link', { name: 'คำตอบของคุณ', exact: true }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole('region', { name: 'คำตอบล่าสุดของคุณ' })).toContainText(answer);
    if (state === 'completed') {
      await expect(page.getByText(/หวานน้อย/)).toBeVisible();
      await expect(page.getByRole('region', { name: 'สถานะการชำระเงินของคุณ' }).getByText('จ่ายแล้ว', { exact: true })).toBeVisible();
    }
    await expect(page.getByRole('form', { name: 'ตอบรับนัดหมาย' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^แจ้งว่า/ })).toHaveCount(0);
    await expect(page.getByRole('spinbutton')).toHaveCount(0);
    await page.getByRole('link', { name: 'สรุปนัดหมาย', exact: true }).click();
    await back.click();
    await expect(page).toHaveURL('/?view=past');
    await expect(page.getByRole('link', { name: 'ที่ผ่านมา', exact: true })).toHaveAttribute('aria-current', 'page');
  }

  const sourcePath = '/events/' + homeEvents.completed.id;
  await page.goto(sourcePath + '/dashboard');
  await expect(page.getByText(completed + ' · ดูประวัติเท่านั้น', { exact: true })).toBeVisible();
  await expect(back).toHaveAttribute('href', '/?view=past');
  await expect(page.getByRole('link', { name: manage, exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'คำตอบของคุณ', exact: true }).click();
  await expect(page).toHaveURL(sourcePath);
  await page.getByRole('button', { name: 'ทำสำเนานัดหมาย', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/[a-f0-9-]{36}\/edit$/);
  expect(new URL(page.url()).pathname).not.toBe(sourcePath + '/edit');
  await expect(page.getByLabel('ชื่อนัด', { exact: true })).toHaveValue(homeEvents.completed.title);
  await expect(page.getByLabel('วันที่นัด', { exact: true })).toHaveValue('');
  expect(await db.prepare('SELECT status FROM events WHERE id = ?').bind(homeEvents.completed.id).first('status')).toBe('COMPLETED');
});
