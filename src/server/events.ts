import { and, asc, desc, eq, exists, gt, gte, inArray, isNotNull, isNull, lt, ne, notExists, or, sql } from 'drizzle-orm';
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { recordProductEvent, type ProductEventName } from '../shared/product-analytics.ts';
import { apiError, notFound, type ApiEnv } from './api.ts';
import { requireAuthenticatedMutation, requireSession } from './auth/session.ts';
import { eventSnapshotHeader, isEventView, type EventCardPage, type EventStatus, type EventView } from '../shared/my-events.ts';
import { eventAccess, eventResponses, events, menuItems, mutationGuards, sessions } from './db/schema.ts';
import { canonicalEventPath, isInvitationPath } from '../shared/return-to.ts';
import { createEventDraft, draftColumns, draftEventView, eventDateTimeIso, updateEventDraft, utcDate, validateDraft } from './event-drafts.ts';
import {
  idempotencyKeyFormat, invalidRequest, isRevision, keyedEventId, limitConfirmedEventBody, limitEventBody, readEventInput, sha256,
} from './event-input.ts';
import { restaurantColumns, restaurantKeys, validateRestaurant } from './event-restaurant.ts';
import { menuColumns, menuKeys, menuView, priceImpactQueries, scopedMenuItem, validateMenu } from './event-menu.ts';
import { formatMenuPrice, type PricePreview } from '../shared/event-menu.ts';

import { effectiveStatus, effectivelyClosedEvent, openResponsePredicate, writeTime } from './event-lifecycle.ts';
import { canReportPayment, isRsvpStatus, type FoodOrder, type ResponsePreview, type RsvpInput } from '../shared/event-response.ts';
import {
  assessFood, maxResponseVersion, ownResponseQueries, proposedAmount, responsePaymentChanged, responseView, type ResponseSnapshot,
} from './event-response.ts';
import { isConfirmationToken, paymentConfirmation, staleConfirmation } from './payment-confirmation.ts';
import { resetPayment } from './event-payment.ts';
import { duplicateStatements } from './event-duplicate.ts';
import { dashboardPage, dashboardQueries } from './event-dashboard.ts';
import { eventSummaryText } from './event-summary.ts';
import { summarySections } from '../shared/event-dashboard.ts';
import { draftSnapshot, ownedDraft, previewEvent, publicationFields, publicationLocation, publicationRequirements } from './event-publication.ts';

const shareTokenFormat = /^[A-Za-z0-9_-]{1,256}$/;

function hasEventGrant(db: DrizzleD1Database, actorId: string) {
  return exists(db.select({ eventId: eventAccess.eventId }).from(eventAccess)
    .where(and(eq(eventAccess.eventId, events.id), eq(eventAccess.userId, actorId))));
}

function canReadEvent(db: DrizzleD1Database, actorId: string) {
  return or(
    eq(events.organizerId, actorId),
    and(
      ne(events.status, 'DRAFT'),
      or(ne(events.status, 'CANCELLED'), isNotNull(events.publishedAt)),
      hasEventGrant(db, actorId),
    ),
  );
}

function canManageRestaurantMenu(status: EventStatus) {
  return status === 'DRAFT' || status === 'PUBLISHED';
}

function writableEvent(eventId: string, actorId: string, revision: number) {
  return and(
    eq(events.id, eventId),
    eq(events.organizerId, actorId),
    eq(events.revision, revision),
    or(eq(events.status, 'DRAFT'), openResponsePredicate()),
  );
}

function staleOrganizerEdit(c: Context<ApiEnv>) {
  return apiError(c, 409, 'STALE_REVISION', 'นัดหมายถูกแก้ไขแล้ว กรุณาตรวจสอบข้อมูลล่าสุด');
}

function closedOrganizerEdit(c: Context<ApiEnv>) {
  return apiError(c, 409, 'INVALID_TRANSITION', 'สถานะนัดหมายปัจจุบันไม่อนุญาตให้แก้ไขร้านอาหารและเมนู');
}

type AccessibleEvent = NonNullable<Awaited<ReturnType<typeof readAccessibleEvent>>>;

function organizerEditError(c: Context<ApiEnv>, event: AccessibleEvent, actorId: string, checkingReplay = false) {
  if (event.organizerId !== actorId) return apiError(c, 403, 'FORBIDDEN', 'คุณไม่มีสิทธิ์แก้ไขนัดหมายนี้');
  if (!checkingReplay && !canManageRestaurantMenu(effectiveStatus(event.status, event.responseDeadline, Date.now()))) return closedOrganizerEdit(c);
}

async function readOrganizerEdit(c: Context<ApiEnv>, allowedFields: readonly string[], checkingReplay = false) {
  const actorId = c.get('session').user.id;
  const event = await readAccessibleEvent(c.env.DB, c.req.param('id') ?? '', actorId);
  if (!event) return { error: notFound(c) };
  const error = organizerEditError(c, event, actorId, checkingReplay);
  if (error) return { error };

  const body = await readEventInput(c);
  if (!body) return { error: apiError(c, 400, 'INVALID_REQUEST', invalidRequest) };
  const { expectedRevision, ...changes } = body;
  const keys = Object.keys(changes);
  if (!isRevision(expectedRevision) || (c.req.method === 'PATCH' && !keys.length) || keys.some((key) => !allowedFields.includes(key))) {
    return { error: apiError(c, 400, 'INVALID_REQUEST', invalidRequest) };
  }
  if (!checkingReplay && expectedRevision !== event.revision) return { error: staleOrganizerEdit(c) };
  return { actorId, event, expectedRevision, changes };
}

async function updateRestaurant(c: Context<ApiEnv>) {
  const edit = await readOrganizerEdit(c, restaurantKeys);
  if (edit.error) return edit.error;
  const { actorId, event, expectedRevision, changes } = edit;
  const { input, fields } = validateRestaurant(changes);
  if (Object.keys(fields).length) return apiError(c, 422, 'VALIDATION_FAILED', 'กรุณาตรวจสอบข้อมูลร้านอาหาร', fields);

  const [saved] = await drizzle(c.env.DB).update(events).set({
    ...input, revision: sql`${events.revision} + 1`, updatedAt: Date.now(),
  }).where(writableEvent(event.id, actorId, expectedRevision))
    .returning({ ...restaurantColumns, revision: events.revision });
  if (saved) return c.json({ data: saved });
  const current = await readAccessibleEvent(c.env.DB, event.id, actorId);
  if (!current) return notFound(c);
  return organizerEditError(c, current, actorId) ?? staleOrganizerEdit(c);
}

async function listEventMenu(c: Context<ApiEnv>) {
  const db = drizzle(c.env.DB);
  const actorId = c.get('session').user.id;
  const organizer = eq(events.organizerId, actorId);
  const rows = await db.select({
    organizerId: events.organizerId,
    title: events.title,
    status: events.status,
    responseDeadline: events.responseDeadline,
    revision: events.revision,
    restaurant: restaurantColumns,
    item: menuColumns,
  }).from(events).leftJoin(menuItems, and(
    eq(menuItems.eventId, events.id), or(organizer, eq(menuItems.isActive, true)),
  )).where(and(eq(events.id, c.req.param('id') ?? ''), canReadEvent(db, actorId)))
    .orderBy(asc(menuItems.displayOrder), asc(menuItems.id));

  const event = rows[0];
  if (!event) return notFound(c);
  const items = rows.flatMap(({ item }) => item ? [menuView(item)] : []);
  if (event.organizerId !== actorId) return c.json({ data: { items } });
  const { title, revision, restaurant, status, responseDeadline } = event;
  return c.json({ data: {
    items, title, revision, restaurant,
    canEdit: canManageRestaurantMenu(effectiveStatus(status, responseDeadline, Date.now())),
  } });
}

