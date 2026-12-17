import { expect, type Page, type TestInfo } from '@playwright/test';
import type { D1Database } from '@cloudflare/workers-types';
import { browserAuthDatabase, test } from '../support/browser-auth';
import type { RsvpInput } from '../../src/shared/event-response';
import { browserEvents } from '../support/browser-events';

test.use({ authDb: browserAuthDatabase });

const formFor = (page: Page) => page.getByRole('form', { name: 'ตอบรับนัดหมาย' });
const editFor = (page: Page) => page.getByRole('button', { name: 'แก้ไขคำตอบ', exact: true });
const saveFor = (page: Page) => formFor(page).getByRole('button', { name: 'บันทึกคำตอบ', exact: true });

async function seedEvent(db: D1Database, options: { capacity?: number; payment?: boolean } = {}) {
  const id = crypto.randomUUID();
  const token = 'demo-ui02-' + crypto.randomUUID();
  await db.prepare(`INSERT INTO events (id, organizer_id, share_token, title, status, event_datetime, location_name,
    allow_additional_guests, max_guests_per_response, max_participants, enable_food_ordering, enable_payment_tracking,
    published_at, created_at, updated_at)
    SELECT ?, organizer_id, ?, 'มื้อกลางวันกับเพื่อน', 'PUBLISHED', ?, 'Central World',
      1, 4, ?, 1, ?, 1, 1, 1 FROM events WHERE id = ?`)
    .bind(id, token, Date.parse('2026-12-09T07:20:00Z'), options.capacity ?? null, Number(options.payment ?? false), browserEvents.active.id).run();
  return { id, token, path: '/events/' + id, endpoint: '/api/events/' + id + '/my-response' };
}

async function openInvitation(page: Page, event: Awaited<ReturnType<typeof seedEvent>>) {
  await page.goto('/e/' + event.token);
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
  await expect(page).toHaveURL(event.path);
}

