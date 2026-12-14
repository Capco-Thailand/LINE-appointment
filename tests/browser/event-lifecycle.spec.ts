import { expect, type Page, type TestInfo } from '@playwright/test';
import { browserAuthDatabase, test } from '../support/browser-auth';
import { browserEvents } from '../support/browser-events';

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