async function menuCreateIdentity(eventId: string, actorId: string, key: string,
  input: ReturnType<typeof validateMenu>['input']) {
  const keyScope = ['gathering:event-menu:create:v1', eventId, actorId, key];
  const [scope, fingerprint] = await Promise.all([
    sha256(JSON.stringify(keyScope)),
    sha256(JSON.stringify([...keyScope, input.name, input.description ?? null, input.priceSatang ?? null,
      input.isActive ?? true, input.displayOrder ?? null])),
  ]);
  // The UUIDv8 keeps the 60-bit key prefix and 62-bit original request fingerprint across edits.
  const prefix = `${scope.slice(0, 8)}-${scope.slice(8, 12)}-8${scope.slice(12, 15)}-`;
  const variant = (8 + (Number.parseInt(fingerprint[0]!, 16) & 3)).toString(16);
  return { prefix, id: `${prefix}${variant}${fingerprint.slice(1, 4)}-${fingerprint.slice(4, 16)}` };
}

async function changeEventMenu(c: Context<ApiEnv>) {
  const menuId = c.req.param('menuId');
  const creating = menuId === undefined;
  const previewing = !creating && c.req.method === 'POST';
  const key = creating ? c.req.header('Idempotency-Key') : undefined;
  if (key !== undefined && !idempotencyKeyFormat.test(key)) return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
  const edit = await readOrganizerEdit(c, creating || previewing ? menuKeys : [...menuKeys, 'confirmationToken'], key !== undefined);
  if (edit.error) return edit.error;
  const { actorId, event, expectedRevision, changes: { confirmationToken, ...changes } } = edit;
  if ((!creating && !Object.keys(changes).length) || (confirmationToken !== undefined && !isConfirmationToken(confirmationToken))) {
    return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
  }
  const { input, fields } = validateMenu(changes, creating);
  if (Object.keys(fields).length) return apiError(c, 422, 'VALIDATION_FAILED', 'กรุณาตรวจสอบข้อมูลเมนู', fields);

  const db = drizzle(c.env.DB);
  const session = currentMutationSession(c, db);
  const impact = menuId !== undefined && input.priceSatang !== undefined
    ? priceImpactQueries(db, event.id, menuId, input.priceSatang) : null;
  const itemScope = menuId === undefined ? undefined : scopedMenuItem(event.id, menuId);
  const readPriceReview = impact && db.select({
    previousPrice: menuItems.priceSatang,
    changesPrice: sql<boolean>`${impact.changesPrice}`.mapWith(Boolean),
    state: impact.aggregate.state,
    paidCount: impact.aggregate.paidCount,
    count: impact.aggregate.count,
    exhausted: impact.aggregate.exhausted,
  }).from(events).innerJoin(menuItems, itemScope).crossJoin(impact.aggregate)
    .where(and(writableEvent(event.id, actorId, expectedRevision), exists(session)));
  const priceReview = readPriceReview ? await readPriceReview.get() : null;
  if (readPriceReview && !priceReview) {
    if (!await session.get()) return invalidMutationSession(c);
    const current = await readAccessibleEvent(c.env.DB, event.id, actorId);
    if (!current) return notFound(c);
    const blocked = organizerEditError(c, current, actorId);
    if (blocked) return blocked;
    return current.revision !== expectedRevision ? staleOrganizerEdit(c) : notFound(c);
  }
  const affectedCount = priceReview?.changesPrice ? priceReview.count : 0;
  if (affectedCount && priceReview!.exhausted) return staleOrganizerEdit(c);
  const token = priceReview && ((previewing && affectedCount) || confirmationToken !== undefined)
    ? await paymentConfirmation(c, 'price', [event.id, menuId, input], [
      expectedRevision, priceReview.previousPrice, priceReview.changesPrice, priceReview.state,
    ])
    : null;
  if (previewing) {
    if (!priceReview || input.priceSatang === undefined) return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
    const data: PricePreview = {
      previousPrice: formatMenuPrice(priceReview.previousPrice),
      price: formatMenuPrice(input.priceSatang),
      affectedPaidCount: affectedCount ? priceReview.paidCount : 0,
      affectedCount, confirmationToken: token,
    };
    return c.json({ data });
  }
  if (confirmationToken !== undefined && confirmationToken !== token) return staleConfirmation(c);
  if (affectedCount && confirmationToken === undefined) {
    return apiError(c, 409, 'PRICE_AFFECTS_PAYMENT', 'กรุณาตรวจสอบผลของการเปลี่ยนราคาก่อนยืนยัน');
  }

  const identity = key === undefined ? undefined : await menuCreateIdentity(event.id, actorId, key, input);
  const scopedKey = identity && and(eq(menuItems.eventId, event.id),
    gte(menuItems.id, identity.prefix), lt(menuItems.id, identity.prefix + 'g'));
  const existingKey = db.select({ id: menuItems.id }).from(menuItems).where(scopedKey);
  async function replayCreate() {
    if (!identity) return;
    const prior = await db.select({ item: menuColumns, revision: events.revision })
      .from(menuItems).innerJoin(events, and(eq(events.id, menuItems.eventId), eq(events.organizerId, actorId)))
      .where(scopedKey).get();
    if (!prior) return;
    if (prior.item.id !== identity.id) {
      return apiError(c, 409, 'IDEMPOTENCY_CONFLICT', 'คำขอเพิ่มเมนูนี้ถูกใช้กับข้อมูลอื่นแล้ว');
    }
    return c.json({ data: { item: menuView(prior.item), revision: prior.revision } });
  }
  if (identity) {
    const replay = await replayCreate();
    if (replay) return replay;
    const error = organizerEditError(c, event, actorId);
    if (error) return error;
    if (expectedRevision !== event.revision) return staleOrganizerEdit(c);
  }

  const now = Date.now();
  const operationId = crypto.randomUUID();
  const appending = creating && input.displayOrder === undefined;
  const exhaustedOrder = db.select({ id: menuItems.id }).from(menuItems).where(and(
    eq(menuItems.eventId, event.id), gte(menuItems.displayOrder, Number.MAX_SAFE_INTEGER),
  ));
  const guard = db.select({ id: events.id }).from(events).where(and(
    writableEvent(event.id, actorId, expectedRevision),
    exists(session),
    lt(events.revision, Number.MAX_SAFE_INTEGER),
    creating ? undefined : exists(db.select({ id: menuItems.id }).from(menuItems).where(itemScope)),
    priceReview && impact ? exists(db.select({ id: menuItems.id }).from(menuItems).crossJoin(impact.aggregate)
      .where(and(itemScope, sql`${menuItems.priceSatang} is ${priceReview.previousPrice}`,
        sql`(${impact.changesPrice}) = ${Number(priceReview.changesPrice)}`,
        eq(impact.aggregate.state, priceReview.state)))) : undefined,
    identity ? notExists(existingKey) : undefined,
    appending ? notExists(exhaustedOrder) : undefined,
  ));
  const nextOrder = db.select({
    order: sql<number>`coalesce(max(${menuItems.displayOrder}), -1) + 1`,
  }).from(menuItems).where(eq(menuItems.eventId, event.id));
  const writeItem = creating
    ? db.insert(menuItems).values({
      ...input, name: input.name!, id: identity?.id ?? crypto.randomUUID(), eventId: event.id,
      displayOrder: input.displayOrder ?? sql`${nextOrder}`, createdAt: now, updatedAt: now,
    }).returning(menuColumns)
    : db.update(menuItems).set({ ...input, updatedAt: now })
      .where(itemScope).returning(menuColumns);
  const guardRow = eq(mutationGuards.operationId, operationId);
  // An ignored write must roll back the batch just like a failed precondition.
  const checkLastWrite = (count = 1) => db.update(mutationGuards).set({ ok: sql`changes() = ${count}` }).where(guardRow);
  try {
    const [, [item], , [saved]] = await db.batch([
      db.insert(mutationGuards).values({ operationId, ok: exists(guard) }),
      writeItem,
      checkLastWrite(),
      db.update(events).set({ revision: sql`${events.revision} + 1`, updatedAt: now })
        .where(eq(events.id, event.id)).returning({ revision: events.revision }),
      checkLastWrite(),
      ...(impact && affectedCount ? [
        db.update(eventResponses).set(resetPayment()).where(impact.affected),
        checkLastWrite(affectedCount),
      ] : []),
      db.delete(mutationGuards).where(guardRow),
    ]);
    if (!item || !saved) throw new Error('Menu batch returned no saved row');
    if (affectedCount && priceReview?.paidCount) recordProductEvent(c.get('productAnalytics'), 'payment_status_reset');
    return c.json({ data: { item: menuView(item), revision: saved.revision } }, menuId === undefined ? 201 : 200);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('CHECK constraint failed: mutation_guards_ok')) throw error;
    const replay = await replayCreate();
    if (replay) return replay;
    if (!await session.get()) return invalidMutationSession(c);
    const current = await readAccessibleEvent(c.env.DB, event.id, actorId);
    if (!current) return notFound(c);
    const blocked = organizerEditError(c, current, actorId);
    if (blocked) return blocked;
    if (current.revision !== expectedRevision) return staleOrganizerEdit(c);
    if (appending && await exhaustedOrder.get()) {
      return apiError(c, 422, 'VALIDATION_FAILED', 'กรุณาตรวจสอบข้อมูลเมนู', { displayOrder: 'กรุณาระบุลำดับแสดง' });
    }
    if (menuId !== undefined) {
      const item = await db.select({ id: menuItems.id }).from(menuItems).where(scopedMenuItem(event.id, menuId)).get();
      if (!item) return notFound(c);
      const latestPrice = await readPriceReview?.get();
      if (priceReview && latestPrice && (latestPrice.previousPrice !== priceReview.previousPrice
        || latestPrice.state !== priceReview.state || latestPrice.changesPrice !== priceReview.changesPrice)) {
        return staleConfirmation(c);
      }
    }
    throw error;
  }
}