// UI02-AC1, UI02-AC2, UI02-AC5
test('UI02 RSVP choices and guest totals', async ({ page, line, authDb }, info) => {
  const { db } = authDb;
  const event = await seedEvent(db, { capacity: 3 });
  await seedMenu(db, event.id, [{ name: 'ข้าวผัด', satang: 6000 }]);
  await line.mode('in-client');
  await openInvitation(page, event);

  const form = formFor(page);
  const save = saveFor(page);
  const saved = page.getByRole('region', { name: 'สรุปคำตอบของคุณ' });
  const status = page.getByRole('status', { name: 'สถานะการบันทึกคำตอบ' });
  const going = form.getByRole('radio', { name: 'ไป', exact: true });
  const guests = form.getByRole('spinbutton', { name: 'จำนวนผู้ติดตาม' });
  const more = form.getByRole('button', { name: 'เพิ่มจำนวนผู้ติดตาม' });
  const fewer = form.getByRole('button', { name: 'ลดจำนวนผู้ติดตาม' });
  const refresh = page.getByRole('region', { name: 'มื้อกลางวันกับเพื่อน', exact: true })
    .getByRole('button', { name: 'ดูข้อมูลล่าสุด' });
  const requests = recordSaves(page, event.endpoint);

  await expect(save).toBeDisabled();
  await expect(save).toHaveAccessibleDescription('เลือกคำตอบก่อนบันทึก');
  await expect(form.getByRole('radio', { checked: true })).toHaveCount(0);
  for (const label of ['ไป', 'ยังไม่แน่ใจ', 'ไม่ไป']) await expect(form.getByRole('radio', { name: label, exact: true })).toBeVisible();
  await expect(guests).toHaveCount(0);
  await expect(form.getByRole('spinbutton', { name: /ข้าวผัด/ })).toHaveCount(0);
  await form.evaluate((element: HTMLFormElement) => element.requestSubmit());
  expect(requests).toHaveLength(0);
  await captureComparison(page, info, 'unanswered');

  await page.bringToFront();
  await going.focus();
  await page.keyboard.press('Space');
  await expect(going).toBeChecked();
  await expect(going).toHaveCSS('outline-style', 'solid');
  await expect(guests).toHaveValue('0');
  await expect(form.getByText('รวม 1 คน', { exact: true })).toBeVisible();
  await expect(fewer).toBeDisabled();
  await page.keyboard.press('Tab');
  await expect(fewer).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(guests).toHaveValue('0');
  await page.keyboard.press('Tab');
  await expect(guests).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(more).toBeFocused();
  await expect(more).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await expect(more).toBeDisabled();
  await expect(more).toBeFocused();
  await expect(more).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(guests).toHaveValue('2');
  await fewer.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await expect(fewer).toBeDisabled();
  await expect(fewer).toBeFocused();
  await expect(fewer).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(guests).toHaveValue('0');
  await more.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(guests).toHaveValue('2');
  await expect(form.getByText('รวม 3 คน', { exact: true })).toBeVisible();
  await expect(form.getByText('พาผู้ติดตามได้สูงสุด 2 คน', { exact: true })).toBeVisible();

  await guests.fill('3');
  await expect(save).toBeDisabled();
  await expect(guests).toHaveAttribute('aria-invalid', 'true');
  await expect(form.getByText('จำนวนคนเกินที่นั่งหรือจำนวนผู้ติดตามที่กำหนด')).toHaveAttribute('aria-live', 'polite');
  await fewer.click();
  await expect(guests).toHaveValue('2');
  await expect(save).toBeEnabled();

  await db.prepare('UPDATE events SET max_participants = 2, revision = revision + 1 WHERE id = ?').bind(event.id).run();
  await save.click();
  const conflict = form.getByRole('alert');
  await expect(conflict).toContainText('จำนวนคนเกินที่นั่งที่เหลือ');
  await expect(conflict).toBeFocused();
  expect(requests[0]).toMatchObject({ input: { rsvpStatus: 'GOING', guestCount: 3 } });
  await expect(guests).toHaveValue('2');
  await expect(saved).toHaveCount(0);
  await info.attach('Capacity rejection with the guest draft', { body: await page.screenshot(), contentType: 'image/png' });
  await form.getByRole('button', { name: 'ดูข้อมูลล่าสุด' }).click();
  await expect(guests).toHaveAttribute('max', '1');
  await expect(guests).toHaveValue('2');
  await expect(save).toBeDisabled();
  await fewer.click();
  await expect(guests).toHaveValue('1');
  await expect(save).toBeEnabled();

  await db.prepare('UPDATE events SET allow_additional_guests = 0, revision = revision + 1 WHERE id = ?').bind(event.id).run();
  await refresh.click();
  await expect(guests).toHaveCount(0);
  await expect(form.getByText('รวม 2 คน', { exact: true })).toBeVisible();
  await expect(save).toBeDisabled();
  await form.getByRole('button', { name: 'เปลี่ยนเป็นไปคนเดียว' }).click();
  await expect(going).toBeFocused();
  await expect(form.getByText('รวม 1 คน', { exact: true })).toBeVisible();
  await save.click();
  await expect(status).toHaveText('บันทึกคำตอบแล้ว');
  await expect(status).toBeFocused();
  expect(requests[1]).toMatchObject({ input: { rsvpStatus: 'GOING', guestCount: 1 } });
  await expect(saved).toContainText('รวมผู้เข้าร่วม1 คน');

  for (const [label, rsvpStatus, savedLabel] of [['ยังไม่แน่ใจ', 'MAYBE', 'ยังไม่แน่ใจ'], ['ไม่ไป', 'NOT_GOING', 'ไม่เข้าร่วม']] as const) {
    await editFor(page).click();
    await form.getByRole('radio', { name: label, exact: true }).check();
    await expect(guests).toHaveCount(0);
    await expect(form.getByRole('spinbutton', { name: /ข้าวผัด/ })).toHaveCount(0);
    await save.click();
    await expect(saved).toContainText(savedLabel);
    expect(requests.at(-1)?.input).toMatchObject({ rsvpStatus, guestCount: 0 });
    expect(requests.at(-1)?.input).not.toHaveProperty('foodOrders');
  }

  await db.prepare(`INSERT INTO event_responses (id, event_id, user_id, rsvp_status, guest_count, created_at, updated_at)
    SELECT ?, id, organizer_id, 'GOING', 2, 1, 1 FROM events WHERE id = ?`).bind(crypto.randomUUID(), event.id).run();
  await refresh.click();
  await editFor(page).click();
  await expect(going).toBeDisabled();
  await expect(form.getByText('ไม่มีที่นั่งเหลือสำหรับคำตอบของคุณ', { exact: true })).toBeVisible();
  await expect(form.getByRole('radio', { name: 'ยังไม่แน่ใจ', exact: true })).toBeEnabled();
});

