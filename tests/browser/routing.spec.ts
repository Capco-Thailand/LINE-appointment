import { expect } from '@playwright/test';
import { test } from '../support/browser-auth';
import { browserEvents } from '../support/browser-events';

test('F03 AC-044 direct event link and reload render the event route', async ({ page, line }, testInfo) => {
  await line.mode('in-client');
  const initial = await page.goto('/e/' + browserEvents.routing.token);
  expect(initial?.status()).toBe(200);
  await page.getByRole('button', { name: 'เข้าสู่ระบบด้วย LINE', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'กิจกรรม', exact: true })).toBeVisible();

  const canonical = '/events/' + browserEvents.routing.id;
  await expect(page).toHaveURL((url) => url.pathname === canonical);
  const reloaded = await page.reload();
  expect(reloaded?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'กิจกรรม', exact: true })).toBeVisible();
  await testInfo.attach('Reloaded event route', { body: await page.screenshot(), contentType: 'image/png' });
});

test('F03 AC-044 browser navigation to an unknown API URL returns the JSON 404 contract', async ({ page, request }) => {
  const fetchResponse = await request.get('/api/unknown');
  expect(fetchResponse.status()).toBe(404);
  expect(fetchResponse.headers()['content-type']).toContain('application/json');

  const navigation = await page.goto('/api/unknown');
  expect(navigation?.status()).toBe(404);
  expect(navigation?.headers()['content-type']).toContain('application/json');
  if (!navigation) throw new Error('API navigation returned no response');
  const { error } = await navigation.json();
  expect(error).toEqual({
    code: 'NOT_FOUND',
    message: 'ไม่พบรายการที่ขอ',
    requestId: expect.any(String),
    fields: {},
  });
  expect(error.requestId).toMatch(/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i);
  expect(navigation.headers()['x-request-id']).toBe(error.requestId);
  expect((await fetchResponse.json()).error.requestId).not.toBe(error.requestId);
  expect((await request.get('/api')).status()).toBe(404);
});

test('F03 API responses use private no-store caching by default', async ({ request }) => {
  for (const path of ['/api/health', '/api/unknown']) {
    const response = await request.get(path);
    expect(response.headers()['cache-control']).toBe('private, no-store');
  }
});


test('O01 Cloudflare preview returns JSON 401 for anonymous draft mutations', async ({ request, baseURL }) => {
  if (!baseURL) throw new Error('Expected the Cloudflare preview origin');
  for (const [method, path] of [['POST', '/api/events'], ['PATCH', '/api/events/' + browserEvents.draft.id]] as const) {
    const response = await request.fetch(path, {
      method, headers: { Origin: new URL(baseURL).origin }, data: {},
    });
    expect(response.status()).toBe(401);
    expect(response.headers()['content-type']).toContain('application/json');
    expect(response.headers()['cache-control']).toBe('private, no-store');
    expect((await response.json()).error).toMatchObject({
      code: 'UNAUTHENTICATED', requestId: response.headers()['x-request-id'], fields: {},
    });
  }
});
