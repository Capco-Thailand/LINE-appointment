import { expect, type Page, type TestInfo } from '@playwright/test';
import type { D1Database } from '@cloudflare/workers-types';
import type { OwnResponseView } from '../../src/shared/event-response';
import { browserAuthDatabase, test } from '../support/browser-auth';
import { browserEvents } from '../support/browser-events';

test.use({ authDb: browserAuthDatabase });

const title = 'มื้อกลางวันกับเพื่อน';
const longMenuName = 'กะเพราไก่ผัดพริกแห้งพร้อมข้าวหอมมะลิและไข่ดาวกรอบ';
const editor = (page: Page) => page.getByRole('form', { name: 'ตอบรับนัดหมาย' });
const saved = (page: Page) => page.getByRole('region', { name: 'สรุปคำตอบของคุณ' });
const edit = (page: Page) => page.getByRole('button', { name: 'แก้ไขคำตอบ', exact: true });
const save = (page: Page) => page.getByRole('button', { name: 'บันทึกคำตอบ', exact: true });
const saveStatus = (page: Page) => page.getByRole('status', { name: 'สถานะการบันทึกคำตอบ' });
const guests = (page: Page) => editor(page).getByRole('spinbutton', { name: 'จำนวนผู้ติดตาม' });

async function seedEvent(db: D1Database, items: [string, number | null][], payment = false) {
  const id = crypto.randomUUID();
  const invitation = 'ui03-' + crypto.randomUUID();
  const itemIds = items.map(() => crypto.randomUUID());
  await db.batch([
    db.prepare(`INSERT INTO events (id, organizer_id, share_token, title, status, event_datetime, location_name,
      allow_additional_guests, max_guests_per_response, enable_food_ordering, enable_payment_tracking,
      published_at, created_at, updated_at)
      SELECT ?, organizer_id, ?, ?, 'PUBLISHED', ?, 'Central World', 1, 4, 1, ?, 1, 1, 1
      FROM events WHERE id = ?`)
      .bind(id, invitation, title, Date.parse('2026-12-09T07:20:00Z'), Number(payment), browserEvents.active.id),
    ...items.map(([name, satang], index) => db.prepare(`INSERT INTO menu_items
      (id,event_id,name,price_satang,display_order,created_at,updated_at) VALUES (?,?,?,?,?,1,1)`)
      .bind(itemIds[index], id, name, satang, index)),
  ]);
  return { id, invitation, itemIds, path: '/events/' + id, endpoint: '/api/events/' + id + '/my-response' };
}

async function openInvitation(page: Page, event: Awaited<ReturnType<typeof seedEvent>>) {
  await page.goto('/e/' + event.invitation);
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
  await expect(page).toHaveURL(event.path);
}

async function pauseSave(page: Page, endpoint: string) {
  let received!: () => void;
  let release!: () => void;
  const started = new Promise<void>((resolve) => { received = resolve; });
  const pending = new Promise<void>((resolve) => { release = resolve; });
  let writes = 0;
  await page.route(endpoint, async (route) => {
    if (route.request().method() === 'PUT') {
      writes++;
      received();
      await pending;
    }
    await route.fallback();
  });
  return { started, release, writes: () => writes };
}

