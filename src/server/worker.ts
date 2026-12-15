import { Hono } from 'hono';
import type { ProductAnalyticsSink } from '../shared/product-analytics.ts';
import { apiError, notFound, type ApiEnv } from './api.ts';
import { eventRoutes } from './events.ts';
import { lineLogin } from './auth/line-login.ts';
import { getCurrentUser, logout, requireAuthenticatedMutation, requireSession } from './auth/session.ts';

export function createApp(verifierForChannel?: Parameters<typeof lineLogin>[0], productAnalytics?: ProductAnalyticsSink) {
  const app = new Hono<ApiEnv>();

  app.use('*', async (c, next) => {
    const requestId = crypto.randomUUID();
    c.set('requestId', requestId);
    if (productAnalytics) c.set('productAnalytics', productAnalytics);
    c.header('X-Request-ID', requestId);
    c.header('Cache-Control', 'private, no-store');
    await next();
  });

  app.get('/api/health', (c) => c.json({ data: { status: 'ok' } }));
  app.get('/api/me', requireSession, getCurrentUser);
  app.post('/api/auth/logout', requireAuthenticatedMutation, logout);
  app.route('/api/auth', lineLogin(verifierForChannel));
  app.route('/api/events', eventRoutes);
  app.notFound(notFound);
  app.onError((_error, c) => apiError(c, 500, 'INTERNAL_ERROR', 'เกิดข้อผิดพลาด กรุณาลองอีกครั้ง'));

  return app;
}

export default createApp();
