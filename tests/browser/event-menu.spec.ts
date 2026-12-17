import { expect, type Page, type TestInfo } from '@playwright/test';
import { browserAuthDatabase, test } from '../support/browser-auth';
import { browserEvents } from '../support/browser-events';

// These scenarios persist events for the synthetic LINE account.
test.use({ authDb: browserAuthDatabase });

const manager = 'จัดการร้านอาหารและเมนู';
const signIn = 'เข้าสู่ระบบด้วย LINE';

async function captureMenu(page: Page, info: TestInfo) {
  const mockup = await page.context().newPage();
  try {
    for (const width of [1280, 320]) {
      const viewport = { width, height: 800 };
      await page.setViewportSize(viewport);
      await mockup.setViewportSize(viewport);
      await mockup.goto(new URL('../../design/page/organizer.html#menu', import.meta.url).href);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const panel = page.getByRole('region', { name: manager });
      for (const control of await panel.locator('input, textarea, button, a').all()) {
        expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      }
      await info.attach(`O02 app at ${width} px`, { body: await panel.screenshot(), contentType: 'image/png' });
      await info.attach(`Organizer reference at ${width} px`, {
        body: await mockup.locator('#menu').screenshot(), contentType: 'image/png',
      });
    }
  } finally {
    await mockup.close();
  }
}

test('O02 restaurant and AC-007/AC-008 owner manages restaurant and ordered menu on a phone', async ({ page, line }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const id = await line.seedUndatedDraft('นัดกินข้าว O02');
  const path = '/events/' + id;
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(path);
  await page.getByRole('link', { name: manager }).click();
  await expect(page).toHaveURL(path + '/menu');
  const restaurant = page.getByRole('region', { name: 'ข้อมูลร้านอาหาร' });
  const map = restaurant.getByLabel('ลิงก์แผนที่ร้าน');
  await restaurant.getByLabel('ชื่อร้าน').fill('ร้านบ้านสวน');
  await restaurant.getByLabel('ที่อยู่ร้าน').fill('ซอยต้นไม้ กรุงเทพฯ');
  await restaurant.getByLabel('ข้อมูลติดต่อร้าน').fill('ติดต่อทาง LINE');
  await map.fill('ftp://example.invalid/map');
  await restaurant.getByRole('button', { name: 'บันทึกข้อมูลร้าน' }).click();
  await expect(map).toBeFocused();
  await expect(map).toHaveAccessibleDescription(/https:/);
  await expect(restaurant.getByLabel('ชื่อร้าน')).toHaveValue('ร้านบ้านสวน');
  await map.fill('https://example.invalid/map');
  await restaurant.getByRole('button', { name: 'บันทึกข้อมูลร้าน' }).click();
  await expect(restaurant.getByRole('status')).toHaveText('บันทึกข้อมูลร้านแล้ว');
  await expect(page.getByText('รุ่นข้อมูลนัดหมาย 1')).toBeVisible();

  const add = page.getByRole('group', { name: 'เพิ่มเมนู' });
  await add.getByLabel('ชื่อเมนู').fill('ของหวานประจำวัน');
  await add.getByRole('button', { name: 'เพิ่มเมนู' }).click();
  const dessert = page.getByRole('group', { name: 'ของหวานประจำวัน' });
  await expect(dessert.getByText('ยังไม่ทราบราคา')).toBeVisible();

  await add.getByLabel('ชื่อเมนู').fill('น้ำดื่ม');
  const price = add.getByLabel('ราคา (บาท)', { exact: true });
  await price.fill('0.001');
  await add.getByRole('button', { name: 'เพิ่มเมนู' }).click();
  await expect(price).toHaveAccessibleDescription(/ทศนิยมไม่เกิน 2/);
  await expect(add.getByLabel('ชื่อเมนู')).toHaveValue('น้ำดื่ม');
  await price.fill('0');
  await add.getByRole('button', { name: 'เพิ่มเมนู' }).click();
  const water = page.getByRole('group', { name: 'น้ำดื่ม' });
  await expect(water.getByText('฿0.00')).toBeVisible();
  const list = page.getByRole('list', { name: 'รายการเมนู' });
  await info.attach('Unknown and zero prices at 320 px', { body: await list.screenshot(), contentType: 'image/png' });

  await dessert.getByLabel('ลำดับแสดง').fill('2');
  await dessert.getByLabel('ราคา (บาท)', { exact: true }).fill('80.09');
  await dessert.getByRole('button', { name: 'บันทึกเมนู' }).click();
  await expect(dessert.getByText('฿80.09')).toBeVisible();
  await expect(list.getByRole('group').first()).toHaveAccessibleName('น้ำดื่ม');

  await dessert.getByRole('button', { name: 'ปิดใช้งานเมนู' }).click();
  await expect(dessert.getByText(/รายการที่สั่งไว้จะยังอยู่/)).toBeVisible();
  await dessert.getByRole('button', { name: 'กลับไปแก้ไข' }).click();
  await expect(dessert.getByRole('button', { name: 'ปิดใช้งานเมนู' })).toBeFocused();
  await dessert.getByRole('button', { name: 'ปิดใช้งานเมนู' }).click();
  await dessert.getByRole('button', { name: 'ยืนยันปิดใช้งาน' }).click();
  await expect(dessert.getByText('ปิดใช้งานแล้ว', { exact: true })).toBeVisible();

  await page.reload();
  await expect(restaurant.getByLabel('ชื่อร้าน')).toHaveValue('ร้านบ้านสวน');
  await expect(restaurant.getByLabel('ที่อยู่ร้าน')).toHaveValue('ซอยต้นไม้ กรุงเทพฯ');
  await expect(map).toHaveValue('https://example.invalid/map');
  await expect(restaurant.getByLabel('ข้อมูลติดต่อร้าน')).toHaveValue('ติดต่อทาง LINE');
  await expect(dessert.getByText('ปิดใช้งานแล้ว', { exact: true })).toBeVisible();
  await expect(water.getByText('฿0.00')).toBeVisible();
  await expect(page.getByText('รุ่นข้อมูลนัดหมาย 5')).toBeVisible();
  await captureMenu(page, info);
});

