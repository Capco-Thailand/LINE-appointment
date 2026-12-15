import { expect, type Page, type TestInfo } from '@playwright/test';
import { test } from '../support/browser-auth';
import { browserEvents, homeEvents } from '../support/browser-events';

const signIn = 'เข้าสู่ระบบด้วย LINE';
const home = 'นัดหมายของฉัน';
const create = 'สร้างนัดหมาย';
const navLabel = 'มุมมองนัดหมาย';

async function attach(page: Page, info: TestInfo, label: string) {
  await info.attach(label, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
}

async function captureHome(page: Page, info: TestInfo, view: string) {
  const mockup = await page.context().newPage();
  try {
    for (const width of [1280, 320]) {
      const viewport = { width, height: 700 };
      await page.setViewportSize(viewport);
      await mockup.setViewportSize(viewport);
      await mockup.goto(new URL('../../design/page/home.html#' + view, import.meta.url).href);
      await mockup.locator('#' + view).waitFor({ state: 'visible' });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const main = page.getByRole('main');
      for (const action of await main.getByRole('link').or(main.getByRole('button')).all()) {
        expect((await action.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      }
      await attach(page, info, `My Events ${view} at ${width} px`);
      await attach(mockup, info, `Reviewed Home ${view} at ${width} px`);
    }
  } finally {
    await mockup.close();
  }
}

test('A04 My Events shows Thai views and the create action', async ({ page, line }, info) => {
  await line.mode('in-client');
  await page.goto('/');
  await page.getByRole('button', { name: signIn, exact: true }).click();
  await expect(page.getByRole('heading', { name: home, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'ยังไม่มีนัดหมาย' })).toBeVisible();
  await expect(page.getByText('สร้างนัดหมายแรกเพื่อเริ่มชวนคนในทีม')).toBeVisible();
  await captureHome(page, info, 'empty');

  const main = page.getByRole('main');
  await line.seedMyEvents();
  await page.reload();
  await expect(main.getByRole('heading', { name: homeEvents.draft.title })).toBeVisible();
  await expect(main.getByText('ฉบับร่าง')).toBeVisible();
  await expect(main.getByRole('heading', { name: browserEvents.draft.title })).toHaveCount(0);
  await captureHome(page, info, 'created');

  let finishPage!: () => void;
  const pageWait = new Promise<void>((resolve) => { finishPage = resolve; });
  await page.route((url) => url.pathname === '/api/events' && url.searchParams.get('view') === 'joined',
    async (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.has('cursor')) await pageWait;
      url.searchParams.set('limit', '1');
      await route.fallback({ url: url.href });
    });

  const views = main.getByRole('navigation', { name: navLabel });
  const created = views.getByRole('link', { name: 'ที่ฉันสร้าง' });
  const joined = views.getByRole('link', { name: 'ที่ฉันตอบรับ' });
  await expect(created).toHaveAttribute('aria-current', 'page');
  await created.focus();
  await page.keyboard.press('Tab');
  await expect(joined).toBeFocused();
  await expect(joined).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(joined).toHaveAttribute('aria-current', 'page');

  const joinedCard = main.getByRole('article').filter({ has: page.getByRole('heading', { name: homeEvents.joined.title }) });
  await expect(joinedCard.getByText('ศุกร์ 11 ธ.ค. 2569 เวลา 18:30 น. · ร้านตัวอย่าง')).toBeVisible();
  await expect(joinedCard.getByText(/ผู้เข้าร่วม 5 คน · คำตอบของฉัน: เข้าร่วม · ยังไม่จ่าย/)).toBeVisible();
  await expect(main.getByRole('heading', { name: homeEvents.invited.title })).toHaveCount(0);
  await captureHome(page, info, 'joined');

  const loadMore = main.getByRole('button', { name: 'โหลดเพิ่มเติม' });
  const cancelledCard = main.getByRole('article').filter({ has: page.getByRole('heading', { name: homeEvents.cancelled.title }) });
  const completedCard = main.getByRole('article').filter({ has: page.getByRole('heading', { name: homeEvents.completed.title }) });
  try {
    await joinedCard.getByRole('link').focus();
    await page.keyboard.press('Tab');
    await expect(loadMore).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(main.getByRole('status')).toHaveText('โปรดรอสักครู่');
    await expect(loadMore).toBeFocused();
    await expect(loadMore).toHaveAttribute('aria-disabled', 'true');
  } finally {
    finishPage();
  }
  await expect(cancelledCard.getByRole('link')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(loadMore).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(completedCard.getByRole('link')).toBeFocused();
  await expect(loadMore).toHaveCount(0);
  await attach(page, info, 'Keyboard focus on the new card after Load More');

  const open = joinedCard.getByRole('link', { name: 'เปิดนัดหมาย' });
  const canonical = '/events/' + homeEvents.joined.id;
  await expect(open).toHaveAttribute('href', canonical);
  const [eventResponse] = await Promise.all([
    page.waitForResponse((response) => new URL(response.url()).pathname === '/api' + canonical),
    open.click(),
  ]);
  expect((await eventResponse.json()).data.viewerRole).toBe('participant');
  await expect(page).toHaveURL(canonical);
  await expect(main.getByRole('heading', { name: homeEvents.joined.title })).toBeVisible();
  await page.reload();
  const backHome = main.getByRole('link', { name: 'กลับไปหน้านัดหมายของฉัน' });
  await expect(backHome).toHaveAttribute('href', '/?view=joined');
  await backHome.click();
  await expect(page).toHaveURL('/?view=joined');
  await expect(joined).toHaveAttribute('aria-current', 'page');
  await expect(joinedCard).toBeVisible();

  const createLink = main.getByRole('link', { name: create, exact: true });
  await expect(createLink).toHaveAttribute('href', '/events/new');
  await createLink.click();
  await expect(page).toHaveURL('/events/new');
  await expect(main.getByRole('heading', { name: create, exact: true })).toBeVisible();
  await expect(main.getByLabel('ชื่อนัด', { exact: true })).toBeVisible();
  await attach(page, info, 'Authenticated create entry reached by the participant');
  await backHome.click();

  await views.getByRole('link', { name: 'ที่ผ่านมา' }).click();
  await expect(page).toHaveURL('/?view=past');
  await page.reload();
  await expect(main.getByRole('heading', { name: homeEvents.completed.title })).toBeVisible();
  await expect(main.getByRole('heading', { name: homeEvents.cancelled.title })).toBeVisible();
  await expect(main.getByRole('heading', { name: homeEvents.privatePast.title })).toHaveCount(0);
  await expect(main.getByRole('heading', { name: homeEvents.joined.title })).toHaveCount(0);
  await captureHome(page, info, 'past');

  await main.getByRole('link', { name: 'ดูประวัตินัดที่ยกเลิก' }).click();
  await expect(page).toHaveURL('/events/' + homeEvents.cancelled.id + '/dashboard');
  await expect(main.getByText('นัดหมายถูกยกเลิก · ดูประวัติเท่านั้น')).toBeVisible();
  const backToPast = main.getByRole('link', { name: 'กลับไปที่นัดหมายที่ผ่านมา', exact: true });
  await expect(backToPast).toHaveAttribute('href', '/?view=past');
  await attach(page, info, 'Read-only cancellation dashboard from Past');
  await backToPast.click();
  await expect(page).toHaveURL('/?view=past');
});

test('A04 My Events announces loading and retries a failed list request', async ({ page, line }, info) => {
  let failList!: () => void;
  const wait = new Promise<void>((resolve) => { failList = resolve; });
  let finishRetry!: () => void;
  const retryWait = new Promise<void>((resolve) => { finishRetry = resolve; });
  let fail = true;
  await page.route('**/api/events?view=joined', async (route) => {
    if (!fail) {
      await retryWait;
      return route.fallback();
    }
    await wait;
    await route.fulfill({ status: 500 });
  });
  try {
    await line.mode('external');
    await page.goto('/?view=joined');
    await page.getByRole('button', { name: signIn, exact: true }).click();
    await expect(page).toHaveURL('/?view=joined');
    await expect(page.getByRole('heading', { name: 'กำลังโหลดนัดหมาย' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('โปรดรอสักครู่');
    await captureHome(page, info, 'loading');
    failList();
    await expect(page.getByRole('heading', { name: 'โหลดนัดหมายไม่สำเร็จ' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveText('ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง');
    await captureHome(page, info, 'load-error');
    fail = false;
    const retry = page.getByRole('button', { name: 'ลองอีกครั้ง' });
    await page.getByRole('link', { name: 'ที่ผ่านมา' }).focus();
    await page.keyboard.press('Tab');
    await expect(retry).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status')).toHaveText('โปรดรอสักครู่');
    await expect(retry).toBeFocused();
    await expect(retry).toHaveAttribute('aria-disabled', 'true');
    const response = page.waitForResponse((result) => result.url().includes('/api/events?view=joined'));
    finishRetry();
    expect((await response).status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'กำลังโหลดนัดหมาย' })).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    const recovered = page.getByRole('link', { name: 'เปิดนัดหมาย', exact: true })
      .or(page.getByRole('heading', { name: 'ยังไม่มีนัดหมาย' }));
    await expect(recovered).toBeFocused();
    await attach(page, info, 'Joined view after a successful retry');
  } finally {
    failList();
    finishRetry();
  }
});
