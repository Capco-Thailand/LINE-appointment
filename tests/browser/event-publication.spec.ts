import { expect, type Page, type TestInfo } from '@playwright/test';
import { browserAuthDatabase, test } from '../support/browser-auth';

test.use({ authDb: browserAuthDatabase });

const previewTitle = 'ตรวจสอบก่อนเผยแพร่';
const shareTitle = 'ลิงก์เชิญเข้าร่วมนัดหมาย';
const menuTitle = 'จัดการร้านอาหารและเมนู';
const signIn = 'เข้าสู่ระบบด้วย LINE';

async function capturePublication(page: Page, info: TestInfo, screen: 'preview' | 'share') {
  const mockup = await page.context().newPage();
  try {
    await mockup.goto(new URL('../../design/page/organizer.html#preview', import.meta.url).href);
    await mockup.getByLabel('วันที่นัด').fill('2027-01-09');
    await mockup.getByLabel('เวลาในกรุงเทพฯ', { exact: true }).fill('18:30');
    await mockup.getByRole('button', { name: previewTitle }).click();
    if (screen === 'share') await mockup.getByRole('button', { name: 'จำลองเผยแพร่' }).click();
    for (const width of [1280, 320]) {
      const viewport = { width, height: 800 };
      await page.setViewportSize(viewport);
      await mockup.setViewportSize(viewport);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const panel = page.getByRole('region', { name: screen === 'preview' ? previewTitle : shareTitle });
      for (const control of await panel.locator('input, button, a').all()) {
        expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      }
      await info.attach(`O03 app ${screen} at ${width} px`, { body: await panel.screenshot(), contentType: 'image/png' });
      await info.attach(`Organizer reference ${screen} at ${width} px`, {
        body: await mockup.locator('#' + screen).screenshot(), contentType: 'image/png',
      });
    }
  } finally {
    await mockup.close();
  }
}

test('O03 AC-004 and AC-005 owner fixes Thai validation, reviews a changed menu and publishes by keyboard', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const title = 'นัดกินข้าววันเสาร์';
  const id = await line.seedUndatedDraft(title);
  const path = '/events/' + id;
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(path);
  await page.getByRole('link', { name: previewTitle }).click();
  await expect(page).toHaveURL(path + '/preview');
  const previewHeading = page.getByRole('heading', { name: previewTitle });
  await expect(previewHeading).toBeFocused();
  await expect(page.getByText('กรุณาระบุวันที่และเวลานัดให้ถูกต้อง')).toBeVisible();
  await expect(page.getByText('กรุณากรอกชื่อร้านอาหาร')).toBeVisible();
  await expect(page.getByText('กรุณาเปิดใช้งานเมนูอย่างน้อย 1 รายการ')).toBeVisible();
  const publish = page.getByRole('button', { name: 'เผยแพร่', exact: true });
  await expect(publish).toBeDisabled();
  expect(await authDb.db.prepare('SELECT status, share_token FROM events WHERE id = ?').bind(id).first())
    .toEqual({ status: 'DRAFT', share_token: null });
  await info.attach('Thai publication requirements at 320 px', { body: await page.screenshot(), contentType: 'image/png' });

  await page.getByRole('link', { name: 'แก้ไขแบบร่าง' }).click();
  await page.getByLabel('วันที่นัด').fill('2027-01-09');
  await page.getByLabel('เวลาในกรุงเทพฯ', { exact: true }).fill('18:30');
  await page.getByLabel('สถานที่', { exact: true }).fill('ร้านบ้านสวน');
  await page.getByRole('button', { name: 'บันทึกแบบร่าง' }).click();
  await page.getByRole('link', { name: previewTitle }).click();
  await page.getByRole('link', { name: menuTitle }).click();
  const restaurant = page.getByRole('region', { name: 'ข้อมูลร้านอาหาร' });
  await restaurant.getByLabel('ชื่อร้าน').fill('ร้านบ้านสวน');
  await restaurant.getByRole('button', { name: 'บันทึกข้อมูลร้าน' }).click();
  await expect(restaurant.getByRole('status')).toHaveText('บันทึกข้อมูลร้านแล้ว');
  const add = page.getByRole('group', { name: 'เพิ่มเมนู' });
  await add.getByLabel('ชื่อเมนู').fill('ข้าวผัดเห็ด');
  await add.getByLabel('ราคา (บาท)', { exact: true }).fill('80');
  await add.getByRole('button', { name: 'เพิ่มเมนู' }).click();
  await expect(add.getByRole('status')).toHaveText('เพิ่มเมนูแล้ว');
  await page.getByRole('link', { name: 'กลับไปหน้านัดหมาย', exact: true }).click();
  await page.getByRole('link', { name: previewTitle }).click();
  await expect(page.getByText(/ข้าวผัดเห็ด/)).toBeVisible();
  await expect(page.getByText(/18:30/)).toBeVisible();

  const { id: menuId, revision } = (await authDb.db.prepare(
    'SELECT menu_items.id, events.revision FROM menu_items JOIN events ON events.id = menu_items.event_id WHERE events.id = ?',
  ).bind(id).first<{ id: string; revision: number }>())!;
  const menuEdit = await page.evaluate(async ({ path, menuId, revision }) => {
    const { data } = await (await fetch('/api/me')).json();
    return (await fetch('/api' + path + '/menu/' + menuId, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': data.csrfToken },
      body: JSON.stringify({ expectedRevision: revision, name: 'ข้าวผัดเห็ดพร้อมไข่' }),
    })).status;
  }, { path, menuId, revision });
  expect(menuEdit).toBe(200);

  let writes = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api' + path + '/publish') writes++;
  });
  await publish.click();
  await expect(page.getByText(/กรุณาตรวจสอบข้อมูลล่าสุดก่อนเผยแพร่อีกครั้ง/)).toBeVisible();
  await expect(page.getByText(/ข้าวผัดเห็ดพร้อมไข่/)).toBeVisible();
  expect(writes).toBe(1);
  expect(await authDb.db.prepare('SELECT status, share_token FROM events WHERE id = ?').bind(id).first())
    .toEqual({ status: 'DRAFT', share_token: null });
  await capturePublication(page, info, 'preview');
  await publish.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(path + '/share');
  await expect(page.getByRole('heading', { name: shareTitle })).toBeFocused();
  await expect(page.getByText('เผยแพร่แล้ว', { exact: true })).toBeVisible();
  expect(writes).toBe(2);
  const invitation = page.getByRole('textbox', { name: 'ลิงก์เชิญ', exact: true });
  const url = await invitation.inputValue();
  expect(url).toMatch(/^https:\/\/liff\.line\.me\/synthetic-liff-id\/e\/[A-Za-z0-9_-]{22,}$/);
  await capturePublication(page, info, 'share');
  await page.reload();
  await expect(invitation).toHaveValue(url);
  expect(writes).toBe(2);
});

