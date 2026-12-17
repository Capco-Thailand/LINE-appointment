import { expect, type Page, type Request, type TestInfo } from '@playwright/test';
import type { D1Database } from '@cloudflare/workers-types';
import type { EventDashboard } from '../../src/shared/event-dashboard';
import type { RsvpStatus } from '../../src/shared/my-events';
import { browserAuthDatabase, test } from '../support/browser-auth';

test.use({ authDb: browserAuthDatabase });

const title = 'มื้อกลางวันกับเพื่อน';
const longName = 'ผู้ร่วมทดสอบชื่อยาวสำหรับตรวจการตัดบรรทัดในหน้าจอ';
const photo = 'https://profiles.example.test/ui04.png';
const brokenPhoto = 'https://profiles.example.test/ui04-broken.png';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const refresh = (page: Page) => button(page, 'ดูข้อมูลล่าสุด');
const filters = (page: Page) => page.getByRole('group', { name: 'กรองคำตอบ' });
const filter = (page: Page, name: string) => filters(page).getByRole('button', { name, exact: true });
const totals = (page: Page) => page.locator('dl[aria-label="ยอดผู้เข้าร่วมทั้งนัดหมาย"]');
const attendee = (page: Page, name: string) => page.getByRole('listitem').filter({
  has: page.getByText(name, { exact: true }),
});

type SeedRow = {
  name: string;
  status: RsvpStatus;
  headcount?: number;
  picture?: string;
};

async function seedEvent(db: D1Database, rows: SeedRow[], recipientOwns = false) {
  const id = crypto.randomUUID();
  const invitation = 'ui04-' + crypto.randomUUID();
  const path = '/events/' + id;
  const responseIds = rows.map((_, index) => id + '-' + String(index + 1).padStart(3, '0'));
  if (recipientOwns) {
    await db.prepare(`INSERT OR IGNORE INTO users (id,line_user_id,display_name,created_at,updated_at)
      VALUES ('ui04-organizer','synthetic-recipient','ผู้จัดทดสอบ',1,1)`).run();
  }
  await db.batch([
    db.prepare(`INSERT INTO events (id,organizer_id,share_token,title,status,event_datetime,location_name,
      published_at,enable_food_ordering,enable_payment_tracking,created_at,updated_at)
      SELECT ?,id,?,?,'PUBLISHED',?,'Central World',1,1,1,1,1 FROM users WHERE line_user_id = ?`)
      .bind(id, invitation, title, Date.parse('2026-12-09T07:20:00Z'),
        recipientOwns ? 'synthetic-recipient' : 'synthetic-organizer'),
    ...rows.flatMap(({ name, status, headcount = status === 'GOING' ? 1 : 0, picture = null }, index) => {
      const rowId = responseIds[index];
      return [
        db.prepare('INSERT INTO users (id,line_user_id,display_name,picture_url,created_at,updated_at) VALUES (?,?,?,?,1,1)')
          .bind(rowId, rowId, name, picture),
        db.prepare(`INSERT INTO event_responses (id,event_id,user_id,rsvp_status,guest_count,created_at,updated_at)
          VALUES (?,?,?,?,?,1,?)`).bind(rowId, id, rowId, status, headcount, Date.parse('2026-12-01T05:15:00Z')),
      ];
    }),
  ]);
  return { id, invitation, path, endpoint: '/api' + path + '/dashboard', responseIds };
}

