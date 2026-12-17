import { expect, type Page, type TestInfo } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import type { D1Database } from '@cloudflare/workers-types';
import { browserAuthDatabase, test } from '../support/browser-auth';
import { browserEvents } from '../support/browser-events';

test.use({ authDb: browserAuthDatabase });

// UI05-AC1
test('UI05 uses the approved RSVP identity', async ({ page, line }, info) => {
  const eventPath = '/events/' + browserEvents.active.id;
  const banner = page.getByRole('banner');
  const tabs = page.getByRole('navigation', { name: 'เมนูนัดหมาย' });
  const response = tabs.getByRole('link', { name: 'คำตอบของคุณ', exact: true });
  const attendees = tabs.getByRole('link', { name: 'ใครไปบ้าง', exact: true });

  await line.mode('in-client');
  await page.goto('/e/' + browserEvents.active.token);
  await expect(banner.getByText('Gathering', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
  await expect(page).toHaveURL(eventPath);

  for (const [current, next, key] of [[response, attendees, 'Tab'], [attendees, response, 'Shift+Tab']] as const) {
    await expect(banner.getByText('มาจอย', { exact: true })).toBeVisible();
    const mascot = banner.locator('img[alt=""]');
    await expect(mascot).toBeVisible();
    await expect(mascot).toHaveJSProperty('naturalWidth', 32);
    await expect(banner).toHaveCSS('background-color', 'rgb(202, 231, 211)');
    await expect(page.getByRole('main')).toHaveCSS('font-family', /^"IBM Plex Sans Thai",/);
    await expect(current).toHaveAttribute('aria-current', 'page');
    await expect(current).toHaveCSS('border-bottom-color', 'rgb(10, 138, 68)');
    await expect(next).toHaveCSS('border-bottom-color', 'rgba(0, 0, 0, 0)');
    await current.focus();
    await page.keyboard.press(key);
    await expect(next).toBeFocused();
    await expect(next).toHaveCSS('outline-style', 'solid');
    await info.attach('Keyboard focus · ' + await next.innerText(), {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
    await next.press('Enter');
    const destination = page.getByRole('heading', { name: await next.innerText(), exact: true });
    await expect(destination).toBeFocused();
    await expect(destination).toHaveCSS('outline-style', 'solid');
    await expect(destination).toHaveCSS('clip', 'auto');
    expect((await destination.boundingBox())?.height).toBeGreaterThan(1);
    await info.attach('Destination focus · ' + await destination.innerText(), {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  }

  await page.getByRole('link', { name: 'กลับไปหน้านัดหมายของฉัน' }).click();
  await expect(banner.getByText('Gathering', { exact: true })).toBeVisible();
  await page.goto('/events/new');
  await expect(banner.getByText('Gathering', { exact: true })).toBeVisible();
  const draftTitle = 'นัดฉบับร่างสำหรับตรวจรูปแบบ';
  const draftPath = '/events/' + await line.seedUndatedDraft(draftTitle);
  let releaseDraftRead!: () => void;
  const draftRead = new Promise<void>((resolve) => { releaseDraftRead = resolve; });
  line.afterEventResponse = async (request, response) => {
    if (request.method() !== 'GET' || new URL(request.url()).pathname !== '/api' + draftPath) return response;
    line.afterEventResponse = undefined;
    await draftRead;
    return new Response(null, { status: 503 });
  };
  const expectGathering = async () => {
    await expect(banner.getByText('Gathering', { exact: true })).toBeVisible();
    await expect(banner.getByText('มาจอย', { exact: true })).toHaveCount(0);
    await expect(banner).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page.getByRole('main')).toHaveCSS('font-family', /^"Leelawadee UI",/);
  };
  try {
    await page.goto(draftPath);
    await expect(page.getByRole('status')).toHaveText('กำลังเปิดนัดหมาย');
    await expectGathering();
  } finally {
    releaseDraftRead();
  }
  await expect(page.getByRole('alert')).toHaveText('ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง');
  await expectGathering();
  await page.getByRole('button', { name: 'ลองอีกครั้ง', exact: true }).click();
  await expect(page.getByRole('heading', { name: draftTitle })).toBeVisible();
  await expectGathering();
  await page.getByRole('link', { name: 'ใครไปบ้าง', exact: true }).click();
  await expect(page).toHaveURL(draftPath + '/dashboard');
  await expect(page.getByRole('heading', { name: draftTitle })).toBeVisible();
  await expectGathering();
  await page.goto(eventPath + '/dashboard');
  await expect(banner.getByText('มาจอย', { exact: true })).toBeVisible();
  await banner.getByRole('button', { name: 'ออกจากระบบ', exact: true }).click();
  await expect(banner.getByText('Gathering', { exact: true })).toBeVisible();
});

const title = 'มื้อกลางวันกับเพื่อน';
const eventDate = '2026-12-09T07:20:00.000Z';
const dishes = [
  { name: 'ข้าวผัด', price: '฿60.00', satang: 6000, note: 'ไม่ใส่พริก' },
  { name: 'กะเพราไก่', price: '฿75.00', satang: 7500, note: 'เผ็ดน้อย' },
] as const;
const participants = [
  { name: 'ผู้จัดทดสอบ', people: 1, note: dishes[0].note },
  { name: 'เพื่อนทดสอบ', people: 2, note: dishes[1].note },
] as const;

async function seedReviewEvent(db: D1Database) {
  const id = crypto.randomUUID();
  const invitation = 'ui05-' + crypto.randomUUID();
  const responseTime = Date.parse('2026-12-01T05:15:00Z');
  await db.batch([
    db.prepare(`INSERT INTO events (id,organizer_id,share_token,title,status,event_datetime,location_name,restaurant_name,
      allow_additional_guests,max_guests_per_response,enable_food_ordering,enable_payment_tracking,published_at,created_at,updated_at)
      SELECT ?,organizer_id,?,?,'PUBLISHED',?,'Central World','ร้านตัวอย่าง',1,4,1,1,1,1,1 FROM events WHERE id = ?`)
      .bind(id, invitation, title, Date.parse(eventDate), browserEvents.active.id),
    ...dishes.map(({ name, satang }, index) => db.prepare(`INSERT INTO menu_items
      (id,event_id,name,price_satang,display_order,created_at,updated_at) VALUES (?,?,?,?,?,1,1)`)
      .bind(id + '-dish-' + index, id, name, satang, index)),
    ...participants.flatMap(({ name, people, note }, index) => {
      const personId = id + '-person-' + index;
      return [
        db.prepare('INSERT INTO users (id,line_user_id,display_name,created_at,updated_at) VALUES (?,?,?,1,1)')
          .bind(personId, personId, name),
        db.prepare(`INSERT INTO event_responses (id,event_id,user_id,rsvp_status,guest_count,created_at,updated_at)
          VALUES (?,?,?,'GOING',?,?,?)`).bind(personId, id, personId, people, responseTime, responseTime),
        db.prepare(`INSERT INTO food_orders (id,response_id,menu_item_id,quantity,notes,created_at,updated_at)
          VALUES (?,?,?,1,?,?,?)`).bind(personId, personId, id + '-dish-' + index, note, responseTime, responseTime),
      ];
    }),
  ]);
  return { invitation, path: '/events/' + id };
}

const eventTab = (page: Page, name: string) => page.getByRole('navigation', { name: 'เมนูนัดหมาย' })
  .getByRole('link', { name, exact: true });

const attendeeRow = (page: Page, name: string) => page.getByRole('listitem').filter({
  has: page.getByText(name, { exact: true }),
});

const comparisons = {
  unanswered: ['ยังไม่ได้ตอบ', 'rsvp-form.html?appearance=ui05'],
  editing: ['คำตอบของคุณ', 'rsvp-form.html?appearance=ui05&scenario=editing'],
  submitted: ['ส่งคำตอบแล้ว', 'rsvp-saved.html?appearance=ui05&scenario=confirmed'],
  attendees: ['ใครไปบ้าง', 'rsvp-attendees.html?appearance=ui05'],
} as const;

async function captureReviewState(page: Page, info: TestInfo, state: keyof typeof comparisons) {
  const [artwork, path] = comparisons[state];
  const original = 'RSVP · ' + artwork;
  await info.attach(state + ' · Supplied export', {
    path: fileURLToPath(new URL('../../docs/new-ui-desin/' + original + '/' + original + '.png', import.meta.url)),
    contentType: 'image/png',
  });

  const preview = await page.context().newPage();
  const originalViewport = page.viewportSize();
  try {
    await preview.goto(new URL('../../design/page/' + path, import.meta.url).href);
    const activeTab = page.getByRole('navigation', { name: 'เมนูนัดหมาย' }).locator('a[aria-current="page"]');
    const actions = 'header button:visible, main button:visible, main a:visible, main summary:visible, '
      + 'main label:has(input[type="radio"]):visible, main input[type="number"]:visible, main textarea:visible';
    for (const [width, enlarged] of [[320, false], [1280, false], [320, true]] as const) {
      const viewport = { width, height: 900 };
      await preview.setViewportSize(viewport);
      await page.setViewportSize(viewport);
      const textSize = 'html { font-size: 200%; }';
      const enlargement = enlarged ? await page.addStyleTag({ content: textSize }) : null;
      try {
        await page.bringToFront();
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), state).toBe(width);
        const form = page.getByRole('form', { name: 'ตอบรับนัดหมาย' });
        if (await form.count()) {
          expect(await form.evaluate((element) => element.scrollWidth <= element.clientWidth), state).toBe(true);
        }
        for (const action of await page.locator(actions).all()) {
          const box = await action.boundingBox();
          const label = await action.evaluate((element) => element.getAttribute('aria-label') ?? element.textContent?.trim());
          expect(box?.width, state + ' width for ' + label).toBeGreaterThanOrEqual(44);
          expect(box?.height, state + ' height for ' + label).toBeGreaterThanOrEqual(44);
        }
        await page.keyboard.press('Tab');
        await activeTab.focus();
        await expect(activeTab).toHaveCSS('outline-style', 'solid');
        await activeTab.evaluate((element: HTMLElement) => element.blur());
        await page.evaluate(() => window.scrollTo(0, 0));
        const size = ' · ' + width + ' px' + (enlarged ? ' · 200% text' : '');
        await info.attach(state + ' · Application' + size, {
          body: await page.screenshot({ fullPage: true, animations: 'disabled' }),
          contentType: 'image/png',
        });
        await info.attach(state + ' · Approved preview' + size, {
          body: await preview.screenshot({
            fullPage: true,
            animations: 'disabled',
            style: 'main > :is(aside, [aria-labelledby="scenario-heading"], [aria-labelledby="sample-heading"]), '
              + 'main > a[href="index.html"], main > p:has(> a[href="index.html"]) { display: none; }'
              + (enlarged ? textSize : ''),
          }),
          contentType: 'image/png',
        });
      } finally {
        await enlargement?.evaluate((element) => element.parentNode?.removeChild(element));
      }
    }
  } finally {
    if (originalViewport) await page.setViewportSize(originalViewport);
    await preview.close();
    await page.bringToFront();
  }
}

// UI05-AC2, UI05-AC3, UI05-AC4, UI05-AC5
test('UI05 renders the reviewed RSVP states', async ({ page, line, authDb }, info) => {
  const event = await seedReviewEvent(authDb.db);
  const form = page.getByRole('form', { name: 'ตอบรับนัดหมาย' });
  const save = form.getByRole('button', { name: 'บันทึกคำตอบ', exact: true });
  const guests = form.getByRole('spinbutton', { name: 'จำนวนผู้ติดตาม' });
  const order = form.getByRole('region', { name: 'สรุปรายการอาหาร' });
  const totals = page.locator('dl[aria-label="ยอดผู้เข้าร่วมทั้งนัดหมาย"] > div');
  const filters = page.getByRole('group', { name: 'กรองคำตอบ' });
  const maybeFilter = filters.getByRole('button', { name: 'ยังไม่แน่ใจ (0)', exact: true });

  await line.mode('in-client');
  await page.goto('/e/' + event.invitation);
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
  await expect(page).toHaveURL(event.path);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText('Central World', { exact: true })).toBeVisible();
  await expect(page.locator('time[datetime="' + eventDate + '"]')).toHaveText(/9 ธ.ค. 2569 เวลา 14:20 น\./);
  for (const name of ['ไป', 'ยังไม่แน่ใจ', 'ไม่ไป']) {
    await expect(form.getByRole('radio', { name, exact: true })).toBeVisible();
  }
  await expect(form.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(save).toBeDisabled();
  await expect(guests).toHaveCount(0);
  await expect(order.getByText('ยังไม่ได้เลือกอาหาร', { exact: true })).toBeVisible();
  await captureReviewState(page, info, 'unanswered');

  await eventTab(page, 'ใครไปบ้าง').click();
  await expect(totals).toHaveText(['บัญชีที่ไป2', 'ผู้ติดตาม1', 'คนทั้งหมด3']);
  await expect(totals.last()).toHaveCSS('background-color', 'rgb(202, 231, 211)');
  const friend = attendeeRow(page, participants[1].name);
  await expect(friend.getByText('เ', { exact: true })).toBeVisible();
  await expect(friend).toContainText('ผู้ติดตาม 1 คน');
  await captureReviewState(page, info, 'attendees');
  await friend.getByText('ดูรายละเอียดคำตอบ', { exact: true }).click();
  await expect(friend.getByText('ตอบล่าสุด')).toBeVisible();
  await expect(friend.getByText('กะเพราไก่ · 1 รายการ', { exact: true })).toBeVisible();
  await expect(friend.getByText('เผ็ดน้อย', { exact: false })).toHaveCount(0);
  await expect(maybeFilter).toHaveCSS('border-top-left-radius', '999px');
  await maybeFilter.click();
  await expect(maybeFilter).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('status', { name: 'สถานะรายชื่อผู้ตอบรับ' })).toHaveText('ไม่มีคำตอบสถานะนี้');
  await expect(friend).toHaveCount(0);
  await expect(totals).toHaveText(['บัญชีที่ไป2', 'ผู้ติดตาม1', 'คนทั้งหมด3']);

  await eventTab(page, 'คำตอบของคุณ').click();
  const going = form.getByRole('radio', { name: 'ไป', exact: true });
  await going.check();
  await expect(guests).toHaveValue('0');
  await expect(form.getByText('รวม 1 คน', { exact: true })).toBeVisible();
  await expect(form.getByRole('button', { name: 'ลดจำนวนผู้ติดตาม', exact: true })).toBeDisabled();
  for (const { name, price, note } of dishes) {
    await form.getByRole('button', { name: 'เพิ่มจำนวน' + name, exact: true }).click();
    await expect(form.getByRole('spinbutton', { name: 'จำนวน' + name + ' · ' + price, exact: true })).toHaveValue('1');
    await form.getByRole('textbox', { name: 'หมายเหตุสำหรับ' + name + ' (ไม่บังคับ)', exact: true }).fill(note);
    const line = order.getByRole('listitem').filter({ hasText: name });
    await expect(line).toContainText(price);
    await expect(line).toContainText(note);
  }
  await expect(order.getByRole('status')).toHaveText('รวมค่าอาหาร ฿135.00');
  await expect(order).toHaveCSS('background-color', 'rgb(247, 247, 247)');
  await expect(save).toBeEnabled();
  await captureReviewState(page, info, 'editing');
  await save.click();

  const confirmation = page.getByRole('status', { name: 'สถานะการบันทึกคำตอบ' });
  await expect(confirmation).toHaveText('บันทึกคำตอบแล้ว');
  await expect(confirmation).toBeFocused();
  await expect(confirmation).toHaveCSS('background-color', 'rgb(202, 231, 211)');
  const saved = page.getByRole('region', { name: 'สรุปคำตอบของคุณ' });
  await expect(saved).toContainText('รวมผู้เข้าร่วม1 คน');
  await expect(saved.getByText('ยอดรวม ฿135.00')).toBeVisible();
  for (const { name, price, note } of dishes) {
    const line = saved.getByRole('listitem').filter({ hasText: name });
    await expect(line).toContainText(price);
    await expect(line).toContainText(note);
  }
  await expect(saved.locator('time[datetime]')).toHaveCount(2);
  await expect(saved.getByRole('button', { name: 'แก้ไขคำตอบ' })).toBeEnabled();
  const payment = page.getByRole('region', { name: 'สถานะการชำระเงินของคุณ' });
  await expect(payment.getByRole('button', { name: 'แจ้งว่าจ่ายแล้ว' })).toBeEnabled();
  await captureReviewState(page, info, 'submitted');

  await eventTab(page, 'ใครไปบ้าง').click();
  await expect(totals).toHaveText(['บัญชีที่ไป3', 'ผู้ติดตาม1', 'คนทั้งหมด4']);
  await eventTab(page, 'คำตอบของคุณ').click();
  await expect(saved.getByText('ยอดรวม ฿135.00')).toBeVisible();
});