type EventCursor = [view: EventView, eventDateTime: number | null, id: string];

function readCursor(value: string, view: EventView): EventCursor | undefined {
  if (value.length > 512 || !/^[A-Za-z0-9_-]+$/.test(value)) return;
  try {
    const cursor: unknown = JSON.parse(atob(value.replaceAll('-', '+').replaceAll('_', '/')));
    if (Array.isArray(cursor) && cursor.length === 3 && cursor[0] === view
      && (cursor[1] === null || Number.isSafeInteger(cursor[1]))
      && typeof cursor[2] === 'string' && shareTokenFormat.test(cursor[2])) {
      return [view, cursor[1], cursor[2]];
    }
  } catch {
    // The list rejects malformed pagination input.
  }
}

function writeCursor(cursor: EventCursor) {
  return btoa(JSON.stringify(cursor)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function afterCursor([, eventDateTime, id]: EventCursor) {
  const laterId = gt(events.id, id);
  if (eventDateTime === null) return and(isNull(events.eventDatetime), laterId);
  return or(
    lt(events.eventDatetime, eventDateTime),
    and(eq(events.eventDatetime, eventDateTime), laterId),
    isNull(events.eventDatetime),
  );
}

async function listEvents(c: Context<ApiEnv>) {
  const { view: views, limit: limits, cursor: cursors } = c.req.queries();
  const view = views?.[0] ?? 'created';
  const pageSize = limits?.[0] ?? '20';
  const limit = Number(pageSize);
  if ([views, limits, cursors].some((values) => values && values.length > 1)
    || !isEventView(view) || !/^[1-9][0-9]?$/.test(pageSize) || limit > 50) {
    return apiError(c, 400, 'INVALID_REQUEST', 'คำขอไม่ถูกต้อง');
  }
  const cursor = cursors && readCursor(cursors[0] ?? '', view);
  if (cursors && !cursor) return apiError(c, 400, 'INVALID_REQUEST', 'คำขอไม่ถูกต้อง');

  const db = drizzle(c.env.DB);
  const actorId = c.get('session').user.id;
  const filters = {
    created: eq(events.organizerId, actorId),
    joined: isNotNull(eventResponses.eventId),
    past: inArray(events.status, ['COMPLETED', 'CANCELLED']),
  };
  const goingCount = db.select({ count: sql<number>`coalesce(sum(${eventResponses.guestCount}), 0)` })
    .from(eventResponses)
    .where(and(eq(eventResponses.eventId, events.id), eq(eventResponses.rsvpStatus, 'GOING')));

  const rows = await db.select({
    id: events.id,
    title: events.title,
    eventDateTime: events.eventDatetime,
    locationName: events.locationName,
    restaurantName: events.restaurantName,
    status: events.status,
    responseDeadline: events.responseDeadline,
    goingCount: sql<number>`(${goingCount})`,
    rsvpStatus: eventResponses.rsvpStatus,
    isPaid: sql<boolean | null>`case when ${events.enablePaymentTracking} = 1
      and ${eventResponses.rsvpStatus} = 'GOING' then ${eventResponses.isPaid} end`
      .mapWith((value: number) => value === 1),
  }).from(events)
    .leftJoin(eventResponses, and(eq(eventResponses.eventId, events.id), eq(eventResponses.userId, actorId)))
    .where(and(canReadEvent(db, actorId), filters[view], cursor ? afterCursor(cursor) : undefined))
    .orderBy(desc(events.eventDatetime), asc(events.id))
    .limit(limit + 1);

  const last = rows[limit - 1];
  const now = Date.now();
  const data: EventCardPage = {
    items: rows.slice(0, limit).map(({ eventDateTime, status, responseDeadline, ...card }) => ({
      ...card,
      eventDateTime: eventDateTimeIso(eventDateTime),
      effectiveStatus: effectiveStatus(status, responseDeadline, now),
      canonicalPath: canonicalEventPath(card.id),
    })),
    nextCursor: rows.length > limit && last ? writeCursor([view, last.eventDateTime, last.id]) : null,
  };
  return c.json({ data });
}

const accessibleEventColumns = {
  id: events.id,
  organizerId: events.organizerId,
  ...draftColumns,
  ...restaurantColumns,
  status: events.status,
  revision: events.revision,
  publishedAt: events.publishedAt,
  shareToken: events.shareToken,
};

export function readAccessibleEvent(database: ApiEnv['Bindings']['DB'], eventId: string, actorId: string) {
  const db = drizzle(database);
  return db.select(accessibleEventColumns)
    .from(events).where(and(eq(events.id, eventId), canReadEvent(db, actorId))).get();
}

function existingInvitationPath(event: Pick<AccessibleEvent, 'status' | 'publishedAt' | 'shareToken'>) {
  if (event.status === 'DRAFT' || event.publishedAt === null || event.shareToken === null) return;
  const path = '/e/' + event.shareToken;
  if (isInvitationPath(path)) return path;
}

function canonicalEventView(event: AccessibleEvent, actorId: string, snapshotAt = Date.now()) {
  const { organizerId, status, publishedAt, shareToken, ...details } = event;
  if (status === 'DRAFT') return draftEventView(details);
  const { id, title, description, revision, eventDatetime, responseDeadline,
    restaurantName, restaurantAddress, restaurantMapUrl, restaurantContact } = details;
  const organizer = organizerId === actorId;
  const effective = effectiveStatus(status, responseDeadline, snapshotAt);
  return {
    id, title, description, revision, status,
    eventDateTime: eventDateTimeIso(eventDatetime),
    responseDeadline: eventDateTimeIso(responseDeadline),
    effectiveStatus: effective,
    viewerRole: organizer ? 'organizer' : 'participant',
    allowedActions: organizer
      ? [...(canManageRestaurantMenu(effective) ? ['manageRestaurantMenu'] : []), 'duplicate']
      : [],
    canShare: existingInvitationPath({ status, publishedAt, shareToken }) !== undefined,
    ...(organizer ? {
      locationName: details.locationName, locationUrl: details.locationUrl,
      restaurantName, restaurantAddress, restaurantMapUrl, restaurantContact,
    } : {}),
  };
}

function canonicalEventResponse(c: Context<ApiEnv>, event: AccessibleEvent, actorId: string) {
  const snapshotAt = Date.now();
  c.header(eventSnapshotHeader, String(snapshotAt));
  return c.json({ data: canonicalEventView(event, actorId, snapshotAt) });
}

function currentMutationSession(c: Context<ApiEnv>, db: DrizzleD1Database) {
  const { user: { id: actorId }, tokenHash, csrfTokenHash } = c.get('session');
  return db.select({ tokenHash: sessions.tokenHash }).from(sessions).where(and(
    eq(sessions.tokenHash, tokenHash),
    eq(sessions.userId, actorId),
    eq(sessions.csrfTokenHash, csrfTokenHash),
    isNull(sessions.revokedAt),
    gt(sessions.expiresAt, writeTime),
  ));
}

function invalidMutationSession(c: Context<ApiEnv>) {
  return c.get('session').expiresAt <= Date.now()
    ? apiError(c, 401, 'SESSION_EXPIRED', 'เซสชันหมดอายุ เข้าสู่ระบบอีกครั้งเพื่อใช้งานต่อ')
    : apiError(c, 401, 'UNAUTHENTICATED', 'กรุณาเข้าสู่ระบบ');
}

function ownResponseResponse(c: Context<ApiEnv>, row: ResponseSnapshot) {
  c.header(eventSnapshotHeader, String(row.now));
  return c.json({ data: responseView(row) });
}

async function readOwnResponse(c: Context<ApiEnv>) {
  const actorId = c.get('session').user.id;
  const db = drizzle(c.env.DB);
  const { snapshot } = ownResponseQueries(db, c.req.param('id') ?? '', actorId, canReadEvent(db, actorId));
  const row = await snapshot().get();
  return row ? ownResponseResponse(c, row) : notFound(c);
}

async function readDashboard(c: Context<ApiEnv>) {
  const actorId = c.get('session').user.id;
  const db = drizzle(c.env.DB);
  const eventId = c.req.param('id') ?? '';
  const { event, read } = dashboardQueries(db, eventId, actorId, canReadEvent(db, actorId));
  const page = dashboardPage(eventId, c.req.queries());
  if (!page) {
    return await event.get() ? apiError(c, 400, 'INVALID_REQUEST', invalidRequest) : notFound(c);
  }
  const dashboard = await read(page);
  return dashboard ? c.json({ data: dashboard }) : notFound(c);
}

async function readEventSummary(c: Context<ApiEnv>) {
  const actorId = c.get('session').user.id;
  const db = drizzle(c.env.DB);
  const { event, readOverview } = dashboardQueries(db, c.req.param('id') ?? '', actorId, canReadEvent(db, actorId));
  const values = c.req.queries('section');
  const section = values?.length === 1 ? summarySections.find((name) => name === values[0]) : undefined;
  if (!section) {
    return await event.get() ? apiError(c, 400, 'INVALID_REQUEST', invalidRequest) : notFound(c);
  }
  const overview = await readOverview();
  return overview ? c.json({ data: { text: eventSummaryText(section, overview) } }) : notFound(c);
}

async function saveOwnPayment(c: Context<ApiEnv>) {
  const actorId = c.get('session').user.id;
  const db = drizzle(c.env.DB);
  const session = currentMutationSession(c, db);
  const { snapshot, writePayment } = ownResponseQueries(db, c.req.param('id') ?? '', actorId, canReadEvent(db, actorId));
  const body = await readEventInput(c);
  if (!body || Object.keys(body).length !== 2 || typeof body.isPaid !== 'boolean' || !isRevision(body.paymentRevision)) {
    if (!await snapshot(exists(session)).get()) return await session.get() ? notFound(c) : invalidMutationSession(c);
    return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
  }

  const { isPaid, paymentRevision } = body;
  const [changed, [row], [activeSession]] = await db.batch([writePayment({ isPaid, paymentRevision }, exists(session)), snapshot(), session]);
  if (!changed.length && !activeSession) return invalidMutationSession(c);
  if (!row) return notFound(c);
  if (changed.length) {
    recordProductEvent(c.get('productAnalytics'), 'payment_status_updated');
    return ownResponseResponse(c, row);
  }
  if (!canReportPayment(row.status)) return apiError(c, 409, 'PAYMENT_CLOSED', 'นัดหมายนี้แก้ไขสถานะการชำระเงินไม่ได้แล้ว');
  if (!row.enablePaymentTracking) return apiError(c, 403, 'PAYMENT_DISABLED', 'ปิดการติดตามการชำระเงินแล้ว');
  const { own } = row;
  if (own?.rsvpStatus !== 'GOING' || !row.hasOrders) {
    return apiError(c, 403, 'PAYMENT_INELIGIBLE', 'แจ้งสถานะได้เมื่อบันทึกคำตอบเข้าร่วมและมีรายการอาหาร');
  }
  if (own.paymentRevision !== paymentRevision) {
    return apiError(c, 409, 'STALE_PAYMENT_REVISION', 'ข้อมูลการชำระเงินเปลี่ยนแล้ว กรุณาตรวจสอบข้อมูลล่าสุด');
  }
  if (own.isPaid === isPaid) return ownResponseResponse(c, row);
  return apiError(c, 409, 'STALE_PAYMENT_REVISION', 'ไม่สามารถบันทึกการเปลี่ยนแปลงเพิ่มเติมได้');
}

const rsvpKeys = new Set(['rsvpStatus', 'guestCount', 'expectedRevision', 'expectedEventRevision', 'confirmOrderRemoval', 'foodOrders', 'confirmationToken']);
const foodOrderKeys = new Set(['menuItemId', 'quantity', 'notes']);

function parseFoodOrders(orders: unknown[]): FoodOrder[] | null {
  const seen = new Set<string>();
  const selections: FoodOrder[] = [];
  for (const order of orders) {
    if (!order || typeof order !== 'object' || Array.isArray(order)
      || Object.keys(order).some((key) => !foodOrderKeys.has(key))) return null;
    const { menuItemId, quantity, notes = null } = order as Record<string, unknown>;
    if (typeof menuItemId !== 'string' || !menuItemId || seen.has(menuItemId)
      || !isRevision(quantity) || (notes !== null && typeof notes !== 'string')) return null;
    seen.add(menuItemId);
    selections.push({ menuItemId, quantity, notes: quantity === 0 ? null : notes });
  }
  return selections;
}

function invalidFood(c: Context<ApiEnv>, message: string) {
  return apiError(c, 422, 'INVALID_MENU', 'กรุณาตรวจสอบรายการอาหาร', { foodOrders: message });
}

function invalidHeadcount(c: Context<ApiEnv>, message: string) {
  return apiError(c, 422, 'VALIDATION_FAILED', 'กรุณาตรวจสอบจำนวนคน', { guestCount: message });
}

async function saveOwnResponse(c: Context<ApiEnv>) {
  const actorId = c.get('session').user.id;
  const db = drizzle(c.env.DB);
  const session = currentMutationSession(c, db);
  const eventId = c.req.param('id') ?? '';
  const previewing = c.req.method === 'POST';
  const queries = ownResponseQueries(db, eventId, actorId, canReadEvent(db, actorId));
  const body = await readEventInput(c);
  const row = await queries.snapshot(exists(session)).get();
  if (!row) return await session.get() ? notFound(c) : invalidMutationSession(c);

  if (!body || Object.keys(body).some((key) => !rsvpKeys.has(key))) {
    return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
  }
  const { expectedRevision, expectedEventRevision, confirmOrderRemoval, confirmationToken, rsvpStatus, foodOrders: rawOrders } = body;
  if ((expectedRevision !== null && !isRevision(expectedRevision))
    || (expectedEventRevision !== undefined && (!isRevision(expectedEventRevision) || rawOrders === undefined))
    || (confirmOrderRemoval !== undefined && typeof confirmOrderRemoval !== 'boolean')
    || (confirmationToken !== undefined && (previewing || !isConfirmationToken(confirmationToken)))
    || (rawOrders !== undefined && !Array.isArray(rawOrders))) {
    return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
  }
  if (!isRsvpStatus(rsvpStatus)) {
    return apiError(c, 422, 'VALIDATION_FAILED', 'กรุณาเลือกคำตอบ', { rsvpStatus: 'กรุณาเลือกคำตอบ' });
  }
  const guestCount = body.guestCount === undefined && rsvpStatus !== 'GOING' ? 0 : body.guestCount;
  if (typeof guestCount !== 'number' || !Number.isSafeInteger(guestCount)
    || (rsvpStatus === 'GOING' ? guestCount < 1 : guestCount !== 0)) {
    return invalidHeadcount(c, rsvpStatus === 'GOING' ? 'กรุณาใส่จำนวนเต็มตั้งแต่ 1 คนขึ้นไป' : 'คำตอบนี้ต้องมีจำนวนคนเป็น 0');
  }
  const foodOrders = rawOrders === undefined ? undefined : parseFoodOrders(rawOrders);
  if (foodOrders === null) return invalidFood(c, 'เลือกแต่ละเมนูได้หนึ่งครั้งและระบุจำนวนเต็มตั้งแต่ 0 ขึ้นไป');
  const input: RsvpInput = { expectedRevision, expectedEventRevision, rsvpStatus, guestCount, confirmOrderRemoval, foodOrders, confirmationToken };
  const normalizedOrder = foodOrders?.filter(({ quantity }) => quantity > 0).sort((a, b) =>
    a.menuItemId < b.menuItemId ? -1 : Number(a.menuItemId > b.menuItemId));

  async function explain(current: ResponseSnapshot, food: ReturnType<typeof assessFood>) {
    const { own, enablePaymentTracking, allowAdditionalGuests, maxGuestsPerResponse, revision, hasOrders, foodJson } = current;
    const view = responseView(current);
    if (view.effectiveStatus !== 'PUBLISHED') return apiError(c, 409, 'RESPONSES_CLOSED', 'นัดหมายปิดรับคำตอบแล้ว');
    if (food.error) return invalidFood(c, food.error);
    const unchanged = own?.rsvpStatus === input.rsvpStatus && own.guestCount === input.guestCount && !food.changed;
    if ((previewing || !unchanged) && view.expectedRevision !== expectedRevision) {
      return apiError(c, 409, 'STALE_REVISION', 'คำตอบของคุณเปลี่ยนแล้ว กรุณาตรวจสอบข้อมูลล่าสุด');
    }
    if ((previewing || !unchanged) && expectedEventRevision !== undefined && revision !== expectedEventRevision) {
      return apiError(c, 409, 'STALE_REVISION', 'ข้อมูลนัดหมายหรือเมนูอาหารเปลี่ยนแล้ว กรุณาตรวจสอบข้อมูลล่าสุด');
    }
    const obligationChanged = responsePaymentChanged(current, input, food);
    if (!unchanged && (revision >= Number.MAX_SAFE_INTEGER || (own && (own.updatedAt >= maxResponseVersion
      || (obligationChanged && own.paymentRevision >= Number.MAX_SAFE_INTEGER))))) {
      return apiError(c, 409, 'STALE_REVISION', 'ไม่สามารถบันทึกการเปลี่ยนแปลงเพิ่มเติมได้');
    }
    if (rsvpStatus === 'GOING' && !allowAdditionalGuests && guestCount !== 1) {
      return invalidHeadcount(c, 'นัดหมายนี้รับเฉพาะตัวคุณ กรุณาระบุ 1 คน');
    }
    if (rsvpStatus === 'GOING' && maxGuestsPerResponse !== null && input.guestCount > maxGuestsPerResponse) {
      return invalidHeadcount(c, 'เลือกได้สูงสุด ' + maxGuestsPerResponse + ' คนต่อคำตอบ');
    }
    if (rsvpStatus === 'GOING' && input.guestCount > view.maxHeadcount) {
      return apiError(c, 409, 'CAPACITY_EXCEEDED', 'จำนวนคนเกินที่นั่งที่เหลือ กรุณาตรวจสอบข้อมูลล่าสุด');
    }
    const removesOrders = own?.rsvpStatus === 'GOING' && rsvpStatus !== 'GOING' && hasOrders;
    const needsConfirmation = enablePaymentTracking && obligationChanged;
    const token = (previewing && needsConfirmation) || confirmationToken !== undefined
      ? await paymentConfirmation(c, 'response',
        [eventId, rsvpStatus, guestCount, normalizedOrder], [revision, own, foodJson, enablePaymentTracking, hasOrders])
      : null;
    if (previewing) {
      const data: ResponsePreview = {
        amount: proposedAmount(current, input), obligationChanged,
        resetsPaid: needsConfirmation && own?.isPaid === true,
        removesOrders, confirmationToken: token,
      };
      return c.json({ data });
    }
    if (confirmationToken !== undefined && confirmationToken !== token) return staleConfirmation(c);
    if (unchanged) return ownResponseResponse(c, current);
    if (needsConfirmation && confirmationToken === undefined) {
      return apiError(c, 409, 'PAYMENT_RESET_REQUIRED', 'กรุณาตรวจสอบผลต่อการชำระเงินก่อนยืนยัน');
    }
    if (removesOrders && !confirmOrderRemoval) {
      return apiError(c, 409, 'CONFIRMATION_REQUIRED', 'กรุณายืนยันการล้างรายการอาหารของคุณ');
    }
  }

  const food = assessFood(row, input);
  const blocked = await explain(row, food);
  if (blocked) return blocked;
  try {
    const [saved] = await queries.write(input, exists(session), row, food);
    if (!saved) throw new Error('RSVP batch returned no saved response');
    const sink = c.get('productAnalytics');
    recordProductEvent(sink, row.own ? 'response_updated' : 'rsvp_submitted');
    if (food.changed || (row.own?.rsvpStatus === 'GOING' && rsvpStatus !== 'GOING' && row.hasOrders)) {
      recordProductEvent(sink, 'food_order_updated');
    }
    if (responsePaymentChanged(row, input, food) && row.own?.isPaid && saved.own?.isPaid === false) {
      recordProductEvent(sink, 'payment_status_reset');
    }
    return ownResponseResponse(c, saved);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('CHECK constraint failed: mutation_guards_ok')) throw error;
    const current = await queries.snapshot(exists(session)).get();
    if (!current) return await session.get() ? notFound(c) : invalidMutationSession(c);
    const blockedAfterWrite = await explain(current, assessFood(current, input));
    if (blockedAfterWrite) return blockedAfterWrite;
    if (input.foodOrders && current.foodJson !== row.foodJson) {
      return apiError(c, 409, 'STALE_REVISION', 'เมนูอาหารเปลี่ยนแล้ว กรุณาตรวจสอบข้อมูลล่าสุด');
    }
    if (responsePaymentChanged(row, input, food) && (
      current.enablePaymentTracking !== row.enablePaymentTracking
      || (['isPaid', 'paymentRevision', 'paymentUpdatedAt', 'paymentResetAt'] as const)
        .some((key) => current.own?.[key] !== row.own?.[key])
    )) {
      return apiError(c, 409, 'STALE_REVISION', 'ข้อมูลการชำระเงินเปลี่ยนแล้ว กรุณาตรวจสอบข้อมูลล่าสุด');
    }
    throw error;
  }
}

type LifecycleAction = 'close' | 'reopen' | 'complete' | 'cancel';

const lifecycleTransitions = {
  close: { from: ['PUBLISHED'], to: 'CLOSED', analytics: 'event_closed' },
  reopen: { from: ['CLOSED'], to: 'PUBLISHED', analytics: 'event_reopened' },
  complete: { from: ['CLOSED'], to: 'COMPLETED', analytics: 'event_completed' },
  cancel: { from: ['DRAFT', 'PUBLISHED', 'CLOSED'], to: 'CANCELLED', analytics: undefined },
} as const satisfies Record<LifecycleAction, { from: readonly EventStatus[]; to: EventStatus; analytics?: ProductEventName }>;

function invalidLifecycleTransition(c: Context<ApiEnv>) {
  return apiError(c, 409, 'INVALID_TRANSITION', 'สถานะนัดหมายเปลี่ยนแล้ว กรุณาตรวจสอบข้อมูลล่าสุด');
}

function invalidReopenDeadline(c: Context<ApiEnv>) {
  return apiError(c, 422, 'VALIDATION_FAILED', 'กรุณาตรวจสอบกำหนดปิดรับคำตอบ', {
    deadline: 'กรุณาระบุกำหนดปิดรับในอนาคต หรือล้างกำหนดเดิม',
  });
}

function lifecycleWriteTarget(eventId: string, actorId: string, expectedRevision: number) {
  return and(eq(events.id, eventId), eq(events.organizerId, actorId),
    eq(events.revision, expectedRevision), lt(events.revision, Number.MAX_SAFE_INTEGER));
}

function editDenied(c: Context<ApiEnv>) {
  return apiError(c, 403, 'FORBIDDEN', 'คุณไม่มีสิทธิ์แก้ไขนัดหมายนี้');
}

function unpaidGoingAccounts(db: DrizzleD1Database) {
  const count = db.select({ total: sql<number>`count(*)` }).from(eventResponses).where(and(
    eq(eventResponses.eventId, events.id), eq(eventResponses.rsvpStatus, 'GOING'), eq(eventResponses.isPaid, false),
  ));
  return sql<number>`case when ${events.enablePaymentTracking} then (${count}) else 0 end`;
}

function completionConfirmationRequired(c: Context<ApiEnv>, unpaidAccountCount: number) {
  return c.json({ error: {
    code: 'COMPLETION_CONFIRMATION_REQUIRED',
    message: 'ยังมีบัญชีที่ไม่แจ้งว่าจ่าย กรุณาตรวจสอบก่อนยืนยันให้นัดหมายเสร็จสิ้น',
    requestId: c.get('requestId'),
    fields: {},
    unpaidAccountCount,
  } }, 409);
}

function transitionEvent(action: LifecycleAction) {
  return async (c: Context<ApiEnv>) => {
    const actorId = c.get('session').user.id;
    const id = c.req.param('id') ?? '';
    const event = await readAccessibleEvent(c.env.DB, id, actorId);
    if (!event) return notFound(c);
    if (event.organizerId !== actorId) return editDenied(c);

    const body = await readEventInput(c);
    if (!body || !isRevision(body.expectedRevision)) return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
    const { expectedRevision, ...changes } = body;
    const keys = Object.keys(changes);
    const count = changes.confirmUnpaid;
    const confirmUnpaid = isRevision(count) && count > 0 ? count : undefined;
    const validInput = action === 'reopen' ? keys.length === 1 && keys[0] === 'deadline'
      : keys.length === 0 || (action === 'complete' && keys.length === 1 && confirmUnpaid !== undefined);
    if (!validInput) return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
    const deadline = changes.deadline === null ? null : utcDate(changes.deadline);
    if (action === 'reopen' && deadline === undefined) return invalidReopenDeadline(c);

    const db = drizzle(c.env.DB);
    const currentSession = currentMutationSession(c, db);
    const rule = lifecycleTransitions[action];
    const unpaid = unpaidGoingAccounts(db);
    const write = db.update(events).set({
      status: rule.to,
      responseDeadline: action === 'reopen' ? deadline : undefined,
      completedAt: action === 'complete' ? writeTime : undefined,
      cancelledAt: action === 'cancel' ? writeTime : undefined,
      updatedAt: writeTime,
      revision: sql`${events.revision} + 1`,
    }).where(and(
      lifecycleWriteTarget(id, actorId, expectedRevision),
      exists(currentSession),
      action === 'close' ? openResponsePredicate()
        : action === 'cancel' ? inArray(events.status, rule.from) : effectivelyClosedEvent(),
      typeof deadline === 'number' ? sql`${deadline} > ${writeTime}` : undefined,
      action === 'complete' ? inArray(unpaid, confirmUnpaid === undefined ? [0] : [0, confirmUnpaid]) : undefined,
    )).returning(accessibleEventColumns);

    // Use the same D1 snapshot for the guarded completion and any refreshed warning count.
    const completionState = db.select({ ...accessibleEventColumns, unpaidAccountCount: unpaid })
      .from(events).where(and(eq(events.id, id), canReadEvent(db, actorId)));
    const [[saved], [review], [session]] = action === 'complete'
      ? await db.batch([write, completionState, currentSession])
      : [await write, [], []] as const;
    if (saved) {
      if (rule.analytics) recordProductEvent(c.get('productAnalytics'), rule.analytics);
      return canonicalEventResponse(c, saved, actorId);
    }

    if (!(action === 'complete' ? session : await currentSession.get())) return invalidMutationSession(c);
    const current = action === 'complete' ? review : await readAccessibleEvent(c.env.DB, id, actorId);
    if (!current) return notFound(c);
    if (current.organizerId !== actorId) return editDenied(c);
    if (current.revision !== expectedRevision || current.revision >= Number.MAX_SAFE_INTEGER) return staleOrganizerEdit(c);
    const now = Date.now();
    const from: readonly EventStatus[] = rule.from;
    if (!from.includes(effectiveStatus(current.status, current.responseDeadline, now))) return invalidLifecycleTransition(c);
    if (typeof deadline === 'number' && deadline <= now) return invalidReopenDeadline(c);
    if (review && review.unpaidAccountCount > 0) return completionConfirmationRequired(c, review.unpaidAccountCount);
    return invalidLifecycleTransition(c);
  };
}

const closedEditFields = new Set([
  'title', 'description', 'eventDateTime', 'locationName', 'locationUrl', 'restaurantContact', 'responseDeadline',
]);

async function updateClosedEvent(c: Context<ApiEnv>, event: AccessibleEvent, actorId: string) {
  if (effectiveStatus(event.status, event.responseDeadline, Date.now()) !== 'CLOSED') return invalidLifecycleTransition(c);
  const body = await readEventInput(c);
  if (!body) return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
  const { expectedRevision, restaurantContact, ...changes } = body;
  const keys = Object.keys(body).filter((key) => key !== 'expectedRevision');
  if (!isRevision(expectedRevision) || !keys.length || keys.some((key) => !closedEditFields.has(key))) {
    return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
  }
  const { input, fields } = validateDraft(changes, undefined, false);
  const restaurant = validateRestaurant('restaurantContact' in body ? { restaurantContact } : {});
  if (Object.keys(fields).length || Object.keys(restaurant.fields).length) {
    return apiError(c, 422, 'VALIDATION_FAILED', 'กรุณาตรวจสอบข้อมูลนัดหมาย', { ...fields, ...restaurant.fields });
  }

  const db = drizzle(c.env.DB);
  const currentSession = currentMutationSession(c, db);
  const [saved] = await db.update(events).set({
    ...input,
    ...restaurant.input,
    status: 'CLOSED',
    updatedAt: writeTime,
    revision: sql`${events.revision} + 1`,
  }).where(and(
    lifecycleWriteTarget(event.id, actorId, expectedRevision),
    exists(currentSession),
    effectivelyClosedEvent(),
  )).returning(accessibleEventColumns);
  if (saved) return canonicalEventResponse(c, saved, actorId);
  if (!(await currentSession.get())) return invalidMutationSession(c);
  const current = await readAccessibleEvent(c.env.DB, event.id, actorId);
  if (!current) return notFound(c);
  if (current.organizerId !== actorId) return editDenied(c);
  return current.revision !== expectedRevision || current.revision >= Number.MAX_SAFE_INTEGER
    ? staleOrganizerEdit(c) : invalidLifecycleTransition(c);
}

async function duplicateEvent(c: Context<ApiEnv>) {
  const sourceId = c.req.param('id') ?? '';
  const actorId = c.get('session').user.id;
  const source = await readAccessibleEvent(c.env.DB, sourceId, actorId);
  if (!source) return notFound(c);
  const forbidden = () => apiError(c, 403, 'FORBIDDEN', 'คุณไม่มีสิทธิ์ทำสำเนานัดหมายนี้');
  if (source.organizerId !== actorId) return forbidden();

  const key = c.req.header('Idempotency-Key');
  const body = await readEventInput(c);
  if (!body || !isRevision(body.expectedRevision) || Object.keys(body).length !== 1
    || (key !== undefined && !idempotencyKeyFormat.test(key))) {
    return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
  }

  const { expectedRevision } = body;
  const [id, requestHash] = key ? await Promise.all([
    keyedEventId(['gathering:event-draft:duplicate:v1', actorId, sourceId, key]),
    sha256(JSON.stringify({ expectedRevision })),
  ]) : [crypto.randomUUID(), null];

  const db = drizzle(c.env.DB);
  const currentSession = currentMutationSession(c, db);
  const destination = and(eq(events.id, id), eq(events.organizerId, actorId), eq(events.sourceEventId, sourceId));
  const ownedSource = db.select({ id: events.id }).from(events)
    .where(and(eq(events.id, sourceId), eq(events.organizerId, actorId)));
  const priorCopy = db.select({ ...accessibleEventColumns, requestHash: events.createRequestHash })
    .from(events).where(and(destination, exists(ownedSource), exists(currentSession)));
  async function replay() {
    if (!key) return;
    const prior = await priorCopy.get();
    if (!prior) return;
    const { requestHash: storedHash, ...event } = prior;
    if (storedHash !== requestHash) {
      return apiError(c, 409, 'IDEMPOTENCY_CONFLICT', 'คำขอทำสำเนานี้ถูกใช้กับข้อมูลอื่นแล้ว');
    }
    return c.json({ data: { ...canonicalEventView(event, actorId), canonicalPath: canonicalEventPath(event.id) } });
  }

  const existing = await replay();
  if (existing) return existing;
  if (source.revision !== expectedRevision) {
    if (!(await currentSession.get())) return invalidMutationSession(c);
    return staleOrganizerEdit(c);
  }

  try {
    const [, [copy]] = await db.batch(duplicateStatements(db, { id, sourceId, actorId, expectedRevision, requestHash },
      exists(currentSession)));
    if (!copy) throw new Error('Duplicate batch returned no draft');
    recordProductEvent(c.get('productAnalytics'), 'event_duplicated');
    return c.json({ data: draftEventView(copy) }, 201);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('CHECK constraint failed: mutation_guards_ok')) throw error;
    if (!(await currentSession.get())) return invalidMutationSession(c);
    const current = await readAccessibleEvent(c.env.DB, sourceId, actorId);
    if (!current) return notFound(c);
    if (current.organizerId !== actorId) return forbidden();
    const existing = await replay();
    if (existing) return existing;
    if (current.revision !== expectedRevision) return staleOrganizerEdit(c);
    throw error;
  }
}

