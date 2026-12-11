import { and, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { EventDraft } from '../shared/event-drafts.ts';
import { canonicalEventPath } from '../shared/return-to.ts';
import { apiError, type ApiEnv } from './api.ts';
import { events } from './db/schema.ts';

export const draftColumns = {
  title: events.title,
  description: events.description,
  eventDatetime: events.eventDatetime,
  locationName: events.locationName,
  locationUrl: events.locationUrl,
  responseDeadline: events.responseDeadline,
  maxParticipants: events.maxParticipants,
  allowAdditionalGuests: events.allowAdditionalGuests,
  maxGuestsPerResponse: events.maxGuestsPerResponse,
  enableFoodOrdering: events.enableFoodOrdering,
  enablePaymentTracking: events.enablePaymentTracking,
  paymentInstructions: events.paymentInstructions,
};

const draftResponseColumns = { ...draftColumns, id: events.id, revision: events.revision };

type DraftInput = Partial<Pick<typeof events.$inferInsert, keyof typeof draftColumns>>;
type DraftRow = Pick<typeof events.$inferSelect, keyof typeof draftResponseColumns>;

export function eventDateTimeIso(value: number | null) {
  return value === null ? null : new Date(value).toISOString();
}

export function draftEventView({ eventDatetime, responseDeadline, ...draft }: DraftRow): EventDraft {
  return {
    ...draft,
    eventDateTime: eventDateTimeIso(eventDatetime),
    responseDeadline: eventDateTimeIso(responseDeadline),
    canonicalPath: canonicalEventPath(draft.id),
    status: 'DRAFT',
    effectiveStatus: 'DRAFT',
    viewerRole: 'organizer',
    allowedActions: ['edit'],
  };
}

const textFields = ['description', 'locationName', 'paymentInstructions'] as const;
const countFields = ['maxParticipants', 'maxGuestsPerResponse'] as const;
const flagFields = ['allowAdditionalGuests', 'enableFoodOrdering', 'enablePaymentTracking'] as const;
const dateFields = { eventDateTime: 'eventDatetime', responseDeadline: 'responseDeadline' } as const;
const draftKeys = new Set<string>(['title', 'locationUrl', ...textFields, ...countFields, ...flagFields, ...Object.keys(dateFields)]);
const keyFormat = /^[A-Za-z0-9_-]{1,128}$/;
const bangkokYear10000 = Date.parse('9999-12-31T17:00:00Z');
const utcDateFormat = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const invalidRequest = 'คำขอไม่ถูกต้อง';

export const limitDraftBody = bodyLimit({
  maxSize: 64 * 1024,
  onError: (c) => apiError(c, 413, 'INVALID_REQUEST', invalidRequest),
});

function utcDate(value: unknown) {
  if (typeof value !== 'string' || !utcDateFormat.test(value) || value.startsWith('0000')) return;
  const stamp = Date.parse(value);
  if (Number.isFinite(stamp) && stamp < bangkokYear10000
    && new Date(stamp).toISOString().slice(0, 19) === value.slice(0, 19)) return stamp;
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return false;
  try {
    return Boolean(new URL(value).hostname);
  } catch {
    return false;
  }
}

function validateDraft(body: Record<string, unknown>, current?: Pick<DraftRow, 'title' | 'eventDatetime'>) {
  const input: DraftInput = {};
  const fields: Record<string, string> = {};

  if ('title' in body || !current?.title.trim()) {
    if (typeof body.title === 'string' && body.title.trim()) input.title = body.title.trim();
    else fields.title = 'กรุณากรอกชื่อนัด';
  }
  for (const key of textFields) {
    if (!(key in body)) continue;
    const value = body[key];
    if (value === null || typeof value === 'string') input[key] = value;
    else fields[key] = 'กรุณากรอกข้อความ';
  }
  if ('locationUrl' in body) {
    if (body.locationUrl === null || isHttpUrl(body.locationUrl)) input.locationUrl = body.locationUrl;
    else fields.locationUrl = 'กรุณากรอกลิงก์ที่ขึ้นต้นด้วย http:// หรือ https://';
  }

  for (const key of ['eventDateTime', 'responseDeadline'] as const) {
    if (!(key in body) && (key === 'responseDeadline' || current?.eventDatetime != null)) continue;
    if (key === 'responseDeadline' && body[key] === null) {
      input.responseDeadline = null;
      continue;
    }
    const date = utcDate(body[key]);
    if (date !== undefined) input[dateFields[key]] = date;
    else fields[key] = key === 'eventDateTime' ? 'กรุณาระบุวันที่และเวลานัดให้ถูกต้อง' : 'กรุณาระบุวันและเวลาปิดรับคำตอบให้ถูกต้อง';
  }
  for (const key of countFields) {
    if (!(key in body)) continue;
    const value = body[key];
    if (value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value > 0)) input[key] = value;
    else fields[key] = 'กรุณากรอกจำนวนเต็มมากกว่า 0';
  }
  for (const key of flagFields) {
    if (!(key in body)) continue;
    const value = body[key];
    if (typeof value === 'boolean') input[key] = value;
    else fields[key] = 'กรุณาระบุว่าเปิดหรือปิด';
  }

  return { input, fields };
}

