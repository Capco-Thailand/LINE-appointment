import { and, eq, exists, notExists, sql } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { events, menuItems, mutationGuards } from './db/schema.ts';
import { draftResponseColumns } from './event-drafts.ts';

type DuplicateWrite = {
  sourceId: string;
  id: string;
  actorId: string;
  expectedRevision: number;
  requestHash: string | null;
};

export function duplicateStatements(db: DrizzleD1Database, { sourceId, id, actorId, expectedRevision, requestHash }: DuplicateWrite,
  currentSession: ReturnType<typeof exists>) {
  const operationId = crypto.randomUUID();
  const sourceMenu = eq(menuItems.eventId, sourceId);
  const ownedSource = db.select({ id: events.id }).from(events).where(and(
    eq(events.id, sourceId), eq(events.organizerId, actorId), eq(events.revision, expectedRevision),
  ));
  const occupied = db.select({ id: events.id }).from(events).where(eq(events.id, id));
  const guardRow = eq(mutationGuards.operationId, operationId);
  const hasGuard = exists(db.select({ id: mutationGuards.operationId }).from(mutationGuards).where(guardRow));
  const now = Date.now();
  const empty = sql`null`;

  const begin = db.insert(mutationGuards).values({
    operationId, ok: and(exists(ownedSource), currentSession, notExists(occupied))!,
  });
  const insertEvent = db.insert(events).select(db.select({
    id: sql`${id}`.as('id'),
    organizerId: events.organizerId,
    sourceEventId: events.id,
    shareToken: empty.as('shareToken'),
    title: events.title,
    description: events.description,
    eventDatetime: empty.as('eventDatetime'),
    locationName: events.locationName,
    locationUrl: events.locationUrl,
    restaurantName: events.restaurantName,
    restaurantAddress: events.restaurantAddress,
    restaurantMapUrl: events.restaurantMapUrl,
    restaurantContact: events.restaurantContact,
    responseDeadline: empty.as('responseDeadline'),
    maxParticipants: events.maxParticipants,
    allowAdditionalGuests: events.allowAdditionalGuests,
    maxGuestsPerResponse: events.maxGuestsPerResponse,
    enableFoodOrdering: events.enableFoodOrdering,
    enablePaymentTracking: events.enablePaymentTracking,
    paymentInstructions: events.paymentInstructions,
    status: sql`'DRAFT'`.as('status'),
    publishedAt: empty.as('publishedAt'),
    completedAt: empty.as('completedAt'),
    cancelledAt: empty.as('cancelledAt'),
    revision: sql`0`.as('revision'),
    createRequestHash: sql`${requestHash}`.as('createRequestHash'),
    createdAt: sql`${now}`.as('createdAt'),
    updatedAt: sql`${now}`.as('updatedAt'),
  }).from(events).where(and(eq(events.id, sourceId), hasGuard))).returning(draftResponseColumns);
  // A random UUIDv8 prefix gives each copy fresh menu IDs. The ordinal preserves source ties.
  const menuUuid = crypto.randomUUID();
  const menuPrefix = menuUuid.slice(0, 14) + '8' + menuUuid.slice(15, 24);
  const insertMenu = db.insert(menuItems).select(db.select({
    id: sql`${menuPrefix} || printf('%012x', row_number() over (order by ${menuItems.displayOrder}, ${menuItems.id}))`.as('id'),
    eventId: sql`${id}`.as('eventId'),
    name: menuItems.name,
    description: menuItems.description,
    priceSatang: menuItems.priceSatang,
    isActive: menuItems.isActive,
    displayOrder: menuItems.displayOrder,
    createdAt: sql`${now}`.as('createdAt'),
    updatedAt: sql`${now}`.as('updatedAt'),
  }).from(menuItems).where(and(sourceMenu, hasGuard)));

  // Check for ignored writes inside the same transaction, including copies with an empty source menu.
  const count = db.select({ count: sql<number>`count(*)` }).from(menuItems).where(sourceMenu);
  return [
    begin,
    insertEvent,
    db.update(mutationGuards).set({ ok: sql`changes()` }).where(guardRow),
    insertMenu,
    db.update(mutationGuards).set({ ok: sql`changes() = (${count})` }).where(guardRow),
    db.delete(mutationGuards).where(guardRow),
  ] as const;
}
