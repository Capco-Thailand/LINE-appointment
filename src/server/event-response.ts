import { and, eq, exists, inArray, isNull, lt, ne, notExists, or, sql, type SQL } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { foodAmount, formatSatang, type OwnPaymentInput, type OwnResponseView, type RsvpInput } from '../shared/event-response.ts';
import { eventResponses, events, foodOrders, menuItems, mutationGuards } from './db/schema.ts';
import { eventDateTimeIso } from './event-drafts.ts';
import { effectiveStatus, openResponsePredicate, writeTime } from './event-lifecycle.ts';
import { publicationLocation } from './event-publication.ts';
import { reportPayment, resetPayment } from './event-payment.ts';

const maxSafe = Number.MAX_SAFE_INTEGER;
export const maxResponseVersion = 8_640_000_000_000_000;

type FoodRow = {
  id: string;
  name: string;
  priceSatang: string | null;
  isActive: 0 | 1;
  quantity: number | null;
  notes: string | null;
};

function foodRows(row: ResponseSnapshot): FoodRow[] {
  return row.foodJson === null ? [] : JSON.parse(row.foodJson);
}

export function assessFood(row: ResponseSnapshot, input: RsvpInput) {
  if (!input.foodOrders) return { changed: false, affectsPayment: false };
  if (!row.enableFoodOrdering || input.rsvpStatus !== 'GOING') return { error: 'คำตอบนี้ไม่สามารถแก้ไขรายการอาหารได้' };
  const rows = foodRows(row);
  const byId = new Map(rows.map((item) => [item.id, item]));
  const next = new Map(input.foodOrders.map((item) => [item.menuItemId, item]));
  for (const { menuItemId, quantity } of input.foodOrders) {
    const item = byId.get(menuItemId);
    if (!item) return { error: 'มีรายการอาหารที่ไม่อยู่ในเมนูของนัดหมายนี้' };
    if (!item.isActive && quantity > (item.quantity ?? 0)) {
      return { error: 'เมนูที่ปิดขายแล้วลดจำนวนหรือนำออกได้เท่านั้น' };
    }
  }
  let changed = false;
  let unknownChanged = false;
  let hasUnknown = false;
  let hadKnown = false;
  let hasKnown = false;
  let knownChange = 0n;
  for (const item of rows) {
    const requested = next.get(item.id);
    const quantity = requested?.quantity ?? 0;
    const previous = item.quantity ?? 0;
    const notes = quantity > 0 ? requested?.notes ?? null : null;
    changed ||= quantity !== previous || notes !== item.notes;
    if (item.priceSatang === null) {
      unknownChanged ||= quantity !== previous;
      hasUnknown ||= quantity > 0;
    } else {
      hadKnown ||= previous > 0;
      hasKnown ||= quantity > 0;
      if (quantity !== previous) knownChange += (BigInt(quantity) - BigInt(previous)) * BigInt(item.priceSatang);
    }
  }
  return { changed, affectsPayment: unknownChanged || knownChange !== 0n || (hasUnknown && hadKnown !== hasKnown) };
}

export function responsePaymentChanged(row: ResponseSnapshot, input: RsvpInput, food: ReturnType<typeof assessFood>) {
  if (!row.own) return false;
  const wasGoing = row.own.rsvpStatus === 'GOING';
  const going = input.rsvpStatus === 'GOING';
  return wasGoing !== going || (going && food.affectsPayment === true);
}