async function captureComparison(page: Page, info: TestInfo) {
  const reference = await page.context().newPage();
  const original = page.viewportSize()!;
  try {
    await reference.goto(new URL('../../design/page/rsvp-saved.html?scenario=confirmed', import.meta.url).href);
    for (const [width, enlarged] of [[320, false], [1280, false], [320, true]] as const) {
      for (const [target, label] of [[page, 'Application'], [reference, 'Reviewed preview']] as const) {
        await target.setViewportSize({ width, height: 900 });
        const style = enlarged ? await target.addStyleTag({ content: 'html { font-size: 200%; }' }) : null;
        try {
          await expect(edit(target)).toBeVisible();
          await expect(saved(target)).toContainText(longMenuName);
          expect(await target.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
          expect(await saved(target).evaluate((section) => section.scrollWidth <= section.clientWidth)).toBe(true);
          for (const action of await target.locator('main button:visible, main a:visible').all()) {
            const box = await action.boundingBox();
            expect(box?.width).toBeGreaterThanOrEqual(44);
            expect(box?.height).toBeGreaterThanOrEqual(44);
          }
          await info.attach(label + ' · ' + width + ' px' + (enlarged ? ' · 200% text' : ''), {
            body: await target.screenshot({ fullPage: true }), contentType: 'image/png',
          });
        } finally {
          await style?.evaluate((element) => element.parentNode?.removeChild(element));
        }
      }
    }
  } finally {
    await page.setViewportSize(original);
    await reference.close();
    await page.bringToFront();
  }
}

// UI03-AC1, UI03-AC4, UI03-AC5
test('UI03 saved summary and keyboard edit', async ({ page, line, authDb }, info) => {
  const event = await seedEvent(authDb.db, [['ข้าวผัด', 6000], [longMenuName, 7500]], true);
  await line.mode('in-client');
  await openInvitation(page, event);
  await editor(page).getByRole('radio', { name: 'ไป', exact: true }).check();
  await guests(page).fill('2');
  await editor(page).getByRole('spinbutton', { name: /จำนวนข้าวผัด/ }).fill('1');
  await editor(page).getByRole('spinbutton', { name: new RegExp(longMenuName) }).fill('1');
  await editor(page).getByRole('textbox', { name: /หมายเหตุสำหรับข้าวผัด/ }).fill('ไม่ใส่พริก');
  await editor(page).getByRole('textbox', { name: new RegExp(longMenuName) }).fill('เผ็ดน้อย');

  const pending = await pauseSave(page, event.endpoint);
  try {
    await save(page).click();
    await pending.started;
    await expect(saveStatus(page)).toHaveText('กำลังบันทึกคำตอบ…');
    await expect(save(page)).toBeDisabled();
    await editor(page).evaluate((form: HTMLFormElement) => form.requestSubmit());
    expect(pending.writes()).toBe(1);
  } finally {
    pending.release();
  }
  await expect(saveStatus(page)).toHaveText('บันทึกคำตอบแล้ว');
  await expect(editor(page)).toHaveCount(0);
  await expect(saveStatus(page)).toBeFocused();
  await expect(saveStatus(page)).toHaveCSS('outline-style', 'solid');
  await expect(saved(page)).toContainText('การเข้าร่วม');
  await expect(saved(page)).toContainText('ผู้ติดตาม (ไม่รวมคุณ)2 คน');
  await expect(saved(page)).toContainText('รวมผู้เข้าร่วม3 คน');
  await expect(saved(page).getByRole('listitem')).toHaveText([
    /ข้าวผัด × 1.*฿60\.00.*ไม่ใส่พริก/,
    new RegExp(longMenuName + ' × 1.*฿75\\.00.*เผ็ดน้อย'),
  ]);
  await expect(saved(page)).toContainText('ยอดรวม ฿135.00');
  await expect(saved(page)).toContainText('ส่งครั้งแรก');
  await expect(saved(page)).toContainText('แก้ไขล่าสุด');
  await expect(saved(page).locator('time')).toHaveCount(2);
  const firstSave = await saved(page).locator('time').first().getAttribute('datetime');
  expect(firstSave).toBeTruthy();
  await expect(saved(page).locator('time').last()).toHaveAttribute('datetime', firstSave!);
  await page.keyboard.press('Tab');
  await expect(edit(page)).toBeFocused();
  await captureComparison(page, info);

  await page.reload();
  await expect(saved(page)).toContainText('ไม่ใส่พริก');
  await expect(saveStatus(page)).toHaveText('');
  await expect(editor(page)).toHaveCount(0);

  await edit(page).focus();
  await expect(edit(page)).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(editor(page).getByRole('heading', { name: 'ตอบรับนัดหมาย' })).toBeFocused();
  await expect(guests(page)).toHaveValue('2');
  await expect(editor(page).getByRole('textbox', { name: /หมายเหตุสำหรับข้าวผัด/ })).toHaveValue('ไม่ใส่พริก');
  await guests(page).fill('4');
  await editor(page).getByRole('button', { name: 'ยกเลิกการแก้ไข' }).click();
  await expect(edit(page)).toBeFocused();
  await expect(saved(page)).toContainText('รวมผู้เข้าร่วม3 คน');
  await edit(page).click();
  await expect(guests(page)).toHaveValue('2');
  await guests(page).fill('1');
  await save(page).click();
  await expect(saved(page)).toContainText('รวมผู้เข้าร่วม2 คน');
  await expect(saved(page).locator('time').first()).toHaveAttribute('datetime', firstSave!);
  await expect(saved(page).locator('time').last()).not.toHaveAttribute('datetime', firstSave!);

  await page.getByRole('link', { name: 'ใครไปบ้าง', exact: true }).click();
  const totals = page.locator('dl[aria-label="ยอดผู้เข้าร่วมทั้งนัดหมาย"]');
  await expect(totals.locator('div')).toHaveText(['บัญชีที่ไป1', 'ผู้ติดตาม1', 'คนทั้งหมด2']);
});

const payment = (page: Page) => page.getByRole('region', { name: 'สถานะการชำระเงินของคุณ' });
const savedFood = (page: Page) => saved(page).getByRole('region', { name: 'สรุปรายการอาหาร' });
const quantity = (page: Page, name: string) => editor(page).getByRole('spinbutton', { name: new RegExp('จำนวน' + name) });
const answer = (page: Page, name: string) => editor(page).getByRole('radio', { name, exact: true });
const screenshot = async (page: Page, info: TestInfo, name: string) =>
  info.attach(name, { body: await page.locator('main').screenshot(), contentType: 'image/png' });

// UI03-AC1, UI03-AC3
test('UI03 saved amounts and payment history', async ({ page, line, authDb }, info) => {
  const { db } = authDb;
  const event = await seedEvent(db, [['น้ำเปล่า', 0], ['ของหวาน', null]], true);
  await line.mode('in-client');
  await openInvitation(page, event);

  for (const [choice, summary] of [['ยังไม่แน่ใจ', 'ยังไม่แน่ใจ'], ['ไม่ไป', 'ไม่เข้าร่วม']] as const) {
    await answer(page, choice).check();
    await save(page).click();
    await expect(saved(page)).toContainText(summary);
    await expect(saved(page)).not.toContainText('ผู้ติดตาม (ไม่รวมคุณ)');
    await expect(savedFood(page)).toHaveCount(0);
    await expect(payment(page)).toHaveCount(0);
    await edit(page).click();
  }

  const confirmation = page.getByRole('group', { name: 'ตรวจสอบผลต่อการชำระเงิน' });
  const confirm = confirmation.getByRole('button', { name: 'ยืนยันและบันทึกคำตอบ' });
  await answer(page, 'ไป').check();
  await save(page).click();
  await confirm.click();
  await expect(savedFood(page)).toContainText('ยังไม่ได้เลือกอาหาร');
  await expect(savedFood(page)).not.toContainText('฿0.00');
  await expect(payment(page)).toHaveCount(0);

  await edit(page).click();
  await quantity(page, 'น้ำเปล่า').fill('1');
  await save(page).click();
  await expect(savedFood(page)).toContainText('ฟรี ฿0.00');
  await expect(savedFood(page)).toContainText('ยอดรวม ฿0.00');

  await edit(page).click();
  await quantity(page, 'ของหวาน').fill('1');
  await save(page).click();
  await expect(confirmation).toContainText('ยอดเฉพาะรายการที่ทราบราคา ฿0.00');
  await confirm.click();
  await expect(savedFood(page)).toContainText('ยอดเฉพาะรายการที่ทราบราคา ฿0.00');
  await expect(savedFood(page)).toContainText('ยังไม่ใช่ยอดทั้งหมด');
  await screenshot(page, info, 'Partial order with a known zero subtotal');

  await payment(page).getByRole('button', { name: 'แจ้งว่าจ่ายแล้ว', exact: true }).click();
  await expect(payment(page).getByText('จ่ายแล้ว', { exact: true })).toBeVisible();
  await edit(page).click();
  await quantity(page, 'น้ำเปล่า').fill('0');
  await save(page).click();
  await expect(confirmation).toContainText('จะเปลี่ยนสถานะการชำระเงินเป็นยังไม่จ่าย');
  await confirm.click();
  await expect(savedFood(page)).toContainText('ยังไม่ระบุราคาอาหารที่เลือก');
  await expect(savedFood(page)).not.toContainText('฿');
  const reset = payment(page).getByText(/สถานะการชำระเงินเปลี่ยนเป็นยังไม่จ่าย/);
  await expect(reset).toBeVisible();

  await db.prepare("UPDATE events SET status = 'CLOSED', revision = revision + 1 WHERE id = ?").bind(event.id).run();
  await page.reload();
  await expect(saved(page)).toContainText('ดูคำตอบที่บันทึกไว้ได้');
  await expect(edit(page)).toHaveCount(0);
  await expect(editor(page)).toHaveCount(0);
  await expect(reset).toBeVisible();
  await screenshot(page, info, 'Closed RSVP with payment action and reset notice');
  await payment(page).getByRole('button', { name: 'แจ้งว่าจ่ายแล้ว', exact: true }).click();
  await expect(payment(page).getByText('จ่ายแล้ว', { exact: true })).toBeVisible();
  await expect(reset).toHaveCount(0);

  await db.prepare("UPDATE events SET status = 'COMPLETED', revision = revision + 1 WHERE id = ?").bind(event.id).run();
  await page.reload();
  await expect(saved(page)).toContainText('ดูประวัติคำตอบที่บันทึกไว้ได้');
  await expect(payment(page).getByText('จ่ายแล้ว', { exact: true })).toBeVisible();
  await expect(payment(page).getByRole('button')).toHaveCount(0);
  await expect(edit(page)).toHaveCount(0);
  await screenshot(page, info, 'Completed RSVP and read-only payment history');

  const cancelled = await seedEvent(db, [['ของหวาน', null]], true);
  await page.goto('/e/' + cancelled.invitation);
  await expect(page).toHaveURL(cancelled.path);
  await answer(page, 'ไป').check();
  await quantity(page, 'ของหวาน').fill('1');
  await save(page).click();
  const paid = payment(page).getByRole('button', { name: 'แจ้งว่าจ่ายแล้ว', exact: true });
  await paid.click();
  await expect(payment(page).getByText('จ่ายแล้ว', { exact: true })).toBeVisible();
  await edit(page).click();
  await quantity(page, 'ของหวาน').fill('2');
  await save(page).click();
  await confirm.click();
  await expect(reset).toBeVisible();
  await db.prepare("UPDATE events SET status = 'CANCELLED', revision = revision + 1 WHERE id = ?").bind(cancelled.id).run();
  await page.reload();
  await expect(saved(page)).toContainText('ดูประวัติคำตอบที่บันทึกไว้ได้');
  await expect(reset).toBeVisible();
  await expect(payment(page).getByRole('button')).toHaveCount(0);
  await expect(edit(page)).toHaveCount(0);
  await screenshot(page, info, 'Cancelled RSVP with payment reset history');
});

const responseAlert = (page: Page) => page.getByRole('alert', { name: 'สถานะการบันทึกคำตอบ' });
const responseView = (page: Page, endpoint: string) => page.evaluate(async (path) => {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Own response read returned ' + response.status);
  return (await response.json()).data as OwnResponseView;
}, endpoint);
const nextSave = (page: Page, endpoint: string) => page.waitForResponse((response) =>
  new URL(response.url()).pathname === endpoint && response.request().method() === 'PUT');

async function switchViews(page: Page) {
  const attendees = page.getByRole('link', { name: 'ใครไปบ้าง', exact: true });
  await attendees.click();
  await expect(attendees).toHaveAttribute('aria-current', 'page');
  const response = page.getByRole('link', { name: 'คำตอบของคุณ', exact: true });
  await response.click();
  await expect(response).toHaveAttribute('aria-current', 'page');
}

// UI03-AC2, UI03-AC4
test('UI03 stale and failed saves keep the draft', async ({ page, line, authDb }, info) => {
  const { db } = authDb;
  const event = await seedEvent(db, [['ข้าวผัด', 6000]]);
  await line.mode('in-client');
  await openInvitation(page, event);
  await answer(page, 'ไป').check();
  await quantity(page, 'ข้าวผัด').fill('1');
  const note = editor(page).getByRole('textbox', { name: /หมายเหตุสำหรับข้าวผัด/ });
  await note.fill('ไม่ใส่พริก');
  await save(page).click();
  await expect(savedFood(page)).toContainText('ยอดรวม ฿60.00');
  const original = await responseView(page, event.endpoint);

  await edit(page).click();
  await guests(page).fill('2');
  await quantity(page, 'ข้าวผัด').fill('2');
  await note.fill('ขอช้อนเพิ่ม');
  await db.batch([
    db.prepare('UPDATE menu_items SET price_satang = 7500 WHERE id = ?').bind(event.itemIds[0]),
    db.prepare('UPDATE events SET revision = revision + 1 WHERE id = ?').bind(event.id),
  ]);
  const stale = nextSave(page, event.endpoint);
  await save(page).click();
  const staleResult = await stale;
  expect(staleResult.status()).toBe(409);
  expect((await staleResult.json()).error.code).toBe('STALE_REVISION');
  await expect(responseAlert(page)).toContainText('ข้อมูลนัดหมายหรือเมนูอาหารเปลี่ยนแล้ว');
  await expect(save(page)).toBeDisabled();
  const afterRejection = await responseView(page, event.endpoint);
  expect(afterRejection.response).toEqual(original.response);
  expect(afterRejection.food?.foodOrders).toEqual(original.food?.foodOrders);

  await switchViews(page);
  await expect(guests(page)).toHaveValue('2');
  await expect(quantity(page, 'ข้าวผัด')).toHaveValue('2');
  await expect(note).toHaveValue('ขอช้อนเพิ่ม');
  await expect(save(page)).toBeDisabled();
  await expect(responseAlert(page)).toContainText('ข้อมูลนัดหมายหรือเมนูอาหารเปลี่ยนแล้ว');
  await screenshot(page, info, 'Stale save still requires review after visiting attendees');

  await editor(page).getByRole('button', { name: 'ดูข้อมูลล่าสุด' }).click();
  await expect(editor(page).getByRole('region', { name: 'สรุปรายการอาหาร' })).toContainText('฿150.00');
  await expect(save(page)).toBeEnabled();

  let failures = 0;
  await page.route(event.endpoint, async (route) => {
    if (route.request().method() === 'PUT' && failures === 0) {
      failures++;
      await route.abort('failed');
    } else await route.fallback();
  });
  await save(page).click();
  await expect(responseAlert(page)).toContainText('บันทึกคำตอบไม่สำเร็จ');
  await expect(save(page)).toBeEnabled();
  await expect(note).toHaveValue('ขอช้อนเพิ่ม');
  expect(await responseView(page, event.endpoint)).toEqual(afterRejection);
  await screenshot(page, info, 'Failed request preserves the editor and the prior saved response');

  await save(page).click();
  await expect(savedFood(page)).toContainText('ยอดรวม ฿150.00');
  await expect(savedFood(page)).toContainText('ขอช้อนเพิ่ม');
  await expect(saved(page)).toContainText('รวมผู้เข้าร่วม3 คน');
});

// UI03-AC2, UI03-AC4
test('UI03 deadline keeps a read-only draft', async ({ page, line, authDb }, info) => {
  const { db } = authDb;
  const event = await seedEvent(db, [['ข้าวผัด', 6000]]);
  await line.mode('in-client');
  await openInvitation(page, event);
  await db.prepare(`UPDATE events SET organizer_id = (SELECT id FROM users WHERE line_user_id = 'synthetic-line-user')
    WHERE id = ?`).bind(event.id).run();
  await page.reload();
  await answer(page, 'ไป').check();
  await quantity(page, 'ข้าวผัด').fill('1');
  await save(page).click();
  await expect(savedFood(page)).toContainText('ยอดรวม ฿60.00');
  const original = await responseView(page, event.endpoint);
  await edit(page).click();
  await guests(page).fill('2');
  const note = editor(page).getByRole('textbox', { name: /หมายเหตุสำหรับข้าวผัด/ });
  await note.fill('ไม่ใส่พริก');
  await quantity(page, 'ข้าวผัด').fill('0');
  await expect(note).toHaveCount(0);
  await db.prepare('UPDATE events SET response_deadline = 1 WHERE id = ?').bind(event.id).run();

  const rejected = nextSave(page, event.endpoint);
  await save(page).click();
  const result = await rejected;
  expect(result.status()).toBe(409);
  expect((await result.json()).error.code).toBe('RESPONSES_CLOSED');
  await expect(savedFood(page)).toContainText('ยอดรวม ฿60.00');
  await expect(saved(page)).toContainText('รวมผู้เข้าร่วม1 คน');
  await expect(saved(page)).not.toContainText('ไม่ใส่พริก');
  const readOnlyDraft = page.getByRole('form', { name: 'ร่างคำตอบที่ยังไม่ได้บันทึก' });
  const draftNote = readOnlyDraft.getByRole('textbox', { name: /หมายเหตุสำหรับข้าวผัด/ });
  await expect(readOnlyDraft.getByText('ปิดรับคำตอบแล้ว ดูร่างที่ยังไม่ได้บันทึกได้')).toBeVisible();
  await expect(readOnlyDraft.getByRole('spinbutton', { name: 'จำนวนผู้ติดตาม' })).toHaveValue('2');
  await expect(readOnlyDraft.getByRole('spinbutton', { name: /จำนวนข้าวผัด/ })).toHaveValue('0');
  await expect(draftNote).toHaveValue('ไม่ใส่พริก');
  await expect(draftNote).toBeDisabled();
  await expect(save(page)).toHaveCount(0);
  await expect(edit(page)).toHaveCount(0);
  const afterDeadline = await responseView(page, event.endpoint);
  expect(afterDeadline.response).toEqual(original.response);
  expect(afterDeadline.food?.foodOrders).toEqual(original.food?.foodOrders);

  let writes = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === event.endpoint && request.method() === 'PUT') writes++;
  });
  await readOnlyDraft.evaluate((form: HTMLFormElement) => form.requestSubmit());
  expect(writes).toBe(0);
  await switchViews(page);
  await expect(draftNote).toHaveValue('ไม่ใส่พริก');
  await expect(draftNote).toBeDisabled();
  await screenshot(page, info, 'Deadline closure preserves saved facts and the read-only draft');

  const reopened = await page.evaluate(async ({ path, expectedRevision }) => {
    const { data: { csrfToken } } = await (await fetch('/api/me')).json();
    return (await fetch('/api' + path + '/reopen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ expectedRevision, deadline: null }),
    })).status;
  }, { path: event.path, expectedRevision: afterDeadline.revision });
  expect(reopened).toBe(200);
  await readOnlyDraft.getByRole('button', { name: 'ดูข้อมูลล่าสุด' }).click();
  await expect(edit(page)).toBeEnabled();
  await edit(page).click();
  await expect(guests(page)).toHaveValue('2');
  await expect(quantity(page, 'ข้าวผัด')).toHaveValue('0');
  await expect(note).toHaveCount(0);
  await quantity(page, 'ข้าวผัด').fill('2');
  await expect(note).toHaveValue('ไม่ใส่พริก');
  await save(page).click();
  await expect(savedFood(page)).toContainText('ยอดรวม ฿120.00');
  await expect(saved(page)).toContainText('รวมผู้เข้าร่วม3 คน');
  expect(writes).toBe(1);
});