test('O02 participant cannot open the manager from canonical details or a LINE return', async ({ page, line, request, baseURL }, info) => {
  const path = '/events/' + browserEvents.active.id;
  if (!baseURL) throw new Error('Expected the Cloudflare preview origin');
  for (const [method, suffix] of [['GET', '/menu'], ['POST', '/menu'], ['PATCH', '/menu/test-item'], ['PATCH', '/restaurant']]) {
    const anonymous = await request.fetch('/api' + path + suffix, {
      method, headers: { Origin: new URL(baseURL).origin },
    });
    expect(anonymous.status()).toBe(401);
    expect(anonymous.headers()['cache-control']).toBe('private, no-store');
    expect((await anonymous.json()).error.code).toBe('UNAUTHENTICATED');
  }

  await line.mode('external');
  await page.goto(path + '/menu');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page).toHaveURL(path + '/menu');
  expect(line.bootstraps).toEqual([expect.objectContaining({ returnTo: path + '/menu' })]);
  await expect(page.getByRole('heading', { name: 'เปิดนัดหมายไม่ได้' })).toBeVisible();
  await page.goto('/e/' + browserEvents.active.token);
  await expect(page.getByRole('heading', { name: browserEvents.active.title })).toBeVisible();
  await expect(page.getByRole('link', { name: manager })).toHaveCount(0);
  await page.goto(path + '/menu');
  await expect(page.getByRole('heading', { name: 'เปิดนัดหมายไม่ได้' })).toBeVisible();
  await info.attach('Participant has no organizer access', { body: await page.screenshot(), contentType: 'image/png' });
});

