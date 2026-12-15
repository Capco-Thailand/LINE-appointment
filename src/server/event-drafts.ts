import { and, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import type { Context } from 'hono';
import { recordProductEvent } from '../shared/product-analytics.ts';
import type { EventDraft } from '../shared/event-drafts.ts';
import { canonicalEventPath } from '../shared/return-to.ts';
import { apiError, type ApiEnv } from './api.ts';
import { events } from './db/schema.ts';
import { idempotencyKeyFormat, invalidRequest, isHttpUrl, isRevision, keyedEventId, readEventInput, sha256 } from './event-input.ts';
import { restaurantColumns } from './event-restaurant.ts';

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

export const draftResponseColumns = { ...draftColumns, ...restaurantColumns, id: events.id, revision: events.revision };

type DraftInput = Partial<Pick<typeof events.$inferInsert, keyof typeof draftColumns>>;
type DraftRow = Pick<typeof events.$inferSelect, keyof typeof draftResponseColumns>;

export function eventDateTimeIso(value: number | null) {
  if (value === null || !Number.isInteger(value) || value < eventDateTimeBounds.start || value >= eventDateTimeBounds.end) return null;
  return new Date(value).toISOString();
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
    allowedActions: ['edit', 'manageRestaurantMenu', 'duplicate'],
  };
}

const textFields = ['description', 'locationName', 'paymentInstructions'] as const;
const countFields = ['maxParticipants', 'maxGuestsPerResponse'] as const;
const flagFields = ['allowAdditionalGuests', 'enableFoodOrdering', 'enablePaymentTracking'] as const;
const dateFields = { eventDateTime: 'eventDatetime', responseDeadline: 'responseDeadline' } as const;
const draftKeys = new Set<string>(['title', 'locationUrl', ...textFields, ...countFields, ...flagFields, ...Object.keys(dateFields)]);
export const eventDateTimeBounds = {
  start: Date.parse('0001-01-01T00:00:00Z'),
  end: Date.parse('9999-12-31T17:00:00Z'),
};
const utcDateFormat = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
export function utcDate(value: unknown) {
  if (typeof value !== 'string' || !utcDateFormat.test(value) || value.startsWith('0000')) return;
  const stamp = Date.parse(value);
  if (Number.isFinite(stamp) && stamp >= eventDateTimeBounds.start && stamp < eventDateTimeBounds.end
    && new Date(stamp).toISOString().slice(0, 19) === value.slice(0, 19)) return stamp;
}

export function validateDraft(body: Record<string, unknown>, current?: Pick<DraftRow, 'title' | 'eventDatetime'>, requireDetails = true) {
  const input: DraftInput = {};
  const fields: Record<string, string> = {};

  if ('title' in body || (requireDetails && !current?.title.trim())) {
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
    if (!(key in body) && (!requireDetails || key === 'responseDeadline' || current?.eventDatetime != null)) continue;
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

export async function createEventDraft(c: Context<ApiEnv>) {
  const key = c.req.header('Idempotency-Key');
  const body = await readEventInput(c);
  if ((key !== undefined && !idempotencyKeyFormat.test(key)) || !body || Object.keys(body).some((field) => !draftKeys.has(field))) {
    return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
  }
  const { input, fields } = validateDraft(body);
  if (input.title === undefined || input.eventDatetime === undefined || Object.keys(fields).length > 0) {
    return apiError(c, 422, 'VALIDATION_FAILED', 'กรุณาตรวจสอบข้อมูลนัดหมาย', fields);
  }

  const organizerId = c.get('session').user.id;
  const db = drizzle(c.env.DB);
  const id = key ? await keyedEventId(['gathering:event-draft:create:v1', organizerId, key]) : crypto.randomUUID();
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
  if (draft) {
    recordProductEvent(c.get('productAnalytics'), 'event_created');
    return c.json({ data: draftEventView(draft) }, 201);
  }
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
  const body = await readEventInput(c);
  if (!body) return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);

  const { expectedRevision, ...changes } = body;
  if (!isRevision(expectedRevision)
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