export function proposedAmount(row: ResponseSnapshot, input: RsvpInput) {
  if (!row.enableFoodOrdering || input.rsvpStatus !== 'GOING') return null;
  const next = input.foodOrders && new Map(input.foodOrders.map((item) => [item.menuItemId, item.quantity]));
  return foodAmount(foodRows(row).map(({ id, quantity, priceSatang }) => ({
    quantity: (next ? next.get(id) : quantity) ?? 0,
    price: priceSatang === null ? null : formatSatang(BigInt(priceSatang)),
  })));
}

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
  const ownIds = db.select({ id: eventResponses.id }).from(eventResponses).where(own);
  // Keep menu eligibility, prices and the viewer's order in the same SQLite snapshot.
  const foodJson = sql<string | null>`case when ${events.enableFoodOrdering} then (
    select json_group_array(json_object(
      'id', ${menuItems.id}, 'name', ${menuItems.name}, 'priceSatang', cast(${menuItems.priceSatang} as text),
      'isActive', ${menuItems.isActive}, 'quantity', ${foodOrders.quantity}, 'notes', ${foodOrders.notes}
    ) order by ${menuItems.displayOrder}, ${menuItems.id})
    from ${menuItems}
    left join ${foodOrders} on ${foodOrders.menuItemId} = ${menuItems.id} and ${foodOrders.responseId} in (${ownIds})
    where ${menuItems.eventId} = ${eventId}
  ) end`;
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
      paymentRevision: eventResponses.paymentRevision,
      paymentUpdatedAt: eventResponses.paymentUpdatedAt,
      paymentResetAt: eventResponses.paymentResetAt,
    },
    hasOrders: hasOrders.mapWith(Boolean),
    foodJson,
    enablePaymentTracking: events.enablePaymentTracking,
  }).from(events).leftJoin(eventResponses, own).where(and(eventScope, session));

  function writePayment({ isPaid, paymentRevision }: OwnPaymentInput, session: SQL) {
    const eligibleEvent = db.select({ id: events.id }).from(events).where(and(
      eventScope,
      inArray(events.status, ['PUBLISHED', 'CLOSED']),
      eq(events.enablePaymentTracking, true),
    ));
    const savedOrder = db.select({ id: foodOrders.id }).from(foodOrders)
      .where(eq(foodOrders.responseId, eventResponses.id));
    return db.update(eventResponses).set(reportPayment(isPaid)).where(and(
      own,
      eq(eventResponses.rsvpStatus, 'GOING'),
      eq(eventResponses.paymentRevision, paymentRevision),
      lt(eventResponses.paymentRevision, maxSafe),
      ne(eventResponses.isPaid, isPaid),
      exists(eligibleEvent),
      exists(savedOrder),
      session,
    )).returning({ id: eventResponses.id });
  }

  function write(input: RsvpInput, session: SQL, reviewed: ResponseSnapshot, food: ReturnType<typeof assessFood>) {
    const { rsvpStatus, guestCount, expectedRevision, confirmOrderRemoval } = input;
    const editOrders = food.changed === true;
    const leaving = rsvpStatus !== 'GOING';
    const departure = eq(eventResponses.rsvpStatus, 'GOING');
    const revisionMatches = expectedRevision === null ? isNull(eventResponses.id) : eq(eventResponses.updatedAt, expectedRevision);
    const changesPayment = responsePaymentChanged(reviewed, input, food);
    const checkReviewedPayment = changesPayment || input.confirmationToken !== undefined;
    const canSave = joinOwn.where(and(
      eventScope,
      session,
      openResponsePredicate(),
      revisionMatches,
      input.expectedEventRevision === undefined ? undefined : eq(events.revision, input.expectedEventRevision),
      input.confirmationToken === undefined ? undefined : and(
        eq(events.revision, reviewed.revision), sql`${hasOrders} = ${Number(reviewed.hasOrders)}`,
      ),
      checkReviewedPayment ? and(
        eq(events.enablePaymentTracking, reviewed.enablePaymentTracking),
        sql`${eventResponses.paymentRevision} is ${reviewed.own?.paymentRevision ?? null}`,
        sql`${eventResponses.isPaid} is ${reviewed.own ? Number(reviewed.own.isPaid) : null}`,
        sql`${eventResponses.paymentUpdatedAt} is ${reviewed.own?.paymentUpdatedAt ?? null}`,
        sql`${eventResponses.paymentResetAt} is ${reviewed.own?.paymentResetAt ?? null}`,
      ) : undefined,
      changesPayment ? lt(eventResponses.paymentRevision, maxSafe) : undefined,
      editOrders ? undefined : or(isNull(eventResponses.id), ne(eventResponses.rsvpStatus, rsvpStatus), ne(eventResponses.guestCount, guestCount)),
      // Verify that the food rules and payment impact were evaluated against the values current at write time.
      input.foodOrders || input.confirmationToken !== undefined ? sql`(${foodJson}) is ${reviewed.foodJson}` : undefined,
      lt(events.revision, maxSafe),
      or(isNull(eventResponses.id), lt(eventResponses.updatedAt, maxResponseVersion)),
      leaving ? undefined : or(eq(events.allowAdditionalGuests, true), sql`${guestCount} = 1`),
      leaving ? undefined : or(isNull(events.maxGuestsPerResponse), sql`${guestCount} <= ${events.maxGuestsPerResponse}`),
      leaving ? undefined : sql`(${others}) <= min(coalesce(${events.maxParticipants}, ${maxSafe}), ${maxSafe}) - ${guestCount}`,
      leaving && !confirmOrderRemoval ? notExists(orderQuery(true)) : undefined,
    ));

    const operationId = crypto.randomUUID();
    const guard = eq(mutationGuards.operationId, operationId);
    const checkWrite = () => db.update(mutationGuards).set({ ok: sql`changes()` }).where(guard);
    const departingResponses = db.select({ id: eventResponses.id }).from(eventResponses).where(and(own, departure));
    const clearOrders = leaving && confirmOrderRemoval;
    const requestedOrders = sql`json_each(${JSON.stringify(input.foodOrders?.filter(({ quantity }) => quantity > 0)
      .map((item) => ({ ...item, id: crypto.randomUUID() })) ?? [])})`;
    const requestedId = sql<string>`json_extract(value, '$.menuItemId')`;
    const requestedQuantity = sql<number>`json_extract(value, '$.quantity')`;
    const requestedNotes = sql<string | null>`json_extract(value, '$.notes')`;
    const storedId = sql<string>`(${ownIds})`;
    const isRetained = db.select({ id: requestedId }).from(requestedOrders).where(eq(requestedId, foodOrders.menuItemId));
    const outsideOrder = and(eq(foodOrders.responseId, storedId), notExists(isRetained));
    const currentOrder = db.select({ id: foodOrders.id }).from(foodOrders).where(and(
      eq(foodOrders.responseId, storedId), eq(foodOrders.menuItemId, requestedId),
      eq(foodOrders.quantity, requestedQuantity), sql`${foodOrders.notes} is ${requestedNotes}`,
    ));
    const incomplete = db.select({ id: requestedId }).from(requestedOrders).where(notExists(currentOrder));
    const unwanted = db.select({ id: foodOrders.id }).from(foodOrders).where(outsideOrder);
    const upsertOrders = db.insert(foodOrders).select(db.select({
      id: sql<string>`json_extract(value, '$.id')`.as('id'),
      responseId: storedId.as('response_id'), menuItemId: requestedId.as('menu_item_id'),
      quantity: requestedQuantity.as('quantity'), notes: requestedNotes.as('notes'),
      createdAt: writeTime.as('created_at'), updatedAt: writeTime.as('updated_at'),
    }).from(requestedOrders).where(sql`1`)).onConflictDoUpdate({
      target: [foodOrders.responseId, foodOrders.menuItemId],
      set: { quantity: sql`excluded.quantity`, notes: sql`excluded.notes`, updatedAt: writeTime },
      setWhere: sql`${foodOrders.quantity} <> excluded.quantity or ${foodOrders.notes} is not excluded.notes`,
    });
    return db.batch([
      db.insert(mutationGuards).values({ operationId, ok: exists(canSave) }),
      db.delete(foodOrders).where(clearOrders ? inArray(foodOrders.responseId, departingResponses) : sql`0`),
      db.update(mutationGuards).set({ ok: clearOrders ? notExists(orderQuery(true)) : 1 }).where(guard),
      db.insert(eventResponses).values({
        id: crypto.randomUUID(), eventId, userId: actorId, rsvpStatus, guestCount,
        createdAt: writeTime, updatedAt: writeTime,
      }).onConflictDoUpdate({
        target: [eventResponses.eventId, eventResponses.userId],
        set: {
          rsvpStatus, guestCount, updatedAt: sql`max(${eventResponses.updatedAt} + 1, ${writeTime})`,
          ...(changesPayment ? resetPayment() : {}),
        },
      }),
      checkWrite(),
      ...(editOrders ? [
        db.delete(foodOrders).where(outsideOrder),
        upsertOrders,
        db.update(mutationGuards).set({ ok: and(notExists(incomplete), notExists(unwanted)) }).where(guard),
      ] : []),
      db.update(events).set({ revision: sql`${events.revision} + 1`, updatedAt: writeTime })
        .where(and(eventScope, session, openResponsePredicate())),
      checkWrite(),
      db.delete(mutationGuards).where(guard),
      snapshot(),
    ]).then((results) => results.at(-1) as ResponseSnapshot[]);
  }

  return { snapshot, write, writePayment };
}