async function publishEvent(c: Context<ApiEnv>) {
  const body = await readEventInput(c);
  if (!body || !isRevision(body.expectedRevision) || Object.keys(body).length !== 1) {
    return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
  }
  const { expectedRevision } = body;
  const id = c.req.param('id') ?? '';
  const actorId = c.get('session').user.id;
  const db = drizzle(c.env.DB);
  const currentSession = currentMutationSession(c, db);
  for (let attempt = 0; attempt < 3; attempt++) {
    const random = crypto.getRandomValues(new Uint8Array(24));
    const shareToken = btoa(String.fromCharCode(...random)).replaceAll('+', '-').replaceAll('/', '_');
    const occupied = db.select({ id: events.id }).from(events).where(eq(events.shareToken, shareToken));
    const [published] = await db.update(events).set({
      status: 'PUBLISHED',
      shareToken,
      publishedAt: writeTime,
      updatedAt: writeTime,
      revision: sql`${events.revision} + 1`,
    }).where(and(
      ownedDraft(id, actorId),
      eq(events.revision, expectedRevision),
      lt(events.revision, Number.MAX_SAFE_INTEGER),
      publicationRequirements(db),
      exists(currentSession),
      notExists(occupied),
    )).returning(accessibleEventColumns);
    if (published) {
      recordProductEvent(c.get('productAnalytics'), 'event_published');
      return c.json({ data: {
        event: canonicalEventView(published, actorId),
        invitationPath: '/e/' + shareToken,
      } });
    }

    if (!(await currentSession.get())) return invalidMutationSession(c);
    const rows = await draftSnapshot(db, id, actorId);
    const draft = rows[0];
    if (!draft) {
      const current = await readAccessibleEvent(c.env.DB, id, actorId);
      if (!current || current.organizerId !== actorId) return notFound(c);
      if (current.revision !== expectedRevision) return staleOrganizerEdit(c);
      return apiError(c, 409, 'INVALID_TRANSITION', 'นัดหมายนี้เผยแพร่แบบร่างไม่ได้');
    }
    if (draft.revision !== expectedRevision) return staleOrganizerEdit(c);
    const fields = publicationFields(draft, rows.some(({ menuItem }) => menuItem !== null));
    if (Object.keys(fields).length) {
      return apiError(c, 422, 'PUBLISH_VALIDATION_FAILED', 'กรุณาตรวจสอบข้อมูลก่อนเผยแพร่', fields);
    }
    if (!(await occupied.get())) break;
  }
  return apiError(c, 500, 'INTERNAL_ERROR', 'เผยแพร่นัดหมายไม่สำเร็จ กรุณาลองอีกครั้ง');
}

