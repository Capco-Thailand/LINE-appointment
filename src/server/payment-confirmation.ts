import type { Context } from 'hono';
import { apiError, type ApiEnv } from './api.ts';

export function isConfirmationToken(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

export async function paymentConfirmation(c: Context<ApiEnv>, purpose: 'response' | 'price', proposal: unknown, state: unknown) {
  const { user, confirmationKey } = c.get('session');
  if (!isConfirmationToken(confirmationKey)) throw new Error('Missing session confirmation key');
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(confirmationKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const message = encoder.encode(JSON.stringify(['gathering:payment-confirmation:v1', purpose, user.id, proposal, state]));
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, message));
  return Array.from(signature, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function staleConfirmation(c: Context<ApiEnv>) {
  return apiError(c, 409, 'STALE_CONFIRMATION', 'ข้อมูลที่ตรวจสอบเปลี่ยนแล้ว กรุณาตรวจสอบข้อมูลล่าสุดและยืนยันอีกครั้ง');
}