// UI03-AC5
test('UI03 automatic deadline moves keyboard focus from Edit', async ({ page, line, authDb }, info) => {
  const { db } = authDb;
  const event = await seedEvent(db, []);
  await line.mode('in-client');
  await openInvitation(page, event);
  await answer(page, 'ไป').check();
  await save(page).click();
  await expect(edit(page)).toBeEnabled();
  await db.prepare('UPDATE events SET response_deadline = ? WHERE id = ?').bind(Date.now() + 3500, event.id).run();
  await page.reload();
  await expect(edit(page)).toBeEnabled();
  await page.getByRole('link', { name: 'ใครไปบ้าง', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(edit(page)).toBeFocused();
  const notice = saved(page).getByText('ดูคำตอบที่บันทึกไว้ได้', { exact: true });
  await expect(notice).toBeFocused({ timeout: 10_000 });
  await expect(edit(page)).toHaveCount(0);
  await screenshot(page, info, 'Automatic deadline moves keyboard focus to the saved response notice');
});

// UI03-AC1, UI03-AC4
test('UI03 confirmed first save waits for the current snapshot', async ({ page, line, authDb }, info) => {
  const { db } = authDb;
  const event = await seedEvent(db, [['ข้าวผัด', 6000]], true);
  await line.mode('in-client');
  await openInvitation(page, event);
  let refreshFails = false;
  line.afterEventResponse = async (request, response) => {
    if (new URL(request.url()).pathname !== event.endpoint) return response;
    if (request.method() === 'PUT' && response.ok) {
      await db.prepare('UPDATE events SET revision = revision + 1 WHERE id = ?').bind(event.id).run();
      refreshFails = true;
    } else if (refreshFails) return new Response(null, { status: 503 });
    return response;
  };

  await answer(page, 'ไป').check();
  await quantity(page, 'ข้าวผัด').fill('1');
  await save(page).click();
  await expect(saveStatus(page)).toHaveText('บันทึกคำตอบแล้ว กรุณาดูข้อมูลล่าสุด');
  await expect(saved(page)).toHaveCount(0);
  await expect(editor(page)).toHaveCount(0);
  await expect(save(page)).toHaveCount(0);
  const recovery = page.getByRole('group', { name: 'โหลดคำตอบที่บันทึกล่าสุด' });
  await screenshot(page, info, 'Confirmed first save waits for a fresh response snapshot');
  refreshFails = false;
  await recovery.getByRole('button', { name: 'ดูข้อมูลล่าสุด' }).click();
  await expect(saved(page)).toContainText('รวมผู้เข้าร่วม1 คน');
  await expect(saveStatus(page)).toBeFocused();

  const markPaid = payment(page).getByRole('button', { name: 'แจ้งว่าจ่ายแล้ว', exact: true });
  await markPaid.click();
  await expect(payment(page).getByText('จ่ายแล้ว', { exact: true })).toBeVisible();
  await edit(page).click();
  await guests(page).fill('1');
  await quantity(page, 'ข้าวผัด').fill('2');
  await save(page).click();
  const confirmation = editor(page).getByRole('group', { name: 'ตรวจสอบผลต่อการชำระเงิน' });
  await expect(confirmation).toContainText('จะเปลี่ยนสถานะการชำระเงินเป็นยังไม่จ่าย');
  const pending = await pauseSave(page, event.endpoint);
  try {
    await confirmation.getByRole('button', { name: 'ยืนยันและบันทึกคำตอบ', exact: true }).click();
    await pending.started;
    await switchViews(page);
    await guests(page).fill('2');
  } finally {
    pending.release();
  }
  await expect(saveStatus(page)).toHaveText('บันทึกคำตอบแล้ว กรุณาดูข้อมูลล่าสุด');
  await expect(saved(page)).toHaveCount(0);
  await expect(guests(page)).toHaveValue('2');
  await expect(guests(page)).toBeDisabled();
  await expect(save(page)).toBeDisabled();
  await expect(payment(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'แจ้งว่ายังไม่จ่าย', exact: true })).toHaveCount(0);
  await editor(page).evaluate((form: HTMLFormElement) => form.requestSubmit());
  expect(pending.writes()).toBe(1);
  refreshFails = false;
  await editor(page).getByRole('button', { name: 'ดูข้อมูลล่าสุด' }).click();
  await expect(guests(page)).toHaveValue('2');
  await expect(save(page)).toBeEnabled();
  await expect(payment(page).getByText('ยังไม่จ่าย', { exact: true })).toBeVisible();
  await expect(payment(page).getByText(/สถานะการชำระเงินเปลี่ยนเป็นยังไม่จ่าย/)).toBeVisible();
  await expect(markPaid).toBeEnabled();
  await editor(page).getByRole('button', { name: 'ยกเลิกการแก้ไข' }).click();
  await expect(saved(page)).toContainText('รวมผู้เข้าร่วม2 คน');
});