function invitationEligibility(db: DrizzleD1Database, actorId: string) {
  const published = isNotNull(events.publishedAt);
  const grantsNewAccess = inArray(events.status, ['PUBLISHED', 'CLOSED', 'CANCELLED']);
  return {
    grant: and(published, grantsNewAccess),
    resolve: and(published, or(grantsNewAccess, and(eq(events.status, 'COMPLETED'), canReadEvent(db, actorId)))),
  };
}

async function shareEvent(c: Context<ApiEnv>) {
  const db = drizzle(c.env.DB);
  const actorId = c.get('session').user.id;
  const event = await db.select({
    status: events.status,
    publishedAt: events.publishedAt,
    shareToken: events.shareToken,
    title: events.title,
    eventDatetime: events.eventDatetime,
    locationName: events.locationName,
    locationUrl: events.locationUrl,
    restaurantName: events.restaurantName,
    restaurantMapUrl: events.restaurantMapUrl,
    enableFoodOrdering: events.enableFoodOrdering,
  }).from(events).where(and(
    eq(events.id, c.req.param('id') ?? ''), canReadEvent(db, actorId), invitationEligibility(db, actorId).resolve,
  )).get();
  if (!event) return notFound(c);
  const invitationPath = existingInvitationPath(event);
  if (!invitationPath) return notFound(c);
  return c.json({ data: {
    invitationPath,
    title: event.title,
    eventDateTime: eventDateTimeIso(event.eventDatetime),
    locationName: publicationLocation(event),
  } });
}

