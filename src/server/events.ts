import { and, asc, desc, eq, exists, gt, gte, inArray, isNotNull, isNull, lt, ne, notExists, or, sql } from 'drizzle-orm';
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { apiError, notFound, type ApiEnv } from './api.ts';
import { requireAuthenticatedMutation, requireSession } from './auth/session.ts';
import { isEventView, type EventCardPage, type EventStatus, type EventView } from '../shared/my-events.ts';
import { eventAccess, eventResponses, events, menuItems, mutationGuards } from './db/schema.ts';
import { canonicalEventPath } from '../shared/return-to.ts';
import { createEventDraft, draftColumns, draftEventView, eventDateTimeIso, updateEventDraft } from './event-drafts.ts';
import { idempotencyKeyFormat, invalidRequest, isRevision, limitEventBody, readEventInput, sha256 } from './event-input.ts';
import { restaurantColumns, restaurantKeys, validateRestaurant } from './event-restaurant.ts';
import { editableMenuItem, menuColumns, menuKeys, menuView, scopedMenuItem, validateMenu } from './event-menu.ts';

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

function effectiveStatus(status: EventStatus, responseDeadline: number | null, now: number): EventStatus {
  return status === 'PUBLISHED' && responseDeadline !== null && responseDeadline <= now
    ? 'CLOSED' : status;
}

function canManageRestaurantMenu(status: EventStatus) {
  return status === 'DRAFT' || status === 'PUBLISHED';
}