test('P01 price AC-027 and AC-041 previews and refreshes before applying a published price', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const id = await line.seedUndatedDraft('นัดมื้อเย็นที่เปิดรับ');
  const now = Date.now();
  const itemId = crypto.randomUUID();
  const responseId = crypto.randomUUID();
  const { db } = authDb;
  await db.batch([
    db.prepare("UPDATE events SET status = 'PUBLISHED', published_at = ?, response_deadline = ? WHERE id = ?")
      .bind(now, now + 300_000, id),
    db.prepare(`INSERT INTO menu_items (id, event_id, name, price_satang, display_order, created_at, updated_at)
      VALUES (?, ?, 'ข้าวผัด', 8000, 0, ?, ?)`).bind(itemId, id, now, now),
    db.prepare(`INSERT INTO event_responses (id, event_id, user_id, rsvp_status, guest_count, is_paid, payment_revision,
      payment_updated_at, created_at, updated_at) SELECT ?, id, organizer_id, 'GOING', 1, 1, 4, ?, ?, ? FROM events WHERE id = ?`)
      .bind(responseId, now, now, now, id),
    db.prepare(`INSERT INTO food_orders (id, response_id, menu_item_id, quantity, created_at, updated_at)
      VALUES (?, ?, ?, 2, ?, ?)`).bind(crypto.randomUUID(), responseId, itemId, now, now),
  ]);
  const path = '/events/' + id;
  await page.goto(path);
  await page.getByRole('link', { name: manager }).click();
  const restaurant = page.getByRole('region', { name: 'ข้อมูลร้านอาหาร' });
  const name = restaurant.getByLabel('ชื่อร้าน');
  await name.fill('ชื่อที่ยังไม่บันทึก');
  const modified = await page.evaluate(async (endpoint) => {
    const { data } = await (await fetch('/api/me')).json();
    return (await fetch(endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': data.csrfToken },
      body: JSON.stringify({ expectedRevision: 0, restaurantName: 'ชื่อที่บันทึกแล้ว', restaurantAddress: 'ที่อยู่ล่าสุด' }),
    })).status;
  }, '/api' + path + '/restaurant');
  expect(modified).toBe(200);

  const submit = restaurant.getByRole('button', { name: 'บันทึกข้อมูลร้าน' });
  await submit.click();
  await expect(restaurant.getByRole('alert')).toHaveText(/โหลดข้อมูลล่าสุด/);
  await expect(name).toHaveValue('ชื่อที่ยังไม่บันทึก');
  await expect(submit).toBeDisabled();
  await restaurant.getByRole('button', { name: 'โหลดข้อมูลล่าสุด' }).click();
  await expect(restaurant.getByLabel('ที่อยู่ร้าน')).toHaveValue('ที่อยู่ล่าสุด');
  await expect(name).toHaveValue('ชื่อที่ยังไม่บันทึก');
  await expect(name).toHaveAccessibleDescription(/ชื่อที่บันทึกแล้ว/);
  await submit.click();
  await expect(restaurant.getByRole('status')).toHaveText('บันทึกข้อมูลร้านแล้ว');

  const item = page.getByRole('group', { name: 'ข้าวผัด' });
  const price = item.getByLabel('ราคา (บาท)', { exact: true });
  const savePrice = item.getByRole('button', { name: 'บันทึกเมนู' });
  const confirmation = item.getByRole('group', { name: 'ทบทวนผลของการเปลี่ยนราคา' });
  const confirm = confirmation.getByRole('button', { name: 'ยืนยันและบันทึกราคา' });
  await price.fill('90');
  await savePrice.click();
  await expect(confirmation.getByRole('heading')).toBeFocused();
  await expect(confirmation).toContainText('1 บัญชี');
  await expect(confirmation).toContainText('฿90.00');
  await confirmation.getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(price).toHaveValue('90');
  await expect(item.getByText('฿80.00')).toBeVisible();

  await savePrice.click();
  await expect(confirm).toBeVisible();
  await db.prepare('UPDATE event_responses SET payment_revision = 5 WHERE id = ?').bind(responseId).run();
  await confirm.click();
  await expect(item.getByRole('alert')).toBeFocused();
  await item.getByRole('button', { name: 'โหลดข้อมูลล่าสุด' }).click();
  await expect(price).toHaveValue('90');
  await savePrice.click();
  await expect(confirm).toBeVisible();
  const reference = await page.context().newPage();
  try {
    await reference.goto(new URL('../../design/page/organizer.html#price-impact', import.meta.url).href);
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await reference.setViewportSize({ width, height: 900 });
      for (const target of [page, reference]) expect(await target.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect((await confirm.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await info.attach(`P01 price application at ${width} px`, { body: await confirmation.screenshot(), contentType: 'image/png' });
      await info.attach(`P01 price reference at ${width} px`, {
        body: await reference.locator('#price-impact').screenshot(), contentType: 'image/png',
      });
    }
  } finally {
    await reference.close();
  }
  await confirm.click();
  await expect(item.getByText('฿90.00', { exact: true })).toBeVisible();
  await item.getByRole('button', { name: 'ปิดใช้งานเมนู' }).click();
  await item.getByRole('button', { name: 'ยืนยันปิดใช้งาน' }).click();
  await expect(item.getByText('ปิดใช้งานแล้ว', { exact: true })).toBeVisible();
  await expect(item.getByText('฿90.00')).toBeVisible();
  const payment = await db.prepare('SELECT is_paid, payment_revision FROM event_responses WHERE id = ?').bind(responseId).first();
  expect(payment).toEqual({ is_paid: 0, payment_revision: 6 });
  expect(await db.prepare('SELECT quantity FROM food_orders WHERE response_id = ? AND menu_item_id = ?')
    .bind(responseId, itemId).first('quantity')).toBe(2);
  await info.attach('Ordered item disabled at the confirmed price', { body: await item.screenshot(), contentType: 'image/png' });
  await page.goto(path);
  await expect(page.getByRole('region', { name: 'สถานะการชำระเงินของคุณ' }).getByText(/สถานะการชำระเงินเปลี่ยนเป็นยังไม่จ่าย/))
    .toContainText('สถานะการชำระเงินเปลี่ยนเป็นยังไม่จ่าย');
  await info.attach('P01 returning response owner sees the price reset notice', { body: await page.screenshot(), contentType: 'image/png' });
});

