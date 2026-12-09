import type { D1Database } from '@cloudflare/workers-types';
import type { Context } from 'hono';

export type ApiEnv = {
  Bindings: { DB: D1Database; APP_ORIGIN: string; LINE_CHANNEL_ID?: string };
  Variables: { requestId: string };
};

export function apiError(c: Context<ApiEnv>, status: 400 | 401 | 403 | 404 | 413 | 500, code: string, message: string) {
  return c.json({ error: { code, message, requestId: c.get('requestId'), fields: {} } }, status);
}
