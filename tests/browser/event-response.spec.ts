import { expect, type Page, type TestInfo } from '@playwright/test';
import { browserAuthDatabase, test } from '../support/browser-auth';
import { browserEvents } from '../support/browser-events';
import type { OwnResponseView } from '../../src/shared/event-response';
import { eventSnapshotHeader } from '../../src/shared/my-events';

test.use({ authDb: browserAuthDatabase });

const formName = 'ตอบรับนัดหมาย';
const savedName = 'สรุปคำตอบของคุณ';
const saveName = 'บันทึกคำตอบ';
const countName = 'จำนวนผู้ติดตาม';
const refreshName = 'ดูข้อมูลล่าสุด';
const editResponse = (page: Page) => page.getByRole('button', { name: 'แก้ไขคำตอบ', exact: true }).click();
const responseStatus = (page: Page) => page.getByRole('status', { name: 'สถานะการบันทึกคำตอบ' });

async function openInvitation(page: Page, event: { id: string; token: string }) {
  await page.goto('/e/' + event.token);
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
  await expect(page).toHaveURL('/events/' + event.id);
}

async function screenshot(page: Page, info: TestInfo, name: string) {
  await info.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
}

async function captureResponse(page: Page, info: TestInfo, ticket = 'R01', food = false) {
  const reference = await page.context().newPage();
  const original = page.viewportSize()!;
  try {
    await reference.goto(new URL('../../design/page/response.html', import.meta.url).href);
    if (ticket === 'P01') await reference.getByLabel('ทดลองสถานการณ์ในต้นแบบ').selectOption('reset');
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await reference.setViewportSize({ width, height: 900 });
      for (const target of [page, reference]) {
        expect(await target.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
      const form = page.getByRole('form', { name: formName });
      const controls = [form.getByRole('button', { name: saveName }), form.getByRole('spinbutton', { name: countName })];
      if (food) {
        controls.push(form.getByRole('spinbutton', { name: /ข้าวกะเพรา/ }), form.getByRole('textbox', { name: /หมายเหตุสำหรับข้าวกะเพรา/ }));
        await expect(reference.getByLabel(/ข้าวกะเพรา ·/)).toBeVisible();
        await expect(reference.getByText(/ยอดเฉพาะรายการที่ทราบราคา/)).toBeVisible();
      }
      for (const control of controls) {
        expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      }
      await info.attach(ticket + ' application at ' + width + ' px', {
        body: await page.locator('main').screenshot(), contentType: 'image/png',
      });
      await info.attach(ticket + ' Response reference at ' + width + ' px', {
        body: await reference.locator('main').screenshot(), contentType: 'image/png',
      });
    }
  } finally {
    await page.setViewportSize(original);
    await reference.close();
  }
}

test('P02 AC-019–021 AC-031 AC-039 AC-041 reports an unknown order and refreshes without losing RSVP edits', async ({ page, line, authDb }, info) => {
  const event = { id: crypto.randomUUID(), token: 'p02-' + crypto.randomUUID() };
  const { db } = authDb;
  const itemId = crypto.randomUUID();
  await db.batch([
    db.prepare(`INSERT INTO events (id,organizer_id,share_token,title,status,published_at,created_at,updated_at)
      SELECT ?,organizer_id,?,'นัดทดสอบแจ้งการชำระเงิน','PUBLISHED',1,1,1 FROM events WHERE id = ?`)
      .bind(event.id, event.token, browserEvents.active.id),
    db.prepare(`INSERT INTO menu_items (id,event_id,name,price_satang,display_order,created_at,updated_at)
      VALUES (?,?,'ของหวาน',NULL,0,1,1)`).bind(itemId, event.id),
  ]);
  await line.mode('in-client');
  await openInvitation(page, event);
  const form = page.getByRole('form', { name: formName });
  const saved = page.getByRole('region', { name: savedName });
  const payment = page.getByRole('region', { name: 'สถานะการชำระเงินของคุณ' });
  const pay = payment.getByRole('button', { name: 'แจ้งว่าจ่ายแล้ว', exact: true });
  const unpay = payment.getByRole('button', { name: 'แจ้งว่ายังไม่จ่าย', exact: true });
  const count = form.getByRole('spinbutton', { name: countName });
  const quantity = form.getByRole('spinbutton', { name: /ของหวาน/ });
  const status = payment.getByRole('status');
  await expect(saved).toHaveCount(0);
  await expect(payment).toHaveCount(0);
  await form.getByRole('radio', { name: 'ไป', exact: true }).check();
  await quantity.fill('1');
  await form.getByRole('button', { name: saveName, exact: true }).click();
  await expect(saved).toContainText('ยังไม่ระบุราคาอาหารที่เลือก');
  await expect(payment.getByText('ยังไม่จ่าย', { exact: true })).toBeVisible();
  await expect(payment.getByText(/แจ้งของคุณเอง/)).toBeVisible();

  await editResponse(page);
  await count.fill('1');
  await quantity.fill('3');
  await pay.focus();
  await page.keyboard.press('Enter');
  await expect(status).toHaveText('บันทึกสถานะการชำระเงินแล้ว');
  await expect(status).toBeFocused();
  await expect(payment.getByText('จ่ายแล้ว', { exact: true })).toBeVisible();
  await expect(count).toHaveValue('1');
  await expect(quantity).toHaveValue('3');
  const reference = await page.context().newPage();
  const original = page.viewportSize()!;
  try {
    await reference.goto(new URL('../../design/page/response.html', import.meta.url).href);
    const referencePayment = reference.getByRole('region', { name: 'สถานะการชำระเงินของคุณ' });
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await reference.setViewportSize({ width, height: 900 });
      for (const target of [page, reference]) {
        expect(await target.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
      expect((await unpay.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await expect(referencePayment.getByRole('button', { name: 'แจ้งว่ายังไม่จ่าย' })).toBeVisible();
      for (const [label, target] of [['Application', page], ['Response reference', reference]] as const) {
        await info.attach('P02 ' + label + ' at ' + width + ' px', {
          body: await target.locator('main').screenshot(), contentType: 'image/png',
        });
      }
    }
  } finally {
    await page.setViewportSize(original);
    await reference.close();
  }
  await unpay.click();
  await expect(pay).toBeVisible();
  const competingReport = (isPaid: boolean, paymentRevision: number) => page.evaluate(async ({ id, isPaid, paymentRevision }) => {
    const { data: { csrfToken } } = await (await fetch('/api/me')).json();
    return (await fetch('/api/events/' + id + '/my-payment', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ isPaid, paymentRevision }),
    })).status;
  }, { id: event.id, isPaid, paymentRevision });
  expect(await competingReport(true, 2)).toBe(200);
  await pay.click();
  const stale = payment.getByRole('alert');
  await expect(stale).toContainText('ข้อมูลการชำระเงินเปลี่ยนแล้ว');
  await expect(stale).toBeFocused();
  await screenshot(page, info, 'P02 stale payment with pending food and RSVP edits');
  await payment.getByRole('button', { name: refreshName }).click();
  await expect(unpay).toBeEnabled();
  await expect(count).toHaveValue('1');
  await expect(quantity).toHaveValue('3');
  await expect(status).toBeFocused();

  expect(await competingReport(false, 3)).toBe(200);
  await unpay.click();
  await expect(stale).toBeFocused();
  await quantity.fill('1');
  await form.getByRole('button', { name: saveName, exact: true }).click();
  await expect(responseStatus(page)).toHaveText('บันทึกคำตอบแล้ว');
  await expect(responseStatus(page)).toBeFocused();
  await expect(saved).toContainText('รวมผู้เข้าร่วม2 คน');
  await expect(pay).toBeEnabled();
  await expect(payment.getByRole('button', { name: refreshName })).toHaveCount(0);
  await pay.click();
  await expect(unpay).toBeEnabled();

  await db.prepare('UPDATE events SET response_deadline = 1 WHERE id = ?').bind(event.id).run();
  await page.reload();
  await expect(form.getByRole('button', { name: saveName })).toHaveCount(0);
  await expect(unpay).toBeEnabled();
  line.afterEventResponse = async (request, response) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/my-response')) return new Response(null, { status: 503 });
    if (!path.endsWith('/my-payment') || !response.ok) return response;
    const headers = new Headers(response.headers);
    headers.set(eventSnapshotHeader, '1');
    return new Response(response.body, { status: response.status, headers });
  };
  await unpay.click();
  await expect(status).toHaveText('บันทึกสถานะการชำระเงินแล้ว กรุณาดูข้อมูลล่าสุด');
  await expect(unpay).toBeDisabled();
  line.afterEventResponse = undefined;
  const header = page.getByRole('region', { name: 'นัดทดสอบแจ้งการชำระเงิน', exact: true });
  await header.getByRole('button', { name: refreshName }).click();
  await expect(status).toHaveText('บันทึกสถานะการชำระเงินแล้ว');
  await expect(pay).toBeEnabled();
  await expect(header.getByRole('status')).toHaveText('อัปเดตข้อมูลแล้ว');

  await db.prepare('UPDATE events SET enable_payment_tracking = 0 WHERE id = ?').bind(event.id).run();
  await pay.click();
  const disabled = page.getByRole('alert').filter({ hasText: 'ปิดการติดตามการชำระเงินแล้ว' });
  await expect(disabled).toBeFocused();
  await expect(payment).toHaveCount(0);
  await expect(page.getByText('ยังไม่จ่าย', { exact: true })).toHaveCount(0);
  await screenshot(page, info, 'P02 tracking disabled feedback without stale payment status');
  await page.getByRole('group', { name: 'การอัปเดตสถานะการชำระเงิน' }).getByRole('button', { name: refreshName }).click();
  await expect(pay).toHaveCount(0);
  await expect(page.getByText('โหลดสถานะการชำระเงินล่าสุดแล้ว', { exact: true })).toBeFocused();
  await page.reload();
  await expect(saved).toContainText('เข้าร่วม');
  await expect(payment).toHaveCount(0);
  for (const terminal of ['COMPLETED', 'CANCELLED']) {
    await db.prepare('UPDATE events SET status = ?, enable_payment_tracking = 1 WHERE id = ?').bind(terminal, event.id).run();
    await page.reload();
    await expect(payment.getByText('ยังไม่จ่าย', { exact: true })).toBeVisible();
    await expect(payment.getByRole('button')).toHaveCount(0);
    await screenshot(page, info, 'P02 read-only payment on ' + terminal);
  }
});