test('O02 deadline recovery keeps a populated Add menu form read-only', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const id = await line.seedUndatedDraft('นัดกำลังปิดรับ');
  const now = Date.now();
  await authDb.db.prepare("UPDATE events SET status = 'PUBLISHED', published_at = ?, response_deadline = ? WHERE id = ?")
    .bind(now, now + 60_000, id).run();
  await page.goto('/events/' + id + '/menu');
  const add = page.getByRole('group', { name: 'เพิ่มเมนู' });
  const name = add.getByLabel('ชื่อเมนู');
  const price = add.getByLabel('ราคา (บาท)', { exact: true });
  await name.fill('รายการที่ยังไม่บันทึก');
  await price.fill('12.50');
  await authDb.db.prepare('UPDATE events SET response_deadline = ? WHERE id = ?').bind(Date.now(), id).run();
  await add.getByRole('button', { name: 'เพิ่มเมนู' }).click();
  await expect(add.getByRole('alert')).toHaveText(/โหลดข้อมูลล่าสุด/);
  await add.getByRole('button', { name: 'โหลดข้อมูลล่าสุด' }).click();
  await expect(page.getByText('นัดหมายนี้ปิดการแก้ไขร้านอาหารและเมนูแล้ว')).toBeVisible();
  await expect(name).toHaveValue('รายการที่ยังไม่บันทึก');
  await expect(price).toHaveValue('12.50');
  await expect(name).toHaveAttribute('readonly', '');
  await expect(price).toHaveAttribute('readonly', '');
  await expect(add.getByRole('button', { name: 'เพิ่มเมนู' })).toHaveCount(0);
  await info.attach('Add form retained after the deadline', { body: await add.screenshot(), contentType: 'image/png' });
});

test('O02 stale menu recovery keeps real edits and incorporates fresh values for normalized no-ops', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const id = await line.seedUndatedDraft('นัดแก้ไขเมนูพร้อมกัน');
  const itemId = crypto.randomUUID();
  const now = Date.now();
  await authDb.db.prepare(`INSERT INTO menu_items (id, event_id, name, price_satang, display_order, created_at, updated_at)
    VALUES (?, ?, 'น้ำดื่ม', 0, 0, ?, ?)`).bind(itemId, id, now, now).run();
  const path = '/events/' + id;
  await page.goto(path + '/menu');
  const item = page.getByRole('group', { name: 'น้ำดื่ม' });
  await item.getByLabel('ชื่อเมนู').fill(' น้ำดื่ม ');
  await item.getByLabel('ราคา (บาท)', { exact: true }).fill('0');
  await item.getByLabel('ลำดับแสดง').fill('00');
  await expect(item.getByRole('button', { name: 'บันทึกเมนู' })).toBeDisabled();
  await item.getByLabel('รายละเอียดเมนู').fill('รายละเอียดที่ยังไม่บันทึก');

  const endpoint = '/api' + path + '/menu/' + itemId;
  const modified = await page.evaluate(async (endpoint) => {
    const { data } = await (await fetch('/api/me')).json();
    return (await fetch(endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': data.csrfToken },
      body: JSON.stringify({ expectedRevision: 0, name: 'น้ำเย็น', price: '19', displayOrder: 4 }),
    })).status;
  }, endpoint);
  expect(modified).toBe(200);
  await item.getByRole('button', { name: 'บันทึกเมนู' }).click();
  await expect(item.getByRole('alert')).toHaveText(/โหลดข้อมูลล่าสุด/);
  await item.getByRole('button', { name: 'โหลดข้อมูลล่าสุด' }).click();

  const fresh = page.getByRole('group', { name: 'น้ำเย็น' });
  await expect(fresh.getByLabel('ชื่อเมนู')).toHaveValue('น้ำเย็น');
  await expect(fresh.getByLabel('ราคา (บาท)', { exact: true })).toHaveValue('19.00');
  await expect(fresh.getByLabel('ลำดับแสดง')).toHaveValue('4');
  await expect(fresh.getByLabel('รายละเอียดเมนู')).toHaveValue('รายละเอียดที่ยังไม่บันทึก');
  const persisted = page.waitForResponse((response) => new URL(response.url()).pathname === endpoint);
  await fresh.getByRole('button', { name: 'บันทึกเมนู' }).click();
  expect((await persisted).request().postDataJSON()).toEqual({ expectedRevision: 1, description: 'รายละเอียดที่ยังไม่บันทึก' });
  await expect(fresh.getByRole('status')).toHaveText('บันทึกเมนูแล้ว');
  await info.attach('Refreshed menu keeps the intended edit', { body: await fresh.screenshot(), contentType: 'image/png' });
});

