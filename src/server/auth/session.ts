import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import type { Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { apiError, type ApiEnv } from '../api.ts';
import { sessions, users } from '../db/schema.ts';
import type { LineIdentity } from './line-identity.ts';

const lifetimeSeconds = 7 * 24 * 60 * 60;
const tokenFormat = /^[a-f0-9]{64}$/;
const encoder = new TextEncoder();
const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
const publicUser = { id: users.id, displayName: users.displayName, pictureUrl: users.pictureUrl };
const expiryMessage = 'เซสชันหมดอายุ เข้าสู่ระบบอีกครั้งเพื่อใช้งานต่อ';

export type AuthenticatedSession = {
  user: Pick<typeof users.$inferSelect, 'id' | 'displayName' | 'pictureUrl'>;
  cookie: SessionCookie;
  token: string;
  tokenHash: string;
  csrfTokenHash: string;
  confirmationKey: string;
  expiresAt: number;
};

export function sessionCookie(c: Context<ApiEnv>) {
  const url = new URL(c.req.url);
  if (url.origin !== c.env.APP_ORIGIN) return;
  if (url.protocol === 'https:') return { name: '__Host-gathering_session', secure: true };
  if (url.protocol === 'http:' && loopbackHosts.has(url.hostname) && c.env.ALLOW_INSECURE_LOCAL_SESSION_COOKIE === 'true') {
    return { name: 'gathering_session', secure: false };
  }
}

type SessionCookie = NonNullable<ReturnType<typeof sessionCookie>>;

function cookieOptions(cookie: SessionCookie) {
  return { httpOnly: true, secure: cookie.secure, sameSite: 'Lax' as const, path: '/' };
}

function readToken(c: Context<ApiEnv>, cookie: SessionCookie) {
  const token = getCookie(c, cookie.name);
  return token && tokenFormat.test(token) ? token : undefined;
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hashToken(token: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(token))));
}

async function deriveCsrf(token: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(token), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode('gathering:session-csrf:v1'))));
}

export async function issueSession(c: Context<ApiEnv>, cookie: SessionCookie, identity: LineIdentity) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const previousToken = readToken(c, cookie);
  const [tokenHash, csrfToken, previousHash] = await Promise.all([
    hashToken(token),
    deriveCsrf(token),
    previousToken ? hashToken(previousToken) : undefined,
  ]);
  const csrfTokenHash = await hashToken(csrfToken);
  const now = Date.now();
  const expiresAt = now + lifetimeSeconds * 1000;
  const db = drizzle(c.env.DB);
  const profile = { displayName: identity.displayName, pictureUrl: identity.pictureUrl ?? null, updatedAt: now };
  const upsert = db.insert(users)
    .values({ id: crypto.randomUUID(), lineUserId: identity.subject, createdAt: now, ...profile })
    .onConflictDoUpdate({ target: users.lineUserId, set: { ...profile, updatedAt: sql`max(${users.updatedAt}, ${now})` } })
    .returning(publicUser);
  const userId = db.select({ id: users.id }).from(users).where(eq(users.lineUserId, identity.subject));
  const insert = db.insert(sessions).values({
    tokenHash, userId: sql`(${userId})`, csrfTokenHash, createdAt: now, expiresAt,
  });
  const [[user]] = previousHash
    ? await db.batch([upsert, db.update(sessions).set({ revokedAt: sql`max(${sessions.createdAt}, ${now})` }).where(
      and(eq(sessions.tokenHash, previousHash), isNull(sessions.revokedAt)),
    ), insert])
    : await db.batch([upsert, insert]);
  if (!user) throw new Error('LINE user upsert did not return a user');

  setCookie(c, cookie.name, token, {
    ...cookieOptions(cookie), maxAge: lifetimeSeconds, expires: new Date(expiresAt),
  });
  return { user, csrfToken };
}

async function lookupSession(c: Context<ApiEnv>, tokenHash: string) {
  return drizzle(c.env.DB)
    .select({
      user: publicUser, expiresAt: sessions.expiresAt, revokedAt: sessions.revokedAt, csrfTokenHash: sessions.csrfTokenHash,
      confirmationKey: sessions.confirmationKey,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, tokenHash))
    .get();
}

function authenticate(requireCsrf: boolean) {
  return createMiddleware<ApiEnv>(async (c, next) => {
    const cookie = sessionCookie(c);
    const origin = c.req.header('Origin');
    const site = c.req.header('Sec-Fetch-Site');
    if (!cookie || ((requireCsrf || origin !== undefined) && origin !== c.env.APP_ORIGIN)
      || (site !== undefined && site !== 'same-origin')) {
      return apiError(c, 403, 'INVALID_ORIGIN', 'ไม่สามารถยืนยันแหล่งที่มาของคำขอได้');
    }
    const token = readToken(c, cookie);
    if (!token) return apiError(c, 401, 'UNAUTHENTICATED', 'กรุณาเข้าสู่ระบบ');
    const tokenHash = await hashToken(token);
    const session = await lookupSession(c, tokenHash);
    if (!session || session.revokedAt !== null) return apiError(c, 401, 'UNAUTHENTICATED', 'กรุณาเข้าสู่ระบบ');
    if (session.expiresAt <= Date.now()) return apiError(c, 401, 'SESSION_EXPIRED', expiryMessage);
    if (requireCsrf && !await validCsrf(c.req.header('X-CSRF-Token'), session.csrfTokenHash)) {
      return apiError(c, 403, 'INVALID_CSRF', 'ไม่สามารถยืนยันคำขอได้');
    }
    c.set('session', { ...session, cookie, token, tokenHash });
    await next();
  });
}

async function validCsrf(token: string | undefined, expectedHash: string) {
  if (!token || !tokenFormat.test(token)) return false;
  const hash = await hashToken(token);
  let mismatch = 0;
  for (let index = 0; index < hash.length; index += 1) {
    mismatch |= hash.charCodeAt(index) ^ expectedHash.charCodeAt(index);
  }
  return mismatch === 0;
}

export const requireSession = authenticate(false);
export const requireAuthenticatedMutation = authenticate(true);

export async function getCurrentUser(c: Context<ApiEnv>) {
  const { user, token } = c.get('session');
  return c.json({ data: { user, csrfToken: await deriveCsrf(token) } });
}

export async function logout(c: Context<ApiEnv>) {
  const { cookie, expiresAt, tokenHash } = c.get('session');
  const now = Date.now();
  const [revoked] = await drizzle(c.env.DB).update(sessions).set({ revokedAt: sql`max(${sessions.createdAt}, ${now})` }).where(
    and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt), gt(sessions.expiresAt, now)),
  ).returning({ tokenHash: sessions.tokenHash });
  if (!revoked) {
    if (expiresAt <= now) return apiError(c, 401, 'SESSION_EXPIRED', expiryMessage);
    return apiError(c, 401, 'UNAUTHENTICATED', 'กรุณาเข้าสู่ระบบ');
  }
  setCookie(c, cookie.name, '', { ...cookieOptions(cookie), maxAge: 0, expires: new Date(0) });
  return c.body(null, 204);
}