export type ResponseSnapshot = NonNullable<Awaited<ReturnType<ReturnType<ReturnType<typeof ownResponseQueries>['snapshot']>['get']>>>;

export function responseView(row: ResponseSnapshot): OwnResponseView {
  const { own } = row;
  const capacity = Math.min(row.maxParticipants ?? maxSafe, maxSafe);
  const visibleFood = foodRows(row).filter((item) => item.isActive || item.quantity !== null);
  const menu = visibleFood.map(({ id, name, isActive, priceSatang }) => ({
    id, name, isActive: Boolean(isActive), price: priceSatang === null ? null : formatSatang(BigInt(priceSatang)),
  }));
  const selections = visibleFood.flatMap(({ id, quantity, notes }) => quantity === null ? [] : [{ menuItemId: id, quantity, notes }]);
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
    food: row.enableFoodOrdering ? {
      menu, foodOrders: selections, amount: own?.rsvpStatus === 'GOING'
        ? foodAmount(menu.map(({ price }, index) => ({ quantity: visibleFood[index]?.quantity ?? 0, price }))) : null,
    } : null,
    maxHeadcount: Math.max(0, Math.min(
      row.allowAdditionalGuests ? row.maxGuestsPerResponse ?? maxSafe : 1,
      capacity - row.otherPeople,
    )),
    payment: row.enablePaymentTracking && own?.rsvpStatus === 'GOING' && row.hasOrders ? {
      isPaid: own.isPaid,
      paymentRevision: own.paymentRevision,
      paymentUpdatedAt: eventDateTimeIso(own.paymentUpdatedAt),
    } : null,
    paymentResetAt: row.enablePaymentTracking && own && !own.isPaid && own.paymentResetAt !== null
      && (own.paymentUpdatedAt === null || own.paymentResetAt >= own.paymentUpdatedAt)
      ? eventDateTimeIso(own.paymentResetAt) : null,
    summary: {
      goingCount: Number.isSafeInteger(row.goingCount) ? row.goingCount : null,
      goingAccountCount: row.goingAccountCount,
      maxParticipants: row.maxParticipants,
    },
  };
}