function writableEvent(eventId: string, actorId: string, revision: number) {
  return and(
    eq(events.id, eventId),
    eq(events.organizerId, actorId),
    eq(events.revision, revision),
    or(eq(events.status, 'DRAFT'), and(eq(events.status, 'PUBLISHED'), or(
      isNull(events.responseDeadline), gt(events.responseDeadline, sql`round(unixepoch('subsec') * 1000)`),
    ))),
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
  const key = creating ? c.req.header('Idempotency-Key') : undefined;
  if (key !== undefined && !idempotencyKeyFormat.test(key)) return apiError(c, 400, 'INVALID_REQUEST', invalidRequest);
  const edit = await readOrganizerEdit(c, menuKeys, key !== undefined);
  if (edit.error) return edit.error;
  const { actorId, event, expectedRevision, changes } = edit;
  const { input, fields } = validateMenu(changes, creating);
  if (Object.keys(fields).length) return apiError(c, 422, 'VALIDATION_FAILED', 'กรุณาตรวจสอบข้อมูลเมนู', fields);

  const db = drizzle(c.env.DB);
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
    creating ? undefined : exists(editableMenuItem(db, event.id, menuId, input.priceSatang)),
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
      .where(scopedMenuItem(event.id, menuId)).returning(menuColumns);
  const guardRow = eq(mutationGuards.operationId, operationId);
  // An ignored write must roll back the batch just like a failed precondition.
  const checkLastWrite = () => db.update(mutationGuards).set({ ok: sql`changes()` }).where(guardRow);
  try {
    const [, [item], , [saved]] = await db.batch([
      db.insert(mutationGuards).values({ operationId, ok: exists(guard) }),
      writeItem,
      checkLastWrite(),
      db.update(events).set({ revision: sql`${events.revision} + 1`, updatedAt: now })
        .where(eq(events.id, event.id)).returning({ revision: events.revision }),
      checkLastWrite(),
      db.delete(mutationGuards).where(guardRow),
    ]);
    if (!item || !saved) throw new Error('Menu batch returned no saved row');
    return c.json({ data: { item: menuView(item), revision: saved.revision } }, menuId === undefined ? 201 : 200);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('CHECK constraint failed: mutation_guards_ok')) throw error;
    const replay = await replayCreate();
    if (replay) return replay;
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
      const priceAllowed = await db.select({ id: events.id }).from(events).where(and(
        eq(events.id, event.id), exists(editableMenuItem(db, event.id, menuId, input.priceSatang)),
      )).get();
      if (!priceAllowed) return apiError(c, 409, 'PRICE_AFFECTS_PAYMENT', 'เปลี่ยนราคาไม่ได้ เนื่องจากมีรายการสั่งซื้อที่ใช้ราคานี้');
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

export function readAccessibleEvent(database: ApiEnv['Bindings']['DB'], eventId: string, actorId: string) {
  const db = drizzle(database);
  return db.select({
    id: events.id,
    organizerId: events.organizerId,
    ...draftColumns,
    ...restaurantColumns,
    status: events.status,
    revision: events.revision,
  }).from(events).where(and(eq(events.id, eventId), canReadEvent(db, actorId))).get();
}

function invitationQueries(db: DrizzleD1Database, token: string, actorId: string) {
  const publishedInvite = and(eq(events.shareToken, token), isNotNull(events.publishedAt));
  const grantsNewAccess = inArray(events.status, ['PUBLISHED', 'CLOSED', 'CANCELLED']);
  const resolve = db.select({ id: events.id }).from(events).where(and(publishedInvite, or(
    grantsNewAccess,
    and(eq(events.status, 'COMPLETED'), or(eq(events.organizerId, actorId), hasEventGrant(db, actorId))),
  )));
  return { grantEligible: and(publishedInvite, grantsNewAccess), resolve };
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
  .get('/:id', requireSession, async (c) => {
    const actorId = c.get('session').user.id;
    const event = await readAccessibleEvent(c.env.DB, c.req.param('id'), actorId);
    if (!event) return notFound(c);
    const { organizerId, status, ...details } = event;
    if (status === 'DRAFT' && organizerId === actorId) return c.json({ data: draftEventView(details) });
    const { id, title, description, revision, eventDatetime, responseDeadline,
      restaurantName, restaurantAddress, restaurantMapUrl, restaurantContact } = details;
    const organizer = organizerId === actorId;
    const effective = effectiveStatus(status, responseDeadline, Date.now());
    return c.json({ data: {
      id, title, description, revision, status,
      eventDateTime: eventDateTimeIso(eventDatetime),
      effectiveStatus: effective,
      viewerRole: organizer ? 'organizer' : 'participant',
      allowedActions: organizer && canManageRestaurantMenu(effective) ? ['manageRestaurantMenu'] : [],
      ...(organizer ? { restaurantName, restaurantAddress, restaurantMapUrl, restaurantContact } : {}),
    } });
  })
  .patch('/:id', requireAuthenticatedMutation, limitEventBody, async (c) => {
    const actorId = c.get('session').user.id;
    const event = await readAccessibleEvent(c.env.DB, c.req.param('id'), actorId);
    if (!event) return notFound(c);
    if (event.organizerId !== actorId) return apiError(c, 403, 'FORBIDDEN', 'คุณไม่มีสิทธิ์แก้ไขนัดหมายนี้');
    if (event.status !== 'DRAFT') return apiError(c, 409, 'INVALID_TRANSITION', 'นัดหมายนี้แก้ไขแบบร่างไม่ได้');
    return updateEventDraft(c, event);
  })
  .patch('/:id/restaurant', requireAuthenticatedMutation, limitEventBody, updateRestaurant)
  .get('/share/:token', requireSession, async (c) => {
    const token = c.req.param('token');
    if (!shareTokenFormat.test(token)) return notFound(c);
    const { resolve } = invitationQueries(drizzle(c.env.DB), token, c.get('session').user.id);
    return invitationDestination(c, await resolve.get());
  })
  .get('/:id/menu', requireSession, listEventMenu)
  .post('/:id/menu', requireAuthenticatedMutation, limitEventBody, changeEventMenu)
  .patch('/:id/menu/:menuId', requireAuthenticatedMutation, limitEventBody, changeEventMenu)
  .post('/share/:token/access', requireAuthenticatedMutation, requireEmptyInviteBody, async (c) => {
    if ((await c.req.arrayBuffer()).byteLength > 0) return rejectInviteBody(c);
    const token = c.req.param('token');
    if (!shareTokenFormat.test(token)) return notFound(c);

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
  });
