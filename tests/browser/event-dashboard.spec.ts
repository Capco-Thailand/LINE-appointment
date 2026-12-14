import { expect, type Page, type TestInfo } from '@playwright/test';
import { browserAuthDatabase, test } from '../support/browser-auth';

test.use({ authDb: browserAuthDatabase });

const dashboardName = 'สรุปนัดหมาย';
const refreshName = 'อัปเดตข้อมูล';
const organizerId = '00000000-0000-4000-8000-000000000201';
const signIn = (page: Page) => page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
const summaryButton = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function captureDashboard(page: Page, info: TestInfo) {
  const reference = await page.context().newPage();
  try {
    await reference.goto(new URL('../../design/page/dashboard.html', import.meta.url).href);
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await reference.setViewportSize({ width, height: 800 });
      for (const target of [page, reference]) {
        expect(await target.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
      expect((await summaryButton(page, refreshName).boundingBox())?.height).toBeGreaterThanOrEqual(44);
      for (const section of ['ผู้เข้าร่วม', 'อาหาร', 'การชำระเงิน']) {
        for (const [label, target] of [['Application', page], ['Approved reference', reference]] as const) {
          const control = summaryButton(target, section);
          await control.click();
          await expect(control).toHaveAttribute('aria-pressed', 'true');
          await expect(target.getByRole('region', { name: section, exact: true })).toBeVisible();
          expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
          await info.attach(`${label} · ${section} · ${width} px`, {
            body: await target.getByRole('main').screenshot(), contentType: 'image/png',
          });
        }
      }
    }
  } finally {
    await reference.close();
  }
}

test('P03 browser dashboard AC-014 AC-017 AC-018 AC-029 AC-039 shows current and permitted details', async ({ page, line, authDb }, info) => {
  const { db } = authDb;
  const id = crypto.randomUUID();
  const token = 'p03-' + crypto.randomUUID();
  const riceId = crypto.randomUUID();
  const unknownId = crypto.randomUUID();
  const eventPath = '/events/' + id;
  const dashboardPath = eventPath + '/dashboard';
  const dashboardHeading = page.getByRole('heading', { name: dashboardName, exact: true });
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO users (id,line_user_id,display_name,created_at,updated_at)
      VALUES (?,'synthetic-recipient','กานต์',1,1)`).bind(organizerId),
    db.prepare(`INSERT INTO events (id,organizer_id,share_token,title,status,published_at,event_datetime,
      location_name,restaurant_name,created_at,updated_at)
      VALUES (?,?,?,'มื้อกลางวันวันศุกร์','PUBLISHED',1,?,'จุดนัดพบ','ร้านบ้านใบชา',1,1)`)
      .bind(id, organizerId, token, Date.parse('2027-01-08T04:30:00Z')),
    db.prepare(`INSERT INTO menu_items (id,event_id,name,price_satang,display_order,created_at,updated_at)
      VALUES (?,?,'ข้าวกะเพรา',8000,0,1,1),(?,?,'ของหวานประจำวัน',NULL,1,1,1)`).bind(riceId, id, unknownId, id),
    db.prepare(`INSERT INTO event_responses (id,event_id,user_id,rsvp_status,guest_count,created_at,updated_at)
      VALUES ('p03-organizer',?,?,'GOING',3,1,1)`).bind(id, organizerId),
    db.prepare(`INSERT INTO food_orders (id,response_id,menu_item_id,quantity,notes,created_at,updated_at)
      VALUES ('p03-organizer-order','p03-organizer',?,1,'ขอแยกพริก',1,1)`).bind(unknownId),
  ]);
  await line.mode('in-client');
  await page.goto('/e/' + token);
  await signIn(page);
  await expect(page).toHaveURL(eventPath);
  const openDashboard = () => page.getByRole('link', { name: dashboardName, exact: true }).click();
  await openDashboard();
  await expect(dashboardHeading).toBeVisible();
  await expect(page.getByText('3 คน', { exact: true })).toBeVisible();
  await expect(page.getByText('ขอแยกพริก', { exact: false })).toHaveCount(0);
  await expect(page.getByText('1 บัญชี', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'คำตอบของคุณ', exact: true }).click();
  const form = page.getByRole('form', { name: 'ตอบรับนัดหมาย' });
  await form.getByRole('radio', { name: 'เข้าร่วม', exact: true }).check();
  await form.getByRole('spinbutton', { name: 'จำนวนคนรวมตัวคุณ' }).fill('2');
  await form.getByRole('spinbutton', { name: /ข้าวกะเพรา/ }).fill('2');
  await form.getByRole('textbox', { name: /หมายเหตุสำหรับข้าวกะเพรา/ }).fill('ขอไม่ใส่กระเทียม');
  await form.getByRole('button', { name: 'บันทึกคำตอบ', exact: true }).click();
  const payment = page.getByRole('region', { name: 'สถานะการชำระเงินของคุณ' });
  await expect(payment).toBeVisible();
  await openDashboard();
  await expect(page.getByText('5 คน', { exact: true })).toBeVisible();
  await expect(page.getByText('2 บัญชี', { exact: true })).toBeVisible();
  const overview = page.getByRole('region', { name: 'ภาพรวม', exact: true });
  await expect(overview.getByText('ตอบแล้ว 2 บัญชี', { exact: true })).toBeVisible();
  await expect(overview.getByText('จำนวนอาหารทั้งหมด 3 รายการ', { exact: true })).toBeVisible();
  await expect(page.getByText(/ขอไม่ใส่กระเทียม/)).toBeVisible();
  await expect(page.getByText(/ขอแยกพริก/)).toHaveCount(0);
  const food = summaryButton(page, 'อาหาร');
  await food.focus();
  await page.keyboard.press('Enter');
  await expect(food).toBeFocused();
  await expect(food).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('ยอดเฉพาะรายการที่ทราบราคา ฿160.00')).toBeVisible();
  await expect(page.getByText(/มี 1 รายการที่ยังไม่ระบุราคา/)).toBeVisible();
  await summaryButton(page, 'การชำระเงิน').click();
  await expect(page.getByText('แจ้งว่าจ่ายแล้ว 0 จาก 2 บัญชี')).toBeVisible();

  await page.getByRole('link', { name: 'คำตอบของคุณ', exact: true }).click();
  await payment.getByRole('button', { name: 'แจ้งว่าจ่ายแล้ว', exact: true }).click();
  await expect(payment.getByRole('status')).toHaveText('บันทึกสถานะการชำระเงินแล้ว');
  await openDashboard();
  await summaryButton(page, 'การชำระเงิน').click();
  await expect(page.getByText('แจ้งว่าจ่ายแล้ว 1 จาก 2 บัญชี')).toBeVisible();
  await expect(page.getByText('50%', { exact: true })).toBeVisible();
  const sharedPayment = page.getByRole('region', { name: 'การชำระเงิน', exact: true });
  await expect(sharedPayment.getByText(/Synthetic LINE User · 2 คน · แจ้งว่าจ่ายแล้ว/)).toBeVisible();
  await expect(sharedPayment.getByText(/กานต์ · 3 คน · ยังไม่แจ้งว่าจ่าย/)).toBeVisible();
  await expect(sharedPayment.getByText('ยังไม่ทราบค่าอาหารทั้งหมด')).toBeVisible();
  await captureDashboard(page, info);

  let failRefresh = true;
  line.afterEventResponse = async (request, response) => {
    if (!request.url().includes('/dashboard') || !failRefresh) return response;
    failRefresh = false;
    return new Response(null, { status: 500 });
  };
  const refresh = summaryButton(page, refreshName);
  await refresh.click();
  await expect(page.getByRole('alert')).toContainText('อัปเดตข้อมูลสรุปไม่สำเร็จ');
  await refresh.click();
  await expect(page.getByRole('status')).toContainText('อัปเดตข้อมูลแล้ว');

  await page.getByRole('button', { name: 'ออกจากระบบ', exact: true }).click();
  await page.addInitScript(() => sessionStorage.setItem('test-line-recipient', 'true'));
  await page.goto(dashboardPath);
  await signIn(page);
  await expect(dashboardHeading).toBeVisible();
  await expect(page.getByText(/ขอไม่ใส่กระเทียม/)).toBeVisible();
  await expect(page.getByText(/ขอแยกพริก/)).toBeVisible();
  await info.attach('Organizer can read event notes', { body: await page.screenshot(), contentType: 'image/png' });

  await page.getByRole('link', { name: 'คำตอบของคุณ', exact: true }).click();
  await page.getByRole('link', { name: 'จัดการร้านอาหารและเมนู', exact: true }).click();
  const rice = page.getByRole('group', { name: 'ข้าวกะเพรา', exact: true });
  await rice.getByLabel('ราคา (บาท)', { exact: true }).fill('90');
  await rice.getByRole('button', { name: 'บันทึกเมนู', exact: true }).click();
  await rice.getByRole('button', { name: 'ยืนยันและบันทึกราคา', exact: true }).click();
  await expect(rice.getByText('฿90.00', { exact: true })).toBeVisible();
  await page.goto(dashboardPath);
  await summaryButton(page, 'อาหาร').click();
  await expect(page.getByText('ยอดเฉพาะรายการที่ทราบราคา ฿180.00')).toBeVisible();
  await summaryButton(page, 'การชำระเงิน').click();
  await expect(page.getByText('แจ้งว่าจ่ายแล้ว 0 จาก 2 บัญชี')).toBeVisible();
  await info.attach('Price change updates dashboard amount and resets the affected payment', {
    body: await page.screenshot(), contentType: 'image/png',
  });

  await db.prepare('UPDATE events SET enable_food_ordering = 0, enable_payment_tracking = 0 WHERE id = ?').bind(id).run();
  await refresh.click();
  await expect(summaryButton(page, 'อาหาร')).toHaveCount(0);
  await expect(summaryButton(page, 'การชำระเงิน')).toHaveCount(0);
  await expect(overview.getByText('ตอบแล้ว 2 บัญชี', { exact: true })).toBeVisible();
  await expect(overview.getByText(/จำนวนอาหารทั้งหมด/)).toHaveCount(0);
  await expect(page.getByText(/ขอแยกพริก/)).toHaveCount(0);
  await info.attach('Disabled sections are hidden', { body: await page.screenshot(), contentType: 'image/png' });
});

test('P03 browser dashboard AC-029 AC-039 announces loading, empty states and page changes', async ({ page, line, authDb }, info) => {
  const { db } = authDb;
  const id = crypto.randomUUID();
  const token = 'p03-' + crypto.randomUUID();
  await db.prepare(`INSERT OR IGNORE INTO users (id,line_user_id,display_name,created_at,updated_at)
    VALUES (?,'synthetic-recipient','กานต์',1,1)`).bind(organizerId).run();
  await db.prepare(`INSERT INTO events (id,organizer_id,share_token,title,status,published_at,created_at,updated_at)
    VALUES (?,?,?,'นัดทดสอบการแบ่งหน้า','PUBLISHED',1,1,1)`).bind(id, organizerId, token).run();

  let allowDashboard: (() => void) | undefined;
  const paused = new Promise<void>((resolve) => { allowDashboard = resolve; });
  line.afterEventResponse = async (request, response) => {
    if (request.url().endsWith('/dashboard')) await paused;
    return response;
  };
  await line.mode('in-client');
  await page.goto('/e/' + token);
  await signIn(page);
  await page.getByRole('link', { name: dashboardName, exact: true }).click();
  try {
    await expect(page.getByRole('status')).toContainText('กำลังอัปเดตข้อมูลสรุป');
    await expect(summaryButton(page, refreshName)).toHaveAttribute('aria-disabled', 'true');
  } finally {
    allowDashboard?.();
  }
  await expect(page.getByText('ยังไม่มีคำตอบ', { exact: true })).toBeVisible();
  await summaryButton(page, 'อาหาร').click();
  await expect(page.getByText('ยังไม่มีรายการอาหารจากผู้ที่ยืนยันเข้าร่วม')).toBeVisible();
  await summaryButton(page, 'การชำระเงิน').click();
  await expect(page.getByText('ยังไม่มีบัญชีที่ยืนยันเข้าร่วม')).toBeVisible();
  await info.attach('Empty payment section', { body: await page.screenshot(), contentType: 'image/png' });

  await db.batch(Array.from({ length: 21 }, (_, index) => {
    const sequence = String(index + 1).padStart(2, '0');
    const user = id + '-user-' + sequence;
    return [
      db.prepare('INSERT INTO users (id,line_user_id,display_name,created_at,updated_at) VALUES (?,?,?,?,?)')
        .bind(user, user, 'ผู้ตอบตัวอย่าง ' + sequence, 1, 1),
      db.prepare(`INSERT INTO event_responses (id,event_id,user_id,rsvp_status,guest_count,is_paid,created_at,updated_at)
        VALUES (?,?,?,'MAYBE',0,1,1,1)`).bind(id + '-response-' + sequence, id, user),
    ];
  }).flat());
  await summaryButton(page, refreshName).click();
  await expect(page.getByText('ยังไม่มีบัญชีที่ยืนยันเข้าร่วม')).toBeVisible();
  await summaryButton(page, 'ผู้เข้าร่วม').click();
  const summary = page.getByText('ยังไม่แน่ใจ 21 · ไม่เข้าร่วม 0');
  await expect(summary).toBeVisible();
  const responseCount = page.getByRole('region', { name: 'ภาพรวม', exact: true }).getByText('ตอบแล้ว 21 บัญชี', { exact: true });
  await expect(responseCount).toBeVisible();
  await expect(page.getByText('ผู้ตอบตัวอย่าง 01', { exact: true })).toBeVisible();
  await expect(page.getByText('ผู้ตอบตัวอย่าง 21', { exact: true })).toHaveCount(0);

  const next = summaryButton(page, 'หน้าถัดไป');
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText('โหลดคำตอบหน้า 2 แล้ว');
  await expect(next).toBeFocused();
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText('ผู้ตอบตัวอย่าง 21', { exact: true })).toBeVisible();
  await expect(page.getByText('ผู้ตอบตัวอย่าง 01', { exact: true })).toHaveCount(0);
  await expect(summary).toBeVisible();
  await expect(responseCount).toBeVisible();
  await expect(page.getByText('0 คน', { exact: true })).toBeVisible();
  await info.attach('Next participant page retains event totals', { body: await page.screenshot(), contentType: 'image/png' });
  await summaryButton(page, 'หน้าก่อนหน้า').click();
  await expect(page.getByText('ผู้ตอบตัวอย่าง 01', { exact: true })).toBeVisible();

  let payments = { paidAccountCount: 199, unpaidAccountCount: 1, completionPercent: 99.5 };
  line.afterEventResponse = async (request, response) => {
    if (!request.url().endsWith('/dashboard') || !response.ok) return response;
    const { data } = await response.json();
    return Response.json({ data: {
      ...data, summary: { ...data.summary, goingAccountCount: payments.paidAccountCount + payments.unpaidAccountCount }, payments,
    } });
  };
  await summaryButton(page, 'การชำระเงิน').click();
  for (const [paid, unpaid, percentage, label] of [
    [199, 1, 99.5, '99.5%'],
    [99_999, 1, 99.999, '>99.99%'],
    [1, 99_999, 0.001, '<0.01%'],
  ] as const) {
    payments = { paidAccountCount: paid, unpaidAccountCount: unpaid, completionPercent: percentage };
    await summaryButton(page, refreshName).click();
    await expect(page.getByText(label, { exact: true })).toBeVisible();
  }
  await info.attach('Partial progress stays above zero', { body: await page.screenshot(), contentType: 'image/png' });
});