function invitationQueries(db: DrizzleD1Database, token: string, actorId: string) {
  const tokenMatches = eq(events.shareToken, token);
  const { grant, resolve } = invitationEligibility(db, actorId);
  return {
    grantEligible: and(tokenMatches, grant),
    resolve: db.select({ id: events.id }).from(events).where(and(tokenMatches, resolve)),
  };
}

function invitationDestination(c: Context<ApiEnv>, event: { id: string } | undefined) {
  if (!event) return notFound(c);
  return c.json({ data: { eventId: event.id, canonicalPath: canonicalEventPath(event.id) } });
}

function rejectInviteBody(c: Context<ApiEnv>) {
  return apiError(c, 400, 'INVALID_REQUEST', 'คำขอไม่ถูกต้อง');
}

const requireEmptyInviteBody = bodyLimit({ maxSize: 0, onError: rejectInviteBody });

export const eventRoutes = new Hono<ApiEnv>()
  .get('/', requireSession, listEvents)
  .post('/', requireAuthenticatedMutation, limitEventBody, createEventDraft)
  .get('/share/:token', requireSession, async (c) => {
    const token = c.req.param('token');
    if (!isInvitationPath('/e/' + token)) return notFound(c);
    const { resolve } = invitationQueries(drizzle(c.env.DB), token, c.get('session').user.id);
    return invitationDestination(c, await resolve.get());
  })
  .post('/share/:token/access', requireAuthenticatedMutation, requireEmptyInviteBody, async (c) => {
    if ((await c.req.arrayBuffer()).byteLength > 0) return rejectInviteBody(c);
    const token = c.req.param('token');
    if (!isInvitationPath('/e/' + token)) return notFound(c);

    const db = drizzle(c.env.DB);
    const actorId = c.get('session').user.id;
    const grantedAt = Date.now();
    const { grantEligible, resolve } = invitationQueries(db, token, actorId);
    const grant = db.insert(eventAccess).select(db.select({
      eventId: events.id,
      userId: sql<string>`${actorId}`.as('user_id'),
      grantedAt: sql<number>`${grantedAt}`.as('granted_at'),
    }).from(events).where(grantEligible)).onConflictDoNothing({
      target: [eventAccess.eventId, eventAccess.userId],
    });
    // Resolve in the same transaction so a concurrent status change cannot separate the decision from the grant.
    const [, [event]] = await db.batch([grant, resolve]);
    return invitationDestination(c, event);
  })
  .get('/:id', requireSession, async (c) => {
    const actorId = c.get('session').user.id;
    const event = await readAccessibleEvent(c.env.DB, c.req.param('id'), actorId);
    return event ? canonicalEventResponse(c, event, actorId) : notFound(c);
  })
  .get('/:id/my-response', requireSession, readOwnResponse)
  .get('/:id/dashboard', requireSession, readDashboard)
  .get('/:id/summary', requireSession, readEventSummary)
  .post('/:id/my-response/preview', requireAuthenticatedMutation, limitEventBody, saveOwnResponse)
  .put('/:id/my-response', requireAuthenticatedMutation, limitConfirmedEventBody(true), saveOwnResponse)
  .patch('/:id/my-payment', requireAuthenticatedMutation, limitEventBody, saveOwnPayment)
  .patch('/:id', requireAuthenticatedMutation, limitEventBody, async (c) => {
    const actorId = c.get('session').user.id;
    const event = await readAccessibleEvent(c.env.DB, c.req.param('id'), actorId);
    if (!event) return notFound(c);
    if (event.organizerId !== actorId) return editDenied(c);
    return event.status === 'DRAFT' ? updateEventDraft(c, event) : updateClosedEvent(c, event, actorId);
  })
  .patch('/:id/restaurant', requireAuthenticatedMutation, limitEventBody, updateRestaurant)
  .get('/:id/preview', requireSession, previewEvent)
  .post('/:id/publish', requireAuthenticatedMutation, limitEventBody, publishEvent)
  .post('/:id/close', requireAuthenticatedMutation, limitEventBody, transitionEvent('close'))
  .post('/:id/reopen', requireAuthenticatedMutation, limitEventBody, transitionEvent('reopen'))
  .post('/:id/complete', requireAuthenticatedMutation, limitEventBody, transitionEvent('complete'))
  .post('/:id/cancel', requireAuthenticatedMutation, limitEventBody, transitionEvent('cancel'))
  .post('/:id/duplicate', requireAuthenticatedMutation, limitEventBody, duplicateEvent)
  .get('/:id/share', requireSession, shareEvent)
  .get('/:id/menu', requireSession, listEventMenu)
  .post('/:id/menu', requireAuthenticatedMutation, limitEventBody, changeEventMenu)
  .post('/:id/menu/:menuId/preview', requireAuthenticatedMutation, limitEventBody, changeEventMenu)
  .patch('/:id/menu/:menuId', requireAuthenticatedMutation, limitConfirmedEventBody(), changeEventMenu);
