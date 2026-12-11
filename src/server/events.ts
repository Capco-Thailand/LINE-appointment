import { and, asc, desc, eq, exists, gt, inArray, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { apiError, notFound, type ApiEnv } from './api.ts';
import { requireAuthenticatedMutation, requireSession } from './auth/session.ts';
import { isEventView, type EventCardPage, type EventStatus, type EventView } from '../shared/my-events.ts';
import { eventAccess, eventResponses, events } from './db/schema.ts';
import { canonicalEventPath } from '../shared/return-to.ts';
import { createEventDraft, draftColumns, draftEventView, eventDateTimeIso, limitDraftBody, updateEventDraft } from './event-drafts.ts';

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
  .post('/', requireAuthenticatedMutation, limitDraftBody, createEventDraft)
  .get('/:id', requireSession, async (c) => {
    const actorId = c.get('session').user.id;
    const event = await readAccessibleEvent(c.env.DB, c.req.param('id'), actorId);
    if (!event) return notFound(c);
    const { organizerId, status, ...details } = event;
    if (status === 'DRAFT' && organizerId === actorId) return c.json({ data: draftEventView(details) });
    const { id, title, description, revision, eventDatetime, responseDeadline } = details;
    return c.json({ data: {
      id, title, description, revision, status,
      eventDateTime: eventDateTimeIso(eventDatetime),
      effectiveStatus: effectiveStatus(status, responseDeadline, Date.now()),
      viewerRole: organizerId === actorId ? 'organizer' : 'participant',
      allowedActions: [],
    } });
  })
  .patch('/:id', requireAuthenticatedMutation, limitDraftBody, async (c) => {
    const actorId = c.get('session').user.id;
    const event = await readAccessibleEvent(c.env.DB, c.req.param('id'), actorId);
    if (!event) return notFound(c);
    if (event.organizerId !== actorId) return apiError(c, 403, 'FORBIDDEN', 'คุณไม่มีสิทธิ์แก้ไขนัดหมายนี้');
    if (event.status !== 'DRAFT') return apiError(c, 409, 'INVALID_TRANSITION', 'นัดหมายนี้แก้ไขแบบร่างไม่ได้');
    return updateEventDraft(c, event);
  })
  .get('/share/:token', requireSession, async (c) => {
    const token = c.req.param('token');
    if (!shareTokenFormat.test(token)) return notFound(c);
    const { resolve } = invitationQueries(drizzle(c.env.DB), token, c.get('session').user.id);
    return invitationDestination(c, await resolve.get());
  })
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