test('O03 AC-006 explicit LINE actions and copy fallback leave the invitation available for a recipient', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value: string) => sessionStorage.setItem('test-clipboard', value) },
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const title = 'นัดแชร์เข้ากลุ่ม';
  const id = await line.seedUndatedDraft(title);
  const path = '/events/' + id;
  const venue = 'https://example.invalid/map';
  await authDb.db.prepare('UPDATE events SET event_datetime = ?, enable_food_ordering = 0, location_url = ? WHERE id = ?')
    .bind(Date.parse('2027-01-09T11:30:00.000Z'), venue, id).run();
  await page.goto(path + '/preview');
  await expect(page.getByText(venue, { exact: true })).toBeVisible();
  // Discard a successful HTTP response after its D1 write to exercise link recovery.
  await page.evaluate((endpoint) => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      if (input === endpoint && init?.method === 'POST' && response.ok) throw new TypeError('Synthetic lost response');
      return response;
    };
  }, '/api' + path + '/publish');
  await page.getByRole('button', { name: 'เผยแพร่', exact: true }).click();
  await expect(page).toHaveURL(path + '/share');
  const invite = page.getByRole('textbox', { name: 'ลิงก์เชิญ', exact: true });
  expect(await page.evaluate(() => sessionStorage.getItem('test-picker-messages'))).toBeNull();
  const url = await invite.inputValue();
  const send = page.getByRole('button', { name: 'แชร์ไป LINE', exact: true });
  const copy = page.getByRole('button', { name: 'คัดลอกลิงก์', exact: true });

  await send.click();
  await expect(page.getByRole('status')).toHaveText('แชร์ไป LINE แล้ว');
  const messages = await page.evaluate(() => JSON.parse(sessionStorage.getItem('test-picker-messages') || '[]'));
  expect(messages).toEqual([[{ type: 'text', text: expect.stringMatching(/นัดแชร์เข้ากลุ่ม[\s\S]*18:30/) }]]);
  expect(messages[0][0].text).toContain(venue + '\n' + url);
  await expect(page.getByText(venue, { exact: true })).toBeVisible();

  for (const [mode, feedback] of [
    ['cancelled', /ยกเลิกการแชร์/], ['failed', /แชร์ไป LINE ไม่สำเร็จ/], ['unavailable', /ตัวเลือกการแชร์ของ LINE ใช้ไม่ได้/],
  ] as const) {
    await page.evaluate((value) => sessionStorage.setItem('test-picker-mode', value), mode);
    await send.click();
    await expect(page.getByRole('status')).toHaveText(feedback);
    await expect(copy).toBeEnabled();
  }
  for (const version of ['10.10.9', 'unknown']) {
    await page.evaluate((value) => {
      sessionStorage.setItem('test-picker-mode', 'cancelled');
      sessionStorage.setItem('test-line-version', value);
    }, version);
    await send.click();
    await expect(page.getByRole('status')).toHaveText(/ยังยืนยันการส่งไม่ได้/);
    await expect(copy).toBeEnabled();
  }
  await copy.click();
  await expect(page.getByRole('status')).toHaveText('คัดลอกลิงก์แล้ว');
  expect(await page.evaluate(() => sessionStorage.getItem('test-clipboard'))).toBe(url);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }));
  await copy.click();
  await expect(invite).toBeFocused();
  await expect(invite).toHaveAttribute('readonly', '');
  expect(await invite.evaluate((input: HTMLInputElement) => input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0))).toBe(url);
  await expect(page.getByRole('status')).toHaveText(/เลือกลิงก์แล้ว/);
  await info.attach('Manual copy fallback', { body: await page.screenshot(), contentType: 'image/png' });

  await page.evaluate(() => {
    sessionStorage.removeItem('test-picker-mode');
    sessionStorage.removeItem('test-line-version');
  });
  const longTitle = 'นัด' + '🍎'.repeat(3000);
  await authDb.db.prepare('UPDATE events SET title = ? WHERE id = ?').bind(longTitle, id).run();
  await page.reload();
  await expect(invite).toHaveValue(url);
  await send.click();
  await expect(page.getByRole('status')).toHaveText('แชร์ไป LINE แล้ว');
  const longMessage = await page.evaluate(() => JSON.parse(sessionStorage.getItem('test-picker-messages') || '[]').at(-1)[0].text);
  expect(longMessage.length).toBeLessThanOrEqual(5000);
  expect(longMessage).toContain('18:30');
  expect(longMessage.endsWith(venue + '\n' + url)).toBe(true);
  await authDb.db.prepare('UPDATE events SET title = ? WHERE id = ?').bind(title, id).run();

  const invitationPath = new URL(url).pathname.replace('/synthetic-liff-id', '');
  await page.context().clearCookies();
  await page.evaluate(() => sessionStorage.setItem('test-line-recipient', 'true'));
  await page.goto('/?liff.state=' + encodeURIComponent(invitationPath));
  await expect(page).toHaveURL(invitationPath);
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page).toHaveURL(path);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByRole('link', { name: previewTitle })).toHaveCount(0);
  const shareLink = page.getByRole('link', { name: 'แชร์ลิงก์เชิญ' });
  await expect(shareLink).toBeVisible();
  const canonical = await page.evaluate(async (eventPath) => (await fetch('/api' + eventPath)).text(), path);
  expect(canonical).not.toContain(invitationPath.slice(3));
  await info.attach('Recipient reached the canonical event via A03', { body: await page.screenshot(), contentType: 'image/png' });
  await shareLink.click();
  await expect(invite).toHaveValue(url);
  await page.goto(path + '/preview');
  await expect(page.getByRole('heading', { name: 'เปิดนัดหมายไม่ได้' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'เผยแพร่', exact: true })).toHaveCount(0);
});