async function openAttendees(page: Page, event: Awaited<ReturnType<typeof seedEvent>>) {
  await page.goto('/e/' + event.invitation);
  await button(page, 'เข้าสู่ระบบด้วย LINE').click();
  await expect(page).toHaveURL(event.path);
  await page.getByRole('link', { name: 'ใครไปบ้าง', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ใครไปบ้าง', exact: true })).toBeVisible();
}

async function capture(page: Page, info: TestInfo, label: string) {
  await info.attach(label, { body: await page.getByRole('main').screenshot(), contentType: 'image/png' });
}

async function captureComparison(page: Page, info: TestInfo) {
  const preview = await page.context().newPage();
  try {
    await preview.goto(new URL('../../design/page/rsvp-attendees.html?scenario=multipage', import.meta.url).href);
    await filter(preview, 'ยังไม่แน่ใจ (1)').click();
    await expect(attendee(preview, longName)).toBeVisible();
    for (const [width, enlarged] of [[320, false], [1280, false], [320, true]] as const) {
      for (const [target, label] of [[page, 'Application'], [preview, 'Approved preview']] as const) {
        await target.setViewportSize({ width, height: 900 });
        const style = enlarged ? await target.addStyleTag({ content: 'html { font-size: 200%; }' }) : null;
        try {
          await expect(attendee(target, longName)).toBeVisible();
          expect(await target.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
          for (const action of await target.locator('main button:visible, main a:visible, main summary:visible').all()) {
            const box = await action.boundingBox();
            expect(box?.width).toBeGreaterThanOrEqual(44);
            expect(box?.height).toBeGreaterThanOrEqual(44);
          }
          await capture(target, info, label + ' · ' + width + ' px' + (enlarged ? ' · 200% text' : ''));
        } finally {
          await style?.evaluate((element) => element.parentNode?.removeChild(element));
        }
      }
    }
  } finally {
    await preview.close();
    await page.bringToFront();
  }
}

// UI04-AC1, UI04-AC3, UI04-AC5
test('UI04 attendee totals and keyboard rows', async ({ page, line, authDb }, info) => {
  const event = await seedEvent(authDb.db, [
    { name: 'เพื่อนทดสอบ', status: 'GOING', headcount: 2, picture: photo },
    { name: 'ผู้จัดทดสอบ', status: 'GOING' },
    { name: longName, status: 'MAYBE', picture: brokenPhoto },
    { name: 'เพื่อนที่ไม่สะดวกเข้าร่วม', status: 'NOT_GOING' },
  ]);
  await page.route('https://profiles.example.test/**', async (route) => {
    if (route.request().url() === brokenPhoto) await route.abort();
    else await route.fulfill({
      contentType: 'image/png',
      body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jY9sAAAAASUVORK5CYII=', 'base64'),
    });
  });
  await line.mode('in-client');
  await openAttendees(page, event);

  await expect(totals(page).locator('div')).toHaveText(['บัญชีที่ไป2', 'ผู้ติดตาม1', 'คนทั้งหมด3']);
  const friend = attendee(page, 'เพื่อนทดสอบ');
  const organizer = attendee(page, 'ผู้จัดทดสอบ');
  await expect(friend).toContainText('ผู้ติดตาม 1 คน');
  await expect(organizer).toContainText('ผู้ติดตาม 0 คน');
  await expect(friend.locator('img')).toHaveAttribute('referrerpolicy', 'no-referrer');
  await expect.poll(() => friend.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(organizer.getByText('ผ', { exact: true })).toBeVisible();
  const details = friend.getByText('ดูรายละเอียดคำตอบ', { exact: true });
  await filter(page, 'ไม่ไป (1)').focus();
  await page.keyboard.press('Tab');
  await expect(details).toBeFocused();
  await expect(details).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(friend.locator('time')).toHaveAttribute('datetime', '2026-12-01T05:15:00.000Z');
  await expect(friend.getByText('ตอบล่าสุด')).toBeVisible();

  await capture(page, info, 'Attendance totals, profile photo, initials and response time');
  const maybe = filter(page, 'ยังไม่แน่ใจ (1)');
  await filter(page, 'ไป (2)').focus();
  await page.keyboard.press('Tab');
  await expect(maybe).toBeFocused();
  await expect(maybe).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(maybe).toBeFocused();
  await expect(maybe).toHaveAttribute('aria-pressed', 'true');
  await expect(filters(page).getByRole('button', { pressed: true })).toHaveCount(1);
  await expect(attendee(page, longName).getByText('ผ', { exact: true })).toBeVisible();
  await expect(attendee(page, longName).locator('img')).toHaveCount(0);
  await expect(friend).toHaveCount(0);
  await captureComparison(page, info);

  await authDb.db.prepare('UPDATE event_responses SET guest_count = 9007199254740993 WHERE id = ?')
    .bind(event.responseIds[0]).run();
  await refresh(page).click();
  await expect(totals(page).locator('div')).toHaveText([
    'บัญชีที่ไป2', 'ผู้ติดตาม9,007,199,254,740,992', 'คนทั้งหมด9,007,199,254,740,994',
  ]);
  await filter(page, 'ไป (2)').click();
  await expect(friend).toContainText('ผู้ติดตาม 9,007,199,254,740,992 คน');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

const nextPage = (page: Page) => button(page, 'หน้าถัดไป');
const previousPage = (page: Page) => button(page, 'หน้าก่อนหน้า');
const participants = (page: Page) => page.getByRole('region', { name: 'ผู้เข้าร่วม', exact: true });
const attendeeStatus = (page: Page) => participants(page).getByRole('status', { name: 'สถานะรายชื่อผู้ตอบรับ' });
const retryList = (page: Page) => button(page, 'ลองโหลดรายชื่ออีกครั้ง');
const rowName = (index: number) => 'ผู้ตอบทดสอบ ' + (index + 1);

function gate() {
  let release!: () => void;
  const reached = new Promise<void>((resolve) => { release = resolve; });
  return { reached, release };
}

// UI04-AC2
test('UI04 filters reach later pages and recover', async ({ page, line, authDb }, info) => {
  const { db } = authDb;
  const event = await seedEvent(db, Array.from({ length: 82 }, (_, index) => ({
    name: rowName(index),
    status: index === 20 || index === 61 ? 'GOING' : index === 81 ? 'NOT_GOING' : 'MAYBE',
  })));
  await line.mode('in-client');
  const cursors: (string | null)[] = [];
  const abandoned = gate();
  const releaseAbandoned = gate();
  const cancelled = gate();
  let abandonedRequest: Request | undefined;
  let pauseNext = false;
  let failure: { at: number; started: ReturnType<typeof gate>; resume: ReturnType<typeof gate> } | undefined;
  page.on('requestfailed', (request) => {
    if (request === abandonedRequest) cancelled.release();
  });
  line.afterEventResponse = async (request, response) => {
    const url = new URL(request.url());
    if (url.pathname !== event.endpoint) return response;
    cursors.push(url.searchParams.get('cursor'));
    if (pauseNext) {
      pauseNext = false;
      abandonedRequest = request;
      const { data } = await response.json();
      abandoned.release();
      await releaseAbandoned.reached;
      return Response.json({ data: { ...data, title: 'คำขอเก่าที่ถูกยกเลิก' } });
    }
    if (failure && cursors.length === failure.at) {
      const { started, resume } = failure;
      failure = undefined;
      started.release();
      await resume.reached;
      return new Response(null, { status: 503 });
    }
    return response;
  };
  await openAttendees(page, event);
  await expect(filters(page).getByRole('button')).toHaveText([
    'ทั้งหมด (82)', 'ไป (2)', 'ยังไม่แน่ใจ (79)', 'ไม่ไป (1)',
  ]);
  await expect(attendee(page, rowName(0))).toBeVisible();
  await expect(attendee(page, rowName(20))).toHaveCount(0);

  try {
    pauseNext = true;
    await filter(page, 'ไป (2)').click();
    await abandoned.reached;
    await expect(attendeeStatus(page)).toContainText('กำลังโหลดรายชื่อ');
    await expect(attendee(page, rowName(0))).toHaveCount(0);
    await filter(page, 'ยังไม่แน่ใจ (79)').click();
    await expect(attendee(page, rowName(0))).toBeVisible();
    releaseAbandoned.release();
    await cancelled.reached;
    await expect(filter(page, 'ยังไม่แน่ใจ (79)')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByText('คำขอเก่าที่ถูกยกเลิก')).toHaveCount(0);
  } finally {
    releaseAbandoned.release();
  }

  cursors.length = 0;
  await filter(page, 'ไป (2)').click();
  await expect(attendee(page, rowName(20))).toBeVisible();
  await expect(attendee(page, rowName(61))).toHaveCount(0);
  expect(cursors).toEqual([null, expect.any(String)]);
  const firstMatchCursor = cursors[1];

  const nextFailure = { at: cursors.length + 2, started: gate(), resume: gate() };
  try {
    failure = nextFailure;
    await nextPage(page).click();
    await nextFailure.started.reached;
    await expect(attendeeStatus(page)).toContainText('กำลังโหลดรายชื่อ');
    await expect(attendee(page, rowName(20))).toBeVisible();
    nextFailure.resume.release();
    await expect(participants(page).getByRole('alert')).toHaveText(/โหลดรายชื่อไม่สำเร็จ/);
    await expect(attendee(page, rowName(20))).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(1);
    await capture(page, info, 'Filtered page retained on failed cursor');
  } finally {
    nextFailure.resume.release();
  }
  const failedCursor = cursors.at(-1);
  expect(failedCursor).toEqual(expect.any(String));
  expect(failedCursor).not.toBe(cursors.at(-2));
  await retryList(page).click();
  await expect(attendee(page, rowName(61))).toBeVisible();
  expect(cursors.at(-1)).toBe(failedCursor);
  await expect(attendeeStatus(page)).toContainText('โหลดคำตอบหน้า 2 แล้ว');

  await nextPage(page).click();
  await expect(attendeeStatus(page)).toHaveText('ไม่พบคำตอบเพิ่มเติม');
  await expect(attendee(page, rowName(61))).toBeVisible();
  await expect(nextPage(page)).toHaveAttribute('aria-disabled', 'true');
  await previousPage(page).click();
  await expect(attendee(page, rowName(20))).toBeVisible();
  expect(cursors.at(-1)).toBe(firstMatchCursor);
  await nextPage(page).click();
  await expect(attendee(page, rowName(61))).toBeVisible();

  cursors.length = 0;
  const refreshFailure = { at: 2, started: gate(), resume: gate() };
  try {
    failure = refreshFailure;
    await refresh(page).click();
    await refreshFailure.started.reached;
    await expect(attendee(page, rowName(61))).toBeVisible();
    refreshFailure.resume.release();
    await expect(page.getByRole('alert')).toHaveText(/อัปเดตข้อมูลสรุปไม่สำเร็จ/);
    await expect(attendee(page, rowName(61))).toBeVisible();
  } finally {
    refreshFailure.resume.release();
  }
  expect(cursors).toEqual([null, firstMatchCursor]);
  await refresh(page).click();
  await expect(attendee(page, rowName(20))).toBeVisible();
  expect(cursors).toEqual([null, firstMatchCursor, firstMatchCursor]);
  await nextPage(page).click();
  await expect(attendee(page, rowName(61))).toBeVisible();

  await db.batch([
    db.prepare("UPDATE event_responses SET rsvp_status = 'GOING', guest_count = 1 WHERE id = ?").bind(event.responseIds[0]),
    db.prepare("UPDATE event_responses SET rsvp_status = 'MAYBE', guest_count = 0 WHERE id = ?").bind(event.responseIds[61]),
    db.prepare("UPDATE event_responses SET rsvp_status = 'MAYBE', guest_count = 0 WHERE id = ?").bind(event.responseIds[81]),
  ]);
  cursors.length = 0;
  await refresh(page).click();
  await expect(attendee(page, rowName(0))).toBeVisible();
  await expect(attendee(page, rowName(61))).toHaveCount(0);
  await expect(filter(page, 'ไป (2)')).toHaveAttribute('aria-pressed', 'true');
  await expect(filter(page, 'ยังไม่แน่ใจ (80)')).toBeVisible();
  expect(cursors).toEqual([null]);

  await db.prepare("UPDATE event_responses SET rsvp_status = 'NOT_GOING' WHERE id = ?").bind(event.responseIds[81]).run();
  // Selecting a zero-count filter still reads from the first cursor, so new responses can appear.
  await filter(page, 'ไม่ไป (0)').click();
  await expect(attendee(page, rowName(81))).toBeVisible();
  await expect(filter(page, 'ไม่ไป (1)')).toHaveAttribute('aria-pressed', 'true');
  await db.prepare("UPDATE event_responses SET rsvp_status = 'MAYBE' WHERE id = ?").bind(event.responseIds[81]).run();
  await refresh(page).click();
  await expect(attendeeStatus(page)).toHaveText('ไม่มีคำตอบสถานะนี้');
  await expect(filter(page, 'ไม่ไป (0)')).toHaveAttribute('aria-pressed', 'true');
  await capture(page, info, 'Whole-event filter counts and Thai empty state');
  await filter(page, 'ทั้งหมด (82)').click();
  await expect(attendee(page, rowName(0))).toBeVisible();
  await expect(attendee(page, rowName(20))).toHaveCount(0);
});

// UI04-AC3, UI04-AC4
test('UI04 preserves access and summaries while filtering', async ({ page, line, authDb }, info) => {
  const { db } = authDb;
  const event = await seedEvent(db, Array.from({ length: 21 }, (_, index) => ({
    name: rowName(index), status: index === 0 || index === 20 ? 'GOING' : 'MAYBE',
  })), true);
  const orderName = 'ข้าวผัด';
  const hiddenNote = 'หมายเหตุทดสอบของผู้อื่น';
  const ownNote = 'หมายเหตุทดสอบของเจ้าของคำตอบ';
  const menuId = event.id + '-menu';
  await db.batch([
    db.prepare(`INSERT INTO menu_items (id,event_id,name,price_satang,display_order,created_at,updated_at)
      VALUES (?,?,?,6000,0,1,1)`).bind(menuId, event.id, orderName),
    db.prepare(`INSERT INTO food_orders (id,response_id,menu_item_id,quantity,notes,created_at,updated_at)
      VALUES (?,?,?,1,?,1,1),(?,?,?,2,?,1,1)`)
      .bind(event.id + '-order-a', event.responseIds[0], menuId, hiddenNote,
        event.id + '-order-b', event.responseIds[20], menuId, ownNote),
    db.prepare('UPDATE event_responses SET is_paid = 1 WHERE id = ?').bind(event.responseIds[20]),
  ]);
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: {
    async writeText(value: string) { sessionStorage.setItem('ui04-clipboard', value); },
  } }));
  await line.mode('in-client');
  await page.goto('/');
  await button(page, 'เข้าสู่ระบบด้วย LINE').click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  await page.goto(event.path + '/dashboard');
  await expect(page.getByRole('heading', { name: 'เปิดนัดหมายไม่ได้' })).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);
  await expect(filters(page)).toHaveCount(0);
  await capture(page, info, 'Generic attendee access denial');

  await page.goto('/e/' + event.invitation);
  await expect(page).toHaveURL(event.path);
  await expect(page.getByRole('form', { name: 'ตอบรับนัดหมาย' })).toBeVisible();
  await page.getByRole('link', { name: 'ใครไปบ้าง', exact: true }).click();
  const first = attendee(page, rowName(0));
  await expect(first).toBeVisible();
  const openDetails = async (row: ReturnType<typeof attendee>) => {
    const details = row.getByText('ดูรายละเอียดคำตอบ', { exact: true });
    await expect(details).toBeVisible();
    await details.click();
  };
  await openDetails(first);
  await expect(first.getByText(orderName, { exact: false })).toBeVisible();
  await expect(page.getByText(hiddenNote, { exact: false })).toHaveCount(0);
  const dashboardRead = () => page.evaluate(async (url) => {
    const response = await fetch(url);
    return (await response.json()).data as EventDashboard;
  }, event.endpoint + '?limit=50');
  const orderAt = (data: EventDashboard, index: number) => {
    const order = data.participants.items.find((row) => row.id === event.responseIds[index])?.foodOrders?.[0];
    expect(order).toMatchObject({ name: orderName, quantity: index === 0 ? '1' : '2' });
    return order;
  };
  let payload = await dashboardRead();
  expect(orderAt(payload, 0)).not.toHaveProperty('notes');
  expect(orderAt(payload, 20)).not.toHaveProperty('notes');

  await db.prepare(`UPDATE event_responses SET user_id = (SELECT id FROM users WHERE line_user_id = 'synthetic-line-user')
    WHERE id = ?`).bind(event.responseIds[20]).run();
  await filter(page, 'ไป (2)').click();
  await nextPage(page).click();
  const own = attendee(page, 'Synthetic LINE User');
  await openDetails(own);
  await expect(own.getByText(ownNote, { exact: false })).toBeVisible();
  await expect(page.getByText(hiddenNote, { exact: false })).toHaveCount(0);
  payload = await dashboardRead();
  expect(orderAt(payload, 20)?.notes).toBe(ownNote);
  expect(orderAt(payload, 0)).not.toHaveProperty('notes');
  await capture(page, info, 'Owner sees authorized order notes on the later filtered page');

  await filter(page, 'ยังไม่แน่ใจ (19)').click();
  await expect(attendee(page, rowName(1))).toBeVisible();
  await button(page, 'อาหาร').click();
  await expect(page.getByText('ค่าอาหารทั้งหมด ฿180.00')).toBeVisible();
  const clipboard = () => page.evaluate(() => sessionStorage.getItem('ui04-clipboard'));
  await button(page, 'คัดลอกสรุปอาหาร').click();
  await expect.poll(clipboard).toContain('฿180.00');
  expect(await clipboard()).not.toMatch(/หมายเหตุทดสอบ/);
  await button(page, 'การชำระเงิน').click();
  await expect(page.getByText('แจ้งว่าจ่ายแล้ว 1 จาก 2 บัญชี')).toBeVisible();
  await expect(page.getByText(/ผู้ตอบทดสอบ 1 · 1 คน · ยังไม่แจ้งว่าจ่าย/)).toBeVisible();
  await nextPage(page).click();
  await expect(page.getByText(/Synthetic LINE User · 1 คน · แจ้งว่าจ่ายแล้ว/)).toBeVisible();
  await button(page, 'คัดลอกสรุปการชำระเงิน').click();
  await expect.poll(clipboard).toContain('แจ้งว่าจ่ายแล้ว 1 จาก 2 บัญชี');
  await button(page, 'ผู้เข้าร่วม').click();
  await expect(filter(page, 'ยังไม่แน่ใจ (19)')).toHaveAttribute('aria-pressed', 'true');
  await expect(attendee(page, rowName(1))).toBeVisible();
  await button(page, 'คัดลอกสรุปผู้เข้าร่วม').click();
  await expect.poll(clipboard).toContain('2 คน จาก 2 บัญชี');
  expect(await clipboard()).not.toMatch(/หมายเหตุทดสอบ|ผู้ตอบทดสอบ|Synthetic LINE User/);

  await db.prepare("UPDATE events SET status = 'COMPLETED', completed_at = 1 WHERE id = ?").bind(event.id).run();
  await refresh(page).click();
  await expect(page.getByText('นัดหมายเสร็จสิ้น · ดูประวัติเท่านั้น')).toBeVisible();
  await expect(page.getByRole('link', { name: 'กลับไปที่นัดหมายที่ผ่านมา' })).toHaveAttribute('href', '/?view=past');
  await expect(page.getByRole('link', { name: 'จัดการสถานะนัดหมาย' })).toHaveCount(0);

  await button(page, 'ออกจากระบบ').click();
  await page.addInitScript(() => sessionStorage.setItem('test-line-recipient', 'true'));
  await page.goto(event.path + '/dashboard');
  await button(page, 'เข้าสู่ระบบด้วย LINE').click();
  await filter(page, 'ไป (2)').click();
  await openDetails(first);
  await expect(first.getByText(hiddenNote, { exact: false })).toBeVisible();
  await nextPage(page).click();
  await openDetails(own);
  await expect(own.getByText(ownNote, { exact: false })).toBeVisible();
  await button(page, 'คัดลอกสรุปนัดหมาย').click();
  await expect.poll(clipboard).toContain(title);
  expect(await clipboard()).not.toMatch(/หมายเหตุทดสอบ/);
  await expect(page.getByRole('link', { name: 'จัดการสถานะนัดหมาย' })).toHaveCount(0);
  await capture(page, info, 'Organizer sees authorized notes in read-only history');
});

// UI04-AC2
test('UI04 Previous skips visited pages that lose their matches', async ({ page, line, authDb }, info) => {
  const { db } = authDb;
  const event = await seedEvent(db, Array.from({ length: 61 }, (_, index) => ({
    name: rowName(index), status: index % 20 === 0 ? 'GOING' : 'MAYBE',
  })));
  const cursors: (string | null)[] = [];
  line.afterEventResponse = async (request, response) => {
    const url = new URL(request.url());
    if (url.pathname === event.endpoint) cursors.push(url.searchParams.get('cursor'));
    return response;
  };
  await line.mode('in-client');
  await openAttendees(page, event);
  await filter(page, 'ไป (4)').click();
  await expect(attendeeStatus(page)).toContainText('แสดง 1 คำตอบในหน้านี้');
  const walkToThirdPage = async () => {
    await nextPage(page).click();
    await expect(attendee(page, rowName(20))).toBeVisible();
    await nextPage(page).click();
    await expect(attendee(page, rowName(40))).toBeVisible();
    await expect(attendeeStatus(page)).toContainText('โหลดคำตอบหน้า 3 แล้ว');
  };
  await walkToThirdPage();
  const previousCursor = cursors.at(-2);
  const changeRsvp = (index: number, going: boolean) =>
    db.prepare('UPDATE event_responses SET rsvp_status = ?, guest_count = ? WHERE id = ?')
      .bind(going ? 'GOING' : 'MAYBE', Number(going), event.responseIds[index]).run();

  await changeRsvp(20, false);
  cursors.length = 0;
  await previousPage(page).click();
  await expect(attendee(page, rowName(0))).toBeVisible();
  await expect(attendeeStatus(page)).toContainText('โหลดคำตอบหน้า 1 แล้ว');
  expect(cursors).toEqual([previousCursor, null]);

  await changeRsvp(20, true);
  await walkToThirdPage();
  await changeRsvp(0, false);
  await changeRsvp(20, false);
  cursors.length = 0;
  await previousPage(page).click();
  await expect(previousPage(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(nextPage(page)).toHaveAttribute('aria-disabled', 'false');
  await expect(attendee(page, rowName(40))).toBeVisible();
  await expect(attendeeStatus(page)).toContainText('โหลดคำตอบหน้า 1 แล้ว');
  expect(cursors).toEqual([previousCursor, null]);
  await nextPage(page).click();
  await expect(attendee(page, rowName(60))).toBeVisible();
  await capture(page, info, 'Forward navigation after stale previous matches were removed');
});

// UI04-AC2, UI04-AC4
test('UI04 revalidates visible rows when another section updates the overview', async ({ page, line, authDb }, info) => {
  const { db } = authDb;
  const event = await seedEvent(db, Array.from({ length: 42 }, (_, index) => ({
    name: rowName(index), status: index % 20 === 0 ? 'GOING' : 'MAYBE',
  })));
  const payments = page.getByRole('region', { name: 'การชำระเงิน', exact: true });
  const unpaid = payments.getByText(rowName(20) + ' · 1 คน · ยังไม่แจ้งว่าจ่าย', { exact: true });
  const paid = payments.getByText(rowName(20) + ' · 1 คน · แจ้งว่าจ่ายแล้ว', { exact: true });
  const cursors: (string | null)[] = [];
  type PausedRead = { started: ReturnType<typeof gate>; resume: ReturnType<typeof gate>; fail?: boolean };
  const pauses: PausedRead[] = [];
  const pauseRead = (fail = false) => ({ started: gate(), resume: gate(), fail });
  line.afterEventResponse = async (request, response) => {
    const url = new URL(request.url());
    if (url.pathname !== event.endpoint) return response;
    cursors.push(url.searchParams.get('cursor'));
    const paused = pauses.shift();
    if (!paused) return response;
    paused.started.release();
    await paused.resume.reached;
    return paused.fail ? new Response(null, { status: 503 }) : response;
  };

  await line.mode('in-client');
  await openAttendees(page, event);
  await expect(attendee(page, rowName(0))).toBeVisible();
  await button(page, 'การชำระเงิน').click();
  await nextPage(page).click();
  await expect(unpaid).toBeVisible();
  const paymentCursor = cursors.at(-1);
  await button(page, 'ผู้เข้าร่วม').click();
  await filter(page, 'ไป (3)').click();
  await expect(attendeeStatus(page)).toContainText('แสดง 1 คำตอบในหน้านี้');
  await nextPage(page).click();
  await expect(attendee(page, rowName(20))).toBeVisible();

  await db.prepare('UPDATE event_responses SET is_paid = 1 WHERE id = ?').bind(event.responseIds[20]).run();
  const attendeeRead = pauseRead();
  const paymentRead = pauseRead();
  pauses.push(attendeeRead, paymentRead);
  try {
    await nextPage(page).click();
    await attendeeRead.started.reached;
    await button(page, 'การชำระเงิน').click();
    await expect(payments.getByRole('status')).toHaveText('กำลังโหลดรายชื่อ…');
    await expect(unpaid).toBeVisible();
    attendeeRead.resume.release();
    await paymentRead.started.reached;
    await expect(payments.getByText('แจ้งว่าจ่ายแล้ว 1 จาก 3 บัญชี')).toBeVisible();
    await expect(payments.getByRole('status')).toHaveText('กำลังโหลดรายชื่อ…');
    await expect(unpaid).toBeVisible();
  } finally {
    attendeeRead.resume.release();
    paymentRead.resume.release();
  }
  await expect(paid).toBeVisible();
  expect(cursors.at(-1)).toBe(paymentCursor);

  await db.batch([
    db.prepare("UPDATE event_responses SET rsvp_status = 'MAYBE', guest_count = 0 WHERE id = ?").bind(event.responseIds[40]),
    db.prepare("UPDATE event_responses SET rsvp_status = 'GOING', guest_count = 1 WHERE id = ?").bind(event.responseIds[41]),
  ]);
  await previousPage(page).click();
  await expect(payments.getByText(rowName(0) + ' · 1 คน · ยังไม่แจ้งว่าจ่าย', { exact: true })).toBeVisible();

  const failedRead = pauseRead(true);
  pauses.push(failedRead);
  try {
    await button(page, 'ผู้เข้าร่วม').click();
    await failedRead.started.reached;
    await expect(attendeeStatus(page)).toHaveText('กำลังโหลดรายชื่อ…');
    await expect(attendee(page, rowName(40))).toBeVisible();
  } finally {
    failedRead.resume.release();
  }
  await expect(participants(page).getByRole('alert')).toBeVisible();
  await expect(attendee(page, rowName(40))).toBeVisible();
  const attendeeCursor = cursors.at(-1);
  await retryList(page).click();
  await expect(attendee(page, rowName(41))).toBeVisible();
  await expect(attendee(page, rowName(40))).toHaveCount(0);
  expect(cursors.at(-1)).toBe(attendeeCursor);
  await expect(previousPage(page)).toHaveAttribute('aria-disabled', 'false');

  await button(page, 'การชำระเงิน').click();
  await expect(payments.getByRole('status')).toHaveText('โหลดรายชื่อหน้า 1 แล้ว');
  await db.prepare("UPDATE event_responses SET rsvp_status = 'MAYBE', guest_count = 0, is_paid = 0 WHERE event_id = ?")
    .bind(event.id).run();
  await nextPage(page).click();
  await expect(payments.getByText('ยังไม่มีบัญชีที่ยืนยันเข้าร่วม', { exact: true })).toBeVisible();
  await button(page, 'ผู้เข้าร่วม').click();
  await expect(filter(page, 'ไป (0)')).toHaveAttribute('aria-pressed', 'true');
  await expect(attendee(page, rowName(41))).toHaveCount(0);
  await expect(attendeeStatus(page)).toHaveText('ไม่มีคำตอบสถานะนี้');
  await capture(page, info, 'Fresh whole-event count clears the obsolete filtered rows');

  await db.prepare('DELETE FROM event_access WHERE event_id = ?').bind(event.id).run();
  await button(page, 'การชำระเงิน').click();
  await expect(page.getByRole('heading', { name: 'เปิดนัดหมายไม่ได้' })).toBeVisible();
  await expect(payments).toHaveCount(0);
});
