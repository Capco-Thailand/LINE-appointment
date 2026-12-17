import { expect } from '@playwright/test';
import { browserAuthDatabase, test } from '../support/browser-auth';
import { browserEvents } from '../support/browser-events';

test.use({ authDb: browserAuthDatabase });

test('P05 analytics counts visibly loaded routes and only confirmed LINE and clipboard outcomes', async ({ page, line }, info) => {
  const calls: unknown[] = [];
  await line.mode('in-client');
  await page.exposeFunction('captureP05', (payload: unknown) => { calls.push(payload); });
  await page.addInitScript(() => {
    Reflect.set(window, '__gatheringTestAnalytics', (event: unknown) => {
      void Reflect.get(window, 'captureP05')(event);
      throw new Error('Capture unavailable');
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => sessionStorage.getItem('p05-hidden-view') ? 'hidden' : 'visible',
    });
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText() {
          if (sessionStorage.getItem('p05-deny-copy')) throw new Error('Clipboard denied');
        },
      },
    });
  });

  const event = browserEvents.active;
  let failEvent = true;
  let failDashboard = true;
  let renewDashboardSession = false;
  line.afterEventResponse = async (request, response) => {
    const path = new URL(request.url()).pathname;
    if (path === '/api/events/' + event.id && failEvent) {
      failEvent = false;
      return new Response(null, { status: 503 });
    }
    if (path === '/api/events/' + event.id + '/dashboard' && failDashboard) {
      failDashboard = false;
      return new Response(null, { status: 503 });
    }
    if (path === '/api/events/' + event.id + '/dashboard' && renewDashboardSession) {
      renewDashboardSession = false;
      return new Response(null, { status: 401 });
    }
    return response;
  };

  await page.goto('/e/' + event.token);
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE' }).click();
  await expect(page.getByRole('heading', { name: 'เปิดนัดหมายไม่สำเร็จ' })).toBeVisible();
  expect(calls).toEqual([]);
  await page.evaluate(() => sessionStorage.setItem('p05-hidden-view', '1'));
  await page.getByRole('button', { name: 'ลองอีกครั้ง' }).click();
  await expect(page.getByRole('heading', { name: event.title })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'คำตอบล่าสุดของคุณ' })).toBeVisible();
  expect(calls).toEqual([]);
  await page.evaluate(() => {
    sessionStorage.removeItem('p05-hidden-view');
    document.dispatchEvent(new Event('visibilitychange'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => calls).toEqual([{ name: 'event_opened' }]);
  await page.getByRole('link', { name: 'ใครไปบ้าง' }).click();
  await expect(page.getByRole('alert')).toContainText('อัปเดตข้อมูลสรุปไม่สำเร็จ');
  expect(calls).toEqual([{ name: 'event_opened' }]);
  const refresh = page.getByRole('button', { name: 'ดูข้อมูลล่าสุด' });
  await refresh.click();
  const summary = page.getByRole('button', { name: 'คัดลอกสรุปนัดหมาย' });
  await expect(summary).toBeVisible();
  await expect.poll(() => calls).toEqual([{ name: 'event_opened' }, { name: 'dashboard_viewed' }]);
  renewDashboardSession = true;
  const dashboardUrl = page.url();
  const authorizedRecovery = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/me' && response.ok());
  await refresh.click();
  await authorizedRecovery;
  await expect(summary).toBeVisible();
  await expect(page).toHaveURL(dashboardUrl);

  await page.evaluate(() => sessionStorage.setItem('p05-deny-copy', '1'));
  await summary.click();
  await expect(page.getByLabel('ข้อความสรุปสำหรับคัดลอก')).toBeFocused();
  expect(calls).toHaveLength(2);
  await page.evaluate(() => sessionStorage.removeItem('p05-deny-copy'));
  await summary.click();
  await expect(page.getByText('คัดลอกสรุปแล้ว', { exact: true })).toBeVisible();
  await expect.poll(() => calls).toHaveLength(3);

  await page.goto('/events/' + event.id + '/share');
  const share = page.getByRole('button', { name: 'แชร์ไป LINE' });
  await page.evaluate(() => sessionStorage.setItem('test-picker-mode', 'cancelled'));
  await share.click();
  await expect(page.getByText(/ยกเลิกการแชร์แล้ว/)).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('test-line-version', 'unknown'));
  await share.click();
  await expect(page.getByText(/ยังยืนยันการส่งไม่ได้/)).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('test-picker-mode', 'failed'));
  await share.click();
  await expect(page.getByText(/แชร์ไป LINE ไม่สำเร็จ/)).toBeVisible();
  expect(calls).toHaveLength(3);
  await page.evaluate(() => sessionStorage.removeItem('test-picker-mode'));
  await share.click();
  await expect(page.getByText('แชร์ไป LINE แล้ว', { exact: true })).toBeVisible();
  const copyLink = page.getByRole('button', { name: 'คัดลอกลิงก์', exact: true });
  await page.evaluate(() => sessionStorage.setItem('p05-deny-copy', '1'));
  await copyLink.click();
  await expect(page.getByLabel('ลิงก์เชิญ', { exact: true })).toBeFocused();
  await expect.poll(() => calls).toHaveLength(4);
  await page.evaluate(() => sessionStorage.removeItem('p05-deny-copy'));
  await copyLink.click();
  await expect(page.getByText('คัดลอกลิงก์แล้ว', { exact: true })).toBeVisible();
  await expect.poll(() => calls).toEqual([
    { name: 'event_opened' }, { name: 'dashboard_viewed' }, { name: 'summary_copied' },
    { name: 'event_link_shared' },
  ]);
  await info.attach('Confirmed invitation copy', {
    body: await page.getByRole('main').screenshot(), contentType: 'image/png',
  });
});