test('O02 CSRF recovery keeps the editor mounted until a manual save', async ({ page, line }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const id = await line.seedUndatedDraft('นัดที่มีการเข้าสู่ระบบใหม่');
  const path = '/events/' + id + '/menu';
  await page.goto(path);
  const add = page.getByRole('group', { name: 'เพิ่มเมนู' });
  const restaurant = page.getByRole('region', { name: 'ข้อมูลร้านอาหาร' });
  await restaurant.getByLabel('ชื่อร้าน').fill('ร้านที่ยังไม่บันทึก');
  await add.getByLabel('ชื่อเมนู').fill('เมนูที่ยังไม่บันทึก');
  const rotated = await page.evaluate(async () => (await fetch('/api/auth/line', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: 'synthetic-line-id-token', returnTo: '/' }),
  })).status);
  expect(rotated).toBe(200);
  let writes = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api' + path) writes++;
  });

  const submit = add.getByRole('button', { name: 'เพิ่มเมนู' });
  await submit.click();
  await expect(add.getByRole('alert')).toHaveText(/เซสชันการเข้าสู่ระบบเปลี่ยนไป/);
  await add.getByRole('button', { name: 'รีเฟรชการเข้าสู่ระบบ' }).click();
  await expect(add.getByRole('status')).toHaveText(/กรุณากดบันทึกอีกครั้ง/);
  await expect(add.getByLabel('ชื่อเมนู')).toHaveValue('เมนูที่ยังไม่บันทึก');
  await expect(restaurant.getByLabel('ชื่อร้าน')).toHaveValue('ร้านที่ยังไม่บันทึก');
  expect(writes).toBe(1);
  await submit.click();
  await expect(add.getByRole('status')).toHaveText('เพิ่มเมนูแล้ว');
  expect(writes).toBe(2);
  await expect(restaurant.getByLabel('ชื่อร้าน')).toHaveValue('ร้านที่ยังไม่บันทึก');
  await info.attach('Manual retry after renewed CSRF', { body: await page.screenshot(), contentType: 'image/png' });
});

test('O02 retries a committed-but-lost menu create after reloading with the same idempotency key', async ({ page, line }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const id = await line.seedUndatedDraft('นัดที่การตอบกลับหาย');
  const path = '/events/' + id + '/menu';
  const endpoint = '/api' + path;
  await page.goto(path);
  await page.evaluate((endpoint) => {
    const send = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await send(input, init);
      if (input === endpoint && init?.method === 'POST' && response.status === 201) {
        throw new TypeError('Synthetic network failure after the write committed');
      }
      return response;
    };
  }, endpoint);
  const add = page.getByRole('group', { name: 'เพิ่มเมนู' });
  await add.getByLabel('ชื่อเมนู').fill(' น้ำอัดลม ');
  await add.getByLabel('ราคา (บาท)', { exact: true }).fill('0');
  const created = page.waitForResponse((response) => new URL(response.url()).pathname === endpoint && response.request().method() === 'POST');
  await add.getByRole('button', { name: 'เพิ่มเมนู' }).click();
  const original = await created;
  expect(original.status()).toBe(201);
  const key = original.request().headers()['idempotency-key'];
  expect(key).toMatch(/^[a-f0-9-]{36}$/);
  await expect(add.getByRole('alert')).toHaveText(/บันทึกไม่สำเร็จ/);

  await page.reload();
  await expect(page.getByRole('group', { name: 'น้ำอัดลม' })).toBeVisible();
  await add.getByLabel('ชื่อเมนู').fill('น้ำอัดลม');
  await add.getByLabel('ราคา (บาท)', { exact: true }).fill('0.00');
  const replay = page.waitForResponse((response) => new URL(response.url()).pathname === endpoint && response.request().method() === 'POST');
  await add.getByRole('button', { name: 'เพิ่มเมนู' }).click();
  const retried = await replay;
  expect(retried.status()).toBe(200);
  expect(retried.request().headers()['idempotency-key']).toBe(key);
  await expect(add.getByRole('status')).toHaveText('เพิ่มเมนูแล้ว');
  await expect(page.getByRole('group', { name: 'น้ำอัดลม' })).toHaveCount(1);
  await expect(page.getByText('รุ่นข้อมูลนัดหมาย 1')).toBeVisible();
  await info.attach('One menu item after retrying a lost response', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
});