test('P01 own AC-022 and AC-041 reviews a paid order edit and departure', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const id = await line.seedUndatedDraft('นัดทดสอบเปลี่ยนยอดชำระ');
  const itemId = crypto.randomUUID();
  const responseId = crypto.randomUUID();
  const { db } = authDb;
  await db.batch([
    db.prepare("UPDATE events SET status = 'PUBLISHED', published_at = 1 WHERE id = ?").bind(id),
    db.prepare(`INSERT INTO menu_items (id,event_id,name,price_satang,display_order,created_at,updated_at)
      VALUES (?,?,'ข้าวกะเพรา',8051,0,1,1)`).bind(itemId, id),
    db.prepare(`INSERT INTO event_responses (id,event_id,user_id,rsvp_status,guest_count,is_paid,payment_revision,created_at,updated_at)
      SELECT ?,id,organizer_id,'GOING',1,1,3,1,1 FROM events WHERE id = ?`).bind(responseId, id),
    db.prepare(`INSERT INTO food_orders (id,response_id,menu_item_id,quantity,created_at,updated_at)
      VALUES (?,?,?,1,1,1)`).bind(crypto.randomUUID(), responseId, itemId),
  ]);
  await page.goto('/events/' + id);
  const form = page.getByRole('form', { name: formName });
  const saved = page.getByRole('region', { name: savedName });
  const save = form.getByRole('button', { name: saveName, exact: true });
  const quantity = form.getByRole('spinbutton', { name: /ข้าวกะเพรา/ });
  const confirmation = form.getByRole('group', { name: 'ตรวจสอบผลต่อการชำระเงิน' });
  const confirm = confirmation.getByRole('button', { name: 'ยืนยันและบันทึกคำตอบ' });
  const storedQuantity = () => db.prepare('SELECT quantity FROM food_orders WHERE response_id = ?')
    .bind(responseId).first('quantity');
  const resetNotice = page.getByRole('region', { name: 'สถานะการชำระเงินของคุณ' })
    .getByText(/สถานะการชำระเงินเปลี่ยนเป็นยังไม่จ่าย/);
  await editResponse(page);
  await quantity.fill('2');
  await save.click();
  await expect(confirmation.getByRole('heading')).toBeFocused();
  await expect(confirmation).toContainText('฿161.02');
  await expect(confirmation).toContainText('ยังไม่จ่าย');
  await confirmation.getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(quantity).toHaveValue('2');
  expect(await storedQuantity()).toBe(1);
  await save.click();
  await expect(confirm).toBeVisible();
  await db.prepare('UPDATE event_responses SET payment_revision = 4 WHERE id = ?').bind(responseId).run();
  await confirm.click();
  await expect(form.getByRole('alert')).toBeFocused();
  expect(await storedQuantity()).toBe(1);
  await form.getByRole('button', { name: refreshName }).click();
  await expect(quantity).toHaveValue('2');
  await save.click();
  await expect(confirm).toBeVisible();
  const reference = await page.context().newPage();
  try {
    await reference.goto(new URL('../../design/page/response.html', import.meta.url).href);
    await reference.getByLabel(/ข้าวกะเพรา ·/).fill('3');
    const referenceConfirmation = reference.locator('#confirmation');
    await expect(referenceConfirmation).toBeVisible();
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await reference.setViewportSize({ width, height: 900 });
      for (const target of [page, reference]) expect(await target.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect((await confirm.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await info.attach(`P01 response confirmation at ${width} px`, { body: await confirmation.screenshot(), contentType: 'image/png' });
      await info.attach(`P01 response confirmation reference at ${width} px`, {
        body: await referenceConfirmation.screenshot(), contentType: 'image/png',
      });
    }
  } finally {
    await reference.close();
  }
  await confirm.click();
  await expect(saved).toContainText('฿161.02');
  await expect(resetNotice).toBeVisible();
  await editResponse(page);
  await captureResponse(page, info, 'P01');

  await db.prepare('UPDATE event_responses SET is_paid = 1, payment_revision = payment_revision + 1 WHERE id = ?')
    .bind(responseId).run();
  await page.reload();
  await editResponse(page);
  const decline = form.getByRole('radio', { name: 'ไม่ไป', exact: true });
  await decline.check();
  await save.click();
  await expect(confirmation).toContainText('สถานะการชำระเงินเป็นยังไม่จ่าย');
  await expect(confirmation).toContainText('จะล้างรายการอาหารที่คุณบันทึกไว้');
  await screenshot(page, info, 'P01 departure warns of both payment reset and order removal');
  await confirmation.getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(decline).toBeChecked();
  expect(await storedQuantity()).toBe(2);
  expect(await db.prepare('SELECT is_paid FROM event_responses WHERE id = ?').bind(responseId).first('is_paid')).toBe(1);

  await save.click();
  await confirm.click();
  await expect(saved).toContainText('ไม่เข้าร่วม');
  await expect(resetNotice).toBeVisible();
  expect(await db.prepare('SELECT count(*) AS count FROM food_orders WHERE response_id = ?')
    .bind(responseId).first('count')).toBe(0);
  await screenshot(page, info, 'P01 confirmed departure clears the order and resets payment');
});

test('R02 shows Thai food selections and totals AC-009 AC-017 AC-040 AC-050', async ({ page, line, authDb }, info) => {
  const event = { id: crypto.randomUUID(), token: 'r02-fixture-orders-72NajG' };
  await line.mode('in-client');
  await authDb.db.batch([
    authDb.db.prepare(`INSERT INTO events (id, organizer_id, share_token, title, status, published_at,
      enable_food_ordering, enable_payment_tracking, created_at, updated_at)
      SELECT ?, organizer_id, ?, title, 'PUBLISHED', 1, 1, 0, 1, 1 FROM events WHERE id = ?`)
      .bind(event.id, event.token, browserEvents.active.id),
    ...[['r02-ui-rice', 'ข้าวกะเพรา', 8050], ['r02-ui-free', 'น้ำเปล่า', 0], ['r02-ui-dessert', 'ของหวานประจำวัน', null]]
      .map(([id, name, price], index) => authDb.db.prepare(
        'INSERT INTO menu_items (id,event_id,name,price_satang,display_order,created_at,updated_at) VALUES (?,?,?,?,?,1,1)',
      ).bind(id, event.id, name, price, index)),
  ]);
  await openInvitation(page, event);
  const form = page.getByRole('form', { name: formName });
  const saved = page.getByRole('region', { name: savedName });
  const save = form.getByRole('button', { name: saveName, exact: true });
  const rice = form.getByRole('spinbutton', { name: /ข้าวกะเพรา/ });
  const water = form.getByRole('spinbutton', { name: /น้ำเปล่า · ฿0\.00/ });
  const dessert = form.getByRole('spinbutton', { name: /ของหวานประจำวัน · ยังไม่ระบุราคา/ });
  const note = form.getByRole('textbox', { name: /หมายเหตุสำหรับข้าวกะเพรา/ });
  await expect(rice).toHaveCount(0);
  await form.getByRole('radio', { name: 'ไป', exact: true }).check();
  await expect(form.getByText('ยังไม่ได้เลือกอาหาร', { exact: true })).toBeVisible();
  await rice.fill('2');
  await water.fill('1');
  await note.fill('ไม่ใส่พริก');
  await expect(form.getByText('รวมค่าอาหาร ฿161.00', { exact: true })).toBeVisible();
  await dessert.fill('1');
  await expect(form.getByText(/ยอดเฉพาะรายการที่ทราบราคา ฿161\.00/)).toBeVisible();
  await captureResponse(page, info, 'R02', true);
  await rice.fill('0');
  await water.fill('0');
  await expect(form.getByRole('region', { name: 'สรุปรายการอาหาร' }).getByRole('status').filter({ hasText: /^ยังไม่ระบุราคา$/ })).toBeVisible();
  await screenshot(page, info, 'R02 all selected prices unknown');
  await rice.fill('2');
  await note.fill('ไม่ใส่พริก');
  await authDb.db.batch([
    authDb.db.prepare('UPDATE menu_items SET price_satang = 8075 WHERE id = ?').bind('r02-ui-rice'),
    authDb.db.prepare('UPDATE events SET revision = revision + 1 WHERE id = ?').bind(event.id),
  ]);
  await save.click();
  await expect(form.getByRole('alert')).toContainText('เมนูอาหารเปลี่ยนแล้ว');
  await expect(saved).toHaveCount(0);
  await form.getByRole('button', { name: refreshName }).click();
  await expect(rice).toHaveValue('2');
  await expect(note).toHaveValue('ไม่ใส่พริก');
  await expect(form.getByText(/ยอดเฉพาะรายการที่ทราบราคา ฿161\.50/)).toBeVisible();
  await rice.fill('3');
  await save.click();
  await expect(saved).toContainText('ไม่ใส่พริก');
  await expect(saved).toContainText('ยอดเฉพาะรายการที่ทราบราคา ฿242.25');

  const savedRiceNote = () => authDb.db.prepare('SELECT notes FROM food_orders WHERE menu_item_id = ?')
    .bind('r02-ui-rice').first('notes');
  await editResponse(page);
  await rice.fill('4');
  await note.fill('แยกพริก');
  await authDb.db.prepare('UPDATE menu_items SET is_active = 0 WHERE id = ?').bind('r02-ui-rice').run();
  await save.click();
  await expect(form.getByRole('alert')).toContainText('เมนูที่ปิดขายแล้ว');
  expect(await savedRiceNote()).toBe('ไม่ใส่พริก');
  await form.getByRole('button', { name: refreshName }).click();
  await expect(rice).toHaveValue('4');
  await expect(rice).toHaveAttribute('max', '3');
  await expect(note).toHaveValue('แยกพริก');
  await expect(form.getByText(/ปิดขายแล้ว · บันทึกไว้ 3/)).toBeVisible();
  await expect(save).toBeDisabled();
  await expect(rice).toHaveAttribute('aria-invalid', 'true');
  await rice.fill('2');
  await save.click();
  await expect(saved).toContainText('แยกพริก');
  await expect(saved).toContainText('ปิดขายแล้ว');
  await expect(saved).toContainText('ยอดเฉพาะรายการที่ทราบราคา ฿161.50');
  await screenshot(page, info, 'R02 inactive item and reduced saved quantity');

  await editResponse(page);
  const toggle = (enabled: number) => authDb.db.prepare('UPDATE events SET enable_food_ordering = ? WHERE id = ?').bind(enabled, event.id).run();
  await dessert.fill('2');
  await note.fill('ขอพริกแยก');
  await toggle(0);
  await save.click();
  await expect(form.getByRole('alert')).toContainText('ไม่สามารถแก้ไขรายการอาหารได้');
  await form.getByRole('button', { name: refreshName }).click();
  await expect(rice).toHaveCount(0);
  await form.getByRole('spinbutton', { name: countName }).fill('1');
  await save.click();
  await expect(responseStatus(page)).toHaveText('บันทึกคำตอบแล้ว');
  await expect(form.getByText(/รายการอาหารที่แก้ไขยังไม่ได้บันทึก/)).toBeVisible();
  await toggle(1);
  await form.getByRole('button', { name: refreshName }).click();
  await expect(dessert).toHaveValue('2');
  await expect(note).toHaveValue('ขอพริกแยก');
  expect(await savedRiceNote()).toBe('แยกพริก');

  const changed = await page.evaluate(async (id) => {
    const { data: { csrfToken } } = await (await fetch('/api/me')).json();
    const endpoint = '/api/events/' + id + '/my-response';
    const { data }: { data: OwnResponseView } = await (await fetch(endpoint)).json();
    return (await fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({
        rsvpStatus: 'GOING', guestCount: 2, expectedRevision: data.expectedRevision, expectedEventRevision: data.revision,
        foodOrders: data.food!.foodOrders.map((order) => order.menuItemId === 'r02-ui-dessert'
          ? { ...order, notes: 'แยกช้อน' } : { ...order, quantity: 1 }),
      }),
    })).status;
  }, event.id);
  expect(changed).toBe(200);
  await save.click();
  await expect(form.getByRole('alert')).toBeVisible();
  await form.getByRole('button', { name: refreshName }).click();
  await expect(rice).toHaveValue('1');
  await expect(note).toHaveValue('ขอพริกแยก');
  await expect(dessert).toHaveValue('2');
  await expect(form.getByRole('textbox', { name: /หมายเหตุสำหรับของหวานประจำวัน/ })).toHaveValue('แยกช้อน');
  await save.click();
  await expect(saved).toContainText('ขอพริกแยก');
  await expect(saved).toContainText('แยกช้อน');

  await authDb.db.prepare("UPDATE events SET status = 'CLOSED' WHERE id = ?").bind(event.id).run();
  await page.reload();
  await expect(saved).toContainText('ขอพริกแยก');
  await expect(saved).toContainText('ยอดเฉพาะรายการที่ทราบราคา ฿80.75');
  await expect(form.getByRole('spinbutton')).toHaveCount(0);
  await screenshot(page, info, 'R02 restored food details in read-only history');
});