test('O03 AC-005 times out a stalled publication body and keeps read-only recovery available', async ({ page, line, authDb }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'นัดหมายของฉัน' })).toBeVisible();
  const id = await line.seedUndatedDraft('นัดที่การตอบกลับค้าง');
  const path = '/events/' + id;
  await authDb.db.prepare('UPDATE events SET event_datetime = ?, enable_food_ordering = 0 WHERE id = ?')
    .bind(Date.parse('2027-01-09T11:30:00.000Z'), id).run();
  await page.goto(path + '/preview');
  const publish = page.getByRole('button', { name: 'เผยแพร่', exact: true });
  await expect(publish).toBeEnabled();
  await page.clock.install();

  let writes = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api' + path + '/publish') writes++;
  });
  await page.evaluate((endpoint) => {
    const original = window.fetch.bind(window);
    let stalledRead = false;
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      const publish = input === endpoint + '/publish' && init?.method === 'POST';
      const share = input === endpoint + '/share' && !stalledRead;
      if (!response.ok || (!publish && !share)) return response;
      if (share) stalledRead = true;
      sessionStorage.setItem('test-publication-stall', publish ? 'publish' : 'share');
      return new Response(new ReadableStream({
        start(controller) {
          init?.signal?.addEventListener('abort', () => controller.error(init.signal?.reason), { once: true });
        },
      }), { status: response.status });
    };
  }, '/api' + path);
  await publish.click();
  const stalledRequest = () => page.evaluate(() => sessionStorage.getItem('test-publication-stall'));
  await expect.poll(stalledRequest).toBe('publish');
  const saved = await authDb.db.prepare('SELECT status, share_token, revision FROM events WHERE id = ?')
    .bind(id).first<{ status: string; share_token: string; revision: number }>();
  expect(saved).toMatchObject({ status: 'PUBLISHED', revision: 1 });
  await page.clock.fastForward(10_000);
  await expect.poll(stalledRequest).toBe('share');
  await page.clock.fastForward(10_000);
  const retry = page.getByRole('button', { name: 'ตรวจสอบผลการเผยแพร่' });
  await expect(retry).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveText(/ตรวจสอบผลการเผยแพร่ไม่ได้/);
  await retry.click();
  await expect(page).toHaveURL(path + '/share');
  await expect(page.getByRole('textbox', { name: 'ลิงก์เชิญ', exact: true }))
    .toHaveValue('https://liff.line.me/synthetic-liff-id/e/' + saved?.share_token);
  expect(writes).toBe(1);
  await info.attach('Stable invitation after stalled publication and read retry', { body: await page.screenshot(), contentType: 'image/png' });
});
