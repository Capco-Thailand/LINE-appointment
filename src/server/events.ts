import { and, eq, exists, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { apiError, notFound, type ApiEnv } from './api.ts';
import { requireAuthenticatedMutation, requireSession } from './auth/session.ts';
import { eventAccess, events } from './db/schema.ts';

const shareTokenFormat = /^[A-Za-z0-9_-]{1,256}$/;

function hasEventGrant(db: DrizzleD1Database, actorId: string) {
  return exists(db.select({ eventId: eventAccess.eventId }).from(eventAccess)
    .where(and(eq(eventAccess.eventId, events.id), eq(eventAccess.userId, actorId))));
}

export function readAccessibleEvent(database: ApiEnv['Bindings']['DB'], eventId: string, actorId: string) {
  const db = drizzle(database);
  return db.select({
    id: events.id,
    organizerId: events.organizerId,
    title: events.title,
    description: events.description,
    eventDateTime: events.eventDatetime,
    responseDeadline: events.responseDeadline,
    status: events.status,
    revision: events.revision,
  }).from(events).where(and(eq(events.id, eventId), or(
    eq(events.organizerId, actorId),
    and(
      ne(events.status, 'DRAFT'),
      or(ne(events.status, 'CANCELLED'), isNotNull(events.publishedAt)),
      hasEventGrant(db, actorId),
    ),
  ))).get();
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
  return c.json({ data: { eventId: event.id, canonicalPath: '/events/' + encodeURIComponent(event.id) } });
}

function rejectInviteBody(c: Context<ApiEnv>) {
  return apiError(c, 400, 'INVALID_REQUEST', 'คำขอไม่ถูกต้อง');
}

const requireEmptyInviteBody = bodyLimit({ maxSize: 0, onError: rejectInviteBody });

export const eventRoutes = new Hono<ApiEnv>()
  .get('/:id', requireSession, async (c) => {
    const actorId = c.get('session').user.id;
    const event = await readAccessibleEvent(c.env.DB, c.req.param('id'), actorId);
    if (!event) return notFound(c);
    const { organizerId, eventDateTime, responseDeadline, ...details } = event;
    const effectiveStatus = event.status === 'PUBLISHED' && responseDeadline !== null && responseDeadline <= Date.now()
      ? 'CLOSED' : event.status;
    return c.json({ data: {
      ...details,
      eventDateTime: eventDateTime === null ? null : new Date(eventDateTime).toISOString(),
      effectiveStatus,
      viewerRole: organizerId === actorId ? 'organizer' : 'participant',
      allowedActions: [],
    } });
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