test('R03 reconciles saved response after a newer event snapshot AC-012', async ({ page, line, authDb }, info) => {
  const event = { id: crypto.randomUUID(), token: 'r03-fixture-response-54KpmF' };
  const menu = 'r03-ui-rice';
  const db = authDb.db;
  await line.mode('in-client');
  await db.batch([
    db.prepare(`INSERT INTO events (id, organizer_id, share_token, title, status, published_at,
      enable_food_ordering, enable_payment_tracking, created_at, updated_at)
      SELECT ?, organizer_id, ?, title, 'PUBLISHED', 1, 1, 0, 1, 1 FROM events WHERE id = ?`)
      .bind(event.id, event.token, browserEvents.active.id),
    db.prepare(`INSERT INTO menu_items (id,event_id,name,price_satang,display_order,created_at,updated_at)
      VALUES (?,?,?,8050,0,1,1)`).bind(menu, event.id, 'ข้าวกะเพรา'),
  ]);
  await openInvitation(page, event);
  const form = page.getByRole('form', { name: formName });
  const saved = page.getByRole('region', { name: savedName });
  const save = form.getByRole('button', { name: saveName, exact: true });
  const recovery = page.getByRole('group', { name: 'โหลดคำตอบที่บันทึกล่าสุด' });
  const refresh = form.getByRole('button', { name: refreshName }).or(recovery.getByRole('button', { name: refreshName }));
  const count = form.getByRole('spinbutton', { name: countName });
  const rice = form.getByRole('spinbutton', { name: /ข้าวกะเพรา/ });
  const note = form.getByRole('textbox', { name: /หมายเหตุสำหรับข้าวกะเพรา/ });
  await form.getByRole('radio', { name: 'ไป', exact: true }).check();
  await rice.fill('1');
  await save.click();
  await expect(saved).toContainText('รวมผู้เข้าร่วม1 คน');

  const canonical = '/api/events/' + event.id;
  const endpoint = canonical + '/my-response';
  const advanceEvent = db.prepare('UPDATE events SET revision = revision + 1 WHERE id = ?').bind(event.id);
  const changeCount = (guestCount: number) => db.prepare(
    'UPDATE event_responses SET guest_count = ?, updated_at = updated_at + 1 WHERE event_id = ? AND user_id <> (SELECT organizer_id FROM events WHERE id = ?)',
  ).bind(guestCount, event.id, event.id);
  let puts = 0;
  let reads = 0;
  let failReconciliation = false;
  let advancedCanonical = false;
  line.afterEventResponse = async (request, reply) => {
    const path = new URL(request.url()).pathname;
    if (path === canonical && puts === 1 && !advancedCanonical) {
      advancedCanonical = true;
      await advanceEvent.run();
    }
    if (path !== endpoint) return reply;
    if (request.method() === 'GET') {
      reads++;
      if (reads === 1) {
        await db.batch([
          db.prepare(`UPDATE event_responses SET guest_count = 3
            WHERE event_id = ? AND user_id = (SELECT organizer_id FROM events WHERE id = ?)`).bind(event.id, event.id),
          advanceEvent,
        ]);
      }
      if (failReconciliation) return Response.json({}, { status: 503 });
      return reply;
    }
    puts++;
    if (puts === 1) {
      expect(reply.status).toBe(200);
      const { data }: { data: OwnResponseView } = await reply.clone().json();
      expect(data.response?.guestCount).toBe(2);
      await db.batch([
        db.prepare(`INSERT INTO event_responses (id, event_id, user_id, rsvp_status, guest_count, created_at, updated_at)
          SELECT ?, id, organizer_id, 'GOING', 2, 1, 1 FROM events WHERE id = ?`).bind(crypto.randomUUID(), event.id),
        changeCount(3), advanceEvent,
      ]);
    }
    if (puts === 5) {
      expect(reply.status).toBe(200);
      await advanceEvent.run();
    }
    if (puts === 7) {
      expect(reply.status).toBe(200);
      await db.prepare("UPDATE events SET status = 'CANCELLED', cancelled_at = ?, revision = revision + 1 WHERE id = ?")
        .bind(Date.now(), event.id).run();
    }
    return reply;
  };

  await editResponse(page);
  await count.fill('1');
  await note.fill('แยกพริก');
  await save.click();
  await expect(saved).toContainText('รวมผู้เข้าร่วม3 คน');
  await expect(saved).toContainText('แยกพริก');
  await expect(page.getByText(/6 คน จาก 2 บัญชี/)).toBeVisible();
  await expect(responseStatus(page)).toHaveText('บันทึกคำตอบแล้ว');
  expect({ puts, reads }).toEqual({ puts: 1, reads: 2 });
  await editResponse(page);
  await captureResponse(page, info, 'R03', true);

  await note.fill('ไม่ใส่พริก');
  await db.batch([
    changeCount(4),
    db.prepare('DELETE FROM food_orders WHERE menu_item_id = ?').bind(menu),
    advanceEvent,
  ]);
  await save.click();
  await expect(form.getByRole('alert')).toBeVisible();
  await expect(page.getByText(/6 คน จาก 2 บัญชี/)).toBeVisible();
  await refresh.click();
  await expect(page.getByText(/7 คน จาก 2 บัญชี/)).toBeVisible();
  await expect(count).toHaveValue('3');
  await expect(rice).toHaveValue('0');
  await expect(note).toHaveValue('ไม่ใส่พริก');
  await save.click();
  await expect(form.getByRole('alert')).toContainText('เลือกเมนูนี้อีกครั้งหรือลบหมายเหตุ');
  expect({ puts, reads }).toEqual({ puts: 2, reads: 3 });
  await screenshot(page, info, 'R03 pending note for an order removed by another session');
  await rice.fill('2');

  await db.prepare('CREATE TRIGGER r03_fail_order BEFORE INSERT ON food_orders BEGIN SELECT RAISE(IGNORE); END').run();
  await save.click();
  await expect(form.getByRole('alert')).toBeVisible();
  await expect(note).toHaveValue('ไม่ใส่พริก');
  expect(await db.prepare('SELECT count(*) AS count FROM food_orders WHERE menu_item_id = ?')
    .bind(menu).first('count')).toBe(0);
  await screenshot(page, info, 'R03 rollback preserves the pending edit');
  await db.prepare('DROP TRIGGER r03_fail_order').run();
  await save.click();
  await expect(saved).toContainText('ไม่ใส่พริก');

  failReconciliation = true;
  await editResponse(page);
  await count.fill('4');
  await save.click();
  await expect(responseStatus(page)).toHaveText('บันทึกคำตอบแล้ว กรุณาดูข้อมูลล่าสุด');
  await expect(form).toHaveCount(0);
  await expect(saved).toHaveCount(0);
  expect({ puts, reads }).toEqual({ puts: 5, reads: 4 });
  await screenshot(page, info, 'R03 confirmed save with a failed reconciliation read');
  await refresh.click();
  await expect(responseStatus(page)).toHaveText('บันทึกคำตอบแล้ว แต่โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณาลองอีกครั้ง');
  await expect(form).toHaveCount(0);
  await expect(saved).toHaveCount(0);
  expect({ puts, reads }).toEqual({ puts: 5, reads: 5 });
  failReconciliation = false;
  await refresh.click();
  await expect(saved).toContainText('รวมผู้เข้าร่วม5 คน');
  await expect(page.getByText(/8 คน จาก 2 บัญชี/)).toBeVisible();
  await expect(responseStatus(page)).toHaveText('บันทึกคำตอบแล้ว');
  expect({ puts, reads }).toEqual({ puts: 5, reads: 6 });

  await editResponse(page);
  await count.fill('5');
  await db.batch([
    db.prepare(`UPDATE event_responses SET rsvp_status = 'MAYBE', guest_count = 0, updated_at = updated_at + 1
      WHERE event_id = ? AND user_id <> (SELECT organizer_id FROM events WHERE id = ?)`).bind(event.id, event.id),
    db.prepare('DELETE FROM food_orders WHERE menu_item_id = ?').bind(menu),
    advanceEvent,
  ]);
  await save.click();
  await expect(form.getByRole('alert')).toBeVisible();
  await refresh.click();
  await expect(page.getByText(/3 คน จาก 1 บัญชี/)).toBeVisible();
  await expect(form.getByRole('radio', { name: 'ไป', exact: true })).toBeChecked();
  await expect(count).toHaveValue('5');
  failReconciliation = true;
  await save.click();
  await expect(form).toHaveCount(0);
  await expect(saved).toHaveCount(0);
  await expect(page.getByText('บันทึกคำตอบแล้ว กรุณาดูข้อมูลล่าสุด', { exact: true })).toBeVisible();
  expect({ puts, reads }).toEqual({ puts: 7, reads: 8 });
  failReconciliation = false;
  await page.getByRole('region', { name: browserEvents.active.title, exact: true })
    .getByRole('button', { name: refreshName }).click();
  await expect(saved).toContainText('รวมผู้เข้าร่วม6 คน');
  await expect(page.getByText(/9 คน จาก 2 บัญชี/)).toBeVisible();
  await expect(page.getByText('บันทึกคำตอบแล้ว', { exact: true })).toBeVisible();
  expect({ puts, reads }).toEqual({ puts: 7, reads: 9 });
  await screenshot(page, info, 'R03 confirmed save reconciles into read-only history');
});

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
  const going = form.getByRole('radio', { name: 'ไป', exact: true });
  const headcount = form.getByRole('spinbutton', { name: countName });
  await expect(page.getByText(/ร้านบ้านใบชา/)).toBeVisible();
  await expect(saved).toHaveCount(0);
  await going.focus();
  await page.keyboard.press('Space');
  await expect(going).toBeChecked();
  await captureResponse(page, info);

  await headcount.fill('2');
  await expect(save).toBeDisabled();
  await expect(headcount).toBeFocused();
  await expect(headcount).toHaveAttribute('aria-invalid', 'true');
  await expect(form.getByText('พาผู้ติดตามได้สูงสุด 1 คน', { exact: true })).toBeVisible();
  await screenshot(page, info, 'R01 inline headcount validation');

  await headcount.fill('1');
  await authDb.db.prepare(`INSERT INTO event_responses (id,event_id,user_id,rsvp_status,guest_count,created_at,updated_at)
    SELECT 'r01-other', id, organizer_id, 'GOING', 2, 1, 1 FROM events WHERE id = ?`).bind(event.id).run();
  await save.click();
  await expect(form.getByRole('alert')).toBeFocused();
  await expect(form.getByRole('alert')).toContainText('จำนวนคนเกินที่นั่งที่เหลือ');
  await form.getByRole('button', { name: refreshName }).click();
  await expect(headcount).toHaveValue('1');
  await expect(responseStatus(page)).toBeFocused();
  await expect(saved).toHaveCount(0);
  await expect(page.getByText('2 คน จาก 1 บัญชี')).toBeVisible();
  await screenshot(page, info, 'R01 current capacity and preserved draft');

  await headcount.fill('0');
  await save.focus();
  await page.keyboard.press('Enter');
  await expect(responseStatus(page)).toHaveText('บันทึกคำตอบแล้ว');
  await expect(responseStatus(page)).toBeFocused();
  await expect(saved).toContainText('รวมผู้เข้าร่วม1 คน');
  await expect(page.getByText('3 คน จาก 2 บัญชี')).toBeVisible();
  await authDb.db.prepare('UPDATE events SET max_participants = 4 WHERE id = ?').bind(event.id).run();
  await page.reload();
  await expect(saved).toContainText('รวมผู้เข้าร่วม1 คน');
  await editResponse(page);
  await headcount.fill('1');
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
  await expect(page.getByText('2 คน จาก 1 บัญชี')).toBeVisible();
  await expect(going).toBeChecked();
  await expect(headcount).toHaveValue('1');
  await save.click();
  await expect(saved).toContainText('รวมผู้เข้าร่วม2 คน');

  await editResponse(page);
  await form.getByRole('radio', { name: 'ยังไม่แน่ใจ' }).check();
  await expect(headcount).toHaveCount(0);
  await save.click();
  await expect(saved).toContainText('ยังไม่แน่ใจ');
  await expect(page.getByText('2 คน จาก 1 บัญชี')).toBeVisible();
  await editResponse(page);
  await form.getByRole('radio', { name: 'ไม่ไป', exact: true }).check();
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
  await editResponse(page);
  const going = form.getByRole('radio', { name: 'ไป', exact: true });
  await expect(going).toBeChecked();
  await expect(form.getByRole('spinbutton', { name: countName })).toHaveCount(0);
  await expect(form.getByText('รวม 1 คน', { exact: true })).toBeVisible();
  await expect(form.getByText('นัดหมายนี้รับเฉพาะตัวคุณ', { exact: true })).toBeVisible();
  await going.focus();
  await expect(save).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByText('ปิดรับคำตอบแล้ว', { exact: true })).toBeVisible();
  await expect(page.getByText('ดูคำตอบที่บันทึกไว้ได้', { exact: true })).toBeFocused();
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
  await page.getByRole('region', { name: 'นัดทดสอบกำหนดปิดรับ', exact: true })
    .getByRole('button', { name: refreshName }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายชื่อใหม่' })).toBeVisible();
  await expect(page.getByText('รายละเอียดล่าสุด')).toBeVisible();
  await expect(page.getByText('https://example.invalid/updated-location', { exact: true })).toBeVisible();
  const saved = page.getByRole('region', { name: savedName });
  await expect(saved).toContainText('ยังไม่แน่ใจ');
  await editResponse(page);
  await expect(form.getByRole('radio', { name: 'ยังไม่แน่ใจ' })).toBeChecked();
  await save.click();
  await expect(responseStatus(page)).toHaveText('บันทึกคำตอบแล้ว');
  await expect(saved).toContainText('ยังไม่แน่ใจ');
  await editResponse(page);
  await going.check();
  await save.click();
  await expect(saved).toContainText('รวมผู้เข้าร่วม1 คน');
  await screenshot(page, info, 'R01 uses the updated event and saved answer after reopening');

  await authDb.db.prepare('UPDATE events SET response_deadline = ? WHERE id = ?').bind(Date.now() + 3000, id).run();
  await page.reload();
  await editResponse(page);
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
  await authDb.db.prepare('UPDATE events SET enable_payment_tracking = 0 WHERE id = ?').bind(event.id).run();
  await line.mode('in-client');
  await openInvitation(page, event);
  const form = page.getByRole('form', { name: formName });
  const saved = page.getByRole('region', { name: savedName });
  const save = form.getByRole('button', { name: saveName, exact: true });
  await form.getByRole('radio', { name: 'ไป', exact: true }).check();
  await save.click();
  await expect(saved).toContainText('รวมผู้เข้าร่วม1 คน');

  await authDb.db.batch([
    authDb.db.prepare('INSERT INTO menu_items (id,event_id,name,display_order,created_at,updated_at) VALUES (?,?,?,0,1,1)')
      .bind('r01-ui-menu', event.id, 'เมนูทดสอบ'),
    authDb.db.prepare(`INSERT INTO food_orders (id,response_id,menu_item_id,quantity,created_at,updated_at)
      SELECT 'r01-ui-order',id,'r01-ui-menu',1,1,1 FROM event_responses WHERE event_id = ?`).bind(event.id),
  ]);
  await editResponse(page);
  await form.getByRole('radio', { name: 'ไม่ไป', exact: true }).check();
  await save.click();
  const confirm = form.getByRole('group', { name: 'ยืนยันการล้างรายการอาหาร' });
  await expect(confirm.getByRole('heading')).toBeFocused();
  await screenshot(page, info, 'R01 confirmation describes clearing the participant’s own orders');
  await confirm.getByRole('button', { name: 'ยกเลิก' }).click();
  expect(await authDb.db.prepare('SELECT rsvp_status FROM event_responses WHERE event_id = ?')
    .bind(event.id).first('rsvp_status')).toBe('GOING');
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
  await expect(page.getByText('2 คน จาก 1 บัญชี')).toBeVisible();
  await expect(form.getByRole('radio', { name: 'ไม่ไป', exact: true })).toBeChecked();
  await screenshot(page, info, 'R01 stale confirmation preserves the latest answer and the pending edit');
  await save.click();
  await confirmSave.click();
  await expect(saved).toContainText('ไม่เข้าร่วม');
  expect(await authDb.db.prepare('SELECT count(*) FROM food_orders WHERE id = ?').bind('r01-ui-order').first()).toEqual({ 'count(*)': 0 });
  await screenshot(page, info, 'R01 confirmed change saves the updated response');
});
