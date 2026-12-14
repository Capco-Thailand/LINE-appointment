import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';
import { apiError, type ApiEnv } from './api.ts';
import { isConfirmationToken } from './payment-confirmation.ts';

export const invalidRequest = 'คำขอไม่ถูกต้อง';

const eventBodyLimit = 64 * 1024;
const bodyTooLarge = (c: Context) => apiError(c, 413, 'INVALID_REQUEST', invalidRequest);
export const limitEventBody = bodyLimit({ maxSize: eventBodyLimit, onError: bodyTooLarge });

export function limitConfirmedEventBody(allowOrderRemoval = false) {
  // Subtract one brace to account for the comma when appending each field to the preview JSON.
  const tokenBytes = JSON.stringify({ confirmationToken: '0'.repeat(64) }).length - 1;
  const removalBytes = (confirmed: boolean) => JSON.stringify({ confirmOrderRemoval: confirmed }).length - 1;
  const limit = bodyLimit({
    maxSize: eventBodyLimit + tokenBytes + (allowOrderRemoval ? removalBytes(false) : 0),
    onError: bodyTooLarge,
  });
  return createMiddleware<ApiEnv>((c, next) => limit(c, async () => {
    const { byteLength } = await c.req.arrayBuffer();
    if (byteLength > eventBodyLimit) {
      const body = await readEventInput(c);
      const orderRemoval = body?.confirmOrderRemoval;
      const overhead = tokenBytes + (allowOrderRemoval && typeof orderRemoval === 'boolean' ? removalBytes(orderRemoval) : 0);
      if (!isConfirmationToken(body?.confirmationToken) || byteLength > eventBodyLimit + overhead) {
        c.res = bodyTooLarge(c);
        return;
      }
    }
    await next();
  }));
}

export async function readEventInput(c: Context<ApiEnv>) {
  if (c.req.header('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') return;
  const body: unknown = await c.req.json().catch(() => null);
  if (body && typeof body === 'object' && !Array.isArray(body)) return body as Record<string, unknown>;
}

export function isRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return false;
  try {
    return Boolean(new URL(value).hostname);
  } catch {
    return false;
  }
}

export const idempotencyKeyFormat = /^[A-Za-z0-9_-]{1,128}$/;

export async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function keyedEventId(scope: readonly string[]) {
  const hash = await sha256(JSON.stringify(scope));
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}