async function readDraftInput(c: Context<ApiEnv>) {
  if (c.req.header('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') return;
  const body: unknown = await c.req.json().catch(() => null);
  if (body && typeof body === 'object' && !Array.isArray(body)) return body as Record<string, unknown>;
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function keyedDraftId(organizerId: string, key: string) {
  const hash = await sha256(JSON.stringify(['gathering:event-draft:create:v1', organizerId, key]));
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export async function createEventDraft(c: Context<ApiEnv>) {
  const key = c.req.header('Idempotency-Key');
  const body = await readDraftInput(c);
  if ((key !== undefined && !keyFormat.test(key)) || !body || Object.keys(body).some((field) => !draftKeys.has(field))) {
    return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
  }
  const { input, fields } = validateDraft(body);
  if (input.title === undefined || input.eventDatetime === undefined || Object.keys(fields).length > 0) {
    return apiError(c, 422, 'VALIDATION_FAILED', 'กรุณาตรวจสอบข้อมูลนัดหมาย', fields);
  }

  const organizerId = c.get('session').user.id;
  const db = drizzle(c.env.DB);
  const id = key ? await keyedDraftId(organizerId, key) : crypto.randomUUID();
  const createRequestHash = key ? await sha256(JSON.stringify(input)) : null;
  const now = Date.now();
  const insert = db.insert(events).values({
    ...input,
    title: input.title,
    id,
    organizerId,
    createRequestHash,
    createdAt: now,
    updatedAt: now,
  });
  const [draft] = await (key ? insert.onConflictDoNothing({ target: events.id }) : insert)
    .returning(draftResponseColumns);
  if (draft) return c.json({ data: draftEventView(draft) }, 201);
  if (!key) throw new Error('Draft insert returned no row');

  const prior = await db.select({ ...draftResponseColumns, status: events.status, createRequestHash: events.createRequestHash })
    .from(events).where(and(eq(events.id, id), eq(events.organizerId, organizerId))).get();
  if (!prior) return apiError(c, 409, 'IDEMPOTENCY_CONFLICT', 'คำขอบันทึกนี้ถูกใช้กับข้อมูลอื่นแล้ว');
  const { status, createRequestHash: storedHash, ...saved } = prior;
  if (storedHash !== createRequestHash) {
    return apiError(c, 409, 'IDEMPOTENCY_CONFLICT', 'คำขอบันทึกนี้ถูกใช้กับข้อมูลอื่นแล้ว');
  }
  if (status !== 'DRAFT') return apiError(c, 409, 'INVALID_TRANSITION', 'นัดหมายนี้แก้ไขแบบร่างไม่ได้');
  return c.json({ data: draftEventView(saved) });
}

export async function updateEventDraft(c: Context<ApiEnv>, current: Pick<DraftRow, 'id' | 'title' | 'eventDatetime' | 'revision'>) {
  const body = await readDraftInput(c);
  if (!body) return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);

  const { expectedRevision, ...changes } = body;
  if (typeof expectedRevision !== 'number' || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0
    || Object.keys(changes).some((key) => !draftKeys.has(key))) {
    return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
  }

  const stale = () => apiError(c, 409, 'STALE_REVISION', 'แบบร่างถูกแก้ไขแล้ว กรุณาตรวจสอบข้อมูลล่าสุด');
  if (expectedRevision !== current.revision) return stale();
  const { input, fields } = validateDraft(changes, current);
  if (Object.keys(fields).length > 0) {
    return apiError(c, 422, 'VALIDATION_FAILED', 'กรุณาตรวจสอบข้อมูลนัดหมาย', fields);
  }

  const [draft] = await drizzle(c.env.DB).update(events).set({
    ...input,
    revision: sql`${events.revision} + 1`,
    updatedAt: Date.now(),
  }).where(and(
    eq(events.id, current.id),
    eq(events.organizerId, c.get('session').user.id),
    eq(events.status, 'DRAFT'),
    eq(events.revision, expectedRevision),
  )).returning(draftResponseColumns);
  if (!draft) return stale();
  return c.json({ data: draftEventView(draft) });
}
