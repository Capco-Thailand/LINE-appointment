import { and, eq, exists, inArray, isNotNull, isNull, lt, ne, not, notExists, or, sql, type SQL } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type { OwnResponseView, RsvpInput } from '../shared/event-response.ts';
import { eventResponses, events, foodOrders, mutationGuards } from './db/schema.ts';
import { eventDateTimeIso } from './event-drafts.ts';
import { effectiveStatus, openResponsePredicate, writeTime } from './event-lifecycle.ts';
import { publicationLocation } from './event-publication.ts';

const maxSafe = Number.MAX_SAFE_INTEGER;
export const maxResponseVersion = 8_640_000_000_000_000;

export function ownResponseQueries(db: DrizzleD1Database, eventId: string, actorId: string, access: SQL | undefined) {
  const eventScope = and(eq(events.id, eventId), access);
  const own = and(eq(eventResponses.eventId, eventId), eq(eventResponses.userId, actorId));
  const joinOwn = db.select({ id: events.id }).from(events).leftJoin(eventResponses, own);
  const going = and(eq(eventResponses.eventId, eventId), eq(eventResponses.rsvpStatus, 'GOING'));
  // Positive integer counts are exact up to maxSafe. TOTAL also lets us detect an
  // oversized legacy total without overflowing SQLite's signed integer SUM.
  const total = db.select({ value: sql<number>`total(${eventResponses.guestCount})` }).from(eventResponses).where(going);
  const others = db.select({ value: sql<number>`total(${eventResponses.guestCount})` }).from(eventResponses)
    .where(and(going, ne(eventResponses.userId, actorId)));
  const accounts = db.select({ value: sql<number>`count(*)` }).from(eventResponses).where(going);
  const orderQuery = (goingOnly: boolean) => db.select({ id: foodOrders.id }).from(foodOrders)
    .innerJoin(eventResponses, eq(eventResponses.id, foodOrders.responseId))
    .where(and(own, goingOnly ? eq(eventResponses.rsvpStatus, 'GOING') : undefined));
  const hasOrders = exists(orderQuery(false));
  const snapshot = (session?: SQL) => db.select({
    now: writeTime,
    status: events.status,
    revision: events.revision,
    eventDateTime: events.eventDatetime,
    locationName: events.locationName,
    locationUrl: events.locationUrl,
    restaurantName: events.restaurantName,
    restaurantMapUrl: events.restaurantMapUrl,
    enableFoodOrdering: events.enableFoodOrdering,
    responseDeadline: events.responseDeadline,
    allowAdditionalGuests: events.allowAdditionalGuests,
    maxGuestsPerResponse: events.maxGuestsPerResponse,
    maxParticipants: events.maxParticipants,
    goingCount: sql<number>`(${total})`,
    otherPeople: sql<number>`(${others})`,
    goingAccountCount: sql<number>`(${accounts})`,
    own: {
      rsvpStatus: eventResponses.rsvpStatus,
      guestCount: eventResponses.guestCount,
      createdAt: eventResponses.createdAt,
      updatedAt: eventResponses.updatedAt,
      isPaid: eventResponses.isPaid,
    },
    hasOrders: hasOrders.mapWith(Boolean),
    enablePaymentTracking: events.enablePaymentTracking,
  }).from(events).leftJoin(eventResponses, own).where(and(eventScope, session));

  function write(input: RsvpInput, session: SQL) {
    const { rsvpStatus, guestCount, expectedRevision, confirmOrderRemoval } = input;
    const leaving = rsvpStatus !== 'GOING';
    const departure = eq(eventResponses.rsvpStatus, 'GOING');
    const revisionMatches = expectedRevision === null ? isNull(eventResponses.id) : eq(eventResponses.updatedAt, expectedRevision);
    const needsPaymentReset = and(isNotNull(eventResponses.id), leaving ? departure
      : and(not(departure), or(hasOrders, eq(eventResponses.isPaid, true))));
    const canSave = joinOwn.where(and(
      eventScope,
      session,
      openResponsePredicate(),
      revisionMatches,
      or(isNull(eventResponses.id), ne(eventResponses.rsvpStatus, rsvpStatus), ne(eventResponses.guestCount, guestCount)),
      lt(events.revision, maxSafe),
      or(isNull(eventResponses.id), lt(eventResponses.updatedAt, maxResponseVersion)),
      leaving ? undefined : or(eq(events.allowAdditionalGuests, true), sql`${guestCount} = 1`),
      leaving ? undefined : or(isNull(events.maxGuestsPerResponse), sql`${guestCount} <= ${events.maxGuestsPerResponse}`),
      leaving ? undefined : sql`(${others}) <= min(coalesce(${events.maxParticipants}, ${maxSafe}), ${maxSafe}) - ${guestCount}`,
      or(eq(events.enablePaymentTracking, false), not(needsPaymentReset!)),
      leaving && !confirmOrderRemoval ? notExists(orderQuery(true)) : undefined,
    ));

    const operationId = crypto.randomUUID();
    const guard = eq(mutationGuards.operationId, operationId);
    const checkWrite = () => db.update(mutationGuards).set({ ok: sql`changes()` }).where(guard);
    const departingResponses = db.select({ id: eventResponses.id }).from(eventResponses).where(and(own, departure));
    const clearOrders = leaving && confirmOrderRemoval;
    return db.batch([
      db.insert(mutationGuards).values({ operationId, ok: exists(canSave) }),
      db.delete(foodOrders).where(clearOrders ? inArray(foodOrders.responseId, departingResponses) : sql`0`),
      db.update(mutationGuards).set({ ok: clearOrders ? notExists(orderQuery(true)) : 1 }).where(guard),
      db.insert(eventResponses).values({
        id: crypto.randomUUID(), eventId, userId: actorId, rsvpStatus, guestCount,
        createdAt: writeTime, updatedAt: writeTime,
      }).onConflictDoUpdate({
        target: [eventResponses.eventId, eventResponses.userId],
        set: { rsvpStatus, guestCount, updatedAt: sql`max(${eventResponses.updatedAt} + 1, ${writeTime})` },
      }),
      checkWrite(),
      db.update(events).set({ revision: sql`${events.revision} + 1`, updatedAt: writeTime })
        .where(and(eventScope, session, openResponsePredicate())),
      checkWrite(),
      db.delete(mutationGuards).where(guard),
      snapshot(),
    ]).then(([, , , , , , , , saved]) => saved);
  }

  return { snapshot, write };
}

