import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { recordProductEvent } from '../../shared/product-analytics.ts';
import { safeReturnTo } from '../../shared/return-to.ts';
import { apiError, type ApiEnv } from '../api.ts';
import { createLineIdentityVerifier } from './line-identity.ts';
import { issueSession, sessionCookie } from './session.ts';

const signInFailed = 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง';

export function lineLogin(verifierForChannel = createLineIdentityVerifier) {
  return new Hono<ApiEnv>().post(
    '/line',
    async (c, next) => {
      const origin = c.env.APP_ORIGIN;
      if (c.req.header('Origin') !== origin || new URL(c.req.url).origin !== origin) {
        return apiError(c, 403, 'INVALID_ORIGIN', signInFailed);
      }
      if (c.req.header('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') {
        return apiError(c, 400, 'INVALID_REQUEST', signInFailed);
      }
      await next();
    },
    bodyLimit({
      maxSize: 8192,
      onError: (c) => apiError(c, 413, 'INVALID_REQUEST', signInFailed),
    }),
    async (c) => {
      const cookie = sessionCookie(c);
      if (!cookie) return apiError(c, 403, 'INVALID_ORIGIN', signInFailed);
      const body: unknown = await c.req.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body)
        || Object.keys(body).some((key) => key !== 'idToken' && key !== 'returnTo')) {
        return apiError(c, 400, 'INVALID_REQUEST', signInFailed);
      }
      const { idToken, returnTo } = body as Record<string, unknown>;
      if (typeof idToken !== 'string' || !/^[A-Za-z0-9_.-]{1,4096}$/.test(idToken)) {
        return apiError(c, 400, 'INVALID_REQUEST', signInFailed);
      }

      const channelId = c.env.LINE_CHANNEL_ID;
      if (!channelId) throw new Error('Missing LINE channel configuration');
      const identity = await verifierForChannel(channelId).verifyIdToken(idToken);
      if (!identity) return apiError(c, 401, 'UNAUTHENTICATED', signInFailed);

      const session = await issueSession(c, cookie, identity);
      recordProductEvent(c.get('productAnalytics'), 'login_success');
      return c.json({ data: { ...session, returnTo: safeReturnTo(returnTo) } });
    },
  );
}
