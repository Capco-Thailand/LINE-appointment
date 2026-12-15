import type { D1Database } from '@cloudflare/workers-types';
import type { Context } from 'hono';
import type { ProductAnalyticsSink } from '../shared/product-analytics.ts';
import type { AuthenticatedSession } from './auth/session.ts';

export type ApiEnv = {
  Bindings: {
    DB: D1Database;
    APP_ORIGIN: string;
    LINE_CHANNEL_ID?: string;
    ALLOW_INSECURE_LOCAL_SESSION_COOKIE?: string;
  };
  Variables: { requestId: string; session: AuthenticatedSession; productAnalytics?: ProductAnalyticsSink };
};

export function apiError(c: Context<ApiEnv>, status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 500,
  code: string, message: string, fields: Record<string, string> = {}) {
  return c.json({ error: { code, message, requestId: c.get('requestId'), fields } }, status);
}

export function notFound(c: Context<ApiEnv>) {
  return apiError(c, 404, 'NOT_FOUND', 'ไม่พบรายการที่ขอ');
}