export type ResponseSnapshot = NonNullable<Awaited<ReturnType<ReturnType<ReturnType<typeof ownResponseQueries>['snapshot']>['get']>>>;

export function responseView(row: ResponseSnapshot): OwnResponseView {
  const { own } = row;
  const capacity = Math.min(row.maxParticipants ?? maxSafe, maxSafe);
  return {
    response: own ? {
      rsvpStatus: own.rsvpStatus,
      guestCount: own.guestCount,
      createdAt: eventDateTimeIso(own.createdAt)!,
      updatedAt: eventDateTimeIso(own.updatedAt)!,
      hasFoodOrders: row.hasOrders,
    } : null,
    expectedRevision: own?.updatedAt ?? null,
    revision: row.revision,
    effectiveStatus: effectiveStatus(row.status, row.responseDeadline, row.now),
    eventDateTime: eventDateTimeIso(row.eventDateTime),
    locationName: publicationLocation(row),
    responseDeadline: eventDateTimeIso(row.responseDeadline),
    allowAdditionalGuests: row.allowAdditionalGuests,
    maxGuestsPerResponse: row.maxGuestsPerResponse,
    maxHeadcount: Math.max(0, Math.min(
      row.allowAdditionalGuests ? row.maxGuestsPerResponse ?? maxSafe : 1,
      capacity - row.otherPeople,
    )),
    summary: {
      goingCount: Number.isSafeInteger(row.goingCount) ? row.goingCount : null,
      goingAccountCount: row.goingAccountCount,
      maxParticipants: row.maxParticipants,
    },
  };
}