async function seedMenu(db: D1Database, eventId: string, items: { name: string; satang: number | null }[]) {
  const ids = items.map(() => crypto.randomUUID());
  await db.batch(items.map(({ name, satang }, index) => db.prepare(`INSERT INTO menu_items
    (id, event_id, name, price_satang, display_order, created_at, updated_at) VALUES (?,?,?,?,?,1,1)`)
    .bind(ids[index], eventId, name, satang, index)));
  return ids;
}

// UI02-AC3
test('UI02 food quantities and exact previews', async ({ page, line, authDb }, info) => {
  const { db } = authDb;
  const event = await seedEvent(db);
  const longMenuName = 'กะเพราไก่ผัดพริกแห้งพร้อมข้าวหอมมะลิและไข่ดาวกรอบ';
  const [rice] = await seedMenu(db, event.id, [{ name: 'ข้าวผัด', satang: 6000 }, { name: longMenuName, satang: 7500 }]);
  await line.mode('in-client');
  await openInvitation(page, event);
  const form = formFor(page);
  const save = saveFor(page);
  const saved = page.getByRole('region', { name: 'สรุปคำตอบของคุณ' });
  const summary = form.getByRole('region', { name: 'สรุปรายการอาหาร' });
  const riceCount = form.getByRole('spinbutton', { name: /จำนวนข้าวผัด/ });
  const moreRice = form.getByRole('button', { name: 'เพิ่มจำนวนข้าวผัด' });
  const fewerRice = form.getByRole('button', { name: 'ลดจำนวนข้าวผัด' });
  const riceNote = form.getByRole('textbox', { name: 'หมายเหตุสำหรับข้าวผัด (ไม่บังคับ)' });
  const refresh = page.getByRole('region', { name: 'มื้อกลางวันกับเพื่อน', exact: true })
    .getByRole('button', { name: 'ดูข้อมูลล่าสุด' });
  const requests = recordSaves(page, event.endpoint);

  await form.getByRole('radio', { name: 'ไป', exact: true }).check();
  await expect(summary.getByRole('status')).toHaveText('ยังไม่ได้เลือกอาหาร');
  await expect(riceNote).toHaveCount(0);
  await expect(moreRice).toBeVisible();
  await moreRice.click();
  await form.getByRole('button', { name: 'เพิ่มจำนวนกะเพราไก่' }).click();
  await expect(summary.getByRole('status')).toHaveText('รวมค่าอาหาร ฿135.00');
  await expect(summary.getByRole('listitem')).toHaveText(['ข้าวผัด × 1 · ฿60.00', longMenuName + ' × 1 · ฿75.00']);
  await riceNote.fill('ไม่ใส่พริก');
  await form.getByRole('button', { name: 'เพิ่มจำนวนผู้ติดตาม' }).click();
  await expect(summary.getByText('หมายเหตุ ไม่ใส่พริก')).toBeVisible();
  await save.click();
  await expect(saved).toContainText('ยอดรวม ฿135.00');
  await expect(saved).toContainText('ไม่ใส่พริก');
  expect(requests[0]?.input).toMatchObject({
    guestCount: 2, expectedEventRevision: expect.any(Number),
    foodOrders: expect.arrayContaining([{ menuItemId: rice, quantity: 1, notes: 'ไม่ใส่พริก' }]),
  });
  await page.reload();
  await editFor(page).click();
  await expect(summary.getByRole('status')).toHaveText('รวมค่าอาหาร ฿135.00');
  await captureComparison(page, info, 'editing');

  await seedMenu(db, event.id, [{ name: 'น้ำดื่ม', satang: 0 }, { name: 'ขนมประจำวัน', satang: null }]);
  await db.batch([
    db.prepare('UPDATE menu_items SET is_active = 0 WHERE id = ?').bind(rice),
    db.prepare('UPDATE events SET revision = revision + 1 WHERE id = ?').bind(event.id),
  ]);
  await refresh.click();
  await expect(riceCount).toHaveValue('1');
  await expect(riceCount).toHaveAttribute('max', '1');
  await expect(moreRice).toBeDisabled();
  await expect(fewerRice).toBeEnabled();
  await expect(form.getByText(/ปิดขายแล้ว · บันทึกไว้ 1/)).toBeVisible();
  await riceCount.fill('2');
  await expect(riceCount).toHaveAttribute('aria-invalid', 'true');
  await expect(save).toBeDisabled();
  await fewerRice.click();
  await expect(riceCount).toHaveValue('1');
  await fewerRice.click();
  await expect(riceNote).toHaveCount(0);
  await expect(moreRice).toBeEnabled();
  await form.getByRole('button', { name: 'ลดจำนวนกะเพราไก่' }).click();

  const addWater = form.getByRole('button', { name: 'เพิ่มจำนวนน้ำดื่ม' });
  await expect(summary.getByRole('status')).toHaveText('ยังไม่ได้เลือกอาหาร');
  await addWater.click();
  await expect(summary.getByRole('listitem')).toHaveText('น้ำดื่ม × 1 · ฟรี ฿0.00');
  await expect(summary.getByRole('status')).toHaveText('รวมค่าอาหาร ฿0.00');
  await form.getByRole('button', { name: 'เพิ่มจำนวนขนมประจำวัน' }).click();
  await expect(summary.getByRole('status')).toHaveText('ยอดเฉพาะรายการที่ทราบราคา ฿0.00 · ยอดยังไม่ครบ');
  await form.getByRole('button', { name: 'ลดจำนวนน้ำดื่ม' }).click();
  await expect(summary.getByRole('status')).toHaveText('ยังไม่ระบุราคา');
  await expect(summary.getByRole('listitem')).toHaveText('ขนมประจำวัน × 1 · ยังไม่ระบุราคา');
  await info.attach('Unknown food total and inactive item controls', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  await save.click();
  await expect(saved).not.toContainText('ข้าวผัด');
  await expect(saved).toContainText('ขนมประจำวัน');

  await db.prepare('UPDATE events SET enable_food_ordering = 0, revision = revision + 1 WHERE id = ?').bind(event.id).run();
  await refresh.click();
  await editFor(page).click();
  await expect(summary).toHaveCount(0);
  await expect(moreRice).toHaveCount(0);
  await expect(form.getByRole('button', { name: 'เพิ่มจำนวนขนมประจำวัน' })).toHaveCount(0);
  await form.getByRole('button', { name: 'เพิ่มจำนวนผู้ติดตาม' }).click();
  await save.click();
  await expect(saved).toContainText('รวมผู้เข้าร่วม3 คน');
  expect(requests.at(-1)?.input).not.toHaveProperty('foodOrders');
});

// UI02-AC4, UI02-AC5
test('UI02 preserves the draft through confirmations and pending saves', async ({ page, line, authDb }, info) => {
  const event = await seedEvent(authDb.db, { payment: true });
  const [rice] = await seedMenu(authDb.db, event.id, [{ name: 'ข้าวผัด', satang: 6000 }]);
  await line.mode('in-client');
  await openInvitation(page, event);

  const form = formFor(page);
  const save = saveFor(page);
  const saved = page.getByRole('region', { name: 'สรุปคำตอบของคุณ' });
  const guests = form.getByRole('spinbutton', { name: 'จำนวนผู้ติดตาม' });
  const riceCount = form.getByRole('spinbutton', { name: /จำนวนข้าวผัด/ });
  const navigation = page.getByRole('navigation', { name: 'เมนูนัดหมาย' });
  const requests = recordSaves(page, event.endpoint);
  await form.getByRole('radio', { name: 'ไป', exact: true }).check();
  await form.getByRole('button', { name: 'เพิ่มจำนวนข้าวผัด' }).click();

  const pending = await pauseMutation(page, event.endpoint, 'PUT');
  try {
    await save.click();
    await pending.started;
    await expect(save).toBeDisabled();
    await expect(riceCount).toBeDisabled();
    await navigation.getByRole('link', { name: 'ใครไปบ้าง' }).click();
    await expect(page).toHaveURL(event.path + '/dashboard');
    await navigation.getByRole('link', { name: 'คำตอบของคุณ' }).click();
    await expect(page).toHaveURL(event.path);
    await expect(save).toBeDisabled();
    await expect(page.getByRole('status', { name: 'สถานะการบันทึกคำตอบ' })).toHaveText('กำลังบันทึกคำตอบ…');

    await form.getByRole('button', { name: 'เพิ่มจำนวนผู้ติดตาม' }).click();
    await form.evaluate((element: HTMLFormElement) => element.requestSubmit());
    expect(requests).toHaveLength(1);
    await info.attach('Pending save after returning to the response', { body: await page.screenshot(), contentType: 'image/png' });
  } finally {
    pending.release();
  }
  await expect(page.getByText('1 คน จาก 1 บัญชี')).toBeVisible();
  await expect(guests).toHaveValue('1');
  await expect(page.getByRole('status', { name: 'สถานะการบันทึกคำตอบ' })).toHaveText('บันทึกคำตอบแล้ว');
  await expect(save).toBeEnabled();
  expect(requests[0]).toMatchObject({
    method: 'PUT', input: { rsvpStatus: 'GOING', guestCount: 1, foodOrders: [{ menuItemId: rice, quantity: 1 }] },
  });

  const payment = page.getByRole('region', { name: 'สถานะการชำระเงินของคุณ' });
  await payment.getByRole('button', { name: 'แจ้งว่าจ่ายแล้ว', exact: true }).click();
  await expect(payment.getByText('จ่ายแล้ว', { exact: true })).toBeVisible();
  await form.getByRole('button', { name: 'เพิ่มจำนวนข้าวผัด' }).click();
  await save.click();

  const confirmation = form.getByRole('group', { name: 'ตรวจสอบผลต่อการชำระเงิน' });
  await expect(confirmation.getByRole('heading')).toBeFocused();
  await expect(confirmation).toContainText('฿120.00');
  const proposal = { rsvpStatus: 'GOING', guestCount: 2, foodOrders: [{ menuItemId: rice, quantity: 2, notes: null }] };
  expect(requests.slice(1).map(({ method, input }) => ({ method, input }))).toMatchObject([
    { method: 'PUT', input: proposal }, { method: 'POST', input: proposal },
  ]);
  await confirmation.getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(page.getByRole('status', { name: 'สถานะการบันทึกคำตอบ' })).toHaveText('คงคำตอบและรายการอาหารเดิมไว้');
  expect(await authDb.db.prepare('SELECT quantity FROM food_orders WHERE menu_item_id = ?').bind(rice).first('quantity')).toBe(1);
  await expect(payment.getByText('จ่ายแล้ว', { exact: true })).toBeVisible();
  await expect(riceCount).toHaveValue('2');
  expect(requests).toHaveLength(3);

  await form.getByRole('radio', { name: 'ไม่ไป', exact: true }).check();
  await save.click();
  await expect(confirmation).toContainText('ล้างรายการอาหาร');
  await confirmation.getByRole('button', { name: 'ยืนยันและบันทึกคำตอบ' }).click();
  await expect(saved).toContainText('ไม่เข้าร่วม');
  expect(requests.slice(3)).toMatchObject([
    { method: 'PUT', input: { rsvpStatus: 'NOT_GOING', guestCount: 0 } },
    { method: 'POST', input: { rsvpStatus: 'NOT_GOING', guestCount: 0 } },
    { method: 'PUT', input: { rsvpStatus: 'NOT_GOING', guestCount: 0, confirmOrderRemoval: true, confirmationToken: expect.any(String) } },
  ]);
  expect(requests.slice(3).every(({ input }) => !Object.hasOwn(input, 'foodOrders'))).toBe(true);
  await expect(page).toHaveURL(event.path);
  await expect(page.getByRole('button', { name: 'ออกจากระบบ', exact: true })).toBeVisible();
  await page.reload();
  await expect(saved).toContainText('ไม่เข้าร่วม');
  await expect(saved).not.toContainText('ข้าวผัด');
});

// UI02-AC4
test('UI02 a delayed closure makes the remounted response read-only', async ({ page, line, authDb }, info) => {
  const event = await seedEvent(authDb.db);
  await line.mode('in-client');
  await openInvitation(page, event);

  const form = formFor(page);
  const save = saveFor(page);
  const nav = page.getByRole('navigation', { name: 'เมนูนัดหมาย' });
  const going = form.getByRole('radio', { name: 'ไป', exact: true });
  const guests = form.getByRole('spinbutton', { name: 'จำนวนผู้ติดตาม' });
  await going.check();
  await guests.fill('2');
  const pending = await pauseMutation(page, event.endpoint, 'PUT');
  try {
    await save.click();
    await pending.started;
    await nav.getByRole('link', { name: 'ใครไปบ้าง' }).click();
    await nav.getByRole('link', { name: 'คำตอบของคุณ' }).click();
    await expect(guests).toHaveValue('2');
    await expect(save).toBeDisabled();
    await authDb.db.prepare("UPDATE events SET status = 'CLOSED', revision = revision + 1 WHERE id = ?").bind(event.id).run();
  } finally {
    pending.release();
  }
  const readOnlyDraft = page.getByRole('form', { name: 'ร่างคำตอบที่ยังไม่ได้บันทึก' });
  await expect(readOnlyDraft.getByRole('alert')).toContainText('นัดหมายปิดรับคำตอบแล้ว');
  await expect(readOnlyDraft.getByRole('radio', { name: 'ไป', exact: true })).toBeDisabled();
  await expect(readOnlyDraft.getByRole('spinbutton', { name: 'จำนวนผู้ติดตาม' })).toHaveValue('2');
  await expect(going).toHaveCount(0);
  await expect(save).toHaveCount(0);
  await info.attach('Read-only response after the delayed closure', { body: await page.screenshot(), contentType: 'image/png' });

  await authDb.db.prepare("UPDATE events SET status = 'PUBLISHED', revision = revision + 1 WHERE id = ?").bind(event.id).run();
  await readOnlyDraft.getByRole('button', { name: 'ดูข้อมูลล่าสุด' }).click();
  await expect(going).toBeChecked();
  await expect(guests).toHaveValue('2');
  await expect(save).toBeEnabled();
});

// UI02-AC4
test('UI02 a delayed save denial recovers the session on the attendee route', async ({ page, line, authDb }, info) => {
  const event = await seedEvent(authDb.db);
  await line.mode('in-client');
  await openInvitation(page, event);
  await formFor(page).getByRole('radio', { name: 'ไป', exact: true }).check();

  const pending = await pauseMutation(page, event.endpoint, 'PUT');
  try {
    await saveFor(page).click();
    await pending.started;
    await page.getByRole('link', { name: 'ใครไปบ้าง', exact: true }).click();
    await expect(page.getByRole('link', { name: 'ใครไปบ้าง', exact: true })).toHaveAttribute('aria-current', 'page');
    await line.expireSession();
  } finally {
    pending.release();
  }
  await expect(page.getByRole('heading', { name: 'กรุณาเข้าสู่ระบบอีกครั้ง' })).toBeVisible();
  await info.attach('Session expired after switching views', { body: await page.screenshot(), contentType: 'image/png' });
  await page.getByRole('button', { name: 'เข้าสู่ระบบอีกครั้ง' }).click();
  await expect(page).toHaveURL(event.path + '/dashboard');
  await expect(page.getByRole('link', { name: 'ใครไปบ้าง', exact: true })).toHaveAttribute('aria-current', 'page');
});

// UI02-AC4
test('UI02 a delayed preview denial hides the attendee view when access is revoked', async ({ page, line, authDb }, info) => {
  const event = await seedEvent(authDb.db, { payment: true });
  await seedMenu(authDb.db, event.id, [{ name: 'ข้าวผัด', satang: 6000 }]);
  await line.mode('in-client');
  await openInvitation(page, event);
  const form = formFor(page);
  const save = saveFor(page);
  await form.getByRole('radio', { name: 'ไป', exact: true }).check();
  await form.getByRole('button', { name: 'เพิ่มจำนวนข้าวผัด' }).click();
  await save.click();
  await page.getByRole('button', { name: 'แจ้งว่าจ่ายแล้ว', exact: true }).click();
  await expect(page.getByRole('button', { name: 'แจ้งว่ายังไม่จ่าย', exact: true })).toBeVisible();
  await editFor(page).click();
  await form.getByRole('radio', { name: 'ไม่ไป', exact: true }).check();

  const pending = await pauseMutation(page, event.endpoint + '/preview', 'POST');
  try {
    await save.click();
    await pending.started;
    await page.getByRole('link', { name: 'ใครไปบ้าง', exact: true }).click();
    await expect(page.getByRole('link', { name: 'ใครไปบ้าง', exact: true })).toHaveAttribute('aria-current', 'page');
    await authDb.db.prepare('DELETE FROM event_access WHERE event_id = ?').bind(event.id).run();
  } finally {
    pending.release();
  }
  await expect(page).toHaveURL(event.path + '/dashboard');
  await expect(page.getByRole('heading', { name: 'เปิดนัดหมายไม่ได้' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'มื้อกลางวันกับเพื่อน' })).toHaveCount(0);
  await info.attach('Revoked access after switching views', { body: await page.screenshot(), contentType: 'image/png' });
});

// UI02-AC4
test('UI02 a late session denial from the previous sign-in leaves the new session alone', async ({ page, line, authDb }) => {
  const event = await seedEvent(authDb.db);
  await line.mode('in-client');
  await openInvitation(page, event);
  await formFor(page).getByRole('radio', { name: 'ไป', exact: true }).check();

  const pending = await pauseMutation(page, event.endpoint, 'PUT', 401);
  let accessChecks = 0;
  try {
    await saveFor(page).click();
    await pending.started;
    await page.getByRole('button', { name: 'ออกจากระบบ', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'ออกจากระบบแล้ว' })).toBeVisible();
    await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
    await expect(saveFor(page)).toBeDisabled();
    await expect(formFor(page).getByText('เลือกคำตอบก่อนบันทึก')).toBeVisible();
    page.on('request', (request) => { if (new URL(request.url()).pathname === '/api/me') accessChecks++; });
  } finally {
    const finished = pending.finished();
    pending.release();
    expect((await finished).status()).toBe(401);
  }
  // Let the response handler run before checking that it did not start a session refresh.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(accessChecks).toBe(0);
  await expect(page).toHaveURL(event.path);
  await expect(page.getByRole('button', { name: 'ออกจากระบบ', exact: true })).toBeVisible();
});

async function pauseMutation(page: Page, path: string, method: 'PUT' | 'POST', status?: number) {
  let release!: () => void;
  let received!: () => void;
  const paused = new Promise<void>((resolve) => { release = resolve; });
  const started = new Promise<void>((resolve) => { received = resolve; });
  await page.route(path, async (route) => {
    if (route.request().method() === method) {
      received();
      await paused;
      if (status !== undefined) {
        await route.fulfill({ status });
        return;
      }
    }
    await route.fallback();
  });
  return {
    started,
    release,
    finished: () => page.waitForResponse((response) => new URL(response.url()).pathname === path
      && response.request().method() === method),
  };
}

function recordSaves(page: Page, endpoint: string) {
  const requests: { method: string; input: RsvpInput }[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if ((path === endpoint || path === endpoint + '/preview') && request.method() !== 'GET') {
      requests.push({ method: request.method(), input: request.postDataJSON() });
    }
  });
  return requests;
}


async function captureComparison(page: Page, info: TestInfo, scenario: 'unanswered' | 'editing') {
  const reference = await page.context().newPage();
  const original = page.viewportSize()!;
  try {
    await reference.goto(new URL('../../design/page/rsvp-form.html?scenario=' + scenario, import.meta.url).href);
    await expect(reference.getByRole('button', { name: 'บันทึกคำตอบ', exact: true })).toHaveJSProperty('disabled', scenario === 'unanswered');
    for (const { width, enlarged } of [{ width: 320, enlarged: false }, { width: 1280, enlarged: false }, { width: 320, enlarged: true }]) {
      for (const [target, label] of [[page, 'Application'], [reference, 'Reviewed preview']] as const) {
        await target.setViewportSize({ width, height: 900 });
        const style = enlarged ? await target.addStyleTag({ content: 'html { font-size: 200%; }' }) : null;
        try {
          expect(await target.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
          const form = target.locator('form');
          expect(await form.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
          const controls = await form.locator('button:visible, input[type=number]:visible, textarea:visible, label:has(input[type=radio]):visible').all();
          for (const control of controls) {
            const box = await control.boundingBox();
            expect(box?.width).toBeGreaterThanOrEqual(44);
            expect(box?.height).toBeGreaterThanOrEqual(44);
          }
          if (label === 'Application') {
            for (const stepper of await form.locator('.rsvp-stepper').all()) {
              const centers = await stepper.locator('button, input').evaluateAll((elements) => elements.map((element) => {
                const box = element.getBoundingClientRect();
                return box.y + box.height / 2;
              }));
              expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(1);
            }
          }
          await info.attach(label + ' · ' + scenario + ' · ' + width + ' px' + (enlarged ? ' · 200% text' : ''), {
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
  }
}
